package br.carlos.planodevoo;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

/** Os mesmos valores de testes/pagamentos.test.mjs e testes/apoio-financeiro.mjs. */
public class PagamentosTest {
    static JSONObject p(String id, String para, Object valor, String vencimento) throws Exception {
        return new JSONObject().put("id", id).put("financeiro", "pessoal").put("para", para).put("valor", valor)
            .put("vencimento", vencimento).put("ref", vencimento).put("pagoEm", JSONObject.NULL).put("lixoEm", JSONObject.NULL);
    }

    private static JSONArray fixture() throws Exception {
        return new JSONArray().put(p("p1", "Luz", 12000, "2027-01-05")).put(p("p2", "Aluguel", 150000, "2027-01-08"))
            .put(p("p3", "Internet", 9990, "2027-01-08")).put(p("p4", "Cartão", 45050, "2027-01-15"))
            .put(p("p5", "Seguro", JSONObject.NULL, "2027-01-12")).put(p("p6", "Água", 8000, "2027-01-16"))
            .put(p("p7", "Escola", 70000, "2027-01-03").put("pagoEm", "2027-01-03")).put(p("p8", "Gás", 5000, "2026-12-20"))
            .put(p("p9", "Condomínio", 60000, "2027-01-10").put("lixoEm", 1))
            .put(p("e1", "Contador", 30000, "2027-01-08").put("financeiro", "empresa"));
    }

    private static final long AGORA = Agenda.quandoEmMs("2027-01-08T08:00");

    private static Map<String, JSONObject> lembretes(JSONArray pags, Map<String, String> respostas, String hora) throws Exception {
        Map<String, JSONObject> m = new HashMap<>();
        for (JSONObject l : Pagamentos.lembretes(pags, new JSONArray(), TiposTest.fabrica(), respostas, AGORA, hora))
            m.put(l.getString("pagamento"), l);
        return m;
    }
    private static Map<String, JSONObject> lembretes(String hora) throws Exception {
        return lembretes(fixture(), Collections.<String, String>emptyMap(), hora);
    }

    @Test
    public void asOitoDoDiaOito() throws Exception {
        List<String> ids = new ArrayList<>();
        for (JSONObject l : lembretes("09:00").values()) ids.add(l.getString("id"));
        Collections.sort(ids);
        assertEquals(Arrays.asList("pag:e1:2027-01-08", "pag:p2:2027-01-08", "pag:p3:2027-01-08", "pag:p4:2027-01-15",
            "pag:p5:2027-01-12", "pag:p6:2027-01-16"), ids);
        JSONObject p2 = lembretes("09:00").get("p2");
        assertEquals("2027-01-08", p2.getString("vencimento"));
        assertEquals("Vence hoje: Aluguel · R$ 1.500,00", p2.getString("titulo"));
        assertEquals("2027-01-08T09:00", p2.getString("quandoTexto"));
        assertEquals(Agenda.quandoEmMs("2027-01-08T09:00"), p2.getLong("quando"));
        assertEquals("lembrete", p2.getString("alarme"));
        assertTrue(p2.getJSONObject("plano").has("passos"));
        assertEquals(0, p2.getInt("escolhido"));
        assertEquals("Vence hoje: Seguro", lembretes("09:00").get("p5").getString("titulo"));
        assertEquals("Vence hoje: Cartão · R$ 450,50", lembretes("09:00").get("p4").getString("titulo"));
    }

    @Test
    public void adiadoVoltaEVistoNaoToca() throws Exception {
        Map<String, String> r = new HashMap<>();
        r.put("pag:p1:2027-01-05@2027-01-05T09:00", "2027-01-08T09:00");
        r.put("pag:p2:2027-01-08@2027-01-08T09:00", "");
        Map<String, JSONObject> l = lembretes(fixture(), r, "09:00");
        assertEquals("Venceu 05/01: Luz · R$ 120,00", l.get("p1").getString("titulo"));
        assertEquals("2027-01-08T09:00", l.get("p1").getString("quandoTexto"));
        assertNull(l.get("p2"));
    }

    @Test
    public void aHoraEscolhidaEOCorteDoTitulo() throws Exception {
        Map<String, JSONObject> l = lembretes("07:30");
        assertNull(l.get("p2"));
        assertNull(l.get("p3"));
        assertNull(l.get("e1"));
        assertEquals("2027-01-12T07:30", l.get("p5").getString("quandoTexto"));
        StringBuilder longo = new StringBuilder();
        for (int i = 0; i < 200; i++) longo.append('a');
        JSONArray um = new JSONArray().put(p("p2", longo.toString(), 150000, "2027-01-08"));
        assertEquals(120, lembretes(um, Collections.<String, String>emptyMap(), "09:00").get("p2").getString("titulo").length());
    }

    @Test
    public void horaInvalidaValeNove() {
        assertEquals("07:30", Pagamentos.hora("07:30"));
        assertEquals("23:59", Pagamentos.hora("23:59"));
        for (String h : new String[]{null, "", "null", "7:30", "24:00", "09:60", "09:00:00"}) assertEquals("09:00", Pagamentos.hora(h));
    }

