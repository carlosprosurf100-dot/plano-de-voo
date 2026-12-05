package br.carlos.planodevoo;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Agenda dos lembretes como ALARMES do Android: tocam com o app fechado, a tela bloqueada e sem
 * internet. Um lugar so agenda (o app aberto e o conferidor de fundo chamam daqui), para nao
 * haver dois sistemas disputando os mesmos alarmes.
 */
public final class Agenda {
    static final String PREFS = "pv_lembretes";
    static final String CANAL = "lembretes";
    static final String ID_TIMER = "timer";

    private Agenda() {}

    static int codigo(String id) { return id.hashCode() & 0x7fffffff; }

    private static String cod(String v) {
        try { return java.net.URLEncoder.encode(v, "UTF-8").replace("+", "%20"); }
        catch (java.io.UnsupportedEncodingException nunca) { return v; }
    }

    /** O link que abre a tarefa ja numa folha (acao = agora | quando | fim-timer). String pura: o Uri nao existe nos testes. */
    static String linkDeAcao(String id, String acao, String quandoTexto, String sub) {
        StringBuilder b = new StringBuilder("planodevoo://item?id=").append(cod(id)).append("&acao=").append(cod(acao));
        if (quandoTexto != null && !quandoTexto.isEmpty()) b.append("&q=").append(cod(quandoTexto));
        if (sub != null && !sub.isEmpty()) b.append("&sub=").append(cod(sub));
        return b.toString();
    }

