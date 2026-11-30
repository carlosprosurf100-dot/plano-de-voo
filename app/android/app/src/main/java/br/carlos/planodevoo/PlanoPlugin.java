package br.carlos.planodevoo;

import android.Manifest;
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

import java.io.File;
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

    @Override
    protected void handleOnDestroy() {
        if (viva == this) viva = null;
        super.handleOnDestroy();
    }

    @Override
    public void load() {
        viva = this;
        Agenda.criarCanal(getContext());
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
        Agenda.reagendar(getContext(), new JSONArray());
        PlanoWidget.atualizar(getContext(), -1);
        call.resolve();
    }

    // ---- alarmes e widget -----------------------------------------------------------
    @PluginMethod
    public void agendar(PluginCall call) {
        JSArray lista = call.getArray("lembretes", new JSArray());
        Agenda.guardarDaPagina(getContext(), lista, call.getArray("pendentes", new JSArray()));
        Agenda.reagendar(getContext(), lista);
        if (call.getData().has("paraHoje")) PlanoWidget.atualizar(getContext(), call.getInt("paraHoje", 0));
        call.resolve();
    }

    @PluginMethod
    public void timer(PluginCall call) {
        Agenda.timer(getContext(), call.getLong("quando", 0L), call.getString("titulo", ""));
        call.resolve();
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
