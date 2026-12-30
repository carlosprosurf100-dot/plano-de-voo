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
import java.util.List;
import java.util.Map;

/** Os mesmos casos e valores de testes/antecipados.test.mjs: id, momento e textos tem de sair iguais aos da pagina. */
public class AntecipadosTest {
    static final String ANCORA = "2027-01-18T09:00";
    static final String AV10 = "t1:av10:2027-01-18T09:00", AV5 = "t1:av5:2027-01-18T09:00", AV1 = "t1:av1:2027-01-18T09:00";

    private static JSONArray j(Object... v) {
        JSONArray a = new JSONArray();
        for (Object o : v) a.put(o);
        return a;
    }
    private static JSONObject tarefa() throws Exception {
        return new JSONObject().put("id", "t1").put("titulo", "Aniversário da Ana").put("lista", "proximas")
            .put("quando", ANCORA).put("avisarAntes", j(10, 5, 1));
    }
    private static long ms(String texto) { return Agenda.quandoEmMs(texto); }
    private static Map<String, String> respostas(String... pares) {
        Map<String, String> m = new HashMap<>();
        for (int i = 0; i < pares.length; i += 2) m.put(pares[i], pares[i + 1]);
        return m;
    }
    private static List<JSONObject> tocar(JSONObject it, String agora, Map<String, String> r) throws Exception {
        return Antecipados.lembretes(j(it), new JSONArray(), TiposTest.fabrica(), r, ms(agora));
    }
    private static List<String> campo(List<JSONObject> l, String nome) {
        List<String> s = new ArrayList<>();
        for (JSONObject o : l) s.add(o.optString(nome));
        return s;
    }

    @Test public void adiadoTocaComOsDiasQueFaltamNoTitulo() throws Exception {
        JSONObject it = tarefa().put("avisarAntes", j(10));
        List<JSONObject> l = tocar(it, "2027-01-08T10:00", respostas(AV10 + "@2027-01-08T09:00", "2027-01-17T09:00"));
        assertEquals(Arrays.asList("Em 1 dia: Aniversário da Ana"), campo(l, "titulo"));
        assertEquals(Arrays.asList(AV10), campo(l, "id"));
    }

    @Test public void avisoNaoTocaAtrasadoAoReligar() throws Exception {
        JSONObject lembrete = new JSONObject().put("id", "t2").put("quandoTexto", "2027-01-08T09:00");
        JSONObject aviso = new JSONObject().put("id", AV10).put("tarefa", "t1").put("quandoTexto", "2027-01-08T09:00");
        JSONArray tocam = Agenda.atrasadosQueTocam(j(aviso, lembrete));
        assertEquals(1, tocam.length());
        assertEquals("t2", tocam.getJSONObject(0).getString("id"));
    }

    @Test public void normalizaOsDias() {
        assertEquals(Arrays.asList(10, 5, 1), Antecipados.normalizar(j(1, 10, 5, 10, "x", 0, 366, 2.5)));
        assertEquals(Arrays.asList(6, 5, 4, 3, 2), Antecipados.normalizar(j(1, 2, 3, 4, 5, 6)));
        for (Object v : new Object[]{null, JSONObject.NULL, "10", new JSONObject(), j(JSONObject.NULL)})
            assertEquals(Collections.<Integer>emptyList(), Antecipados.normalizar(v));
    }

    @Test public void ancoraEHora() throws Exception {
        assertEquals(ANCORA, Antecipados.ancora(tarefa()));
        assertEquals("09:00", Antecipados.hora(tarefa()));
        assertEquals("", Antecipados.ancora(new JSONObject()));
        assertEquals("2027-02-10", Antecipados.ancora(new JSONObject().put("quando", JSONObject.NULL).put("dia", "2027-02-10")));
        assertEquals("2027-01-31T09:00", Antecipados.momento(new JSONObject().put("dia", "2027-02-10"), 10));
        assertEquals("2027-02-09T18:30", Antecipados.momento(new JSONObject().put("prazo", "2027-02-10T18:30"), 1));
        assertEquals("07:15", Antecipados.hora(new JSONObject().put("quando", "2027-01-18T07:15").put("prazo", "2027-01-20T18:00")));
        assertEquals("18:00", Antecipados.hora(new JSONObject().put("quando", "2027-01-18").put("prazo", "2027-01-20T18:00")));
        assertEquals("", Antecipados.momento(new JSONObject(), 1));
    }

