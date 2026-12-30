package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class RespostaReceiverTest {
    private static final String AV = "t1:av10:2027-01-18T09:00";

    private static JSONObject aviso() throws Exception {
        return new JSONObject().put("id", AV).put("tarefa", "t1").put("dias", 10).put("ancora", "2027-01-18T09:00")
            .put("titulo", "Em 10 dias: Ana").put("quando", Agenda.quandoEmMs("2027-01-08T09:00"))
            .put("quandoTexto", "2027-01-08T09:00").put("alarme", "um").put("plano", JSONObject.NULL).put("escolhido", 0);
    }

    @Test
    public void jaViNaoAplicaNaTarefa() throws Exception {
        JSONObject l = RespostaReceiver.linhaDoAviso(aviso(), "visto", null, 5000L);
        assertEquals(AV, l.getString("item"));
        assertEquals("2027-01-08T09:00", l.getString("quando"));
        assertEquals("visto", l.getString("resposta"));
        assertTrue(l.isNull("ate"));
        assertFalse(l.getBoolean("aplicar"));
        assertEquals(5000L, l.getLong("em"));
        assertFalse(l.has("lembrete"));
    }

    @Test
    public void amanhaLevaOAteEACopiaDoAvisoSemAplicar() throws Exception {
        JSONObject l = RespostaReceiver.linhaDoAviso(aviso(), "adiado", "2027-01-09T09:00", 5000L);
        assertEquals("adiado", l.getString("resposta"));
        assertEquals("2027-01-09T09:00", l.getString("ate"));
        assertEquals("2027-01-08T09:00", l.getString("quando"));
        assertFalse(l.getBoolean("aplicar"));
        JSONObject novo = l.getJSONObject("lembrete");
        assertEquals(AV, novo.getString("id"));
        assertEquals("t1", novo.getString("tarefa"));
        assertEquals(10, novo.getInt("dias"));
        assertEquals("2027-01-18T09:00", novo.getString("ancora"));
        assertEquals("2027-01-09T09:00", novo.getString("quandoTexto"));
        assertEquals(Agenda.quandoEmMs("2027-01-09T09:00"), novo.getLong("quando"));
        assertEquals(5000L, novo.getLong("escolhido"));
    }

    @Test
    public void amanhaAtualizaOsDiasDoTituloSemMudarOId() throws Exception {
        JSONObject novo = RespostaReceiver.linhaDoAviso(aviso(), "adiado", "2027-01-17T09:00", 5000L).getJSONObject("lembrete");
        assertEquals("Em 1 dia: Ana", novo.getString("titulo"));
        assertEquals(AV, novo.getString("id"));
        assertEquals("Em 9 dias: Ana",
            RespostaReceiver.linhaDoAviso(aviso(), "adiado", "2027-01-09T09:00", 5000L).getJSONObject("lembrete").getString("titulo"));
    }

    @Test
    public void aLinhaDeUmAvisoNaoMexeNaTarefa() throws Exception {
        JSONObject tarefa = new JSONObject().put("id", "t1").put("quando", "2027-01-18T09:00").put("feitoEm", JSONObject.NULL);
        JSONObject l = RespostaReceiver.linhaDoAviso(aviso(), "adiado", "2027-01-09T09:00", 5000L);
        JSONObject depois = Respostas.aplicar(tarefa, java.util.Collections.singletonList(l));
        assertEquals("2027-01-18T09:00", depois.getString("quando"));
        assertTrue(depois.isNull("feitoEm"));
    }
}
