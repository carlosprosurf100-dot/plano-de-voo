package br.carlos.planodevoo;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * A fila das respostas dadas na notificacao (Feito, Adiar, Visto). Cada uma vira um arquivo no
 * celular e so e apagada depois de aceita pelo banco; sem internet, espera. O id nasce com o
 * arquivo: mandar de novo depois de uma queda da rede nao duplica.
 *
 * As enviadas ficam 24 h na pasta enviadas/: a pagina pode acordar com dados de antes da resposta, e
 * sem elas apagaria, por exemplo, o alarme de um Adiar.
 */
final class Respostas {
    private static final Object TRAVA = new Object();
    private static final long GUARDA_DAS_ENVIADAS = 24L * 3600 * 1000;

    private Respostas() {}

    interface Envio {
        void mandar(JSONObject linha) throws Exception;
    }

    static String chave(JSONObject linha) { return Sequencia.chave(linha.optString("item"), linha.optString("quando")); }

    static Set<String> chaves(List<JSONObject> linhas) {
        Set<String> s = new HashSet<>();
        for (JSONObject l : linhas) s.add(chave(l));
        return s;
    }

    /** So as respostas desta conta. */
    static List<JSONObject> daConta(List<JSONObject> linhas, String usuario) {
        List<JSONObject> saida = new ArrayList<>();
        for (JSONObject l : linhas) if (l.optString("dono").equals(usuario)) saida.add(l);
        return saida;
    }

    /** Guarda a resposta. false = este lembrete ja foi respondido aqui (toque duplo): vale a primeira. */
    static boolean guardar(File pasta, JSONObject linha) throws IOException, JSONException {
        synchronized (TRAVA) {
            if (!pasta.isDirectory() && !pasta.mkdirs()) throw new IOException("sem pasta para as respostas");
            for (JSONObject outra : recentes(pasta, linha.getLong("em"))) {
                if (chave(outra).equals(chave(linha)) && outra.optString("dono").equals(linha.optString("dono"))) return false;
            }
            JSONObject x = new JSONObject(linha.toString());
            if (x.optString("id").isEmpty()) x.put("id", UUID.randomUUID().toString());
            File pronto = new File(pasta, String.format(Locale.US, "%013d-%s.json", x.getLong("em"), x.getString("id")));
            File provisorio = new File(pasta, pronto.getName() + ".tmp");  // a fila so le .json: nunca ve uma pela metade
            try (OutputStream o = new FileOutputStream(provisorio)) { o.write(x.toString().getBytes(StandardCharsets.UTF_8)); }
            if (!provisorio.renameTo(pronto)) throw new IOException("nao consegui guardar a resposta");
            return true;
        }
    }

    private static JSONObject abrir(File arquivo) {
        try {
            JSONObject l = new JSONObject(Entrada.ler(arquivo));
            l.getString("id");
            l.getString("item");
            l.getString("quando");
            l.getLong("em");
            return l;
        } catch (IOException | JSONException e) {
            return null;  // estragada
        }
    }

    /** As respostas que ainda nao subiram, na ordem em que foram dadas. */
    static List<JSONObject> pendentes(File pasta) {
        List<JSONObject> saida = new ArrayList<>();
        for (File f : Entrada.pedidos(pasta)) {
            JSONObject l = abrir(f);
            if (l != null) saida.add(l);
        }
        return saida;
    }

    private static File enviadas(File pasta) { return new File(pasta, "enviadas"); }

    /** As que ainda nao subiram e as que subiram ha menos de 24 h (as mais velhas sao apagadas). */
    static List<JSONObject> recentes(File pasta, long agora) {
        List<JSONObject> saida = new ArrayList<>();
        for (File f : Entrada.pedidos(enviadas(pasta))) {
            JSONObject l = abrir(f);
            if (l == null || agora - l.optLong("em") > GUARDA_DAS_ENVIADAS) f.delete();
            else saida.add(l);
        }
        saida.addAll(pendentes(pasta));
        return saida;
    }

    /** Manda o que der. false = parou por falta de rede ou de login: tentar de novo depois. */
    static boolean esvaziar(File pasta, String usuario, Envio envio) {
        synchronized (Envio.class) {  // um envio por vez, sem travar quem esta respondendo
            for (File f : Entrada.pedidos(pasta)) {
                JSONObject l = abrir(f);
                if (l == null) {
                    Entrada.paraQuarentena(pasta, f);
                    continue;
                }
                if (!l.optString("dono").equals(usuario)) continue;  // de outra conta: espera ela voltar
                try {
                    JSONObject linha = new JSONObject(l.toString());
                    linha.remove("lembrete");  // so serve aqui no celular
                    envio.mandar(linha);
                    File destino = enviadas(pasta);
                    destino.mkdirs();
                    if (!f.renameTo(new File(destino, f.getName()))) f.delete();
                } catch (Entrada.Recusado e) {
                    Entrada.paraQuarentena(pasta, f);
                } catch (Exception e) {
                    return false;
                }
            }
            return true;
        }
    }

    /**
     * A tarefa como vai ficar depois que estas respostas subirem (passo 4 da juncao do banco; igual a
     * aplicarRespostaLocal, da pagina). Sem isso, depois de um Adiar sem internet, a hora antiga do
     * banco calaria o aviso da hora nova.
     */
    static JSONObject aplicar(JSONObject item, List<JSONObject> linhas) throws JSONException {
        JSONObject x = new JSONObject(item.toString());
        List<JSONObject> emOrdem = new ArrayList<>(linhas);
        Collections.sort(emOrdem, (a, b) -> Long.compare(a.optLong("em"), b.optLong("em")));
        JSONObject m = x.optJSONObject("marcas");
        long quando = m == null ? 0 : m.optLong("quando"), feito = m == null ? 0 : m.optLong("feito"), aMao = m == null ? 0 : m.optLong("quandoMao");
        boolean mudou = false;
        for (JSONObject r : emOrdem) {
            if (!r.optBoolean("aplicar") || !r.optString("item").equals(x.optString("id")) || !x.isNull("feitoEm")) continue;
            long em = r.getLong("em");
            if ("adiado".equals(r.optString("resposta")) && !r.isNull("ate") && x.optString("quando").equals(r.optString("quando")) && quando < em) {
                x.put("quando", r.getString("ate"));
                quando = em;
                mudou = true;
            } else if ("feito".equals(r.optString("resposta")) && feito < em && aMao < em) {
                x.put("feitoEm", em);
                feito = em;
                mudou = true;
            }
        }
        return mudou ? x.put("marcas", new JSONObject().put("quando", quando).put("feito", feito).put("quandoMao", aMao)) : x;
    }
}