    @Test
    public void reaisComoNaPagina() {
        assertEquals("R$ 1.599,90", Pagamentos.reais(159990));
        assertEquals("R$ 0,05", Pagamentos.reais(5));
        assertEquals("R$ 1.234.567,89", Pagamentos.reais(123456789));
        assertEquals("-R$ 1,00", Pagamentos.reais(-100));
    }

    @Test
    public void idEVolta() {
        assertEquals("pag:p2:2027-01-08", Pagamentos.idDoAviso("p2", "2027-01-08"));
        assertArrayEquals(new String[]{"p2-20270208", "2027-02-08"}, Pagamentos.lerId(Pagamentos.idDoAviso("p2-20270208", "2027-02-08")));
        assertArrayEquals(new String[]{"a:b", "2027-01-08"}, Pagamentos.lerId("pag:a:b:2027-01-08"));
        assertNull(Pagamentos.lerId("t1:av3:2027-01-08"));
        assertNull(Pagamentos.lerId("pag:x"));
        assertNull(Pagamentos.lerId(null));
    }

    @Test
    public void vigenteSoAbertoNoMesmoDia() throws Exception {
        JSONObject c = p("p2", "Aluguel", 1, "2027-01-08");
        assertTrue(Pagamentos.vigente(c, "2027-01-08"));
        assertFalse(Pagamentos.vigente(c, "2027-01-09"));
        assertFalse(Pagamentos.vigente(null, "2027-01-08"));
        assertFalse(Pagamentos.vigente(p("p2", "A", 1, "2027-01-08").put("pagoEm", "2027-01-08"), "2027-01-08"));
        assertFalse(Pagamentos.vigente(p("p2", "A", 1, "2027-01-08").put("lixoEm", 5), "2027-01-08"));
    }

    @Test
    public void financeirosVivosDeFabrica() throws Exception {
        assertEquals(new HashSet<>(Arrays.asList("pessoal")), Pagamentos.financeirosVivos(new JSONObject()));
        assertEquals(new HashSet<>(Arrays.asList("pessoal")), Pagamentos.financeirosVivos(new JSONObject().put("financeiroHora", "08:00")));
    }

    @Test
    public void financeirosVivosSemLixoNemApagado() throws Exception {
        JSONObject cfg = new JSONObject().put("fin.empresa", new JSONObject().put("nome", "Empresa"))
            .put("fin.velho", new JSONObject().put("nome", "Velho").put("lixoEm", 5)).put("fin.foi", JSONObject.NULL)
            .put("rota.financeiro", "x");
        assertEquals(new HashSet<>(Arrays.asList("empresa")), Pagamentos.financeirosVivos(cfg));
        assertEquals(Collections.<String>emptySet(), Pagamentos.financeirosVivos(new JSONObject().put("fin.pessoal", JSONObject.NULL)));
    }

    /* ---------- o que vale nesta rodada do conferidor ---------- */
    private static JSONArray umaConta() throws Exception { return new JSONArray().put(p("p1", "Luz", 1, "2027-01-08")); }

    @Test
    public void configComHoraRecalculaNela() throws Exception {
        Pagamentos.Rodada r = Pagamentos.daRodada(new JSONObject().put("financeiroHora", "20:00"), umaConta());
        assertTrue(r.recalcular);
        assertEquals("20:00", r.hora);
        assertEquals(1, r.pagamentos.length());
        assertTrue(r.inteiros);
    }

    @Test
    public void configSemHoraRecalculaAsNove() throws Exception {
        for (JSONObject cfg : new JSONObject[]{new JSONObject(), new JSONObject().put("financeiroHora", "25:00")}) {
            Pagamentos.Rodada r = Pagamentos.daRodada(cfg, umaConta());
            assertTrue(r.recalcular);
            assertEquals("09:00", r.hora);
            assertEquals(1, r.pagamentos.length());
        }
    }

    @Test
    public void configTiraOFinanceiroApagado() throws Exception {
        Pagamentos.Rodada r = Pagamentos.daRodada(new JSONObject().put("fin.pessoal", JSONObject.NULL), umaConta());
        assertEquals(0, r.pagamentos.length());
        assertTrue(r.inteiros);
    }

    private static void mantemOArmado(Pagamentos.Rodada r) {
        assertFalse(r.recalcular);
        assertEquals(0, r.pagamentos.length());
        assertFalse(r.inteiros);  // a ausencia nao prova nada: o que toca continua
    }

    @Test
    public void configFalhouMantemPagamentosArmados() throws Exception { mantemOArmado(Pagamentos.daRodada(null, umaConta())); }

    @Test
    public void leituraDosPagamentosFalhouMantemPagamentosArmados() throws Exception {
        mantemOArmado(Pagamentos.daRodada(new JSONObject(), null));
    }

    @Test
    public void milPagamentosNaoProvamAusencia() throws Exception {
        JSONArray muitos = new JSONArray();
        for (int i = 0; i < 1000; i++) muitos.put(p("p" + i, "Luz", 1, "2027-01-08"));
        assertFalse(Pagamentos.daRodada(new JSONObject(), muitos).inteiros);
    }
}
