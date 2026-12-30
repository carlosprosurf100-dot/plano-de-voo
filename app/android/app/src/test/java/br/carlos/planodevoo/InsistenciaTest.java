package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import org.json.JSONObject;
import org.junit.Test;
import java.util.Collections;
import org.json.JSONArray;

public class InsistenciaTest {
    private static final String AV = "t1:av10:2027-01-18T09:00";

    private static JSONObject estado(String item) throws Exception {
        return new JSONObject().put("item", item).put("quando", "2027-01-08T09:00").put("quandoMs", 1000L).put("titulo", "Ana")
            .put("alarme", "um").put("plano", new JSONObject()).put("passo", 1).put("proximo", 2000L);
    }

    private static JSONObject doAviso() throws Exception {
        return estado(AV).put("tarefa", "t1").put("dias", 10).put("ancora", "2027-01-18T09:00");
    }

    @Test
    public void oLembreteDeUmAvisoContinuaSendoAviso() throws Exception {
        JSONObject l = Insistencia.lembreteDoEstado(doAviso());
        assertEquals(AV, l.getString("id"));
        assertEquals("t1", l.getString("tarefa"));
        assertEquals(10, l.getInt("dias"));
        assertEquals("2027-01-18T09:00", l.getString("ancora"));
        assertEquals("2027-01-08T09:00", l.getString("quandoTexto"));
        assertFalse(Insistencia.lembreteDoEstado(estado("t1")).has("tarefa"));
    }

    @Test
    public void tocandoLevaTarefaDiasEAncoraSoNoAviso() throws Exception {
        JSONObject t = Insistencia.resumoTocando(doAviso());
        assertEquals(AV, t.getString("item"));
        assertEquals("2027-01-08T09:00", t.getString("quando"));
        assertEquals("um", t.getString("alarme"));
        assertEquals("t1", t.getString("tarefa"));
        assertEquals(Integer.valueOf(10), t.get("dias"));
        assertEquals("2027-01-18T09:00", t.getString("ancora"));
        JSONObject comum = Insistencia.resumoTocando(estado("t1"));
        assertEquals(3, comum.length());
    }

    /* ---------- pagamentos ---------- */
    private static JSONObject doPagamento() throws Exception {
        return estado("pag:p2:2027-01-08").put("pagamento", "p2").put("vencimento", "2027-01-08").put("alarme", "lembrete");
    }

    @Test
    public void tocandoEOLembreteLevamPagamentoEVencimento() throws Exception {
        for (JSONObject o : new JSONObject[]{Insistencia.resumoTocando(doPagamento()), Insistencia.lembreteDoEstado(doPagamento())}) {
            assertEquals("p2", o.getString("pagamento"));
            assertEquals("2027-01-08", o.getString("vencimento"));
        }
    }

    private static Sequencia.Decisao noFundo(JSONArray itens, JSONArray pags, boolean lidos) throws Exception {
        return Insistencia.decisaoDoFundo(doPagamento(), ConferirWorker.porId(itens, pags), true, lidos,
            Collections.<String>emptySet(), Collections.<String>emptySet());
    }

    @Test
    public void pagamentoTocandoSobreviveAoConferidor() throws Exception {
        JSONArray pags = new JSONArray().put(PagamentosTest.p("p2", "Aluguel", 150000, "2027-01-08"));
        assertEquals(Sequencia.Decisao.SEGUE, noFundo(new JSONArray(), pags, true));
        assertEquals(Sequencia.Decisao.SEGUE, noFundo(new JSONArray(), new JSONArray(), false));  // leitura falhou
        assertEquals(Sequencia.Decisao.PARA, noFundo(new JSONArray(), new JSONArray(), true));    // pago ou apagado
    }

    @Test
    public void pagamentoDeFinanceiroApagadoNaoTocaNemSegue() throws Exception {
        JSONArray pags = new JSONArray().put(PagamentosTest.p("p2", "Aluguel", 150000, "2027-01-08").put("financeiro", "velho"));
        JSONObject cfg = new JSONObject().put("fin.pessoal", new JSONObject().put("nome", "Pessoal")).put("fin.velho", JSONObject.NULL);
        JSONArray vivos = Pagamentos.dosVivos(pags, Pagamentos.financeirosVivos(cfg));
        assertEquals(0, Agenda.lembretesDosItens(new JSONArray(), new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(),
            Collections.<String, String>emptyMap(), vivos, "09:00", Agenda.quandoEmMs("2027-01-08T08:00")).getJSONArray("lembretes").length());
        assertEquals(Sequencia.Decisao.PARA, noFundo(new JSONArray(), vivos, true));
        assertEquals(1, Pagamentos.dosVivos(pags, null).length());  // sem ler a configuracao, nenhum e tirado
    }
}
