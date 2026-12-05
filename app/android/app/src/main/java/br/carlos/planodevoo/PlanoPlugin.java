package br.carlos.planodevoo;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte entre a pagina e o Android: sessao (dona do login no app), alarmes, widget, ajustes do
 * celular. (O "Compartilhar -> Caixa de entrada" nao passa por aqui: ver EntradaActivity.)
 */
@CapacitorPlugin(name = "Plano", permissions = {
    @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notificacoes")
})
public class PlanoPlugin extends Plugin {
    static final long VIDA_DO_COMPARTILHADO = 30L * 24 * 3600 * 1000;  // print offline da versao 1.0: espera ate 30 dias
    private final ExecutorService fundo = Executors.newSingleThreadExecutor();

    /** A ponte da pagina aberta agora; null com o app fechado. */
    private static volatile PlanoPlugin viva = null;

    /** O icone "Caixa de entrada" gravou algo: a pagina aberta busca de novo. */
    static void avisarEntrada() {
        PlanoPlugin p = viva;
        if (p != null) p.notifyListeners("entrou", new JSObject());
    }

    private static JSObject respostasDoCelular(Context ctx) {
        JSArray lista = new JSArray();
        for (JSONObject l : Insistencia.respostasLocais(ctx)) {
            l.remove("lembrete");  // so serve ao lado Android
            lista.put(l);
        }
        JSObject r = new JSObject();
        r.put("respostas", lista);
        return r;
    }

    /** Respondeu na notificacao (ou a resposta subiu): a pagina aberta mostra na hora. */
    static void avisarRespondeu(Context ctx) {
        PlanoPlugin p = viva;
        if (p != null) p.notifyListeners("respondeu", respostasDoCelular(ctx));
    }

    @Override
    protected void handleOnDestroy() {
        if (viva == this) viva = null;
        super.handleOnDestroy();
    }

    @Override
    public void load() {
        viva = this;
        Avisos.criarCanais(getContext());
        Tocador.devolverSePreciso(getContext());
        ConferirWorker.agendarPeriodico(getContext());
        EntradaWorker.enviarSeTiver(getContext());
        fundo.execute(this::limparCompartilhadosVelhos);
    }

    // ---- sessao ---------------------------------------------------------------------
    @PluginMethod
    public void configurar(PluginCall call) {
        Nuvem.configurar(getContext(), call.getString("url", Nuvem.URL_PADRAO), call.getString("chave", ""));
        call.resolve();
    }

