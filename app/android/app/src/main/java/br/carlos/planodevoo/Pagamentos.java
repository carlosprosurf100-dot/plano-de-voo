package br.carlos.planodevoo;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * O alarme dos pagamentos, sem nada do Android: as mesmas regras de src/pagamentos.js, para o celular rearmar
 * com a pagina fechada. O id ("pag:pagamento:vencimento") e o momento sao chaves das respostas: tem de sair
 * IGUAIS aos da pagina, letra por letra. Mudou a regra la, muda aqui. Atrasado nunca toca sozinho.
 */
final class Pagamentos {
    static final String HORA_PADRAO = "09:00";
    private static final Pattern HORA = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final Pattern ID = Pattern.compile("pag:(.+):(\\d{4}-\\d{2}-\\d{2})");
    private static final String COMECO = "^(Vence hoje|Venceu \\d{2}/\\d{2}): ";

    private Pagamentos() {}

    static String idDoAviso(String pid, String venc) { return "pag:" + pid + ":" + venc; }

    /** {pagamento, vencimento}, ou null se nao e id de pagamento. */
    static String[] lerId(String id) {
        Matcher m = ID.matcher(String.valueOf(id));
        return m.matches() ? new String[]{m.group(1), m.group(2)} : null;
    }

    static String hora(String h) { return h != null && HORA.matcher(h).matches() ? h : HORA_PADRAO; }

    /** Centavos -> "R$ 1.234,56". */
    static String reais(long centavos) {
        long n = Math.abs(centavos);
        String inteiros = String.valueOf(n / 100).replaceAll("\\B(?=(\\d{3})+$)", ".");
        return (centavos < 0 ? "-" : "") + "R$ " + inteiros + "," + (n % 100 < 10 ? "0" : "") + n % 100;
    }

    /** Depois do dia do vencimento o titulo diz que venceu; no maximo 120 letras. */
    private static String comecado(String vencimento, String momento, String resto) {
        boolean depois = momento.substring(0, Math.min(10, momento.length())).compareTo(vencimento) > 0 && vencimento.length() >= 10;
        String t = (depois ? "Venceu " + vencimento.substring(8, 10) + "/" + vencimento.substring(5, 7) : "Vence hoje") + ": " + resto;
        return t.substring(0, Math.min(120, t.length()));
    }

    static String titulo(JSONObject p, String momento) {
        String valor = p.isNull("valor") ? "" : " · " + reais(p.optLong("valor"));
        return comecado(Agenda.texto(p, "vencimento"), momento, Agenda.texto(p, "para") + valor);
    }

    /** O titulo de um alarme ja montado, levado para outro momento: so o comeco muda. */
    static String tituloAdiado(JSONObject lembrete, String ate) {
        return comecado(Agenda.texto(lembrete, "vencimento"), ate, Agenda.texto(lembrete, "titulo").replaceFirst(COMECO, ""));
    }

    private static boolean aberto(JSONObject p) {
        return p != null && Agenda.texto(p, "pagoEm").isEmpty() && (p.isNull("lixoEm") || p.optLong("lixoEm", 0) == 0);
    }

    /** O alarme armado ou na tela ainda vale: aberto e no mesmo vencimento. */
    static boolean vigente(JSONObject p, String venc) { return aberto(p) && Agenda.texto(p, "vencimento").equals(venc); }

    /** E um lembrete, um estado de sequencia ou um "tocando" de pagamento? */
    static boolean ehPagamento(JSONObject o) { return !Agenda.texto(o, "pagamento").isEmpty(); }

