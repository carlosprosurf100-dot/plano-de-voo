package br.carlos.planodevoo;

import android.Manifest;
import android.content.ClipData;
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
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte entre a pagina e o Android: sessao (dona do login no app), alarmes, widget, ajustes do
 * celular e o "Compartilhar -> Plano de Voo".
 */
@CapacitorPlugin(name = "Plano", permissions = {
    @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notificacoes")
})
public class PlanoPlugin extends Plugin {
    static final long MAIOR_IMAGEM = 15L * 1024 * 1024;
    static final long VIDA_DO_COMPARTILHADO = 30L * 24 * 3600 * 1000;  // print offline espera ate 30 dias
    /** A atividade foi recriada (o Android matou o app e o reabriu): a intencao de compartilhar e a velha. */
    static volatile boolean recriada = false;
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
        if (!recriada) tratarIntent(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        tratarIntent(intent);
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

    // ---- compartilhar -> Plano de Voo -------------------------------------------------
    /* As imagens sao copiadas para o cache do app numa linha de fundo e a pagina recebe so o caminho:
       5 fotos grandes em texto pela ponte travavam a tela (achado da revisao de 28/11). Um caminho so
       de entrega: o evento fica guardado ate a pagina ouvir (retainUntilConsumed). */
    private void tratarIntent(Intent in) {
        if (in == null) return;
        String acao = in.getAction();
        if (!Intent.ACTION_SEND.equals(acao) && !Intent.ACTION_SEND_MULTIPLE.equals(acao)) return;
        if ((in.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;  // reaberto pelos Recentes
        ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(acao)) {
            Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else {
            ArrayList<Uri> varias = in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (varias != null) uris.addAll(varias);
        }
        ClipData clip = in.getClipData();
        if (uris.isEmpty() && clip != null) for (int k = 0; k < clip.getItemCount(); k++) if (clip.getItemAt(k).getUri() != null) uris.add(clip.getItemAt(k).getUri());
        CharSequence cTexto = in.getCharSequenceExtra(Intent.EXTRA_TEXT), cAssunto = in.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
        String texto = cTexto != null ? cTexto.toString() : null, assunto = cAssunto != null ? cAssunto.toString() : null;
        String tudo = (assunto != null && texto != null && !texto.contains(assunto) ? assunto + "\n" : "") + (texto != null ? texto : "");
        in.setAction(Intent.ACTION_MAIN);  // nao trata de novo ao girar a tela
        fundo.execute(() -> copiarEEntregar(tudo, uris));
    }

    private void copiarEEntregar(String texto, ArrayList<Uri> uris) {
        JSObject r = new JSObject();
        r.put("texto", texto);
        JSArray imagens = new JSArray();
        int grandes = 0;
        File pasta = new File(getContext().getCacheDir(), "compartilhados");
        pasta.mkdirs();
        for (Uri u : uris.subList(0, Math.min(uris.size(), 5))) {
            try {
                String tipo = getContext().getContentResolver().getType(u);
                if (tipo == null || !tipo.startsWith("image/")) continue;
                String ext = tipo.substring(6).replace("jpeg", "jpg").replaceAll("[^a-z0-9]", "");
                File destino = new File(pasta, UUID.randomUUID() + "." + (ext.isEmpty() ? "png" : ext));
                if (!copiar(u, destino)) { grandes++; continue; }
                JSObject img = new JSObject();
                img.put("tipo", tipo);
                img.put("caminho", destino.getAbsolutePath());
                imagens.put(img);
            } catch (Exception ignorado) { /* imagem que nao abre: pula */ }
        }
        r.put("imagens", imagens);
        r.put("grandes", grandes);
        r.put("excedentes", Math.max(0, uris.size() - 5));
        notifyListeners("compartilhado", r, true);
    }

    /** Copia ate 15 MB; maior que isso apaga o pedaco e devolve false. */
    private boolean copiar(Uri u, File destino) throws Exception {
        try (InputStream in = getContext().getContentResolver().openInputStream(u); OutputStream out = new FileOutputStream(destino)) {
            if (in == null) return false;
            byte[] buf = new byte[65536];
            int n;
            long total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAIOR_IMAGEM) { out.close(); destino.delete(); return false; }
                out.write(buf, 0, n);
            }
            return true;
        }
    }

    private void limparCompartilhadosVelhos() {
        File[] arquivos = new File(getContext().getCacheDir(), "compartilhados").listFiles();
        if (arquivos == null) return;
        long agora = System.currentTimeMillis();
        for (File f : arquivos) if (agora - f.lastModified() > VIDA_DO_COMPARTILHADO) f.delete();
    }
}