    @Test public void atravessaMesEAno() throws Exception {
        assertEquals("2027-02-28T09:00", Antecipados.momento(new JSONObject().put("dia", "2027-03-01"), 1));
        assertEquals("2028-02-29T09:00", Antecipados.momento(new JSONObject().put("dia", "2028-03-01"), 1));
        assertEquals("2026-12-26T09:00", Antecipados.momento(new JSONObject().put("dia", "2027-01-05"), 10));
    }

    @Test public void idDoAvisoVaiEVolta() {
        assertEquals(AV10, Antecipados.idDoAviso("t1", 10, ANCORA));
        assertArrayEquals(new String[]{"t1", "10", ANCORA}, Antecipados.lerId(AV10));
        assertArrayEquals(new String[]{"t1", "10", "2027-01-18"}, Antecipados.lerId("t1:av10:2027-01-18"));
        assertNull(Antecipados.lerId("t1"));
        assertNull(Antecipados.lerId(AV10 + "\n"));
        assertNull(Antecipados.lerId(null));
    }

    @Test public void segueOsAdiamentosAteOFim() {
        assertArrayEquals(new String[]{"2027-01-09T09:00", "1"}, Antecipados.momentoEfetivo(AV10, "2027-01-08T09:00",
            respostas(AV10 + "@2027-01-08T09:00", "2027-01-09T09:00", AV10 + "@2027-01-09T09:00", "")));
        assertArrayEquals(new String[]{"2027-01-08T09:00", "1"}, Antecipados.momentoEfetivo(AV10, "2027-01-08T09:00",
            respostas(AV10 + "@2027-01-08T09:00", "")));
        assertArrayEquals(new String[]{"2027-01-08T09:00", "0"}, Antecipados.momentoEfetivo(AV10, "2027-01-08T09:00",
            respostas(AV10 + "@2027-01-08T09:00", "2027-01-08T09:00")));
        assertArrayEquals(new String[]{"2027-01-08T09:00", "0"}, Antecipados.momentoEfetivo(AV10, "2027-01-08T09:00", respostas()));
    }

    @Test public void tresAvisosParaTocar() throws Exception {
        List<JSONObject> l = tocar(tarefa(), "2027-01-08T08:00", respostas());
        assertEquals(Arrays.asList(AV10, AV5, AV1), campo(l, "id"));
        assertEquals(Arrays.asList("2027-01-08T09:00", "2027-01-13T09:00", "2027-01-17T09:00"), campo(l, "quandoTexto"));
        assertEquals(Arrays.asList("Em 10 dias: Aniversário da Ana", "Em 5 dias: Aniversário da Ana", "Em 1 dia: Aniversário da Ana"), campo(l, "titulo"));
        JSONObject a = l.get(0);
        assertEquals("t1", a.getString("tarefa"));
        assertEquals(10, a.get("dias"));
        assertEquals(ANCORA, a.getString("ancora"));
        assertEquals(ms("2027-01-08T09:00"), a.getLong("quando"));
        assertEquals("lembrete", a.getString("alarme"));
        assertEquals(TiposTest.fabrica().getJSONObject("lembrete").toString(), a.getJSONObject("plano").toString());
        assertEquals(0, a.getInt("escolhido"));
        assertEquals(10, a.length());
    }

    @Test public void umAvisoSoNaoTemPlano() throws Exception {
        JSONObject a = tocar(tarefa().put("alarme", "um"), "2027-01-08T08:00", respostas()).get(0);
        assertEquals("um", a.getString("alarme"));
        assertTrue(a.isNull("plano"));
        assertTrue(a.has("plano"));
    }

    @Test public void tituloCortadoEm120() throws Exception {
        String longo = new String(new char[200]).replace('\0', 'a');
        assertEquals(120, tocar(tarefa().put("titulo", longo), "2027-01-08T08:00", respostas()).get(0).getString("titulo").length());
    }