    @PluginMethod
    public void sessao(PluginCall call) {
        JSObject r = new JSObject();
        r.put("entrou", Nuvem.entrou(getContext()));
        r.put("usuario", Nuvem.usuario(getContext()));
        r.put("email", Nuvem.email(getContext()));
        r.put("aparelho", Nuvem.aparelho(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void enviarCodigo(PluginCall call) {
        try { Nuvem.enviarCodigo(getContext(), call.getString("email", "")); call.resolve(); }
        catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void entrar(PluginCall call) {
        try {
            Nuvem.entrar(getContext(), call.getString("email", ""), call.getString("codigo", ""));
            ConferirWorker.agendarPeriodico(getContext());
            EntradaWorker.enviarSeTiver(getContext());  // o que foi compartilhado antes de entrar
            sessao(call);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void token(PluginCall call) {
        try {
            String t = Nuvem.token(getContext());
            JSObject r = new JSObject();
            r.put("token", t);
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void sair(PluginCall call) {
        Nuvem.sair(getContext());
        Insistencia.cancelarTudo(getContext());
        Agenda.guardarDaPagina(getContext(), new JSONArray(), new JSONArray());
        Agenda.reagendar(getContext(), new JSONArray());
        Agenda.timer(getContext(), 0, null, null, null);
        Agenda.blocos(getContext(), new JSONArray());
        PlanoWidget.atualizar(getContext(), -1);
        call.resolve();
    }

    // ---- alarmes e widget -----------------------------------------------------------
    @PluginMethod
    public void agendar(PluginCall call) {
        JSArray lista = call.getArray("lembretes", new JSArray());
        Agenda.guardarDaPagina(getContext(), lista, call.getArray("pendentes", new JSArray()));
        Agenda.reagendarDaPagina(getContext(), lista, Boolean.TRUE.equals(call.getBoolean("leuBanco", false)));
        Insistencia.comecarAtrasados(getContext(), call.getArray("vencidos", new JSArray()),
            Respostas.chaves(Insistencia.respostasLocais(getContext())), Collections.<String>emptySet());
        if (call.getData().has("paraHoje")) PlanoWidget.atualizar(getContext(), call.getInt("paraHoje", 0));
        call.resolve();
    }

    @PluginMethod
    public void timer(PluginCall call) {
        Agenda.timer(getContext(), call.getLong("quando", 0L), call.getString("titulo", ""), call.getString("item", ""), call.getString("sub", ""));
        call.resolve();
    }

    /** Os fins de bloco dos proximos dias: um alarme para cada (o aviso so sai se ficou tarefa aberta). */
    @PluginMethod
    public void blocos(PluginCall call) {
        Agenda.blocos(getContext(), call.getArray("fins", new JSArray()));
        call.resolve();
    }

    // ---- avisos insistentes -----------------------------------------------------------
    @PluginMethod
    public void tocando(PluginCall call) {
        JSObject r = new JSObject();
        r.put("avisos", Insistencia.tocando(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void parar(PluginCall call) {
        JSArray chaves = call.getArray("chaves", new JSArray());
        for (int i = 0; i < chaves.length(); i++) Insistencia.parar(getContext(), chaves.optString(i));
        call.resolve();
    }

    @PluginMethod
    public void trocar(PluginCall call) {
        Insistencia.trocar(getContext(), call.getString("chave", ""), call.getObject("lembrete"));
        call.resolve();
    }

    @PluginMethod
    public void respostasPendentes(PluginCall call) { call.resolve(respostasDoCelular(getContext())); }

    @PluginMethod
    public void testar(PluginCall call) {
        JSObject plano = call.getObject("plano");
        if (!Tipos.valido(plano)) { call.reject("sequencia invalida"); return; }
        Tocador.testar(getContext(), plano);
        call.resolve();
    }

    @PluginMethod
    public void pararTeste(PluginCall call) {
        Tocador.pararTeste(getContext());
        call.resolve();
    }

    /** Com o Nao Perturbe ligado em "prioridade", os alarmes passam? Sem como saber, diz que sim. */
    private static boolean alarmesPassam(Context ctx) {
        if (Tocador.filtro(ctx) != Sequencia.PRIORIDADE || Build.VERSION.SDK_INT < 30) return true;
        try {
            NotificationManager.Policy regra = ctx.getSystemService(NotificationManager.class).getConsolidatedNotificationPolicy();
            return regra == null || (regra.priorityCategories & NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS) != 0;
        } catch (RuntimeException naoDisse) {
            return true;
        }
    }

    // ---- ajustes do celular -----------------------------------------------------------
    @PluginMethod
    public void estado(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        r.put("notificacoes", Build.VERSION.SDK_INT < 33 || getPermissionState("notificacoes") == PermissionState.GRANTED);
        r.put("alarmesExatos", Agenda.podeExato(ctx));
        PowerManager pm = ctx.getSystemService(PowerManager.class);
        r.put("bateriaLivre", pm.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        r.put("fabricante", Build.MANUFACTURER);
        Avisos.criarCanais(ctx);
        r.put("canalAvisos", Avisos.canalLigado(ctx, Avisos.CANAL));
        r.put("silencioTotal", Tocador.filtro(ctx) == Sequencia.NADA);
        r.put("alarmesNoNaoPerturbe", alarmesPassam(ctx));
        call.resolve(r);
    }

    @PluginMethod
    public void pedirNotificacoes(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notificacoes") == PermissionState.GRANTED) { estado(call); return; }
        requestPermissionForAlias("notificacoes", call, "depoisDaPermissao");
    }

    @PermissionCallback
    private void depoisDaPermissao(PluginCall call) { estado(call); }

    @PluginMethod
    public void abrirAjuste(PluginCall call) {
        String qual = call.getString("qual", "");
        Context ctx = getContext();
        Intent i;
        if ("bateria".equals(qual)) {
            i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.getPackageName()));
        } else if ("alarmes".equals(qual) && Build.VERSION.SDK_INT >= 31) {
            i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + ctx.getPackageName()));
        } else if ("canal".equals(qual) && Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName())
                .putExtra(Settings.EXTRA_CHANNEL_ID, Avisos.CANAL);
        } else if ("telabloqueada".equals(qual) && Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        } else if ("naoperturbe".equals(qual)) {
            i = new Intent("android.settings.ZEN_MODE_SETTINGS");
        } else {
            i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
        }
        try { getActivity().startActivity(i); call.resolve(); }
        catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName())));
            call.resolve();
        }
    }

    private void limparCompartilhadosVelhos() {
        File[] arquivos = new File(getContext().getCacheDir(), "compartilhados").listFiles();
        if (arquivos == null) return;
        long agora = System.currentTimeMillis();
        for (File f : arquivos) if (agora - f.lastModified() > VIDA_DO_COMPARTILHADO) f.delete();
    }
}
