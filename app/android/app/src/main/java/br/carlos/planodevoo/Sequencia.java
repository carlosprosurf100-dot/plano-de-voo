package br.carlos.planodevoo;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/**
 * As contas dos avisos insistentes, sem nada do Android (para ter teste automatico): qual e o proximo
 * aviso, quando ele sai, se pode tocar e se a sequencia segue, para ou troca.
 *
 * Estado de uma sequencia (guardado pelo Insistencia):
 *   { item, quando, quandoMs, titulo, alarme, plano, passo, rodada, proximo }
 * `passo` e o PROXIMO aviso e `proximo`, a hora dele. `alarme` e Tipos.assinatura(aviso da tarefa).
 */
final class Sequencia {
    static final long JANELA_MS = 12L * 3600 * 1000;  // nada toca mais de 12 h depois da hora marcada
    static final long ATRASO_ACEITO_MS = 60000;       // acima disso (celular desligado), conta a partir de agora
    /** As listas de tarefas ativas (ATIVAS, em src/dados.js). */
    static final List<String> LISTAS_ATIVAS = Arrays.asList("entrada", "proximas", "aguardando", "umdia", "referencia");

    // modo de toque e Nao Perturbe do celular (quem traduz os do Android e o Tocador)
    static final int SILENCIOSO = 0, VIBRAR = 1, NORMAL = 2;
    static final int TUDO = 0, PRIORIDADE = 1, ALARMES = 2, NADA = 3;

    enum Decisao { SEGUE, PARA, TROCA }

    static final class Som {
        final boolean vibra, bipa, alarme;
        Som(boolean vibra, boolean bipa, boolean alarme) { this.vibra = vibra; this.bipa = bipa; this.alarme = alarme; }
    }

    private Sequencia() {}

    /** A chave do lembrete: a tarefa e o dia e hora, como estao escritos nela. */
    static String chave(String item, String quando) { return item + "@" + quando; }

    static String chave(JSONObject estado) { return chave(estado.optString("item"), estado.optString("quando")); }

    static String chaveDoLembrete(JSONObject lembrete) { return chave(lembrete.optString("id"), lembrete.optString("quandoTexto")); }

    private static JSONArray passos(JSONObject plano) throws JSONException { return plano.getJSONArray("passos"); }

    /** Comeca pelo 1o aviso: na hora marcada ou, se ela ja passou, agora. */
    static JSONObject nova(JSONObject lembrete, long agora) throws JSONException {
        long hora = lembrete.getLong("quando");
        JSONObject estado = new JSONObject().put("item", lembrete.getString("id")).put("quando", lembrete.getString("quandoTexto"))
            .put("quandoMs", hora).put("titulo", lembrete.optString("titulo", "Lembrete")).put("alarme", lembrete.optString("alarme", "um"))
            .put("plano", lembrete.getJSONObject("plano")).put("passo", 0).put("rodada", 0).put("proximo", Math.max(agora, hora));
        // aviso antes: `item` e o id do aviso; a tarefa, os dias e a ancora dizem se ele ainda vale
        // pagamento: o mesmo, com o pagamento e o vencimento
        for (String campo : new String[]{"tarefa", "dias", "ancora", "pagamento", "vencimento"}) if (lembrete.has(campo)) estado.put(campo, lembrete.get(campo));
        return estado;
    }

    /**
     * O estado depois do aviso que sai agora; null = era o ultimo, ou o seguinte passaria das 12 horas.
     * Depois de horas desligado, a espera conta de agora: sai um aviso so, e nao todos os atrasados.
     */
    static JSONObject avancar(JSONObject estado, long agora) throws JSONException {
        JSONObject e = new JSONObject(estado.toString());
        JSONObject plano = e.getJSONObject("plano"), repetir = plano.getJSONObject("repetir");
        long previsto = e.getLong("proximo"), base = agora - previsto > ATRASO_ACEITO_MS ? agora : previsto;
        int passo = e.getInt("passo") + 1, rodada = e.getInt("rodada"), espera;
        if (passo < passos(plano).length()) {
            espera = passos(plano).getJSONObject(passo).getInt("espera");
        } else if (rodada < repetir.getInt("vezes")) {
            passo = 0;
            rodada++;
            espera = repetir.getInt("espera");
        } else {
            return null;
        }
        long proximo = base + espera * 60000L;
        if (proximo - e.getLong("quandoMs") > JANELA_MS) return null;
        return e.put("passo", passo).put("rodada", rodada).put("proximo", proximo);
    }

    static boolean podeTocar(JSONObject estado, long agora) { return agora - estado.optLong("quandoMs") <= JANELA_MS; }

    /** Tem sequencia, a hora chegou ha ate 12 h e foi escolhida antes de passar, nunca comecou aqui e esta sem resposta. */
    static boolean podeComecar(JSONObject lembrete, long agora, Set<String> iniciados, Set<String> respondidos) {
        long hora = lembrete.optLong("quando", -1);
        String chave = chaveDoLembrete(lembrete);
        return hora > 0 && lembrete.optJSONObject("plano") != null && agora >= hora && agora - hora <= JANELA_MS
            && lembrete.optLong("escolhido", 0) <= hora && !iniciados.contains(chave) && !respondidos.contains(chave);
    }

