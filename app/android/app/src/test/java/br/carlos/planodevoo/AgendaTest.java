package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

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
    public void widgetContaODiaSemHora() throws Exception {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        String hoje = f.format(new Date()), ontem = f.format(new Date(System.currentTimeMillis() - 86400000L)), depois = "2099-01-01";
        JSONArray itens = new JSONArray()
            .put(new JSONObject().put("lista", "proximas").put("dia", hoje))
            .put(new JSONObject().put("lista", "proximas").put("dia", ontem))
            .put(new JSONObject().put("lista", "proximas").put("dia", hoje).put("hoje", hoje).put("quando", hoje + "T10:00"))  // conta uma vez
            .put(new JSONObject().put("lista", "proximas").put("dia", depois))
            .put(new JSONObject().put("lista", "proximas").put("dia", JSONObject.NULL))
            .put(new JSONObject().put("lista", "referencia").put("dia", hoje))
            .put(new JSONObject().put("lista", "proximas").put("dia", hoje).put("feitoEm", 5L));
        assertEquals(3, Agenda.paraHoje(itens));
    }

    @Test
    public void widgetContaOPrazoQueVenceu() throws Exception {
        JSONArray itens = new JSONArray()
            .put(new JSONObject().put("lista", "proximas").put("prazo", "2000-01-01"))
            .put(new JSONObject().put("lista", "proximas").put("prazo", "2000-01-01T09:00"))
            .put(new JSONObject().put("lista", "proximas").put("prazo", "2999-01-01"))
            .put(new JSONObject().put("lista", "proximas").put("prazo", "2000-01-01").put("feitoEm", 5L));
        assertEquals(2, Agenda.paraHoje(itens));
    }

    @Test
    public void widgetNaoContaOPrazoDoUmDia() throws Exception {
        String hoje = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONArray itens = new JSONArray()
            .put(new JSONObject().put("lista", "umdia").put("prazo", "2000-01-01"))  // Um dia, talvez: o prazo fica guardado e nao puxa
            .put(new JSONObject().put("lista", "umdia").put("prazo", hoje))
            .put(new JSONObject().put("lista", "umdia").put("prazo", "2000-01-01").put("dia", hoje))  // o dia marcado continua valendo
            .put(new JSONObject().put("lista", "entrada").put("prazo", "2000-01-01"));
        assertEquals(2, Agenda.paraHoje(itens));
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

    /* ---------- avisos insistentes ---------- */
    private static final Set<String> NINGUEM = Collections.emptySet();
    private static final long AGORA = System.currentTimeMillis() / 60000 * 60000;
    private static String em(long minutos) { return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US).format(new Date(AGORA + minutos * 60000)); }
    private static JSONObject item(String id, String quando, Object... mais) throws Exception {
        JSONObject i = new JSONObject().put("id", id).put("titulo", "T " + id).put("quando", quando).put("feitoEm", JSONObject.NULL)
            .put("lista", "proximas").put("criado", 1).put("alarme", "urgente");
        for (int k = 0; k < mais.length; k += 2) i.put((String) mais[k], mais[k + 1]);
        return i;
    }
    private static JSONObject grupos(Set<String> respondidos, JSONObject... itens) throws Exception {
        JSONArray a = new JSONArray();
        for (JSONObject i : itens) a.put(i);
        return Agenda.lembretesDosItens(a, new JSONArray(), TiposTest.fabrica(), respondidos, AGORA);
    }

    @Test
    public void oLembreteLevaTudoQueOAvisoPrecisa() throws Exception {
        JSONObject l = grupos(NINGUEM, item("a", em(5), "marcas", new JSONObject().put("quando", 77))).getJSONArray("lembretes").getJSONObject(0);
        assertEquals("a", l.getString("id"));
        assertEquals("T a", l.getString("titulo"));
        assertEquals(AGORA + 5 * 60000, l.getLong("quando"));
        assertEquals(em(5), l.getString("quandoTexto"));
        assertEquals("urgente", l.getString("alarme"));
        assertEquals(14, l.getJSONObject("plano").getJSONArray("passos").length());
        assertEquals(77, l.getLong("escolhido"));
        JSONObject um = grupos(NINGUEM, item("b", em(5), "alarme", JSONObject.NULL)).getJSONArray("lembretes").getJSONObject(0);
        assertTrue(um.isNull("plano"));
        assertEquals("um", um.getString("alarme"));
        assertEquals(1, um.getLong("escolhido"));
    }

    @Test
    public void futurosEVencidosFicamSeparados() throws Exception {
        JSONObject g = grupos(new HashSet<>(Arrays.asList("respondida@" + em(-5))),
            item("futuro", em(5)), item("venceu", em(-5)), item("velha", em(-721)), item("quase", em(-719)), item("um", em(-5), "alarme", "um"),
            item("feita", em(-5), "feitoEm", 9), item("respondida", em(-5)), item("tarde", em(-5), "marcas", new JSONObject().put("quando", AGORA)),
            item("lixo", em(5), "lista", "lixo"), item("semdata", "", "alarme", "urgente"));
        assertEquals("futuro,", ids(g.getJSONArray("lembretes")));
        assertEquals("quase,venceu,", ids(g.getJSONArray("vencidos")));
    }

    private static JSONObject resposta(String item, String quando, String qual, String ate, JSONObject lembrete) throws Exception {
        return new JSONObject().put("item", item).put("quando", quando).put("resposta", qual).put("aplicar", !"visto".equals(qual))
            .put("ate", ate == null ? JSONObject.NULL : ate).put("em", 1).put("lembrete", lembrete == null ? JSONObject.NULL : lembrete);
    }
    private static JSONObject lembrete(String id, long minutos) throws Exception {
        return new JSONObject().put("id", id).put("titulo", id).put("quando", AGORA + minutos * 60000).put("quandoTexto", em(minutos));
    }

    @Test
    public void adiarSemInternetNaoPerdeOAlarmeNovo() throws Exception {
        List<JSONObject> locais = Arrays.asList(resposta("a", em(-1), "adiado", em(10), lembrete("a", 10)));
        JSONArray daPagina = new JSONArray().put(lembrete("b", 5)).put(lembrete("c", 20));  // a pagina ainda nao sabe do Adiar
        assertEquals("b,a,c,", ids(Agenda.comLocais(daPagina, locais, AGORA)));
        assertEquals("a,", ids(Agenda.comLocais(new JSONArray().put(lembrete("a", 10)), locais, AGORA)));  // ja sabe: nao duplica
    }

    @Test
    public void lembreteJaRespondidoNaoVolta() throws Exception {
        List<JSONObject> locais = Arrays.asList(resposta("a", em(-1), "adiado", em(10), lembrete("a", 10)), resposta("a", em(10), "feito", null, null),
            resposta("b", em(5), "visto", null, null));
        assertEquals("c,", ids(Agenda.comLocais(new JSONArray().put(lembrete("a", 10)).put(lembrete("b", 5)).put(lembrete("c", 20)), locais, AGORA)));
        assertEquals("", ids(Agenda.comLocais(new JSONArray(), locais, AGORA)));
    }

    @Test
    public void adiadoQueJaPassouNaoEhAlarmeFuturo() throws Exception {
        List<JSONObject> locais = Arrays.asList(resposta("a", em(-20), "adiado", em(-10), lembrete("a", -10)));
        assertEquals("", ids(Agenda.comLocais(new JSONArray(), locais, AGORA)));
    }

    @Test
    public void oConferidorRespeitaRespostasQueAindaNaoSubiram() throws Exception {
        List<JSONObject> locais = Arrays.asList(resposta("feita", em(-5), "feito", null, null), resposta("adiada", em(-5), "adiado", em(10), null));
        JSONArray itens = Agenda.comRespostas(new JSONArray().put(item("feita", em(-5))).put(item("adiada", em(-5))).put(item("outra", em(-5))), locais);
        JSONObject g = Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Respostas.chaves(locais), AGORA);
        assertEquals("adiada,", ids(g.getJSONArray("lembretes")));
        assertEquals("outra,", ids(g.getJSONArray("vencidos")));
    }

    @Test
    public void paginaAbertaSemInternetNaoApagaAlarmeQueOConferidorDescobriu() throws Exception {
        JSONArray guardados = new JSONArray().put(lembrete("novo-do-pc", 10)).put(lembrete("editado", 20)).put(lembrete("mudou-no-pc", 30));
        JSONArray pagina = new JSONArray().put(lembrete("editado", 25)).put(lembrete("mudou-no-pc", 5)).put(lembrete("criado-aqui", 40)).put(lembrete("ja-feito-no-pc", 50));
        Set<String> pendentes = new HashSet<>(Arrays.asList("editado", "criado-aqui", "concluido-aqui"));
        JSONArray r = Agenda.paginaSemBanco(guardados.put(lembrete("concluido-aqui", 15)), pagina, pendentes);
        assertEquals("novo-do-pc,editado,mudou-no-pc,criado-aqui,", ids(r));
        assertEquals(em(25), r.getJSONObject(1).getString("quandoTexto"));  // mudanca feita aqui vale
        assertEquals(em(30), r.getJSONObject(2).getString("quandoTexto"));  // a copia velha da pagina, nao
    }

    @Test
    public void alarmeGuardadoPelaVersao11GanhaOsDadosNovosDaPagina() throws Exception {
        JSONArray guardados = new JSONArray().put(l("a", AGORA + 600000)).put(l("b", AGORA + 900000));
        JSONArray r = Agenda.paginaSemBanco(guardados, new JSONArray().put(lembrete("a", 10)), NINGUEM);
        assertEquals("a,b,", ids(r));
        assertEquals(em(10), r.getJSONObject(0).getString("quandoTexto"));
    }
}
