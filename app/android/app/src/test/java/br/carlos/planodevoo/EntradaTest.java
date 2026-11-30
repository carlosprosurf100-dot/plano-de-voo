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

    private static final List<Entrada.Imagem> SEM_IMAGEM = Collections.emptyList();

    @Before
    public void prepara() throws Exception { pasta = tmp.newFolder("entrada"); }

    private List<Entrada.Imagem> imagens(String... nomes) throws Exception {
        List<Entrada.Imagem> lista = new ArrayList<>();
        for (String nome : nomes) {
            Files.write(new File(pasta, nome).toPath(), new byte[] { 1, 2, 3 });
            lista.add(new Entrada.Imagem(nome, "image/png"));
        }
        return lista;
    }

    @Test
    public void linkDoNavegadorViraTituloComOLinkNaNota() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", Entrada.juntarTexto("Vestido preto", "https://loja.com/x"), SEM_IMAGEM, 1000);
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
        Entrada.guardar(pasta, "a1", "u1", "ruim", SEM_IMAGEM, 1000);
        Entrada.guardar(pasta, "a2", "u1", "bom", SEM_IMAGEM, 2000);
        BancoFalso b = new BancoFalso();
        b.tituloRecusado = "ruim";
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals("bom", b.itens.get(0).getString("titulo"));
        assertEquals(1, new File(pasta, "recusados").list().length);
    }

    @Test
    public void arquivoEstragadoNaoTravaAFila() throws Exception {
        Files.write(new File(pasta, "0000000000001-x.json").toPath(), "{quebrado".getBytes());
        Entrada.guardar(pasta, "a2", "u1", "bom", SEM_IMAGEM, 2000);
        BancoFalso b = new BancoFalso();
        assertTrue(Entrada.esvaziar(pasta, "u1", b));
        assertEquals(1, b.itens.size());
    }

    @Test
    public void oQueUmaContaGuardouNaoVaiParaOutra() throws Exception {
        Entrada.guardar(pasta, "a1", "u1", "meu", SEM_IMAGEM, 1000);
        Entrada.guardar(pasta, "a2", "", "antes de entrar", SEM_IMAGEM, 2000);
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
}