    /** As mesmas cadeias que a pagina gera (conferidas rodando src/antecipados.js). */
    @Test public void mesmasCadeiasDaPagina() throws Exception {
        String[][] casos = {
            {"dia", "2027-02-10", "10", "t:av10:2027-02-10", "2027-01-31T09:00"},
            {"prazo", "2027-02-10T18:30", "1", "t:av1:2027-02-10T18:30", "2027-02-09T18:30"},
            {"dia", "2027-03-01", "1", "t:av1:2027-03-01", "2027-02-28T09:00"},
            {"dia", "2028-03-01", "1", "t:av1:2028-03-01", "2028-02-29T09:00"},
            {"dia", "2027-01-05", "10", "t:av10:2027-01-05", "2026-12-26T09:00"},
        };
        for (String[] c : casos) {
            JSONObject it = new JSONObject().put("id", "t").put("titulo", "B").put("lista", "proximas").put(c[0], c[1])
                .put("avisarAntes", j(Integer.parseInt(c[2])));
            JSONObject a = tocar(it, "2026-12-01T08:00", respostas()).get(0);
            assertEquals(c[3], a.getString("id"));
            assertEquals(c[4], a.getString("quandoTexto"));
        }
        JSONObject soData = tarefa().put("quando", "2027-01-18").put("prazo", "2027-01-20T18:00").put("avisarAntes", j(2));
        JSONObject a = tocar(soData, "2027-01-01T08:00", respostas()).get(0);
        assertEquals("t1:av2:2027-01-18", a.getString("id"));
        assertEquals("2027-01-16T18:00", a.getString("quandoTexto"));
    }

    @Test public void alcancadoNaoToca() throws Exception {
        assertEquals(Arrays.asList(AV5, AV1), campo(tocar(tarefa(), "2027-01-08T10:00", respostas()), "id"));
        assertEquals(Arrays.asList(AV1), campo(tocar(tarefa(), "2027-01-15T10:00", respostas()), "id"));
    }

    @Test public void adiadoTocaDeNovo() throws Exception {
        List<JSONObject> l = tocar(tarefa(), "2027-01-08T10:00", respostas(AV10 + "@2027-01-08T09:00", "2027-01-09T09:00"));
        assertEquals(Arrays.asList(AV10, AV5, AV1), campo(l, "id"));
        assertEquals("2027-01-09T09:00", l.get(0).getString("quandoTexto"));
        assertEquals(ms("2027-01-09T09:00"), l.get(0).getLong("quando"));
    }

    @Test public void adiadoAlemDoProximoNaoToca() throws Exception {
        assertEquals(Arrays.asList(AV5, AV1), campo(tocar(tarefa(), "2027-01-08T10:00",
            respostas(AV10 + "@2027-01-08T09:00", "2027-01-14T09:00")), "id"));
    }

    @Test public void jaViPara() throws Exception {
        assertEquals(Arrays.asList(AV5, AV1), campo(tocar(tarefa(), "2027-01-08T10:00",
            respostas(AV10 + "@2027-01-08T09:00", "")), "id"));
    }

    @Test public void noDiaDaTarefaSome() throws Exception {
        assertTrue(tocar(tarefa(), "2027-01-18T07:00", respostas()).isEmpty());
    }

    @Test public void concluidaLixoAnotacaoPassoEItemDeListaNaoAvisam() throws Exception {
        for (JSONObject it : new JSONObject[]{tarefa().put("feitoEm", 1L), tarefa().put("lista", "lixo"),
                tarefa().put("lista", "referencia"), tarefa().put("lista", "passo"), tarefa().put("lista", "colecao")})
            assertTrue(it.toString(), tocar(it, "2027-01-08T10:00", respostas()).isEmpty());
    }

    @Test public void dataNovaRecomeca() throws Exception {
        List<JSONObject> l = tocar(tarefa().put("quando", "2027-01-25T09:00"), "2027-01-08T10:00", respostas(AV10 + "@2027-01-08T09:00", ""));
        assertEquals("t1:av10:2027-01-25T09:00", l.get(0).getString("id"));
        assertEquals("2027-01-15T09:00", l.get(0).getString("quandoTexto"));
    }

