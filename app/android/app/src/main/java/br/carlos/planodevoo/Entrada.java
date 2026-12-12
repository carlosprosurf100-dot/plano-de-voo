package br.carlos.planodevoo;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * A fila do "Compartilhar -> Caixa de entrada": cada compartilhamento vira um arquivo no celular
 * (mais os arquivos) e so e apagado depois de gravado no banco. Sem internet ou sem login, espera.
 *
 * Mandar duas vezes nao duplica: o id do item e o nome das fotos nascem com o arquivo, e o banco
 * ignora um item que ja existe.
 */
final class Entrada {
    static final int MAIOR_TITULO = 280;
    private static final Object TRAVA = new Object();

    private Entrada() {}

    /** Recusado de vez pelo banco: tentar de novo nao adianta. */
    static final class Recusado extends IOException {
        Recusado(String motivo) { super(motivo); }
    }

    /** Um arquivo (imagem, audio, PDF...) ja copiado para a pasta da fila. original = o nome que ele tinha la fora. */
    static final class Anexo {
        final String nome, tipo, original;
        Anexo(String nome, String tipo, String original) { this.nome = nome; this.tipo = tipo; this.original = original == null ? "" : original; }
    }

    static boolean ehImagem(String tipo) { return tipo != null && tipo.startsWith("image/"); }

    interface Banco {
        /** Sobe o arquivo (foto ou anexo) e devolve o caminho dele no banco. */
        String foto(String nome, String tipo, File arquivo) throws Exception;
        void item(JSONObject item) throws Exception;
    }

    /** O navegador manda o nome da pagina no assunto e o link no texto. */
    static String juntarTexto(CharSequence assunto, CharSequence texto) {
        String a = assunto == null ? "" : assunto.toString().trim(), t = texto == null ? "" : texto.toString().trim();
        if (a.isEmpty() || t.contains(a)) return t;
        return t.isEmpty() ? a : a + "\n" + t;
    }

    /** Poe um compartilhamento na fila. Os arquivos ja tem de estar na pasta. */
    static void guardar(File pasta, String id, String dono, String texto, List<Anexo> arquivos, long agora) throws IOException, JSONException {
        JSONArray lista = new JSONArray();
        for (Anexo a : arquivos) lista.put(new JSONObject().put("nome", a.nome).put("tipo", a.tipo).put("original", a.original));
        JSONObject pedido = new JSONObject().put("id", id).put("dono", dono).put("texto", texto).put("arquivos", lista).put("criado", agora);
        File pronto = new File(pasta, String.format(Locale.US, "%013d-%s.json", agora, id));
        File provisorio = new File(pasta, pronto.getName() + ".tmp");  // a fila so le .json: nunca ve um pela metade
        try (OutputStream o = new FileOutputStream(provisorio)) { o.write(pedido.toString().getBytes(StandardCharsets.UTF_8)); }
        if (!provisorio.renameTo(pronto)) throw new IOException("nao consegui guardar o compartilhamento");
    }

    /** A fila da 3.0 guardava "imagens"; a 4.0 guarda "arquivos". Le os dois: atualizar nao encalha o que esperava internet. */
    static JSONArray arquivosDe(JSONObject pedido) {
        JSONArray a = pedido.optJSONArray("arquivos");
        if (a == null) a = pedido.optJSONArray("imagens");
        return a == null ? new JSONArray() : a;
    }

    static JSONObject montarItem(JSONObject pedido, JSONArray fotos, int faltaram) throws JSONException {
        return montarItem(pedido, fotos, new JSONArray(), faltaram, true);
    }

    /** O mesmo formato de item da pagina (novoItem, em src/dados.js). faltaramSoImagens: o que ficou de fora era so foto. */
    static JSONObject montarItem(JSONObject pedido, JSONArray fotos, JSONArray anexos, int faltaram, boolean faltaramSoImagens) throws JSONException {
        String texto = pedido.optString("texto", "").trim();
        int quebra = texto.indexOf('\n');
        String titulo = (quebra < 0 ? texto : texto.substring(0, quebra)).trim(), nota = quebra < 0 ? "" : texto.substring(quebra + 1).trim();
        if (titulo.length() > MAIOR_TITULO) { nota = texto; titulo = titulo.substring(0, MAIOR_TITULO); }
        if (titulo.isEmpty()) titulo = tituloSemTexto(arquivosDe(pedido));
        if (faltaram > 0) {
            String aviso = faltaramSoImagens ? (faltaram == 1 ? "1 imagem não pôde ser salva" : faltaram + " imagens não puderam ser salvas")
                : (faltaram == 1 ? "1 arquivo não pôde ser salvo" : faltaram + " arquivos não puderam ser salvos");
            nota = (nota + "\n(" + aviso + ")").trim();
        }
        long criado = pedido.getLong("criado");
        return new JSONObject().put("id", "cel-" + pedido.getString("id")).put("titulo", titulo).put("nota", nota).put("lista", "entrada")
            .put("hoje", JSONObject.NULL).put("sapo", false).put("contexto", "").put("urgente", false).put("importante", false)
            .put("minutos", JSONObject.NULL).put("quando", JSONObject.NULL).put("quem", "").put("plano", JSONObject.NULL)
            .put("escala", JSONObject.NULL).put("fotos", fotos).put("anexos", anexos).put("criado", criado).put("mudado", criado)
            .put("feitoEm", JSONObject.NULL).put("agenda", "").put("origem", "compartilhado");
    }

