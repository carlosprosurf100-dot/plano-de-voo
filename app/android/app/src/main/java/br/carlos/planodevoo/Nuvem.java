package br.carlos.planodevoo;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * O app conversando com o banco do Plano de Voo (Supabase).
 *
 * No app, a SESSAO e deste codigo Android, e de mais ninguem: o banco troca a chave de renovacao
 * a cada uso, e se a pagina e o agendador de fundo renovassem cada um por si, um invalidaria o
 * outro (e o Carlos seria deslogado). A pagina pede o token aqui (PlanoPlugin.token).
 */
public final class Nuvem {
    static final String PREFS = "pv_nuvem";
    static final String URL_PADRAO = "https://nuwspqbuemkwinrfwqri.supabase.co";
    private static final Object TRAVA = new Object();
    private static final ExecutorService CONSULTAS = Executors.newCachedThreadPool(tarefa -> {
        Thread t = new Thread(tarefa, "plano-consulta");
        t.setDaemon(true);
        return t;
    });

    private Nuvem() {}

    static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static void configurar(Context ctx, String url, String chave) {
        prefs(ctx).edit().putString("url", url).putString("chave", chave).apply();
    }

    static String url(Context ctx) { return prefs(ctx).getString("url", URL_PADRAO); }

    static String chave(Context ctx) { return prefs(ctx).getString("chave", ""); }

    static boolean entrou(Context ctx) { return prefs(ctx).getString("refresh", null) != null; }

    static String usuario(Context ctx) { return prefs(ctx).getString("usuario", ""); }

    static String email(Context ctx) { return prefs(ctx).getString("email", ""); }

    /** Id deste aparelho (8 caracteres), criado uma vez por instalacao. O sair() nunca o apaga. */
    static String aparelho(Context ctx) {
        synchronized (TRAVA) {
            SharedPreferences p = prefs(ctx);
            String a = p.getString("aparelho", null);
            if (a == null || a.isEmpty()) {
                a = Recado.novoId(new SecureRandom());
                p.edit().putString("aparelho", a).commit();
            }
            return a;
        }
    }

    static void sair(Context ctx) {
        prefs(ctx).edit().remove("access").remove("refresh").remove("expira").remove("usuario").remove("email").apply();
    }

    /** Resposta HTTP simples. */
    static final class Resposta {
        final int status;
        final String corpo;
        Resposta(int status, String corpo) { this.status = status; this.corpo = corpo; }
    }

    static Resposta pedir(Context ctx, String metodo, String caminho, String corpo, String token) throws IOException {
        return pedir(ctx, metodo, caminho, corpo, token, null);
    }

