package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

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
import java.util.HashSet;
import java.util.List;

public class RespostasTest {
    private static final String HORA = "2026-12-01T10:00";
    @Rule public TemporaryFolder tmp = new TemporaryFolder();
    private File pasta;

    private static final class EnvioFalso implements Respostas.Envio {
        final List<JSONObject> mandadas = new ArrayList<>();
        IOException erro;
        String itemRecusado;

        @Override
        public void mandar(JSONObject linha) throws Exception {
            if (erro != null) throw erro;
            if (linha.getString("item").equals(itemRecusado)) throw new Entrada.Recusado("400");
            mandadas.add(linha);
        }
    }

    @Before
    public void prepara() throws Exception { pasta = new File(tmp.getRoot(), "respostas"); }

    private static JSONObject linha(String item, String resposta, long em) throws Exception {
        return new JSONObject().put("dono", "u1").put("item", item).put("quando", HORA).put("resposta", resposta)
            .put("ate", JSONObject.NULL).put("aplicar", !"visto".equals(resposta)).put("em", em);
    }

    @Test
    public void semInternetEsperaESobeUmaVezSo() throws Exception {
        assertTrue(Respostas.guardar(pasta, linha("a", "feito", 1000)));
        EnvioFalso e = new EnvioFalso();
        e.erro = new IOException("sem rede");
        assertFalse(Respostas.esvaziar(pasta, "u1", e));
        assertEquals(1, Respostas.pendentes(pasta).size());
        e.erro = null;
        assertTrue(Respostas.esvaziar(pasta, "u1", e));
        assertTrue(Respostas.esvaziar(pasta, "u1", e));
        assertEquals(1, e.mandadas.size());
        assertEquals("u1", e.mandadas.get(0).getString("dono"));
        assertFalse(e.mandadas.get(0).getString("id").isEmpty());
        assertEquals(0, Respostas.pendentes(pasta).size());
    }

    @Test
    public void oMesmoIdEhUsadoEmTodasAsTentativas() throws Exception {
        Respostas.guardar(pasta, linha("a", "feito", 1000));
        String id = Respostas.pendentes(pasta).get(0).getString("id");
        assertEquals(id, Respostas.pendentes(pasta).get(0).getString("id"));
        EnvioFalso e = new EnvioFalso();
        Respostas.esvaziar(pasta, "u1", e);
        assertEquals(id, e.mandadas.get(0).getString("id"));
    }

    @Test
    public void toqueDuploGeraUmaRespostaSo() throws Exception {
        assertTrue(Respostas.guardar(pasta, linha("a", "feito", 1000)));
        assertFalse(Respostas.guardar(pasta, linha("a", "feito", 1001)));
        assertFalse(Respostas.guardar(pasta, linha("a", "visto", 1002)));
        assertTrue(Respostas.guardar(pasta, linha("a", "feito", 1003).put("quando", "2026-12-01T10:14")));
        assertTrue(Respostas.guardar(pasta, linha("b", "visto", 1004)));
        assertEquals(new HashSet<>(Arrays.asList("a@" + HORA, "a@2026-12-01T10:14", "b@" + HORA)), Respostas.chaves(Respostas.pendentes(pasta)));
    }

    @Test
    public void saemNaOrdemEmQueForamDadas() throws Exception {
        Respostas.guardar(pasta, linha("b", "visto", 2000));
        Respostas.guardar(pasta, linha("a", "visto", 1000));
        assertEquals("a", Respostas.pendentes(pasta).get(0).getString("item"));
    }

    @Test
    public void recusadaVaiParaAQuarentenaEAFilaSegue() throws Exception {
        Respostas.guardar(pasta, linha("ruim", "feito", 1000));
        Respostas.guardar(pasta, linha("boa", "feito", 2000));
        EnvioFalso e = new EnvioFalso();
        e.itemRecusado = "ruim";
        assertTrue(Respostas.esvaziar(pasta, "u1", e));
        assertEquals("boa", e.mandadas.get(0).getString("item"));
        assertEquals(0, Respostas.pendentes(pasta).size());
        assertEquals(1, new File(pasta, "recusados").list().length);
    }