    /** Sem texto: so foto = "Foto"; senao o primeiro que nao e foto decide ("Gravação" ou o nome do arquivo). */
    private static String tituloSemTexto(JSONArray arquivos) {
        for (int i = 0; i < arquivos.length(); i++) {
            JSONObject a = arquivos.optJSONObject(i);
            if (a == null) continue;
            String tipo = a.optString("tipo", "image/png");
            if (ehImagem(tipo)) continue;
            if (tipo.startsWith("audio/")) return "Gravação";
            String nome = a.optString("original", "").trim();
            if (nome.isEmpty()) return "Arquivo";
            return nome.length() > MAIOR_TITULO ? nome.substring(0, MAIOR_TITULO) : nome;
        }
        return "Foto";
    }

    /** 4xx e recusa de vez, menos falta de login, tempo esgotado e excesso de pedidos. O servico de
     *  fotos responde 400 por fora e o motivo real (ex.: login vencido, 403) dentro do corpo. */
    static boolean recusadoDeVez(int status, String corpo) {
        int real = status;
        try { real = Integer.parseInt(new JSONObject(corpo).optString("statusCode", String.valueOf(status))); }
        catch (Exception semDetalhe) { /* vale o de fora */ }
        return real >= 400 && real < 500 && real != 401 && real != 403 && real != 408 && real != 429;
    }

    static boolean temAlgo(File pasta) { return pedidos(pasta).length > 0; }

    static File[] pedidos(File pasta) {
        File[] lista = pasta.listFiles((p, nome) -> nome.endsWith(".json"));
        if (lista == null) return new File[0];
        Arrays.sort(lista);  // o nome comeca pela hora: sai na ordem em que entrou
        return lista;
    }

    /** Manda o que der, em ordem. false = parou por falta de rede ou de login: tentar de novo depois. */
    static boolean esvaziar(File pasta, String usuario, Banco banco) {
        synchronized (TRAVA) {  // dois envios ao mesmo tempo apagariam a imagem um do outro
            for (File arquivo : pedidos(pasta)) {
                JSONObject pedido;
                String dono;
                JSONArray arquivos;
                try {
                    pedido = new JSONObject(ler(arquivo));
                    pedido.getString("id");
                    pedido.getLong("criado");
                    dono = pedido.optString("dono", "");
                    arquivos = arquivosDe(pedido);
                } catch (IOException | JSONException e) {
                    paraQuarentena(pasta, arquivo);
                    continue;
                }
                if (!dono.isEmpty() && !dono.equals(usuario)) continue;  // de outra conta: espera ela voltar
                try {
                    JSONArray fotos = new JSONArray();
                    JSONArray anexos = new JSONArray();
                    int faltaram = 0;
                    boolean soImagens = true;
                    for (int i = 0; i < arquivos.length(); i++) {
                        JSONObject arq = arquivos.getJSONObject(i);
                        String tipo = arq.optString("tipo", "image/png");
                        boolean imagem = ehImagem(tipo);
                        File f = new File(pasta, new File(arq.getString("nome")).getName());
                        if (!f.exists()) { faltaram++; soImagens &= imagem; continue; }
                        try {
                            String caminho = banco.foto(f.getName(), tipo, f);
                            if (imagem) fotos.put(caminho);
                            else {
                                String original = arq.optString("original", "");
                                anexos.put(new JSONObject().put("caminho", caminho).put("tipo", tipo).put("nome", original.isEmpty() ? f.getName() : original));
                            }
                        } catch (Recusado e) { faltaram++; soImagens &= imagem; }  // o arquivo nao entra, mas o item entra e diz isso
                    }
                    banco.item(montarItem(pedido, fotos, anexos, faltaram, soImagens));
                } catch (Recusado e) {
                    paraQuarentena(pasta, arquivo);
                    continue;
                } catch (Exception e) {
                    return false;
                }
                arquivo.delete();
                for (int i = 0; i < arquivos.length(); i++) {
                    JSONObject arq = arquivos.optJSONObject(i);
                    if (arq != null) new File(pasta, new File(arq.optString("nome", "-")).getName()).delete();
                }
            }
            return true;
        }
    }

    static void paraQuarentena(File pasta, File arquivo) {
        File q = new File(pasta, "recusados");
        q.mkdirs();
        arquivo.renameTo(new File(q, arquivo.getName()));
    }

    static String ler(File f) throws IOException {
        try (InputStream in = new FileInputStream(f); ByteArrayOutputStream b = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toString("UTF-8");
        }
    }
}
