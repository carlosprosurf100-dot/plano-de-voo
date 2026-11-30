package br.carlos.planodevoo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.List;

/**
 * Os tipos de aviso, com as mesmas regras da pagina (src/avisos.js). Os de fabrica vem de
 * tipos-padrao.json, o mesmo arquivo da pagina e do Ditado. Mudou a regra la, muda aqui.
 */
final class Tipos {
    private static final List<String> JEITOS = Arrays.asList("vibrar", "bipar", "furar");

    private Tipos() {}

    private static boolean inteiro(Object v, int min, int max) {
        if (!(v instanceof Number)) return false;
        double d = ((Number) v).doubleValue();
        return d == Math.rint(d) && d >= min && d <= max;
    }

    /** A sequencia esta certa? (nao olha o nome) */
    static boolean valido(Object valor) {
        if (!(valor instanceof JSONObject)) return false;
        JSONObject p = (JSONObject) valor;
        JSONArray passos = p.optJSONArray("passos");
        JSONObject repetir = p.optJSONObject("repetir");
        Object simbolo = p.opt("simbolo");
        if (passos == null || repetir == null || !("sino".equals(simbolo) || "sirene".equals(simbolo))) return false;
        if (passos.length() < 1 || passos.length() > 20) return false;
        int rodada = 0;
        for (int k = 0; k < passos.length(); k++) {
            JSONObject a = passos.optJSONObject(k);
            if (a == null || !JEITOS.contains(String.valueOf(a.opt("jeito")))) return false;
            if (!(k == 0 ? inteiro(a.opt("espera"), 0, 0) : inteiro(a.opt("espera"), 1, 120))) return false;
            boolean soVibra = "vibrar".equals(a.opt("jeito"));
            if (!(soVibra ? inteiro(a.opt("bipes"), 0, 0) : inteiro(a.opt("bipes"), 1, 20))) return false;
            rodada += a.optInt("espera");
        }
        if (!inteiro(repetir.opt("vezes"), 0, 10) || !inteiro(repetir.opt("espera"), 1, 240)) return false;
        int vezes = repetir.optInt("vezes");
        return rodada * (vezes + 1) + repetir.optInt("espera") * vezes <= 720;
    }

    private static boolean temNome(JSONObject p) {
        Object nome = p.opt("nome");
        if (!(nome instanceof String)) return false;
        int n = ((String) nome).trim().length();
        return n >= 1 && n <= 40;
    }

    /** Os dados da linha `id` que veio do banco; null se nao ha linha. */
    private static Object doBanco(JSONArray tipos, String id) {
        for (int i = 0; tipos != null && i < tipos.length(); i++) {
            JSONObject linha = tipos.optJSONObject(i);
            if (linha != null && id.equals(linha.optString("id"))) return linha.isNull("dados") ? JSONObject.NULL : linha.opt("dados");
        }
        return null;
    }

    /** O tipo que aparece na lista dele: o do banco ou, se nao valer, o de fabrica (null se nao houver). */
    private static JSONObject tipo(JSONArray tipos, String id, JSONObject padrao) {
        Object guardado = doBanco(tipos, id);
        if (guardado instanceof JSONObject && valido(guardado)) {
            JSONObject p = (JSONObject) guardado;
            if (!p.optBoolean("apagado", false) && temNome(p)) return p;
        }
        return padrao.optJSONObject(id);
    }

    /** O plano que vale para a tarefa; null = um aviso so. Plano estragado nunca deixa o aviso mudo. */
    static JSONObject planoDoItem(JSONObject item, JSONArray tiposDoBanco, JSONObject padrao) {
        Object a = item.opt("alarme");
        if (a == null || a == JSONObject.NULL || "um".equals(a)) return null;
        JSONObject lembreteDeFabrica = padrao.optJSONObject("lembrete");
        if (!(a instanceof String)) return valido(a) ? (JSONObject) a : lembreteDeFabrica;
        Object guardado = doBanco(tiposDoBanco, (String) a);
        boolean apagado = guardado instanceof JSONObject && ((JSONObject) guardado).optBoolean("apagado", false);
        if (guardado != null && !apagado && !valido(guardado)) return lembreteDeFabrica;
        JSONObject p = tipo(tiposDoBanco, (String) a, padrao);
        return p != null ? p : tipo(tiposDoBanco, "lembrete", padrao);
    }

    /** Identifica o aviso escolhido na tarefa sem depender da ordem dos campos (assinaturaDoAlarme, na pagina). */
    static String assinatura(Object a) {
        if (a == null || a == JSONObject.NULL) return "um";
        if (a instanceof String) return (String) a;
        if (!valido(a)) return "invalido";
        JSONObject p = (JSONObject) a, repetir = p.optJSONObject("repetir");
        JSONArray passos = p.optJSONArray("passos");
        StringBuilder s = new StringBuilder(p.optString("simbolo")).append("|");
        for (int k = 0; k < passos.length(); k++) {
            JSONObject x = passos.optJSONObject(k);
            s.append(k == 0 ? "" : ";").append(x.optInt("espera")).append(",").append(x.optString("jeito")).append(",").append(x.optInt("bipes"));
        }
        return s.append("|").append(repetir.optInt("espera")).append(",").append(repetir.optInt("vezes")).toString();
    }
}