    /** O que o aparelho deve armar: os abertos cujo momento (na hora escolhida, ou adiado) ainda vai chegar. */
    static List<JSONObject> lembretes(JSONArray pagamentos, JSONArray tipos, JSONObject fabrica, Map<String, String> respostas,
            long agora, String hora) {
        List<JSONObject> saida = new ArrayList<>();
        for (int i = 0; pagamentos != null && i < pagamentos.length(); i++) {
            JSONObject p = pagamentos.optJSONObject(i);
            if (!aberto(p)) continue;
            String pid = Agenda.texto(p, "id"), venc = Agenda.texto(p, "vencimento"), id = idDoAviso(pid, venc);
            String[] efetivo = Antecipados.momentoEfetivo(id, venc + "T" + hora(hora), respostas);
            long quando = Agenda.quandoEmMs(efetivo[0]);
            if ("1".equals(efetivo[1]) || quando <= agora) continue;
            try {
                JSONObject plano = Tipos.planoDoItem(new JSONObject().put("alarme", "lembrete"), tipos, fabrica);
                saida.add(new JSONObject().put("id", id).put("pagamento", pid).put("vencimento", venc)
                    .put("titulo", titulo(p, efetivo[0])).put("quando", quando).put("quandoTexto", efetivo[0])
                    .put("alarme", Tipos.assinatura("lembrete")).put("plano", plano == null ? JSONObject.NULL : plano)
                    .put("escolhido", 0));
            } catch (JSONException estranho) { /* os outros pagamentos nao dependem deste */ }
        }
        return saida;
    }

    /**
     * Os financeiros que existem e nao estao no Lixo, pelas chaves "fin.<id>" da configuracao (null = apagado).
     * Sem nenhuma chave "fin.", vale o de fabrica (financeiros, em src/financeiros.js).
     */
    static Set<String> financeirosVivos(JSONObject cfgDados) {
        Set<String> vivos = new HashSet<>();
        boolean tem = false;
        for (Iterator<String> i = cfgDados.keys(); i.hasNext(); ) {
            String chave = i.next();
            if (!chave.startsWith("fin.")) continue;
            tem = true;
            JSONObject f = cfgDados.optJSONObject(chave);
            if (f != null && (f.isNull("lixoEm") || f.optLong("lixoEm", 0) == 0)) vivos.add(chave.substring(4));
        }
        if (!tem) vivos.add("pessoal");
        return vivos;
    }

    /** O que vale nesta rodada do conferidor (ver daRodada). */
    static final class Rodada {
        final boolean recalcular;    // false: ficam os alarmes que ja estao armados, com a hora deles
        final String hora;
        final JSONArray pagamentos;  // os abertos de financeiro vivo
        final boolean inteiros;      // veio tudo: a ausencia de um pagamento prova que ele saiu
        private Rodada(boolean recalcular, String hora, JSONArray pagamentos, boolean inteiros) {
            this.recalcular = recalcular;
            this.hora = hora;
            this.pagamentos = pagamentos;
            this.inteiros = inteiros;
        }
    }

    /**
     * cfg e doBanco = null quando a leitura falhou. Sem uma das duas nada e recalculado: a hora e parte da chave
     * das respostas, e chutar 09:00 desarmaria o alarme certo ou tocaria de novo o que ja foi respondido.
     * 09:00 so vale quando a configuracao foi lida e nao tem hora valida.
     */
    static Rodada daRodada(JSONObject cfg, JSONArray doBanco) {
        if (cfg == null || doBanco == null) return new Rodada(false, HORA_PADRAO, new JSONArray(), false);
        return new Rodada(true, hora(Agenda.texto(cfg, "financeiroHora")), dosVivos(doBanco, financeirosVivos(cfg)),
            doBanco.length() < 1000);  // o banco devolve no maximo 1.000
    }

    /** Os pagamentos de financeiro vivo. */
    static JSONArray dosVivos(JSONArray pagamentos, Set<String> vivos) {
        JSONArray saida = new JSONArray();
        for (int i = 0; i < pagamentos.length(); i++) {
            JSONObject p = pagamentos.optJSONObject(i);
            if (p != null && vivos.contains(Agenda.texto(p, "financeiro"))) saida.put(p);
        }
        return saida;
    }
}
