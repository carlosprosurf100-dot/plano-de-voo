package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;
import java.util.HashSet;

public class AgendaTest {
    private static JSONObject l(String id, long quando) throws Exception {
        return new JSONObject().put("id", id).put("titulo", id).put("quando", quando);
    }
    private static String ids(JSONArray a) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < a.length(); i++) s.append(a.optJSONObject(i).optString("id")).append(",");
        return s.toString();
    }

    @Test
    public void lembreteCriadoOfflineSobreviveAoConferidor() throws Exception {
        // o banco ainda nao tem "novo" (esta na fila do celular); a pagina ja o armou
        JSONArray banco = new JSONArray().put(l("velho", 100));
        JSONArray pagina = new JSONArray().put(l("velho", 100)).put(l("novo", 200));
        JSONArray r = Agenda.mesclar(banco, pagina, new HashSet<>(Arrays.asList("novo")));
        assertEquals("velho,novo,", ids(r));
    }

    @Test
    public void lembreteConcluidoOfflineNaoVoltaATocar() throws Exception {
        // concluido no celular sem rede: o banco ainda o tem, a pagina nao
        JSONArray banco = new JSONArray().put(l("feito", 100)).put(l("outro", 300));
        JSONArray pagina = new JSONArray().put(l("outro", 300));
        JSONArray r = Agenda.mesclar(banco, pagina, new HashSet<>(Arrays.asList("feito")));
        assertEquals("outro,", ids(r));
    }

    @Test
    public void semPendenciasValeOBanco() throws Exception {
        JSONArray banco = new JSONArray().put(l("b", 300)).put(l("a", 100));
        JSONArray pagina = new JSONArray().put(l("antigo", 50));
        assertEquals("a,b,", ids(Agenda.mesclar(banco, pagina, new HashSet<>())));
    }
}
