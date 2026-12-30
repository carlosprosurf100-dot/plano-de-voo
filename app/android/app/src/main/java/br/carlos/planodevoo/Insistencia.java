package br.carlos.planodevoo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * As sequencias em andamento. Cada aviso deixa o proximo marcado, como num despertador (setAlarmClock
 * nao sofre o limite de ~9 min do modo de economia), entao nada depende do app aberto. O estado e
 * gravado na hora (commit) ANTES de consultar o banco e de tocar: se o app morrer no meio, a
 * sequencia continua. As contas e decisoes moram em Sequencia (com testes); aqui so se grava e arma.
 *
 * Fora de um alarme, o Android nao deixa o app fechado comecar o servico do som. Por isso, comecar
 * atrasado, trocar e religar o celular tambem passam por um alarme, alguns segundos adiante.
 */
final class Insistencia {
    static final String ACAO = "br.carlos.planodevoo.AVISO";
    private static final String PREFS = "pv_insistencia";
    private static final int MAIS_CHAVES = 500;
    private static final long DAQUI_A_POUCO = 2000, AO_LIGAR = 5000;
    private static JSONObject fabrica = null;

    private Insistencia() {}

    // ---- guardado -----------------------------------------------------------------------
    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static JSONObject estados(Context ctx) {
        try { return new JSONObject(prefs(ctx).getString("estados", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    private static void gravarEstados(Context ctx, JSONObject estados) { prefs(ctx).edit().putString("estados", estados.toString()).commit(); }

    private static Set<String> chaves(Context ctx, String qual) {
        Set<String> s = new LinkedHashSet<>();
        try {
            JSONArray a = new JSONArray(prefs(ctx).getString(qual, "[]"));
            for (int i = 0; i < a.length(); i++) s.add(a.optString(i));
        } catch (JSONException ignorado) { /* lista estragada: comeca vazia */ }
        return s;
    }

    private static void somarChave(Context ctx, String qual, String chave) {
        Set<String> s = chaves(ctx, qual);
        s.remove(chave);
        s.add(chave);
        Iterator<String> i = s.iterator();
        for (int sobra = s.size() - MAIS_CHAVES; sobra > 0; sobra--) {
            i.next();
            i.remove();
        }
        prefs(ctx).edit().putString(qual, new JSONArray(s).toString()).commit();
    }

    static synchronized boolean encerrada(Context ctx, String chave) { return chaves(ctx, "encerradas").contains(chave); }

    static File pastaDasRespostas(Context ctx) { return new File(ctx.getFilesDir(), "respostas"); }

    /** As respostas deste celular e desta conta: as que esperam para subir e as das ultimas 24 h. */
    static List<JSONObject> respostasLocais(Context ctx) {
        return Respostas.daConta(Respostas.recentes(pastaDasRespostas(ctx), System.currentTimeMillis()), Nuvem.usuario(ctx));
    }

    /** Os tipos de fabrica (o mesmo arquivo da pagina, dentro do app). */
    static synchronized JSONObject fabrica(Context ctx) {
        if (fabrica != null) return fabrica;
        try (InputStream in = ctx.getAssets().open("public/tipos-padrao.json"); ByteArrayOutputStream b = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            fabrica = new JSONObject(b.toString("UTF-8"));
            return fabrica;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    // ---- alarmes ------------------------------------------------------------------------
    private static PendingIntent alarme(Context ctx, String chave) {
        Intent i = new Intent(ctx, AlarmeReceiver.class).setAction(ACAO).setData(Uri.fromParts("planodevoo-aviso", chave, null)).putExtra("chave", chave);
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void armar(Context ctx, JSONObject estado, long quando) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        PendingIntent pi = alarme(ctx, Sequencia.chave(estado));
        try {
            if (Agenda.podeExato(ctx)) {
                PendingIntent ver = Pagamentos.ehPagamento(estado) ? Avisos.abrirPagamento(ctx, Antecipados.tarefaDe(estado))
                    : Avisos.abrirTarefa(ctx, Antecipados.tarefaDe(estado));
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(quando, ver), pi);
                return;
            }
        } catch (SecurityException semPermissao) { /* tirou a permissao agora mesmo: usa o comum */ }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, pi);
    }

    private static void desarmar(Context ctx, String chave) { ctx.getSystemService(AlarmManager.class).cancel(alarme(ctx, chave)); }

    // ---- comecar, avancar e terminar ------------------------------------------------------
    /**
     * Comeca a sequencia, se puder. armarEm = null: quem chamou (um alarme) vai tocar agora com
     * proximo(). Senao, arma o 1o aviso para essa hora.
     */
    private static synchronized boolean comecar(Context ctx, JSONObject lembrete, Long armarEm) {
        long agora = System.currentTimeMillis();
        Set<String> respondidos = Respostas.chaves(respostasLocais(ctx));
        respondidos.addAll(chaves(ctx, "encerradas"));
        if (!Sequencia.podeComecar(lembrete, agora, chaves(ctx, "iniciadas"), respondidos)) return false;
        try { guardarNova(ctx, lembrete, agora, armarEm); } catch (JSONException e) { return false; }
        somarChave(ctx, "iniciadas", Sequencia.chaveDoLembrete(lembrete));
        return true;
    }

    private static void guardarNova(Context ctx, JSONObject lembrete, long agora, Long armarEm) throws JSONException {
        JSONObject e = Sequencia.nova(lembrete, agora), todos = estados(ctx);
        gravarEstados(ctx, todos.put(Sequencia.chave(e), e));
        // mesmo quando vai tocar ja, deixa um alarme de reserva: se o app morrer antes, ele retoma
        armar(ctx, e, armarEm != null ? armarEm : agora + 60000);
    }

    /** A hora do lembrete chegou (chamar so de dentro de um alarme). */
    static void comecar(Context ctx, JSONObject lembrete, BroadcastReceiver receptor) {
        if (comecar(ctx, lembrete, (Long) null)) AvisoService.tocar(ctx, proximo(ctx, Sequencia.chaveDoLembrete(lembrete)), receptor);
    }

    /** Lembretes cuja hora ja passou sem este celular saber: o 1o aviso sai em alguns segundos. */
    static void comecarAtrasados(Context ctx, JSONArray vencidos, Set<String> respondidos, Set<String> menosEstes) {
        for (int i = 0; vencidos != null && i < vencidos.length(); i++) {
            JSONObject l = vencidos.optJSONObject(i);
            if (l == null || respondidos.contains(Sequencia.chaveDoLembrete(l)) || menosEstes.contains(Antecipados.tarefaDe(l))) continue;
            comecar(ctx, l, Long.valueOf(System.currentTimeMillis() + DAQUI_A_POUCO));
        }
    }

    /**
     * O aviso que sai agora (o estado dele), ja com o seguinte gravado e armado. null = nada a tocar:
     * a sequencia acabou, passou das 12 h, ou o alarme veio cedo demais (repetido).
     */
    static synchronized JSONObject proximo(Context ctx, String chave) {
        JSONObject todos = estados(ctx), e = todos.optJSONObject(chave);
        long agora = System.currentTimeMillis();
        if (e == null) return null;
        if (agora < e.optLong("proximo") - 1000) {
            armar(ctx, e, e.optLong("proximo"));
            return null;
        }
        JSONObject depois = null;
        boolean pode = Sequencia.podeTocar(e, agora);
        try { if (pode) depois = Sequencia.avancar(e, agora); } catch (JSONException estragado) { pode = false; }
        try {
            if (depois != null) todos.put(chave, depois); else todos.remove(chave);
        } catch (JSONException impossivel) { todos.remove(chave); }
        gravarEstados(ctx, todos);
        if (depois != null) armar(ctx, depois, depois.optLong("proximo")); else desarmar(ctx, chave);
        return pode ? e : null;
    }

    private static synchronized void esquecer(Context ctx, String chave) {
        JSONObject todos = estados(ctx);
        if (todos.remove(chave) != null) gravarEstados(ctx, todos);
        desarmar(ctx, chave);
    }

    /** Termina de vez (respondido, concluido, apagado...): cala, desmarca o alarme e tira a notificacao. */
    static void parar(Context ctx, String chave) {
        synchronized (Insistencia.class) {
            somarChave(ctx, "encerradas", chave);
            esquecer(ctx, chave);
        }
        Tocador.parar(ctx, chave);
        Avisos.tirar(ctx, chave);
    }

    /** Mudou o aviso da tarefa: para esta sequencia e comeca a nova do 1o aviso. Sem plano ("um"), so para. */
    static void trocar(Context ctx, String chave, JSONObject lembrete) {
        if (lembrete == null || lembrete.optJSONObject("plano") == null || !Sequencia.chaveDoLembrete(lembrete).equals(chave)) {
            parar(ctx, chave);
            return;
        }
        synchronized (Insistencia.class) {
            if (encerrada(ctx, chave)) return;
            esquecer(ctx, chave);
            long agora = System.currentTimeMillis();
            try {
                if (agora - lembrete.optLong("quando") <= Sequencia.JANELA_MS) guardarNova(ctx, lembrete, agora, agora + DAQUI_A_POUCO);
            } catch (JSONException ignorado) { /* lembrete incompleto: fica parada */ }
        }
        Tocador.parar(ctx, chave);
    }

    static synchronized void rearmar(Context ctx) {
        JSONObject todos = estados(ctx);
        long agora = System.currentTimeMillis();
        List<String> vencidas = new ArrayList<>();
        for (Iterator<String> i = todos.keys(); i.hasNext(); ) {
            String chave = i.next();
            JSONObject e = todos.optJSONObject(chave);
            if (e == null || !Sequencia.podeTocar(e, agora)) vencidas.add(chave);
            else armar(ctx, e, Math.max(e.optLong("proximo"), agora + AO_LIGAR));
        }
        for (String chave : vencidas) esquecer(ctx, chave);
    }

    /** Saiu da conta: nada mais toca. */
    static void cancelarTudo(Context ctx) {
        synchronized (Insistencia.class) {
            for (Iterator<String> i = estados(ctx).keys(); i.hasNext(); ) desarmar(ctx, i.next());
            prefs(ctx).edit().clear().commit();
        }
        Tocador.parar(ctx, null);
        Avisos.tirarTodas(ctx);
    }

    /** [{ item, quando, alarme }] das sequencias em andamento, para a pagina conferir; no aviso antes, tambem
     *  { tarefa, dias, ancora } e, no de pagamento, { pagamento, vencimento } (ver provaDeFim, em src/avisos.js). */
    static synchronized JSONArray tocando(Context ctx) {
        JSONArray saida = new JSONArray();
        JSONObject todos = estados(ctx);
        for (Iterator<String> i = todos.keys(); i.hasNext(); ) {
            JSONObject e = todos.optJSONObject(i.next());
            try {
                if (e != null) saida.put(resumoTocando(e));
            } catch (JSONException ignorado) { /* pula */ }
        }
        return saida;
    }

    static JSONObject resumoTocando(JSONObject e) throws JSONException {
        return levarAviso(e, new JSONObject().put("item", e.optString("item")).put("quando", e.optString("quando")).put("alarme", e.optString("alarme")));
    }

    /** Copia o que faz de um estado um aviso antes ou um pagamento (nada, num lembrete comum). Sem o `pagamento`, a
     *  pagina acharia que e uma tarefa que sumiu e calaria o alarme. */
    private static JSONObject levarAviso(JSONObject de, JSONObject para) throws JSONException {
        for (String campo : new String[]{"tarefa", "dias", "ancora", "pagamento", "vencimento"}) if (de.has(campo)) para.put(campo, de.get(campo));
        return para;
    }

    // ---- conferir com o banco ---------------------------------------------------------------
    /** O que a conferencia de fundo faz com uma sequencia. Pura, para testar. */
    static Sequencia.Decisao decisaoDoFundo(JSONObject e, Map<String, JSONObject> itens, boolean listaInteira, boolean pagamentosInteiros,
            Set<String> respondidos, Set<String> mudadosNaPagina) {
        String tarefa = Antecipados.tarefaDe(e);
        JSONObject item = itens.get(tarefa);
        // a ausencia so prova se a lista daquele tipo veio inteira
        boolean prova = !mudadosNaPagina.contains(tarefa) && (item != null || (Pagamentos.ehPagamento(e) ? pagamentosInteiros : listaInteira));
        return Sequencia.decidir(e, item, prova, respondidos.contains(Sequencia.chave(e)));
    }

    /** Conferencia de fundo. `itens` = id -> tarefa (ou pagamento em aberto) recem-lida do banco, ja com as respostas deste celular. */
    static void conciliar(Context ctx, Map<String, JSONObject> itens, boolean listaInteira, boolean pagamentosInteiros,
            Set<String> respondidos, JSONArray tipos, Set<String> mudadosNaPagina) {
        JSONObject todos;
        synchronized (Insistencia.class) { todos = estados(ctx); }
        for (Iterator<String> i = todos.keys(); i.hasNext(); ) {
            String chave = i.next();
            JSONObject e = todos.optJSONObject(chave);
            if (e == null) continue;
            agir(ctx, e, decisaoDoFundo(e, itens, listaInteira, pagamentosInteiros, respondidos, mudadosNaPagina),
                itens.get(Antecipados.tarefaDe(e)), tipos);
        }
    }

    private static void agir(Context ctx, JSONObject estado, Sequencia.Decisao decisao, JSONObject item, JSONArray tipos) {
        String chave = Sequencia.chave(estado);
        if (decisao == Sequencia.Decisao.PARA) parar(ctx, chave);
        else if (decisao == Sequencia.Decisao.TROCA) trocar(ctx, chave, Agenda.lembreteDoItem(item, tipos, fabrica(ctx)));
    }

    static JSONObject lembreteDoEstado(JSONObject e) throws JSONException {
        return levarAviso(e, new JSONObject().put("id", e.getString("item")).put("titulo", e.optString("titulo")).put("quando", e.getLong("quandoMs"))
            .put("quandoTexto", e.getString("quando")).put("alarme", e.optString("alarme")).put("plano", e.getJSONObject("plano")).put("escolhido", 0));
    }

    private static String detalhe(JSONObject e) {
        String q = e.optString("quando"), hora = q.length() >= 16 ? q.substring(11, 16) : "09:00";
        return (e.optInt("passo") + 1) + "º aviso · marcado para " + hora;
    }

    /**
     * Um ou mais avisos que saem agora (linha de fundo): confere todos no banco, no maximo
     * `limiteConsultaMs` no total; sem resposta do banco, toca. Mostra todos e toca so o mais forte.
     */
    static void processar(Context ctx, List<JSONObject> lote, long limiteConsultaMs, long limiteSomMs) {
        Tocador.devolverSePreciso(ctx);
        Map<String, Nuvem.Situacao> situacoes = Nuvem.situacoes(ctx, lote, limiteConsultaMs);
        List<JSONObject> respostas = respostasLocais(ctx);  // lidas DEPOIS do banco: nenhuma escapa no meio
        Set<String> respondidos = Respostas.chaves(respostas), mudadosNaPagina = Agenda.mudadosNaPagina(ctx), jaVistos = new HashSet<>();
        List<JSONObject> tocam = new ArrayList<>(), passos = new ArrayList<>();
        boolean mudouFora = false;
        for (JSONObject e : lote) {
            String chave = Sequencia.chave(e);
            if (!jaVistos.add(chave) || encerrada(ctx, chave)) continue;
            try {
                Nuvem.Situacao s = situacoes.get(chave);
                boolean veio = s != null;
                JSONObject item = veio && s.item != null ? Respostas.aplicar(s.item, respostas) : null;
                Sequencia.Decisao d = Sequencia.decidir(e, item, veio && !mudadosNaPagina.contains(Antecipados.tarefaDe(e)),
                    respondidos.contains(chave) || (veio && s.respondido));
                if (d != Sequencia.Decisao.SEGUE) {
                    agir(ctx, e, d, item, veio ? s.tipos : null);
                    mudouFora |= d == Sequencia.Decisao.PARA && veio;
                    continue;
                }
                Avisos.mostrar(ctx, lembreteDoEstado(e), detalhe(e), false);
                if (encerrada(ctx, chave)) {  // respondeu enquanto a notificacao era montada
                    Avisos.tirar(ctx, chave);
                    continue;
                }
                tocam.add(e);
                passos.add(e.getJSONObject("plano").getJSONArray("passos").getJSONObject(e.getInt("passo")));
            } catch (JSONException estragado) { /* pula este e segue com os outros */ }
        }
        // terminou por causa de outro aparelho: se foi um Adiar, a hora nova precisa ser armada aqui ja,
        // e nao so na proxima conferencia (ate 15 min depois)
        if (mudouFora) ConferirWorker.agora(ctx);
        int k = Sequencia.maisForte(passos);
        if (k < 0 || !Avisos.aparecem(ctx, Avisos.CANAL)) return;
        JSONObject e = tocam.get(k);
        String chave = Sequencia.chave(e);
        Tocador.pararTeste(ctx);
        Tocador.tocar(ctx, chave, e.optJSONObject("plano"), e.optInt("passo"), limiteSomMs, () -> !encerrada(ctx, chave));
    }
}
