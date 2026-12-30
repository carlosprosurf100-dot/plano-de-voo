package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

public class NuvemTest {
    private static final String AV = "t1:av10:2027-01-18T09:00";

    private static JSONObject linha(String item, String quando, String resposta, Object ate) throws Exception {
        return new JSONObject().put("item", item).put("quando", quando).put("resposta", resposta).put("ate", ate);
    }

    @Test
    public void mapaDeAvisosGuardaOAteDoAdiadoEVazioNoResto() throws Exception {
        Map<String, String> m = Nuvem.mapaDeAvisos(new JSONArray()
            .put(linha(AV, "2027-01-08T09:00", "adiado", "2027-01-09T09:00"))
            .put(linha(AV, "2027-01-09T09:00", "visto", JSONObject.NULL))
            .put(linha("t2:av1:2027-02-10", "2027-02-09T09:00", "encerrado", "2027-02-09T10:00")));
        Map<String, String> esperado = new HashMap<>();
        esperado.put(AV + "@2027-01-08T09:00", "2027-01-09T09:00");
        esperado.put(AV + "@2027-01-09T09:00", "");
        esperado.put("t2:av1:2027-02-10@2027-02-09T09:00", "");
        assertEquals(esperado, m);
    }

    @Test
    public void mapaDeAvisosFicaComAMaisNovaEIgnoraOQueNaoEAviso() throws Exception {
        // o banco devolve da mais nova para a mais velha: vale a primeira, como na pagina
        Map<String, String> m = Nuvem.mapaDeAvisos(new JSONArray()
            .put(linha(AV, "2027-01-08T09:00", "visto", JSONObject.NULL))
            .put(linha(AV, "2027-01-08T09:00", "adiado", "2027-01-09T09:00"))
            .put(linha("t1", "2027-01-18T09:00", "adiado", "2027-01-19T09:00")));
        assertEquals(1, m.size());
        assertEquals("", m.get(AV + "@2027-01-08T09:00"));
    }

    @Test
    public void somarAvisosJuntaAsDesteCelularSemPassarPorCimaDoBanco() throws Exception {
        Map<String, String> m = new HashMap<>();
        m.put(AV + "@2027-01-08T09:00", "");
        Nuvem.somarAvisos(m, Arrays.asList(
            linha(AV, "2027-01-08T09:00", "adiado", "2027-01-09T09:00"),
            linha(AV, "2027-01-09T09:00", "adiado", "2027-01-10T09:00"),
            linha("t1", "2027-01-18T09:00", "feito", JSONObject.NULL)));
        assertEquals(2, m.size());
        assertEquals("", m.get(AV + "@2027-01-08T09:00"));
        assertEquals("2027-01-10T09:00", m.get(AV + "@2027-01-09T09:00"));
    }

    @Test
    public void somarPagamentosSoPagamentos() throws Exception {
        String pag = "pag:p1:2027-01-05";
        Map<String, String> m = new HashMap<>();
        m.put(pag + "@2027-01-05T09:00", "");
        Nuvem.somarPagamentos(m, Arrays.asList(
            linha(pag, "2027-01-05T09:00", "adiado", "2027-01-09T09:00"),
            linha(pag, "2027-01-08T09:00", "adiado", "2027-01-09T09:00"),
            linha(pag, "2027-01-09T09:00", "feito", JSONObject.NULL),
            linha(AV, "2027-01-08T09:00", "visto", JSONObject.NULL),
            linha("t1", "2027-01-18T09:00", "feito", JSONObject.NULL)));
        assertEquals(3, m.size());
        assertEquals("", m.get(pag + "@2027-01-05T09:00"));
        assertEquals("2027-01-09T09:00", m.get(pag + "@2027-01-08T09:00"));
        assertEquals("", m.get(pag + "@2027-01-09T09:00"));
    }
}
