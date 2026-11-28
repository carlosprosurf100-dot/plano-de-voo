package br.carlos.planodevoo;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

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
        HttpURLConnection c = (HttpURLConnection) new URL(url(ctx) + caminho).openConnection();
        c.setRequestMethod(metodo);
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("apikey", chave(ctx));
        c.setRequestProperty("Authorization", "Bearer " + (token != null ? token : chave(ctx)));
        c.setRequestProperty("Content-Type", "application/json");
        if (corpo != null) {
            c.setDoOutput(true);
            try (OutputStream o = c.getOutputStream()) { o.write(corpo.getBytes(StandardCharsets.UTF_8)); }
        }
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