    /**
     * O que fazer com uma sequencia que esta tocando (igual a provaDeFim, da pagina).
     * FALTA DE INFORMACAO NUNCA CALA: a tarefa so vale como prova se `fresco` (acabou de vir do banco,
     * ja com as respostas deste celular por cima, e sem mudanca da pagina esperando para subir).
     * No aviso antes, `item` e a TAREFA dele (Antecipados.tarefaDe), e ele nunca troca. No de pagamento, `item`
     * sao os dados do PAGAMENTO, e ele tambem nunca troca.
     */
    static Decisao decidir(JSONObject estado, JSONObject item, boolean fresco, boolean respondido) {
        return decidir(estado, item, fresco, respondido, new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()));
    }

    static Decisao decidir(JSONObject estado, JSONObject item, boolean fresco, boolean respondido, String hoje) {
        if (respondido) return Decisao.PARA;
        if (!fresco) return Decisao.SEGUE;
        if (Pagamentos.ehPagamento(estado)) return Pagamentos.vigente(item, estado.optString("vencimento")) ? Decisao.SEGUE : Decisao.PARA;
        if (Antecipados.ehAviso(estado)) {
            return Antecipados.vigente(item, estado.optInt("dias"), estado.optString("ancora"), hoje) ? Decisao.SEGUE : Decisao.PARA;
        }
        if (item == null || !item.isNull("feitoEm") || item.isNull("quando")
            || !item.optString("quando").equals(estado.optString("quando")) || !LISTAS_ATIVAS.contains(item.optString("lista"))) {
            return Decisao.PARA;
        }
        return Tipos.assinatura(item.opt("alarme")).equals(estado.optString("alarme")) ? Decisao.SEGUE : Decisao.TROCA;
    }

    /** `furar` toca como despertador (so o Silencio total cala); os outros obedecem ao celular. Em ligacao, so vibra. */
    static Som comoTocar(JSONObject passo, int toque, int filtro, boolean emLigacao) {
        String jeito = passo.optString("jeito");
        if ("furar".equals(jeito)) return filtro == NADA ? new Som(false, false, false) : new Som(true, !emLigacao, true);
        if (filtro != TUDO || toque == SILENCIOSO) return new Som(false, false, false);
        return new Som(true, toque == NORMAL && "bipar".equals(jeito) && !emLigacao, false);
    }

    /** Os avisos que respeitam o silencioso crescem de 0,25 a 1, pela posicao entre eles. */
    static float forca(JSONObject plano, int passo) throws JSONException {
        JSONArray lista = passos(plano);
        if ("furar".equals(lista.getJSONObject(passo).optString("jeito"))) return 1f;
        int suaves = 0, posicao = 0;
        for (int i = 0; i < lista.length(); i++) {
            if ("furar".equals(lista.getJSONObject(i).optString("jeito"))) continue;
            suaves++;
            if (i <= passo) posicao++;
        }
        return Math.max(0.25f, posicao / (float) suaves);
    }

    private static int peso(JSONObject passo) {
        String jeito = passo.optString("jeito");
        return ("furar".equals(jeito) ? 2000 : "bipar".equals(jeito) ? 1000 : 0) + passo.optInt("bipes", 0);
    }

    /** Dois ou mais avisos juntos: qual deles faz som. No empate, o primeiro; lista vazia, -1. */
    static int maisForte(List<JSONObject> lista) {
        int melhor = -1;
        for (int i = 0; i < lista.size(); i++) if (melhor < 0 || peso(lista.get(i)) > peso(lista.get(melhor))) melhor = i;
        return melhor;
    }

    /** O volume de alarme a devolver; -1 se nao subimos nada ou se ele mexeu depois (vale o que ele escolheu). */
    static int volumeADevolver(int atual, int posto, int antes) {
        return posto < 0 || antes < 0 || atual != posto ? -1 : antes;
    }

    /**
     * Segundo toque de um toque duplo: logo depois de uma resposta, outro botao (ou outra notificacao)
     * aparece no mesmo lugar, e o toque valeria para ele.
     */
    static boolean toqueRepetido(long agora, long ultimo) { return agora >= ultimo && agora - ultimo < 600; }

    /** As mesmas contas da pagina (adiarPara, em src/avisos.js): "10", "60" ou "amanha". */
    static String adiarPara(String quando, String opcao, long agora, TimeZone fuso) {
        Calendar c = Calendar.getInstance(fuso, Locale.US);
        if ("amanha".equals(opcao)) {
            c.setTimeInMillis(agora);
            c.add(Calendar.DAY_OF_MONTH, 1);
            SimpleDateFormat dia = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            dia.setTimeZone(fuso);
            return dia.format(c.getTime()) + "T" + (quando != null && quando.length() >= 16 ? quando.substring(11, 16) : "09:00");
        }
        long minuto = 60000L, t = agora + Integer.parseInt(opcao) * minuto;
        c.setTimeInMillis((t + minuto - 1) / minuto * minuto);  // minuto cheio, para cima
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
        f.setTimeZone(fuso);
        return f.format(c.getTime());
    }
}
