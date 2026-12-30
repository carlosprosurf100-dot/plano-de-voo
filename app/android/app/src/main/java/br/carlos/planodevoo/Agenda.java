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
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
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

    /** O link do "Adiar aviso" de um aviso antes: abre a tarefa na folha de adiar aquele aviso. */
    static String linkDoAviso(String tarefa, String momento, int dias) {
        return linkDeAcao(tarefa, "adiar-aviso", momento, null) + "&dias=" + dias;
    }

    /** O link que abre um pagamento (a pagina trata em abrirLinkDoApp, src/nativo.js). */
    static String linkDoPagamento(String pid) { return "planodevoo://pagamento?id=" + cod(pid); }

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
     * planejarLembretes, da pagina. `avisos` sao as respostas dos avisos antes (ver Antecipados), que entram
     * nos lembretes e dividem com eles o mesmo limite.
     */
    static JSONObject lembretesDosItens(JSONArray itens, JSONArray tipos, JSONObject fabrica, Set<String> respondidos, long agora) throws Exception {
        return lembretesDosItens(itens, tipos, fabrica, respondidos, Collections.<String, String>emptyMap(), agora);
    }

    static JSONObject lembretesDosItens(JSONArray itens, JSONArray tipos, JSONObject fabrica, Set<String> respondidos,
            Map<String, String> avisos, long agora) throws Exception {
        return lembretesDosItens(itens, tipos, fabrica, respondidos, avisos, null, Pagamentos.HORA_PADRAO, agora);
    }

    /** Com os pagamentos (ver Pagamentos): `respostas` sao as dos avisos antes e as dos pagamentos; o limite e um so. */
    static JSONObject lembretesDosItens(JSONArray itens, JSONArray tipos, JSONObject fabrica, Set<String> respondidos,
            Map<String, String> respostas, JSONArray pagamentos, String hora, long agora) throws Exception {
        List<JSONObject> futuros = new ArrayList<>(), vencidos = new ArrayList<>();
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null || !it.isNull("feitoEm") && it.optLong("feitoEm", 0) > 0 || !Sequencia.LISTAS_ATIVAS.contains(it.optString("lista"))) continue;
            JSONObject l = lembreteDoItem(it, tipos, fabrica);
            if (l == null) continue;
            if (l.optLong("quando") > agora) futuros.add(l);
            else if (Sequencia.podeComecar(l, agora, Collections.<String>emptySet(), respondidos)) vencidos.add(l);
        }
        futuros.addAll(Antecipados.lembretes(itens, tipos, fabrica, respostas, agora));
        futuros.addAll(Pagamentos.lembretes(pagamentos, tipos, fabrica, respostas, agora, hora));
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
        Map<String, JSONObject> pagina = new LinkedHashMap<>();
        for (int i = 0; daPagina != null && i < daPagina.length(); i++) {
            JSONObject l = daPagina.optJSONObject(i);
            if (l != null) pagina.put(l.optString("id"), l);
        }
        List<JSONObject> saida = new ArrayList<>();
        for (int i = 0; guardados != null && i < guardados.length(); i++) {
            JSONObject l = guardados.optJSONObject(i);
            if (l == null || pendentes.contains(Antecipados.tarefaDe(l))) continue;
            JSONObject nova = pagina.get(l.optString("id"));
            saida.add(nova != null && l.optString("quandoTexto").isEmpty() ? nova : l);
        }
        for (JSONObject l : pagina.values()) if (pendentes.contains(Antecipados.tarefaDe(l))) saida.add(l);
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

    /** A leitura dos pagamentos falhou: os alarmes deles que ja estavam armados continuam. */
    static JSONArray manterPagamentos(JSONArray novos, JSONArray armados) {
        List<JSONObject> saida = new ArrayList<>();
        for (int i = 0; novos != null && i < novos.length(); i++) saida.add(novos.optJSONObject(i));
        for (int i = 0; armados != null && i < armados.length(); i++) {
            JSONObject l = armados.optJSONObject(i);
            if (l != null && Pagamentos.ehPagamento(l)) saida.add(l);
        }
        return emOrdem(saida);
    }

    static JSONArray guardados(Context ctx) {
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
            if (l != null && !pendentes.contains(Antecipados.tarefaDe(l))) lista.add(l);
        }
        for (int i = 0; daPagina != null && i < daPagina.length(); i++) {
            JSONObject l = daPagina.optJSONObject(i);
            if (l != null && pendentes.contains(Antecipados.tarefaDe(l))) lista.add(l);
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

    /** Dos guardados, os que podem comecar atrasados: aviso antes e pagamento nunca tocam atrasados (aparecem no Hoje). */
    static JSONArray atrasadosQueTocam(JSONArray guardados) {
        JSONArray saida = new JSONArray();
        for (int i = 0; guardados != null && i < guardados.length(); i++) {
            JSONObject l = guardados.optJSONObject(i);
            if (l != null && !Antecipados.ehAviso(l) && !Pagamentos.ehPagamento(l)) saida.put(l);
        }
        return saida;
    }

    /** Celular religado ou app atualizado: rearma os futuros; os que passaram nesse meio tempo comecam ja (menos os avisos antes e os pagamentos). */
    static void reagendarDoGuardado(Context ctx) {
        JSONArray lista = guardados(ctx);
        reagendar(ctx, lista);
        Insistencia.comecarAtrasados(ctx, atrasadosQueTocam(lista), Respostas.chaves(Insistencia.respostasLocais(ctx)), Collections.<String>emptySet());
    }

    /** O timer leva a tarefa (e o passo): o "Tempo!" com o app fechado abre a pergunta "Terminou?" dela. */
    static void timer(Context ctx, long quando, String titulo, String item, String sub) {
        if (quando <= 0) { ctx.getSystemService(AlarmManager.class).cancel(alarme(ctx, ID_TIMER, null)); return; }
        Intent i = new Intent(ctx, AlarmeReceiver.class).setAction("br.carlos.planodevoo.ALARME." + ID_TIMER).putExtra("id", ID_TIMER)
            .putExtra("titulo", titulo == null || titulo.isEmpty() ? "Tempo do timer" : titulo)
            .putExtra("item", item == null ? "" : item).putExtra("sub", sub == null ? "" : sub);
        armar(ctx, PendingIntent.getBroadcast(ctx, codigo(ID_TIMER), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE), quando);
    }

    /** Para onde o toque no "Tempo!" leva: a tarefa do timer na folha Tempo!, ou o Hoje (timer sem tarefa). */
    static String linkDoTimer(String item, String sub) {
        return item == null || item.isEmpty() ? "planodevoo://hoje" : linkDeAcao(item, "fim-timer", null, sub);
    }

    // ---- fins de bloco -------------------------------------------------------------------
    static final String PREFIXO_BLOCO = "bloco:";
    private static final int MAIS_BLOCOS = 100;  // 7 dias de grade; o Android recusa alarmes demais

    /** O texto de um campo; ausente, null do JSON ou "null" (o optString devolve "null" para o null do JSON) = "". */
    static String texto(JSONObject o, String campo) {
        if (o == null || o.isNull(campo)) return "";
        String s = o.optString(campo, "");
        return "null".equals(s) ? "" : s;
    }

    /** feitoEm como na pagina (`i.feitoEm` verdadeiro): null, ausente e 0 = aberta. */
    static boolean concluida(JSONObject it) {
        Object v = it.opt("feitoEm");
        if (v == null || JSONObject.NULL.equals(v) || Boolean.FALSE.equals(v)) return false;
        if (v instanceof Number) return ((Number) v).doubleValue() != 0;
        String s = v.toString();
        return !s.isEmpty() && !"null".equals(s);
    }

    /** "H:MM" ou "HH:MM" -> minutos do dia (minDeHora, em src/grade.js); sem minutos = :00; -1 se nao entende. */
    static int minDeHora(String hhmm) {
        String[] p = (hhmm == null ? "" : hhmm).split(":", -1);
        try {
            int h = Integer.parseInt(p[0].trim()), m;
            try { m = p.length > 1 ? Integer.parseInt(p[1].trim()) : 0; } catch (NumberFormatException semMinutos) { m = 0; }
            return h * 60 + m;
        } catch (NumberFormatException semHora) {
            return -1;
        }
    }

    /**
     * O item pertence ao bloco [horaInicio, horaFim) do dia `dia`? A MESMA regra de noBloco (src/grade.js): mude nas
     * duas. Aberta, numa lista ativa que nao e Referencia; com `quando`, pela data e hora (so a data vale 09:00);
     * sem, pelo campo `bloco` ({dia, id}). Tudo em minutos, nunca em texto: "7:00" sem zero conta certo.
     */
    static boolean noBloco(JSONObject it, String dia, String id, String horaInicio, String horaFim) {
        if (it == null || concluida(it)) return false;
        String lista = texto(it, "lista");
        if (!Sequencia.LISTAS_ATIVAS.contains(lista) || "referencia".equals(lista)) return false;
        String q = texto(it, "quando");
        if (!q.isEmpty()) {
            if (!q.substring(0, Math.min(10, q.length())).equals(dia)) return false;
            int t = minDeHora(q.length() >= 16 ? q.substring(11, 16) : "09:00"), ini = minDeHora(horaInicio), fim = minDeHora(horaFim);
            return t >= 0 && ini >= 0 && fim >= 0 && ini <= t && t < fim;
        }
        JSONObject b = it.optJSONObject("bloco");
        String d = texto(b, "dia");
        return !d.isEmpty() && d.equals(dia) && !texto(b, "id").isEmpty() && texto(b, "id").equals(id);
    }

    /** Quantas tarefas abertas estao no bloco deste fim ({dia, id, horaInicio, horaFim}). */
    static int abertasNoBloco(JSONArray itens, JSONObject fim) {
        String dia = texto(fim, "dia"), id = texto(fim, "id"), ini = texto(fim, "horaInicio"), f = texto(fim, "horaFim");
        int n = 0;
        for (int i = 0; itens != null && i < itens.length(); i++) if (noBloco(itens.optJSONObject(i), dia, id, ini, f)) n++;
        return n;
    }

    /** As tarefas concluidas neste celular (Feito na notificacao) que talvez ainda nao estejam no banco. */
    static Set<String> feitosAqui(List<JSONObject> locais) {
        Set<String> ids = new HashSet<>();
        for (JSONObject r : locais) if (r != null && "feito".equals(r.optString("resposta"))) ids.add(r.optString("item"));
        return ids;
    }

    /** Sem internet: a foto que a pagina mandou (os ids do bloco), menos as concluidas aqui depois dela. */
    static int abertasPelaFoto(JSONArray ids, Set<String> feitosAqui) {
        Set<String> abertas = new HashSet<>();
        for (int i = 0; ids != null && i < ids.length(); i++) {
            String id = ids.optString(i, "");
            if (!id.isEmpty() && !feitosAqui.contains(id)) abertas.add(id);
        }
        return abertas.size();
    }

    static String textoDoFimDeBloco(String nome, int n) {
        return nome + " terminou: " + (n == 1 ? "1 tarefa aberta" : n + " tarefas abertas");
    }

    static String linkDoBloco(String dia, String id) { return "planodevoo://bloco?dia=" + cod(dia) + "&id=" + cod(id); }

    /** O id do alarme, e a etiqueta da notificacao, de um fim de bloco. */
    static String idDoFim(JSONObject fim) { return PREFIXO_BLOCO + texto(fim, "dia") + ":" + texto(fim, "id"); }

    private static PendingIntent alarmeDoBloco(Context ctx, String id, String fim) {
        Intent i = new Intent(ctx, AlarmeReceiver.class).setAction("br.carlos.planodevoo.ALARME." + id).putExtra("id", id);
        if (fim != null) i.putExtra("fim", fim);
        return PendingIntent.getBroadcast(ctx, codigo(id), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static JSONArray blocosGuardados(Context ctx) {
        try { return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("blocos", "[]")); }
        catch (Exception nadaGuardado) { return new JSONArray(); }
    }

    /**
     * Troca os alarmes de fim de bloco pelos da lista da pagina [{fim: ms, dia, id, nome, horaInicio, horaFim, ids}].
     * Cada alarme leva o fim inteiro: no disparo, quem conta e o FimDeBlocoWorker.
     */
    static synchronized void blocos(Context ctx, JSONArray fins) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        JSONArray antigos = blocosGuardados(ctx), guardar = new JSONArray();
        for (int i = 0; i < antigos.length(); i++) {
            JSONObject f = antigos.optJSONObject(i);
            if (f != null) am.cancel(alarmeDoBloco(ctx, idDoFim(f), null));
        }
        long agora = System.currentTimeMillis();
        for (int i = 0; fins != null && i < fins.length() && guardar.length() < MAIS_BLOCOS; i++) {
            JSONObject f = fins.optJSONObject(i);
            if (f == null || f.optLong("fim", 0) <= agora || texto(f, "dia").isEmpty() || texto(f, "id").isEmpty()) continue;
            armar(ctx, alarmeDoBloco(ctx, idDoFim(f), f.toString()), f.optLong("fim"));
            guardar.put(f);
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("blocos", guardar.toString()).commit();
    }

    /** Celular religado ou app atualizado: rearma os fins de bloco que ainda vem (os que passaram com ele desligado nao avisam). */
    static void reagendarBlocosDoGuardado(Context ctx) { blocos(ctx, blocosGuardados(ctx)); }

    static void criarCanal(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;  // antes do Android 8 nao existem canais
        NotificationChannel ch = new NotificationChannel(CANAL, "Lembretes e timer", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos do Plano de Voo na hora marcada");
        ch.enableVibration(true);
        ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    /** Quantos itens sao "para hoje" e ainda estao abertos (para o widget), no dia de hoje do celular. */
    static int paraHoje(JSONArray itens) {
        return paraHoje(itens, new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime()));
    }

    /** As listas em que o filho aberto e passo (contaComoPasso, em src/passos.js): o que foi para Anotacoes (Referencia),
     *  para um plano ou para o lixo vale sozinho, e nao esconde a mae nem e o passo da vez dela. */
    private static final List<String> LISTAS_DE_PASSO = Arrays.asList("entrada", "proximas", "aguardando", "umdia");

    /**
     * A MESMA regra de deHoje (src/dados.js) com os passos (src/passos.js), em duas passadas. A primeira junta, por `pai`, os
     * passos abertos das listas de tarefa (LISTAS_DE_PASSO; pela ordem e, no empate, pelo mais antigo): a mae com passo
     * aberto nao conta, e o passo da vez (o primeiro aberto) herda o "de hoje" da mae aberta que nao esta no lixo. A segunda
     * conta as abertas que nao sao Referencia com o mesmo predicado: de hoje por si (deHojePorSi) ou pelo passo da vez.
     * Mude nas duas linguagens.
     */
    static int paraHoje(JSONArray itens, String hoje) {
        Map<String, JSONObject> porId = new HashMap<>();
        Map<String, List<JSONObject>> abertosDa = new HashMap<>();
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null) continue;
            String id = texto(it, "id"), pai = texto(it, "pai");
            if (!id.isEmpty()) porId.put(id, it);
            if (pai.isEmpty() || feita(it) || !LISTAS_DE_PASSO.contains(texto(it, "lista"))) continue;
            List<JSONObject> l = abertosDa.get(pai);
            if (l == null) abertosDa.put(pai, l = new ArrayList<>());
            l.add(it);
        }
        for (List<JSONObject> l : abertosDa.values())
            Collections.sort(l, (a, b) -> {
                int c = Double.compare(ordemDoPasso(a), ordemDoPasso(b));
                return c != 0 ? c : Long.compare(a.optLong("criado", 0), b.optLong("criado", 0));
            });
        int n = 0;
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.optJSONObject(i);
            if (it == null || feita(it) || "referencia".equals(it.optString("lista"))) continue;
            if (abertosDa.containsKey(texto(it, "id"))) continue;  // a mae com passo aberto: os passos aparecem no lugar dela
            if (deHojePorSi(it, hoje) || herdaDaMae(it, porId, abertosDa, hoje)) n++;
        }
        return n;
    }

    /** O passo da vez de uma mae aberta (fora do lixo) que e de hoje por si (maeDe e passoDaVez, em src/passos.js). */
    private static boolean herdaDaMae(JSONObject it, Map<String, JSONObject> porId, Map<String, List<JSONObject>> abertosDa, String hoje) {
        String pai = texto(it, "pai");
        JSONObject mae = pai.isEmpty() ? null : porId.get(pai);
        if (mae == null || "lixo".equals(texto(mae, "lista")) || feita(mae) || !deHojePorSi(mae, hoje)) return false;
        List<JSONObject> l = abertosDa.get(pai);
        return l != null && !l.isEmpty() && l.get(0) == it;
    }

    /** Concluida, como o widget sempre contou: feitoEm > 0. */
    private static boolean feita(JSONObject it) {
        return !it.isNull("feitoEm") && it.optLong("feitoEm", 0) > 0;
    }

    /** A posicao do passo; sem ordem que seja numero, vai para o fim (ordemDoPasso, em src/passos.js). */
    private static double ordemDoPasso(JSONObject it) {
        Object o = it.opt("ordem");
        if (o instanceof Number) {
            double d = ((Number) o).doubleValue();
            if (!Double.isNaN(d) && !Double.isInfinite(d)) return d;
        }
        return Double.POSITIVE_INFINITY;
    }

    /**
     * De hoje por si (deHojePorSi, em src/dados.js): a estrela ou o dia marcado (marcadaParaHojeEm), o prazo que chegou
     * (prazoPuxaParaHoje, em src/fila.js) ou o lembrete de hoje ou de antes.
     */
    static boolean deHojePorSi(JSONObject it, String hoje) {
        String h = it.isNull("hoje") ? "" : it.optString("hoje", "");
        String d = it.isNull("dia") ? "" : it.optString("dia", "");  // dia marcado, sem hora (nao toca)
        String q = it.isNull("quando") ? "" : it.optString("quando", "");
        // prazo vencido ou de hoje puxa para hoje (nao toca), menos no Um dia (la ele fica guardado) e menos na tarefa planejada
        // para depois, que espera na aba Vencidos (prazoPuxaParaHoje, em src/fila.js; 15/12/2026)
        String pz = it.isNull("prazo") || "umdia".equals(it.optString("lista")) ? "" : it.optString("prazo", "");
        // a estrela de hoje manda; estrela velha ou dia que chegou so valem se nada a planejou para depois (marcadaParaHoje, em src/dados.js)
        String qd = q.length() >= 10 ? q.substring(0, 10) : "";
        boolean depois = (!qd.isEmpty() && qd.compareTo(hoje) > 0) || (!d.isEmpty() && d.compareTo(hoje) > 0) || (!h.isEmpty() && h.compareTo(hoje) > 0);
        boolean marcada = h.equals(hoje) || (((!h.isEmpty() && h.compareTo(hoje) < 0) || (!d.isEmpty() && d.compareTo(hoje) <= 0)) && !depois);
        return marcada || (!qd.isEmpty() && qd.compareTo(hoje) <= 0) || (pz.length() >= 10 && pz.substring(0, 10).compareTo(hoje) <= 0 && !depois);
    }
}