    @Test public void nuncaQuebraComLixoNoCampo() throws Exception {
        for (Object v : new Object[]{"10", new JSONObject(), j(JSONObject.NULL)})
            assertTrue(tocar(tarefa().put("avisarAntes", v), "2027-01-08T08:00", respostas()).isEmpty());
        assertTrue(tocar(tarefa().put("quando", "amanha"), "2027-01-08T08:00", respostas()).isEmpty());
        assertTrue(Antecipados.lembretes(null, null, TiposTest.fabrica(), respostas(), 0).isEmpty());
    }

    @Test public void adiarRespeitaODiaDaTarefa() {
        java.util.TimeZone sp = SequenciaTest.SP;
        assertEquals("2027-01-09T09:00", Antecipados.adiarPara("2027-01-08T09:00", ANCORA, "amanha", SequenciaTest.ms("2027-01-08T10:00:00"), sp));
        assertEquals("2027-01-09T18:30", Antecipados.adiarPara("2027-01-08T18:30", ANCORA, "amanha", SequenciaTest.ms("2027-01-08T19:00:00"), sp));
        assertEquals("2027-01-09T09:00", Antecipados.adiarPara("2027-01-08", ANCORA, "amanha", SequenciaTest.ms("2027-01-08T10:00:00"), sp));
        assertNull(Antecipados.adiarPara("2027-01-17T09:00", ANCORA, "amanha", SequenciaTest.ms("2027-01-17T10:00:00"), sp));
        assertNull(Antecipados.adiarPara("2027-01-08T09:00", ANCORA, "10", SequenciaTest.ms("2027-01-08T10:00:00"), sp));
    }

    @Test public void podeAmanha() throws Exception {
        JSONObject l = new JSONObject().put("quandoTexto", "2027-01-08T09:00").put("ancora", ANCORA);
        assertTrue(Antecipados.podeAmanha(l, SequenciaTest.ms("2027-01-08T10:00:00"), SequenciaTest.SP));
        assertFalse(Antecipados.podeAmanha(l, SequenciaTest.ms("2027-01-17T10:00:00"), SequenciaTest.SP));
        assertFalse(Antecipados.podeAmanha(new JSONObject(), SequenciaTest.ms("2027-01-08T10:00:00"), SequenciaTest.SP));
    }

    @Test public void vigente() throws Exception {
        assertTrue(Antecipados.vigente(tarefa(), 10, ANCORA, "2027-01-10"));
        assertFalse(Antecipados.vigente(tarefa().put("quando", "2027-01-19T09:00"), 10, ANCORA, "2027-01-10"));
        assertFalse(Antecipados.vigente(tarefa().put("avisarAntes", j(5)), 10, ANCORA, "2027-01-10"));
        assertFalse(Antecipados.vigente(tarefa(), 10, ANCORA, "2027-01-18"));
        assertFalse(Antecipados.vigente(tarefa().put("feitoEm", 1L), 10, ANCORA, "2027-01-10"));
        assertFalse(Antecipados.vigente(tarefa().put("lista", "referencia"), 10, ANCORA, "2027-01-10"));
        assertFalse(Antecipados.vigente(null, 10, ANCORA, "2027-01-10"));
    }

    @Test public void tarefaDeEEhAviso() throws Exception {
        assertEquals("t1", Antecipados.tarefaDe(new JSONObject().put("tarefa", "t1").put("id", AV10)));
        assertEquals("a", Antecipados.tarefaDe(new JSONObject().put("tarefa", "").put("id", "a")));
        assertEquals("b", Antecipados.tarefaDe(new JSONObject().put("item", "b")));
        assertTrue(Antecipados.ehAviso(new JSONObject().put("tarefa", "t1")));
        assertFalse(Antecipados.ehAviso(new JSONObject().put("tarefa", "")));
        assertFalse(Antecipados.ehAviso(new JSONObject().put("tarefa", JSONObject.NULL)));
        assertFalse(Antecipados.ehAviso(new JSONObject().put("id", "a")));
        assertFalse(Antecipados.ehAviso(null));
    }
}