    @Test
    public void arquivoQuebradoNaoTrava() throws Exception {
        Respostas.guardar(pasta, linha("boa", "feito", 2000));
        Files.write(new File(pasta, "0000000000001-x.json").toPath(), "{quebrado".getBytes());
        assertEquals(1, Respostas.pendentes(pasta).size());
        EnvioFalso e = new EnvioFalso();
        assertTrue(Respostas.esvaziar(pasta, "u1", e));
        assertEquals(1, e.mandadas.size());
    }

    @Test
    public void respostaDeOutraContaEspera() throws Exception {
        Respostas.guardar(pasta, linha("a", "feito", 1000));
        Respostas.guardar(pasta, linha("b", "feito", 2000).put("dono", "u2"));
        EnvioFalso e = new EnvioFalso();
        assertTrue(Respostas.esvaziar(pasta, "u2", e));
        assertEquals(1, e.mandadas.size());
        assertEquals("b", e.mandadas.get(0).getString("item"));
        assertEquals(1, Respostas.pendentes(pasta).size());
        assertEquals(0, Respostas.daConta(Respostas.pendentes(pasta), "u2").size());
    }

    @Test
    public void respostaEnviadaAindaValePor24HorasNoCelular() throws Exception {
        // a pagina pode acordar com dados velhos, depois de a resposta ja ter subido
        long agora = System.currentTimeMillis();
        Respostas.guardar(pasta, linha("a", "feito", agora));
        Respostas.esvaziar(pasta, "u1", new EnvioFalso());
        Respostas.guardar(pasta, linha("b", "visto", agora + 1));
        assertEquals(1, Respostas.pendentes(pasta).size());
        assertEquals(new HashSet<>(Arrays.asList("a@" + HORA, "b@" + HORA)), Respostas.chaves(Respostas.recentes(pasta, agora + 1000)));
        assertFalse("toque atrasado na mesma notificacao", Respostas.guardar(pasta, linha("a", "visto", agora + 5)));
        EnvioFalso de_novo = new EnvioFalso();
        assertTrue(Respostas.esvaziar(pasta, "u1", de_novo));
        assertEquals(1, de_novo.mandadas.size());  // a enviada nao sobe outra vez
        assertEquals(0, Respostas.recentes(pasta, agora + 25L * 3600 * 1000).size());
        assertEquals(0, new File(pasta, "enviadas").list().length);  // as vencidas somem do celular
    }

    @Test
    public void respostaDadaComOLoginPerdidoValeESobeQuandoEleEntraDeNovo() throws Exception {
        Respostas.guardar(pasta, linha("a", "feito", 1000).put("dono", ""));
        assertFalse("toque repetido depois de entrar", Respostas.guardar(pasta, linha("a", "visto", 1001)));
        assertEquals(1, Respostas.daConta(Respostas.pendentes(pasta), "u1").size());
        EnvioFalso e = new EnvioFalso();
        assertTrue(Respostas.esvaziar(pasta, "u1", e));
        assertEquals("u1", e.mandadas.get(0).getString("dono"));  // o banco so aceita linha com dono
        assertEquals(0, Respostas.pendentes(pasta).size());
    }

    @Test
    public void respostaQueSobeNoMeioDaLeituraNaoEscapa() throws Exception {
        // recentes() le duas pastas. Se lesse as enviadas primeiro, uma resposta movida no meio escaparia das duas.
        long agora = System.currentTimeMillis();
        for (int k = 0; k < 40; k++) Respostas.guardar(pasta, linha("i" + k, "visto", agora + k));
        Thread envio = new Thread(() -> Respostas.esvaziar(pasta, "u1", new EnvioFalso()));
        envio.start();
        while (envio.isAlive()) assertEquals(40, Respostas.chaves(Respostas.recentes(pasta, agora + 100)).size());
        envio.join();
        assertEquals("sem repetir", 40, Respostas.recentes(pasta, agora + 100).size());
    }

