package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

public class EntradaTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();
    private File pasta;

    /** Banco de mentira: guarda o que recebeu e falha quando mandam. */
    private static final class BancoFalso implements Entrada.Banco {
        final List<String> fotos = new ArrayList<>();
        final List<JSONObject> itens = new ArrayList<>();
        IOException erroNaFoto;
        String tituloRecusado;

        @Override
        public String foto(String nome, String tipo, File f) throws IOException {
            if (erroNaFoto != null) throw erroNaFoto;
            fotos.add(nome + "|" + tipo);
            return "u1/" + nome;
        }

        @Override
        public void item(JSONObject item) throws IOException {
            if (item.optString("titulo").equals(tituloRecusado)) throw new Entrada.Recusado("400");
            itens.add(item);
        }
    }

    private static final List<Entrada.Anexo> SEM_ARQUIVO = Collections.emptyList();

    @Before
    public void prepara() throws Exception { pasta = tmp.newFolder("entrada"); }

    private List<Entrada.Anexo> imagens(String... nomes) throws Exception {
        List<Entrada.Anexo> lista = new ArrayList<>();
        for (String nome : nomes) {
            Files.write(new File(pasta, nome).toPath(), new byte[] { 1, 2, 3 });
            lista.add(new Entrada.Anexo(nome, "image/png", ""));
        }
        return lista;
    }

    @Test
    public void linkDoNavegadorViraTituloComOLinkNaNota() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", Entrada.juntarTexto("Vestido preto", "https://loja.com/x"), SEM_ARQUIVO, 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        JSONObject it = b.itens.get(0);
        assertEquals("cel-a1", it.getString("id"));
        assertEquals("Vestido preto", it.getString("titulo"));
        assertEquals("https://loja.com/x", it.getString("nota"));
        assertEquals("entrada", it.getString("lista"));
        assertEquals(1000, it.getLong("criado"));
        assertTrue(it.isNull("feitoEm") && it.isNull("quando") && it.isNull("plano"));
        assertEquals(0, pasta.list().length);  // subiu: a fila ficou limpa
    }

    @Test
    public void textoMuitoLongoNaoPerdeNada() throws Exception {
        char[] letras = new char[400];
        Arrays.fill(letras, 'a');
        String longo = new String(letras);
        JSONObject it = Entrada.montarItem(new JSONObject().put("id", "x").put("texto", longo).put("criado", 5), new JSONArray(), 0);
        assertEquals(280, it.getString("titulo").length());
        assertEquals(longo, it.getString("nota"));
    }

    @Test
    public void assuntoRepetidoNoTextoNaoDuplica() {
        assertEquals("Oferta https://x.com", Entrada.juntarTexto("Oferta", "Oferta https://x.com"));
        assertEquals("Oferta\nhttps://x.com", Entrada.juntarTexto("Oferta", "https://x.com"));
        assertEquals("", Entrada.juntarTexto(null, null));
    }

    @Test
    public void imagensSobemEEntramNoItem() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "", imagens("a1-0.png", "a1-1.png"), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(Arrays.asList("a1-0.png|image/png", "a1-1.png|image/png"), b.fotos);
        assertEquals("Foto", b.itens.get(0).getString("titulo"));
        JSONArray fotos = b.itens.get(0).getJSONArray("fotos");
        assertEquals("u1/a1-0.png", fotos.getString(0));
        assertEquals("u1/a1-1.png", fotos.getString(1));
        assertEquals(0, pasta.list().length);
    }

    @Test
    public void semInternetEsperaESobeDepois() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "olha", imagens("a1-0.png"), 1000);
        BancoFalso b = new BancoFalso();
        b.erroNaFoto = new IOException("sem rede");
        assertFalse(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(2, pasta.list().length);  // nada se perde
        b.erroNaFoto = null;
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(1, b.itens.size());
        assertEquals(0, pasta.list().length);
    }

    @Test
    public void fotoRecusadaDeVezNaoLevaOItemJunto() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "olha", imagens("a1-0.png"), 1000);
        BancoFalso b = new BancoFalso();
        b.erroNaFoto = new Entrada.Recusado("413");
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("olha", b.itens.get(0).getString("titulo"));
        assertTrue(b.itens.get(0).getString("nota").contains("imagem"));  // o item diz que faltou
    }

    @Test
    public void itemRecusadoVaiParaAQuarentenaEAFilaSegue() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "ruim", SEM_ARQUIVO, 1000);
        Entrada.guardar(pasta, "a2", "u1", "bom", SEM_ARQUIVO, 2000);
        BancoFalso b = new BancoFalso();
        b.tituloRecusado = "ruim";
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("bom", b.itens.get(0).getString("titulo"));
        assertEquals(1, new File(pasta, "recusados").list().length);
    }

    @Test
    public void arquivoEstragadoNaoTravaAFila() throws Exception {
        Files.write(new File(pasta, "0000000000001-x.json").toPath(), "{quebrado".getBytes());
        Entrada.guardar(pasta, "a2", "u1", "bom", SEM_ARQUIVO, 2000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(1, b.itens.size());
    }

    @Test
    public void oQueUmaContaGuardouNaoVaiParaOutra() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "meu", SEM_ARQUIVO, 1000);
        Entrada.guardar(pasta, "a2", "", "antes de entrar", SEM_ARQUIVO, 2000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u2", b));
        assertEquals(1, b.itens.size());
        assertEquals("antes de entrar", b.itens.get(0).getString("titulo"));
        assertEquals(1, pasta.list().length);
    }

    @Test
    public void loginVencidoNaFotoNaoEhRecusaDeVez() {
        // o servico de fotos responde 400 por fora e o motivo real por dentro
        assertFalse(Entrada.recusadoDeVez(400, "{\"statusCode\":\"403\",\"message\":\"jwt expired\"}"));
        assertTrue(Entrada.recusadoDeVez(400, "{\"statusCode\":\"413\",\"message\":\"too large\"}"));
        assertTrue(Entrada.recusadoDeVez(400, "nao e json"));
        assertFalse(Entrada.recusadoDeVez(401, ""));
        assertFalse(Entrada.recusadoDeVez(503, ""));
    }

    private List<Entrada.Anexo> um(String nome, String tipo, String original) throws Exception {
        Files.write(new File(pasta, nome).toPath(), new byte[] { 1, 2, 3 });
        return Collections.singletonList(new Entrada.Anexo(nome, tipo, original));
    }

    @Test
    public void fotoVaiParaFotosEAudioParaAnexos() throws Exception {
        List<Entrada.Anexo> dois = new ArrayList<>(um("a1-0.jpg", "image/jpeg", "foto.jpg"));
        dois.addAll(um("a1-1.mp4", "audio/mp4", "voz.m4a"));
        Entrada.guardar(pasta, "a1", "u1", "", dois, 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(Arrays.asList("a1-0.jpg|image/jpeg", "a1-1.mp4|audio/mp4"), b.fotos);  // o tipo real vai no envio
        JSONObject it = b.itens.get(0);
        assertEquals(1, it.getJSONArray("fotos").length());
        assertEquals("u1/a1-0.jpg", it.getJSONArray("fotos").getString(0));
        assertEquals(1, it.getJSONArray("anexos").length());
        JSONObject an = it.getJSONArray("anexos").getJSONObject(0);
        assertEquals("u1/a1-1.mp4", an.getString("caminho"));
        assertEquals("audio/mp4", an.getString("tipo"));
        assertEquals("voz.m4a", an.getString("nome"));
        assertEquals("entrada", it.getString("lista"));
        assertEquals("compartilhado", it.getString("origem"));
        assertEquals(0, pasta.list().length);
    }

    @Test
    public void itemSempreTemAnexosMesmoVazio() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "oi", SEM_ARQUIVO, 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(0, b.itens.get(0).getJSONArray("anexos").length());
    }

    @Test
    public void semTextoSoAudioViraGravacao() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "", um("a1-0.mp4", "audio/mp4", "voz.m4a"), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("Gravação", b.itens.get(0).getString("titulo"));
    }

    @Test
    public void semTextoSoPdfViraONomeDoArquivo() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "", um("a1-0.pdf", "application/pdf", "Contrato.pdf"), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("Contrato.pdf", b.itens.get(0).getString("titulo"));
        assertEquals("Contrato.pdf", b.itens.get(0).getJSONArray("anexos").getJSONObject(0).getString("nome"));
    }

    @Test
    public void semTextoEFotoMaisPdfOPrimeiroQueNaoEFotoDecide() throws Exception {
        List<Entrada.Anexo> dois = new ArrayList<>(um("a1-0.jpg", "image/jpeg", ""));
        dois.addAll(um("a1-1.pdf", "application/pdf", "Nota.pdf"));
        Entrada.guardar(pasta, "a1", "u1", "", dois, 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("Nota.pdf", b.itens.get(0).getString("titulo"));
    }

    @Test
    public void arquivoSemNomeOriginalViraArquivoENomeGuardadoNoAnexo() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "", um("a1-0.bin", "application/octet-stream", ""), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("Arquivo", b.itens.get(0).getString("titulo"));
        assertEquals("a1-0.bin", b.itens.get(0).getJSONArray("anexos").getJSONObject(0).getString("nome"));
    }

    @Test
    public void nomeLongoDeArquivoViraTituloCortado() throws Exception {
        char[] letras = new char[300];
        Arrays.fill(letras, 'n');
        String nome = new String(letras) + ".pdf";
        Entrada.guardar(pasta, "a1", "u1", "", um("a1-0.pdf", "application/pdf", nome), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(Entrada.MAIOR_TITULO, b.itens.get(0).getString("titulo").length());
    }

    @Test
    public void textoSempreGanhaDoNomeDoArquivo() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "ouvir depois", um("a1-0.mp4", "audio/mp4", "voz.m4a"), 1000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("ouvir depois", b.itens.get(0).getString("titulo"));
    }

    @Test
    public void filaDaVersao3ComImagensAindaSobe() throws Exception {
        Files.write(new File(pasta, "a1-0.png").toPath(), new byte[] { 1 });
        JSONObject antigo = new JSONObject().put("id", "a1").put("dono", "u1").put("texto", "").put("criado", 1000)
            .put("imagens", new JSONArray().put(new JSONObject().put("nome", "a1-0.png").put("tipo", "image/png")));
        Files.write(new File(pasta, "0000000001000-a1.json").toPath(), antigo.toString().getBytes("UTF-8"));
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(1, b.itens.size());
        assertEquals(1, b.itens.get(0).getJSONArray("fotos").length());
        assertEquals("Foto", b.itens.get(0).getString("titulo"));
        assertEquals(0, pasta.list().length);  // o arquivo da imagem e o pedido foram apagados
    }

    @Test
    public void montarItemSeparaFotosDeAnexos() throws Exception {
        JSONObject pedido = new JSONObject().put("id", "x").put("texto", "").put("criado", 5)
            .put("arquivos", new JSONArray().put(new JSONObject().put("nome", "f.jpg").put("tipo", "image/jpeg").put("original", ""))
                .put(new JSONObject().put("nome", "v.mp4").put("tipo", "audio/mp4").put("original", "v.m4a")));
        JSONObject it = Entrada.montarItem(pedido, new JSONArray().put("u/f.jpg"), new JSONArray().put(new JSONObject().put("caminho", "u/v.mp4")), 0, true);
        assertEquals(1, it.getJSONArray("fotos").length());
        assertEquals(1, it.getJSONArray("anexos").length());
        assertEquals("Gravação", it.getString("titulo"));
    }

    @Test
    public void avisoDeFaltaDizArquivoQuandoNaoEraSoImagem() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "olha", um("a1-0.pdf", "application/pdf", "x.pdf"), 1000);
        BancoFalso b = new BancoFalso();
        b.erroNaFoto = new Entrada.Recusado("413");
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertTrue(b.itens.get(0).getString("nota").contains("1 arquivo não pôde ser salvo"));
    }

    @Test
    public void nomeExibidoLeAColunaPeloNomeESemQuebrar() {
        assertEquals("", EntradaActivity.nomeDaColuna(-1, k -> { throw new AssertionError("coluna que nao veio nao e lida"); }));
        assertEquals("", EntradaActivity.nomeDaColuna(2, k -> null));
        assertEquals("nota fiscal.pdf", EntradaActivity.nomeDaColuna(2, k -> k == 2 ? "  nota fiscal.pdf " : "coluna errada"));
    }
}
