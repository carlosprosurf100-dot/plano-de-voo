package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import org.json.JSONObject;
import org.junit.Test;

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
}