    @Test
    public void respostaPendenteAntigaNuncaSome() throws Exception {
        Respostas.guardar(pasta, linha("a", "feito", 1000));
        assertEquals(1, Respostas.recentes(pasta, System.currentTimeMillis()).size());
    }

    @Test
    public void oQueSobeNaoLevaOLembreteGuardadoJunto() throws Exception {
        Respostas.guardar(pasta, linha("a", "adiado", 1000).put("ate", "2026-12-01T10:14").put("lembrete", new JSONObject().put("id", "a")));
        EnvioFalso e = new EnvioFalso();
        Respostas.esvaziar(pasta, "u1", e);
        assertFalse(e.mandadas.get(0).has("lembrete"));
        assertTrue(Respostas.recentes(pasta, 2000).get(0).has("lembrete"));
    }

    @Test
    public void pastaQueAindaNaoExisteEhFilaVazia() throws Exception {
        assertEquals(0, Respostas.pendentes(pasta).size());
        assertTrue(Respostas.esvaziar(pasta, "u1", new EnvioFalso()));
    }

    /* ---------- a resposta que ainda nao subiu vale por cima do que o banco diz ---------- */
    private static JSONObject item(Object... mudancas) throws Exception {
        JSONObject i = new JSONObject().put("id", "a").put("titulo", "x").put("quando", HORA).put("feitoEm", JSONObject.NULL).put("mudado", 1000);
        for (int k = 0; k < mudancas.length; k += 2) i.put((String) mudancas[k], mudancas[k + 1]);
        return i;
    }
    private static JSONObject marcas(String qual, long v) throws Exception { return new JSONObject().put(qual, v); }

    @Test
    public void adiarSemInternetValePorCimaDaHoraAntigaDoBanco() throws Exception {
        JSONObject antes = item();
        JSONObject x = Respostas.aplicar(antes, Arrays.asList(linha("a", "adiado", 3000).put("ate", "2026-12-01T10:14")));
        assertEquals("2026-12-01T10:14", x.getString("quando"));
        assertEquals(3000, x.getJSONObject("marcas").getLong("quando"));
        assertEquals(1000, x.getLong("mudado"));
        assertEquals(HORA, antes.getString("quando"));  // nao mexe no original
        JSONObject e = Sequencia.nova(SequenciaTest.lembrete(SequenciaTest.padrao("urgente"), SequenciaTest.T0).put("quandoTexto", "2026-12-01T10:14"), SequenciaTest.T0);
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, x.put("lista", "proximas").put("alarme", "urgente"), true, false));
    }

    @Test
    public void mesmasRegrasDoBanco() throws Exception {
        List<JSONObject> adiadosEFeito = Arrays.asList(linha("a", "feito", 2000), linha("a", "adiado", 3000).put("ate", "2026-12-01T10:14"));
        assertEquals("feito dado antes vence o adiar", 2000, Respostas.aplicar(item(), adiadosEFeito).getLong("feitoEm"));
        JSONObject jaAdiada = Respostas.aplicar(item("quando", "2026-12-01T10:14", "marcas", marcas("quando", 3000)), Arrays.asList(linha("a", "feito", 2000)));
        assertEquals(2000, jaAdiada.getLong("feitoEm"));
        assertTrue("reaberta depois", Respostas.aplicar(item("marcas", marcas("feito", 5000)), Arrays.asList(linha("a", "feito", 2000))).isNull("feitoEm"));
        assertTrue("data trocada a mao depois", Respostas.aplicar(item("marcas", marcas("quandoMao", 5000)), Arrays.asList(linha("a", "feito", 2000))).isNull("feitoEm"));
        assertEquals("outra hora", "2026-12-01T11:00", Respostas.aplicar(item("quando", "2026-12-01T11:00"), Arrays.asList(linha("a", "adiado", 3000).put("ate", "z"))).getString("quando"));
        assertTrue("visto nao mexe", Respostas.aplicar(item(), Arrays.asList(linha("a", "visto", 3000))).isNull("marcas"));
        assertTrue("de outra tarefa", Respostas.aplicar(item(), Arrays.asList(linha("b", "feito", 3000))).isNull("feitoEm"));
    }
}