    static PendingIntent alarme(Context ctx, String id, String titulo) {
        Intent i = new Intent(ctx, AlarmeReceiver.class).setAction("br.carlos.planodevoo.ALARME." + id);
        i.putExtra("id", id);
        if (titulo != null) i.putExtra("titulo", titulo);
        return PendingIntent.getBroadcast(ctx, codigo(id), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static boolean podeExato(Context ctx) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        return Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
    }

    /** O mesmo alarme, levando o lembrete inteiro (a lista guardada pode mudar antes de ele tocar). */
    private static PendingIntent alarme(Context ctx, JSONObject lembrete) {
        String id = lembrete.optString("id");
        Intent i = new Intent(ctx, AlarmeReceiver.class).setAction("br.carlos.planodevoo.ALARME." + id);
        i.putExtra("id", id).putExtra("titulo", lembrete.optString("titulo", "Lembrete")).putExtra("lembrete", lembrete.toString());
        return PendingIntent.getBroadcast(ctx, codigo(id), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void armar(Context ctx, PendingIntent pi, long quando) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (podeExato(ctx)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, pi);
    }

    /** "2026-11-28T09:00" (ou so a data: vale 9h) no fuso do celular -> milissegundos; -1 se nao entende. */
    static long quandoEmMs(String quando) {
        if (quando == null || quando.isEmpty() || "null".equals(quando)) return -1;
        try {
            String t = quando.length() >= 16 ? quando.substring(0, 16) : quando.substring(0, 10) + "T09:00";
            Date d = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US).parse(t);
            return d == null ? -1 : d.getTime();
        } catch (Exception e) {
            return -1;
        }
    }

    /** Um lembrete no mesmo formato da pagina (lembreteDoItem, em src/nativo.js). null = sem dia e hora. */
    static JSONObject lembreteDoItem(JSONObject it, JSONArray tipos, JSONObject fabrica) {
        String texto = it == null || it.isNull("quando") ? "" : it.optString("quando", "");
        long q = quandoEmMs(texto);
        if (q < 0) return null;
        JSONObject marcas = it.optJSONObject("marcas"), plano = Tipos.planoDoItem(it, tipos, fabrica);
        long marca = marcas == null ? 0 : marcas.optLong("quando", 0);
        String titulo = it.optString("titulo", "");
        try {
            return new JSONObject().put("id", it.optString("id")).put("quando", q).put("quandoTexto", texto)
                .put("titulo", titulo.isEmpty() ? "Lembrete" : titulo.substring(0, Math.min(120, titulo.length())))
                .put("alarme", Tipos.assinatura(it.opt("alarme"))).put("plano", plano == null ? JSONObject.NULL : plano)
                .put("escolhido", marca > 0 ? marca : it.optLong("criado", 0));
        } catch (Exception itemEstranho) {
            return null;
        }
    }

    private static JSONArray emOrdem(List<JSONObject> lista) {
        Collections.sort(lista, (a, b) -> Long.compare(a.optLong("quando"), b.optLong("quando")));
        JSONArray saida = new JSONArray();
        for (int i = 0; i < Math.min(lista.size(), 200); i++) saida.put(lista.get(i));  // o Android recusa alarmes demais
        return saida;
    }

    /**
     * { lembretes: os que ainda vao tocar, vencidos: a hora ja passou (ate 12 h) sem resposta }, como
     * planejarLembretes, da pagina.
     */
    static JSONObject lembretesDosItens(JSONArray itens, JSONArray tipos, JSONObject fabrica, Set<String> respondidos, long agora) throws Exception {
        List<JSONObject> futuros = new ArrayList<>(), vencidos = new ArrayList<>();
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null || !it.isNull("feitoEm") && it.optLong("feitoEm", 0) > 0 || !Sequencia.LISTAS_ATIVAS.contains(it.optString("lista"))) continue;
            JSONObject l = lembreteDoItem(it, tipos, fabrica);
            if (l == null) continue;
            if (l.optLong("quando") > agora) futuros.add(l);
            else if (Sequencia.podeComecar(l, agora, Collections.<String>emptySet(), respondidos)) vencidos.add(l);
        }
        return new JSONObject().put("lembretes", emOrdem(futuros)).put("vencidos", emOrdem(vencidos));
    }

    /** As tarefas como vao ficar depois que as respostas deste celular valerem. */
    static JSONArray comRespostas(JSONArray itens, List<JSONObject> locais) throws Exception {
        JSONArray saida = new JSONArray();
        for (int i = 0; i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it != null) saida.put(Respostas.aplicar(it, locais));
        }
        return saida;
    }

    /**
     * A lista da pagina quando ela ainda NAO leu o banco (aberta sem internet): a copia dela pode ser
     * velha e apagaria um alarme que o conferidor de fundo descobriu. Vale o que ja esta armado, menos
     * nas tarefas mudadas neste celular (`pendentes`), em que vale a pagina. Alarme guardado pela
     * versao 1.1 (sem quandoTexto) ganha os dados novos da pagina.
     */
    static JSONArray paginaSemBanco(JSONArray guardados, JSONArray daPagina, Set<String> pendentes) {
        Map<String, JSONObject> pagina = new HashMap<>();
        for (int i = 0; daPagina != null && i < daPagina.length(); i++) {
            JSONObject l = daPagina.optJSONObject(i);
            if (l != null) pagina.put(l.optString("id"), l);
        }
        List<JSONObject> saida = new ArrayList<>();
        for (int i = 0; guardados != null && i < guardados.length(); i++) {
            JSONObject l = guardados.optJSONObject(i);
            if (l == null || pendentes.contains(l.optString("id"))) continue;
            JSONObject nova = pagina.get(l.optString("id"));
            saida.add(nova != null && l.optString("quandoTexto").isEmpty() ? nova : l);
        }
        for (String id : pendentes) if (pagina.containsKey(id)) saida.add(pagina.get(id));
        return emOrdem(saida);
    }

    /** Tira os lembretes ja respondidos aqui e poe os adiados que ainda nao chegaram ao banco. */
    static JSONArray comLocais(JSONArray lembretes, List<JSONObject> naoEnviadas, long agora) {
        Set<String> respondidos = Respostas.chaves(naoEnviadas), vistos = new HashSet<>();
        List<JSONObject> saida = new ArrayList<>();
        List<JSONObject> todos = new ArrayList<>();
        for (int i = 0; lembretes != null && i < lembretes.length(); i++) todos.add(lembretes.optJSONObject(i));
        for (JSONObject r : naoEnviadas) if ("adiado".equals(r.optString("resposta"))) todos.add(r.optJSONObject("lembrete"));
        for (JSONObject l : todos) {
            if (l == null || l.optLong("quando") <= agora) continue;
            String chave = Sequencia.chaveDoLembrete(l);
            if (!respondidos.contains(chave) && vistos.add(chave)) saida.add(l);
        }
        return emOrdem(saida);
    }

    /** Troca todos os alarmes de lembrete pelos da lista [{id, titulo, quando(ms)}]. */
    static synchronized void reagendar(Context ctx, JSONArray lembretes) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        try {
            JSONArray antigos = new JSONArray(sp.getString("lista", "[]"));
            for (int i = 0; i < antigos.length(); i++) am.cancel(alarme(ctx, antigos.getJSONObject(i).getString("id"), null));
        } catch (Exception ignorado) { /* lista antiga estragada: segue */ }
        JSONArray guardar = new JSONArray();
        long agora = System.currentTimeMillis();
        List<JSONObject> naoEnviadas = Respostas.daConta(Respostas.pendentes(Insistencia.pastaDasRespostas(ctx)), Nuvem.usuario(ctx));
        lembretes = comLocais(lembretes, naoEnviadas, agora);
        for (int i = 0; lembretes != null && i < lembretes.length(); i++) {
            JSONObject l = lembretes.optJSONObject(i);
            if (l == null) continue;
            long q = l.optLong("quando", 0);
            if (q <= agora) continue;
            armar(ctx, alarme(ctx, l), q);
            guardar.put(l);
        }
        sp.edit().putString("lista", guardar.toString()).commit();
    }

    private static JSONArray guardados(Context ctx) {
        try { return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("lista", "[]")); }
        catch (Exception nadaGuardado) { return new JSONArray(); }
    }

    static synchronized void reagendarDaPagina(Context ctx, JSONArray lista, boolean leuBanco) {
        reagendar(ctx, leuBanco ? lista : paginaSemBanco(guardados(ctx), lista, mudadosNaPagina(ctx)));
    }

    /** Arma um lembrete novo (Adiar na notificacao), sem mexer nos outros. */
    static synchronized void armarUm(Context ctx, JSONObject lembrete) {
        JSONArray lista = new JSONArray(), antes = guardados(ctx);
        for (int i = 0; i < antes.length(); i++) {
            JSONObject l = antes.optJSONObject(i);
            if (l != null && !l.optString("id").equals(lembrete.optString("id"))) lista.put(l);
        }
        reagendar(ctx, lista.put(lembrete));
    }

    /** As tarefas com mudanca na pagina que ainda nao subiu: nelas, o banco nao serve de prova. */
    static Set<String> mudadosNaPagina(Context ctx) {
        Set<String> ids = new HashSet<>();
        try {
            JSONArray p = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("pendentes", "[]"));
            for (int i = 0; i < p.length(); i++) ids.add(p.optString(i));
        } catch (Exception nadaGuardado) { /* nenhuma */ }
        return ids;
    }

    /** Junta o que o banco diz com o que a pagina planejou: para os itens com mudanca ainda na fila
     *  do celular (sem internet), vale a pagina; para o resto, o banco. Achado da revisao de 28/11. */
    static JSONArray mesclar(JSONArray doBanco, JSONArray daPagina, java.util.Set<String> pendentes) {
        java.util.List<JSONObject> lista = new java.util.ArrayList<>();
        for (int i = 0; doBanco != null && i < doBanco.length(); i++) {
            JSONObject l = doBanco.optJSONObject(i);
            if (l != null && !pendentes.contains(l.optString("id"))) lista.add(l);
        }
        for (int i = 0; daPagina != null && i < daPagina.length(); i++) {
            JSONObject l = daPagina.optJSONObject(i);
            if (l != null && pendentes.contains(l.optString("id"))) lista.add(l);
        }
        java.util.Collections.sort(lista, (a, b) -> Long.compare(a.optLong("quando"), b.optLong("quando")));
        JSONArray saida = new JSONArray();
        for (int i = 0; i < Math.min(lista.size(), 200); i++) saida.put(lista.get(i));
        return saida;
    }

    /** O plano da pagina e os ids que ainda estao na fila dela; o conferidor de fundo usa os dois. */
    static void guardarDaPagina(Context ctx, JSONArray lembretes, JSONArray pendentes) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("pagina", lembretes == null ? "[]" : lembretes.toString())
            .putString("pendentes", pendentes == null ? "[]" : pendentes.toString()).commit();
    }

    static JSONArray paraOConferidor(Context ctx, JSONArray doBanco) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> pend = mudadosNaPagina(ctx);
        JSONArray pagina = new JSONArray();
        try {
            pagina = new JSONArray(sp.getString("pagina", "[]"));
        } catch (Exception ignorado) { /* nada guardado: vale o banco */ }
        return mesclar(doBanco, pagina, pend);
    }

    /** Celular religado ou app atualizado: rearma os futuros; os que passaram nesse meio tempo comecam ja. */
    static void reagendarDoGuardado(Context ctx) {
        JSONArray lista = guardados(ctx);
        reagendar(ctx, lista);
        Insistencia.comecarAtrasados(ctx, lista, Respostas.chaves(Insistencia.respostasLocais(ctx)), Collections.<String>emptySet());
    }

    static void timer(Context ctx, long quando, String titulo) {
        if (quando <= 0) ctx.getSystemService(AlarmManager.class).cancel(alarme(ctx, ID_TIMER, null));
        else armar(ctx, alarme(ctx, ID_TIMER, titulo == null || titulo.isEmpty() ? "Tempo do timer" : titulo), quando);
    }

    static void criarCanal(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;  // antes do Android 8 nao existem canais
        NotificationChannel ch = new NotificationChannel(CANAL, "Lembretes e timer", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos do Plano de Voo na hora marcada");
        ch.enableVibration(true);
        ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    /** Quantos itens sao "para hoje" e ainda estao abertos (para o widget). */
    static int paraHoje(JSONArray itens) {
        Calendar c = Calendar.getInstance();
        String hoje = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.getTime());
        int n = 0;
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null || (!it.isNull("feitoEm") && it.optLong("feitoEm", 0) > 0) || "referencia".equals(it.optString("lista"))) continue;
            String h = it.isNull("hoje") ? "" : it.optString("hoje", "");
            String d = it.isNull("dia") ? "" : it.optString("dia", "");  // dia marcado, sem hora (nao toca)
            String q = it.isNull("quando") ? "" : it.optString("quando", "");
            // prazo vencido ou de hoje puxa para hoje (nao toca), menos no Um dia: la ele fica guardado (prazoPuxaParaHoje, em src/fila.js)
            String pz = it.isNull("prazo") || "umdia".equals(it.optString("lista")) ? "" : it.optString("prazo", "");
            if ((!h.isEmpty() && h.compareTo(hoje) <= 0) || (!d.isEmpty() && d.compareTo(hoje) <= 0) || (q.length() >= 10 && q.substring(0, 10).compareTo(hoje) <= 0) || (pz.length() >= 10 && pz.substring(0, 10).compareTo(hoje) <= 0)) n++;
        }
        return n;
    }
}
