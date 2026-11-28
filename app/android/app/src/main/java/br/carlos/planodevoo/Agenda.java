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
import java.util.Date;
import java.util.Locale;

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

    private static void armar(Context ctx, String id, String titulo, long quando) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        PendingIntent pi = alarme(ctx, id, titulo);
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

    /** Monta a lista de lembretes a partir dos itens (o mesmo formato da pagina). */
    static JSONArray lembretesDosItens(JSONArray itens) {
        JSONArray saida = new JSONArray();
        long agora = System.currentTimeMillis();
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null || !it.isNull("feitoEm") && it.optLong("feitoEm", 0) > 0) continue;
            long q = quandoEmMs(it.optString("quando", ""));
            if (q <= agora) continue;
            try {
                saida.put(new JSONObject().put("id", it.optString("id")).put("titulo", it.optString("titulo", "Lembrete")).put("quando", q));
            } catch (Exception ignorado) { /* item estranho: pula */ }
        }
        // como na pagina (planejarLembretes): os 200 mais proximos; o Android recusa alarmes demais
        java.util.List<JSONObject> lista = new java.util.ArrayList<>();
        for (int i = 0; i < saida.length(); i++) lista.add(saida.optJSONObject(i));
        java.util.Collections.sort(lista, (a, b) -> Long.compare(a.optLong("quando"), b.optLong("quando")));
        JSONArray limitada = new JSONArray();
        for (int i = 0; i < Math.min(lista.size(), 200); i++) limitada.put(lista.get(i));
        return limitada;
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
        for (int i = 0; lembretes != null && i < lembretes.length(); i++) {
            JSONObject l = lembretes.optJSONObject(i);
            if (l == null) continue;
            long q = l.optLong("quando", 0);
            if (q <= agora) continue;
            armar(ctx, l.optString("id"), l.optString("titulo", "Lembrete"), q);
            guardar.put(l);
        }
        sp.edit().putString("lista", guardar.toString()).apply();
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
        java.util.Set<String> pend = new java.util.HashSet<>();
        JSONArray pagina = new JSONArray();
        try {
            JSONArray p = new JSONArray(sp.getString("pendentes", "[]"));
            for (int i = 0; i < p.length(); i++) pend.add(p.optString(i));
            pagina = new JSONArray(sp.getString("pagina", "[]"));
        } catch (Exception ignorado) { /* nada guardado: vale o banco */ }
        return mesclar(doBanco, pagina, pend);
    }

    static void reagendarDoGuardado(Context ctx) {
        try {
            reagendar(ctx, new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("lista", "[]")));
        } catch (Exception ignorado) { /* nada guardado */ }
    }

    static void timer(Context ctx, long quando, String titulo) {
        if (quando <= 0) ctx.getSystemService(AlarmManager.class).cancel(alarme(ctx, ID_TIMER, null));
        else armar(ctx, ID_TIMER, titulo == null || titulo.isEmpty() ? "Tempo do timer" : titulo, quando);
    }

    static void criarCanal(Context ctx) {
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
            String q = it.isNull("quando") ? "" : it.optString("quando", "");
            if ((!h.isEmpty() && h.compareTo(hoje) <= 0) || (q.length() >= 10 && q.substring(0, 10).compareTo(hoje) <= 0)) n++;
        }
        return n;
    }
}