    static Resposta pedir(Context ctx, String metodo, String caminho, String corpo, String token, Map<String, String> extra) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url(ctx) + caminho).openConnection();
        c.setRequestMethod(metodo);
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("apikey", chave(ctx));
        c.setRequestProperty("Authorization", "Bearer " + (token != null ? token : chave(ctx)));
        c.setRequestProperty("Content-Type", "application/json");
        // item que ja existe fica como esta: reenviar nao desfaz o que foi mudado depois
        if (caminho.startsWith("/rest/v1/") && "POST".equals(metodo)) c.setRequestProperty("Prefer", "resolution=ignore-duplicates,return=minimal");
        if (extra != null) for (Map.Entry<String, String> e : extra.entrySet()) c.setRequestProperty(e.getKey(), e.getValue());
        if (corpo != null) {
            c.setDoOutput(true);
            try (OutputStream o = c.getOutputStream()) { o.write(corpo.getBytes(StandardCharsets.UTF_8)); }
        }
        return responder(c);
    }

    private static Resposta responder(HttpURLConnection c) throws IOException {
        int st = c.getResponseCode();
        InputStream in = st < 400 ? c.getInputStream() : c.getErrorStream();
        String texto = "";
        if (in != null) {
            try (InputStream i = in; ByteArrayOutputStream b = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = i.read(buf)) > 0) b.write(buf, 0, n);
                texto = b.toString("UTF-8");
            }
        }
        c.disconnect();
        return new Resposta(st, texto);
    }

    private static void guardarSessao(Context ctx, JSONObject s) throws Exception {
        JSONObject u = s.optJSONObject("user");
        SharedPreferences.Editor e = prefs(ctx).edit()
            .putString("access", s.getString("access_token"))
            .putString("refresh", s.getString("refresh_token"))
            .putLong("expira", System.currentTimeMillis() / 1000 + s.optLong("expires_in", 3600));
        if (u != null) e.putString("usuario", u.optString("id")).putString("email", u.optString("email"));
        e.commit();  // grava ja: a chave nova so vale uma vez, e o processo pode morrer logo depois
    }

    static void enviarCodigo(Context ctx, String email) throws Exception {
        JSONObject corpo = new JSONObject().put("email", email).put("create_user", false);
        Resposta r = pedir(ctx, "POST", "/auth/v1/otp", corpo.toString(), null);
        if (r.status >= 300) throw new IOException(r.status + ": " + r.corpo);
    }

    static void entrar(Context ctx, String email, String codigo) throws Exception {
        JSONObject corpo = new JSONObject().put("type", "email").put("email", email).put("token", codigo);
        Resposta r = pedir(ctx, "POST", "/auth/v1/verify", corpo.toString(), null);
        if (r.status >= 300) throw new IOException(r.status + ": " + r.corpo);
        guardarSessao(ctx, new JSONObject(r.corpo));
    }

    /** Token valido por pelo menos 5 minutos; renova se preciso. null se ninguem entrou. */
    static String token(Context ctx) throws Exception {
        synchronized (TRAVA) {
            SharedPreferences p = prefs(ctx);
            String refresh = p.getString("refresh", null);
            if (refresh == null) return null;
            if (p.getLong("expira", 0) - System.currentTimeMillis() / 1000 > 300) return p.getString("access", null);
            JSONObject corpo = new JSONObject().put("refresh_token", refresh);
            Resposta r = pedir(ctx, "POST", "/auth/v1/token?grant_type=refresh_token", corpo.toString(), null);
            if (r.status == 400 || r.status == 401) { sair(ctx); return null; }  // recusada de vez: entrar de novo
            if (r.status >= 300) throw new IOException(r.status + ": " + r.corpo);
            guardarSessao(ctx, new JSONObject(r.corpo));
            return p.getString("access", null);
        }
    }

    private static String tokenOuErro(Context ctx) throws Exception {
        String t = token(ctx);
        if (t == null) throw new IOException("sem login");
        return t;
    }

    private static void conferir(Resposta r) throws IOException {
        if (r.status < 300) return;
        if (Entrada.recusadoDeVez(r.status, r.corpo)) throw new Entrada.Recusado(r.status + ": " + r.corpo);
        throw new IOException(r.status + ": " + r.corpo);
    }

    /** Cria um item (o que veio do Compartilhar). */
    static void gravarItem(Context ctx, String dono, JSONObject item) throws Exception {
        SimpleDateFormat utc = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        utc.setTimeZone(TimeZone.getTimeZone("UTC"));
        JSONObject linha = new JSONObject().put("id", item.getString("id")).put("dono", dono).put("lista", item.getString("lista"))
            .put("dados", item).put("mudado", utc.format(new Date(item.getLong("mudado"))));
        conferir(pedir(ctx, "POST", "/rest/v1/itens", linha.toString(), tokenOuErro(ctx), Recado.cabecalhos(Recado.CAPTURA, aparelho(ctx))));
    }

    /** Sobe uma foto direto do arquivo (sem carregar tudo na memoria) e devolve o caminho dela. */
    static String subirFoto(Context ctx, String caminho, String tipo, File arquivo) throws Exception {
        String t = tokenOuErro(ctx);
        HttpURLConnection c = (HttpURLConnection) new URL(url(ctx) + "/storage/v1/object/fotos/" + caminho).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setRequestProperty("apikey", chave(ctx));
        c.setRequestProperty("Authorization", "Bearer " + t);
        c.setRequestProperty("Content-Type", tipo);
        c.setRequestProperty("x-upsert", "true");  // reenvio da mesma foto por cima dela mesma
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(arquivo.length());
        try (InputStream in = new FileInputStream(arquivo); OutputStream o = c.getOutputStream()) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        }
        conferir(responder(c));
        return caminho;
    }

    /** Grava uma resposta da notificacao. Reenviar a mesma nao duplica (o banco ignora o id repetido). */
    static void gravarResposta(Context ctx, JSONObject linha) throws Exception {
        conferir(pedir(ctx, "POST", "/rest/v1/respostas", linha.toString(), tokenOuErro(ctx), Recado.cabecalhos(Recado.AVISO, aparelho(ctx))));
    }

    private static JSONArray ler(Context ctx, String caminho) throws Exception {
        Resposta r = pedir(ctx, "GET", "/rest/v1/" + caminho, null, tokenOuErro(ctx));
        if (r.status >= 300) throw new IOException(r.status + ": " + r.corpo);
        return new JSONArray(r.corpo);
    }

    /** Os tipos de aviso que ele mudou ou criou: [{ id, dados }]. */
    static JSONArray tipos(Context ctx) throws Exception { return ler(ctx, "tipos_aviso?select=id,dados"); }

    /** As chaves dos lembretes respondidos (as 1.000 respostas mais novas). */
    static Set<String> respondidos(Context ctx) throws Exception {
        JSONArray linhas = ler(ctx, "respostas?select=item,quando&order=em.desc&limit=1000");
        Set<String> chaves = new HashSet<>();
        for (int i = 0; i < linhas.length(); i++) chaves.add(Respostas.chave(linhas.getJSONObject(i)));
        return chaves;
    }

    /** As respostas dos avisos antes, no formato de Antecipados ("id@momento" -> `ate`), das 1.000 mais novas. */
    static Map<String, String> respostasDeAvisos(Context ctx) throws Exception {
        return mapaDeAvisos(ler(ctx, "respostas?select=item,quando,resposta,ate&item=like.*:av*&order=em.desc&limit=1000"));
    }

    /** As linhas do banco, da mais nova para a mais velha -> o Map dos avisos. */
    static Map<String, String> mapaDeAvisos(JSONArray linhas) {
        List<JSONObject> l = new ArrayList<>();
        for (int i = 0; i < linhas.length(); i++) l.add(linhas.optJSONObject(i));
        Map<String, String> mapa = new HashMap<>();
        somarAvisos(mapa, l);
        return mapa;
    }

    /**
     * Junta ao Map as respostas de aviso destas linhas (o que nao for aviso fica de fora). Chave que ja esta la
     * fica como esta: vale a primeira, como na pagina.
     */
    static void somarAvisos(Map<String, String> mapa, List<JSONObject> linhas) {
        for (JSONObject r : linhas) if (r != null && Antecipados.lerId(r.optString("item")) != null) somar(mapa, r);
    }

    /** O mesmo, para as respostas dos alarmes de pagamento. */
    static void somarPagamentos(Map<String, String> mapa, List<JSONObject> linhas) {
        for (JSONObject r : linhas) if (r != null && Pagamentos.lerId(r.optString("item")) != null) somar(mapa, r);
    }

    private static void somar(Map<String, String> mapa, JSONObject r) {
        String chave = Respostas.chave(r);
        if (!mapa.containsKey(chave)) mapa.put(chave, "adiado".equals(r.optString("resposta")) ? Agenda.texto(r, "ate") : "");
    }

    /** As respostas dos pagamentos ("id@momento" -> `ate`), das 1.000 mais novas. */
    static Map<String, String> respostasDePagamentos(Context ctx) throws Exception {
        JSONArray linhas = ler(ctx, "respostas?select=item,quando,resposta,ate&item=like.pag:*&order=em.desc&limit=1000");
        List<JSONObject> l = new ArrayList<>();
        for (int i = 0; i < linhas.length(); i++) l.add(linhas.optJSONObject(i));
        Map<String, String> mapa = new HashMap<>();
        somarPagamentos(mapa, l);
        return mapa;
    }

    /** Os pagamentos em aberto (os "dados" de cada linha). */
    static JSONArray pagamentos(Context ctx) throws Exception {
        return dados(ler(ctx, "pagamentos?select=dados&dados->>pagoEm=is.null&dados->>lixoEm=is.null&limit=1000"));
    }

    /** A configuracao da conta (uma linha so): a hora dos pagamentos e os financeiros. Sem linha, vazia. */
    static JSONObject configDoFinanceiro(Context ctx) throws Exception {
        JSONArray linhas = dados(ler(ctx, "config?select=dados"));
        return linhas.length() > 0 ? linhas.getJSONObject(0) : new JSONObject();
    }

    private static JSONArray dados(JSONArray linhas) throws Exception {
        JSONArray saida = new JSONArray();
        for (int i = 0; i < linhas.length(); i++) {
            JSONObject d = linhas.getJSONObject(i).optJSONObject("dados");
            if (d != null) saida.put(d);
        }
        return saida;
    }

    /** O que o banco diz agora sobre um lembrete. item null = a tarefa nao existe mais. */
    static final class Situacao {
        JSONObject item;
        boolean respondido;
        JSONArray tipos;  // so quando o aviso da tarefa mudou
    }

    private static Situacao situacao(Context ctx, JSONObject estado) throws Exception {
        String item = URLEncoder.encode(estado.getString("item"), "UTF-8"), quando = URLEncoder.encode(estado.getString("quando"), "UTF-8");
        // no aviso antes, a resposta e do aviso (`item`) e a tarefa lida e a dele
        String tarefa = URLEncoder.encode(Antecipados.tarefaDe(estado), "UTF-8");
        Situacao s = new Situacao();
        JSONArray respostas = ler(ctx, "respostas?select=id&limit=1&item=eq." + item + "&quando=eq." + quando);
        s.respondido = respostas.length() > 0;
        if (s.respondido) return s;
        if (Pagamentos.ehPagamento(estado)) {  // a prova e o pagamento; ele nunca troca
            JSONArray pagamento = dados(ler(ctx, "pagamentos?id=eq." + tarefa + "&select=dados"));
            s.item = pagamento.length() > 0 ? pagamento.getJSONObject(0) : null;
            return s;
        }
        JSONArray itens = ler(ctx, "itens?select=dados&limit=1&id=eq." + tarefa);
        s.item = itens.length() > 0 ? itens.getJSONObject(0).getJSONObject("dados") : null;
        // o aviso antes nunca troca de sequencia: nao precisa dos tipos
        if (s.item != null && !Antecipados.ehAviso(estado) && !Tipos.assinatura(s.item.opt("alarme")).equals(estado.optString("alarme"))) s.tipos = tipos(ctx);
        return s;
    }

    /**
     * A situacao de cada lembrete do lote, todas ao mesmo tempo e em no maximo `limiteMs` no total (ate
     * a renovacao do login conta). Quem nao respondeu a tempo fica de fora: sem prova, o aviso toca.
     */
    static Map<String, Situacao> situacoes(Context ctx, List<JSONObject> lote, long limiteMs) {
        long fim = System.currentTimeMillis() + limiteMs;
        Map<String, Future<Situacao>> pedidos = new HashMap<>();
        for (JSONObject e : lote) pedidos.put(Sequencia.chave(e), CONSULTAS.submit(() -> situacao(ctx, e)));
        Map<String, Situacao> saida = new HashMap<>();
        for (Map.Entry<String, Future<Situacao>> p : pedidos.entrySet()) {
            try {
                saida.put(p.getKey(), p.getValue().get(Math.max(0, fim - System.currentTimeMillis()), TimeUnit.MILLISECONDS));
            } catch (Exception semResposta) {
                p.getValue().cancel(true);
            }
        }
        return saida;
    }

    /** Itens ativos (os campos "dados" de cada linha). */
    static JSONArray itensAtivos(Context ctx) throws Exception {
        String t = token(ctx);
        if (t == null) return null;
        Resposta r = pedir(ctx, "GET", "/rest/v1/itens?select=dados&lista=in.(entrada,proximas,aguardando,umdia,referencia)", null, t);
        if (r.status >= 300) throw new IOException(r.status + ": " + r.corpo);
        JSONArray linhas = new JSONArray(r.corpo), saida = new JSONArray();
        for (int i = 0; i < linhas.length(); i++) {
            JSONObject d = linhas.getJSONObject(i).optJSONObject("dados");
            if (d != null) saida.put(d);
        }
        return saida;
    }
}
