package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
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
    public void widgetNaoContaOQueFoiPlanejadoParaDepois() throws Exception {
        String hoje = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONArray itens = new JSONArray()
            .put(new JSONObject().put("lista", "proximas").put("hoje", "2999-01-01").put("dia", "2000-01-01").put("quando", "2999-01-01T21:00"))  // lembrete adiado para depois
            .put(new JSONObject().put("lista", "proximas").put("hoje", "2000-01-01").put("dia", "2999-01-01"))  // dia marcado para depois
            .put(new JSONObject().put("lista", "proximas").put("hoje", hoje).put("quando", "2999-01-01T09:00"))  // a estrela de hoje manda
            .put(new JSONObject().put("lista", "proximas").put("hoje", "2999-01-01").put("prazo", "2000-01-01"))  // planejada para depois: o prazo vencido nao puxa (15/12/2026)
            .put(new JSONObject().put("lista", "proximas").put("dia", "2999-01-01").put("prazo", "2000-01-01"))  // Fazer no dia depois, idem
            .put(new JSONObject().put("lista", "proximas").put("prazo", "2000-01-01"))  // sem plano, o prazo vencido puxa
            .put(new JSONObject().put("lista", "proximas").put("hoje", "2000-01-01"));  // estrela velha, nada depois
        assertEquals(3, Agenda.paraHoje(itens));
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

    /* ---------- os passos de uma tarefa (src/passos.js, 4.3): a mesma regra de deHoje, nas duas linguagens ---------- */
    private static final String HOJE = "2026-12-10";
    /** A tarefa-mae ("mae"), com a estrela de hoje, mais os campos pedidos. */
    private static JSONObject mae(Object... mais) throws Exception {
        JSONObject m = novo("id", "mae", "hoje", HOJE);
        for (int k = 0; k < mais.length; k += 2) m.put((String) mais[k], mais[k + 1]);
        return m;
    }
    /** Um passo da "mae": pai e ordem, sem data, mais os campos pedidos. */
    private static JSONObject passo(String id, Object ordem, Object... mais) throws Exception {
        JSONObject p = novo("id", id, "pai", "mae", "ordem", ordem);
        for (int k = 0; k < mais.length; k += 2) p.put((String) mais[k], mais[k + 1]);
        return p;
    }
    private static int conta(JSONObject... itens) {
        JSONArray a = new JSONArray();
        for (JSONObject i : itens) a.put(i);
        return Agenda.paraHoje(a, HOJE);
    }

    @Test
    public void widgetContaOPassoDaVez() throws Exception {
        // a mae de hoje com 3 passos sem data: so o passo da vez conta, e a mae nao
        assertEquals(1, conta(mae(), passo("a", 0), passo("b", 1), passo("c", 2)));
        // mais um passo com o dia marcado para hoje, que nao e o da vez: conta tambem
        assertEquals(2, conta(mae(), passo("a", 0), passo("b", 1), passo("c", 2), passo("d", 3, "dia", HOJE)));
        // a mae sem data: nenhum passo sem data conta
        assertEquals(0, conta(mae("hoje", JSONObject.NULL), passo("a", 0), passo("b", 1), passo("c", 2)));
        // pelo widget de verdade (o dia do celular): a mesma conta
        String hoje = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONArray itens = new JSONArray().put(mae("hoje", hoje)).put(passo("a", 0)).put(passo("b", 1)).put(passo("c", 2)).put(passo("d", 3, "dia", hoje));
        assertEquals(2, Agenda.paraHoje(itens));
    }

    @Test
    public void widgetOPassoDaVezEOPrimeiroAbertoPelaOrdemEDepoisPeloMaisAntigo() throws Exception {
        // "b" tem o dia marcado para hoje e conta sempre; "x" so conta quando e o da vez (herda da mae): 2 = x e o da vez, 1 = b
        assertEquals(2, conta(mae(), passo("x", 0), passo("b", 1, "dia", HOJE)));
        assertEquals(1, conta(mae(), passo("x", 1), passo("b", 0, "dia", HOJE)));
        // o feito sai da fila
        assertEquals(1, conta(mae(), passo("feito", 0, "feitoEm", 5L), passo("x", 2), passo("b", 1, "dia", HOJE)));
        // empate na ordem: o mais antigo (criado) e o da vez
        assertEquals(1, conta(mae(), passo("x", 0, "criado", 2L), passo("b", 0, "criado", 1L, "dia", HOJE)));
        assertEquals(2, conta(mae(), passo("x", 0, "criado", 1L), passo("b", 0, "criado", 2L, "dia", HOJE)));
        // sem ordem que seja numero, vai para o fim
        assertEquals(1, conta(mae(), passo("x", JSONObject.NULL), passo("b", 5, "dia", HOJE)));
        assertEquals(1, conta(mae(), passo("x", "0"), passo("b", 5, "dia", HOJE)));
        // o passo do lixo nao entra na fila
        assertEquals(1, conta(mae(), passo("lixo", 0, "lista", "lixo"), passo("b", 1)));
    }

    @Test
    public void widgetFilhoForaDasListasDeTarefaNaoEPasso() throws Exception {
        // o filho que foi para Anotacoes (Referencia) nao e o da vez: o seguinte e (revisao final do 4.3; antes contava 0)
        assertEquals(1, conta(mae(), passo("ref", 0, "lista", "referencia"), passo("b", 1)));
        // nas outras listas de tarefa, o filho e passo (e o da vez, e conta junto com o "b" de hoje): Caixa de entrada, Aguardando e Um dia
        assertEquals(2, conta(mae(), passo("ent", 0, "lista", "entrada"), passo("b", 1, "dia", HOJE)));
        assertEquals(2, conta(mae(), passo("ag", 0, "lista", "aguardando"), passo("b", 1, "dia", HOJE)));
        assertEquals(2, conta(mae(), passo("ud", 0, "lista", "umdia"), passo("b", 1, "dia", HOJE)));
        // so com filhos fora das listas de tarefa, a mae nao esta escondida: conta por si
        assertEquals(1, conta(mae(), passo("ref", 0, "lista", "referencia")));
        assertEquals(1, conta(mae(), passo("org", 0, "lista", "origem"), passo("pl", 1, "lista", "passo")));
    }

    @Test
    public void widgetMaeSemPassoAbertoContaPorSi() throws Exception {
        assertEquals(1, conta(mae(), passo("a", 0, "feitoEm", 5L), passo("b", 1, "feitoEm", 6L)));  // ate o acerto concluir a mae
        assertEquals(1, conta(mae(), passo("lixo", 0, "lista", "lixo")));  // o passo do lixo nao segura a mae
        assertEquals(1, conta(mae()));
    }

    @Test
    public void widgetPassoSoHerdaDaMaeAbertaForaDoLixo() throws Exception {
        // mae concluida (com passo aberto, antes do acerto): o passo vale so por si
        assertEquals(0, conta(mae("feitoEm", 9L), passo("a", 0)));
        assertEquals(1, conta(mae("feitoEm", 9L), passo("a", 0, "hoje", HOJE)));
        // mae no lixo: o passo e uma tarefa solta
        assertEquals(0, conta(mae("lista", "lixo"), passo("a", 0)));
        assertEquals(1, conta(mae("lista", "lixo"), passo("a", 0, "dia", HOJE)));
        // mae que sumiu: idem
        assertEquals(0, conta(passo("a", 0)));
        assertEquals(1, conta(passo("a", 0, "quando", HOJE + "T09:00")));
    }

    @Test
    public void widgetPrazoDaMaeQueChegouPassaParaOPassoDaVez() throws Exception {
        assertEquals(1, conta(mae("hoje", JSONObject.NULL, "prazo", "2026-12-09"), passo("a", 0), passo("b", 1)));
        // planejada para depois: o prazo vencido nao puxa a mae, nem o passo dela
        assertEquals(0, conta(mae("hoje", JSONObject.NULL, "prazo", "2026-12-09", "dia", "2026-12-12"), passo("a", 0), passo("b", 1)));
        // no Um dia o prazo fica guardado
        assertEquals(0, conta(mae("hoje", JSONObject.NULL, "prazo", "2026-12-09", "lista", "umdia"), passo("a", 0)));
    }

    @Test
    public void widgetNaoContaOPassoConcluidoQueEsperaAMae() throws Exception {
        // o passo concluido de uma mae aberta fica na lista ativa ate ela se concluir (guardarConcluidas): nao conta, e nao segura a vez
        assertEquals(1, conta(mae(), passo("ontem", 0, "feitoEm", 5L), passo("b", 1)));
        assertEquals(1, conta(mae(), passo("ontem", 0, "feitoEm", 5L, "dia", HOJE), passo("b", 1)));
    }

    @Test
    public void deHojePorSiEARegraDeSempre() throws Exception {
        assertTrue(Agenda.deHojePorSi(novo("hoje", HOJE), HOJE));
        assertTrue(Agenda.deHojePorSi(novo("dia", "2026-12-09"), HOJE));
        assertTrue(Agenda.deHojePorSi(novo("quando", "2026-12-10T21:00"), HOJE));
        assertTrue(Agenda.deHojePorSi(novo("prazo", "2026-12-10T18:00"), HOJE));
        assertFalse(Agenda.deHojePorSi(novo("hoje", "2026-12-09", "dia", "2026-12-11"), HOJE));
        assertFalse(Agenda.deHojePorSi(novo("prazo", "2026-12-09", "lista", "umdia"), HOJE));
        assertFalse(Agenda.deHojePorSi(novo(), HOJE));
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

    /* ---------- blocos do dia: a mesma regra de src/grade.js (noBloco) ---------- */
    private static final String DIA = "2026-12-10";
    /** A grade de fabrica de uma quinta: {id, inicio, fim}. */
    private static final String[][] FABRICA = {
        {"h0700", "07:00", "09:00"}, {"h0900", "09:00", "12:00"}, {"h1200", "12:00", "14:30"}, {"h1430", "14:30", "16:30"}, {"h1630", "16:30", "17:00"}};

    /** Como o novoItem da pagina: os campos vazios vem como null do JSON, igual ao que chega do banco. */
    private static JSONObject novo(Object... campos) throws Exception {
        JSONObject i = new JSONObject().put("id", "x").put("titulo", "x").put("lista", "proximas").put("hoje", JSONObject.NULL)
            .put("dia", JSONObject.NULL).put("quando", JSONObject.NULL).put("feitoEm", JSONObject.NULL);
        for (int k = 0; k < campos.length; k += 2) i.put((String) campos[k], campos[k + 1]);
        return i;
    }
    private static JSONObject bloco(String dia, String id) throws Exception { return new JSONObject().put("dia", dia).put("id", id); }
    /** blocoDoItem da pagina: o primeiro bloco da grade em que o item esta, ou null. */
    private static String qual(JSONObject it) {
        for (String[] b : FABRICA) if (Agenda.noBloco(it, DIA, b[0], b[1], b[2])) return b[0];
        return null;
    }

    @Test
    public void noBlocoMesmaRegraDaPagina() throws Exception {
        // os mesmos casos de testes/grade.test.mjs ("pertence: com hora pela hora, sem hora pelo campo bloco")
        assertEquals("h1200", qual(novo("quando", "2026-12-10T13:00")));
        assertEquals("so a data vale 09:00", "h0900", qual(novo("quando", "2026-12-10")));
        assertEquals("h1430", qual(novo("bloco", bloco("2026-12-10", "h1430"))));
        assertNull(qual(novo("bloco", bloco("2026-12-09", "h1430"))));
        assertNull("atrasado", qual(novo("quando", "2026-12-09T13:00")));
        assertNull("fora de todo bloco", qual(novo("quando", "2026-12-10T18:00")));
        assertNull(qual(novo("quando", "2026-12-10T13:00", "feitoEm", 5)));
        assertNull(qual(novo("quando", "2026-12-10T13:00", "lista", "referencia")));
        assertNull(qual(novo("quando", "2026-12-11T13:00", "bloco", bloco("2026-12-10", "h1200"))));
        assertEquals("o inicio conta", "h1200", qual(novo("quando", "2026-12-10T12:00")));
        assertEquals("o fim nao conta", "h1430", qual(novo("quando", "2026-12-10T14:30")));
        assertTrue(Agenda.noBloco(novo("bloco", bloco("2026-12-10", "h1200")), DIA, "h1200", "12:00", "14:30"));
        assertFalse(Agenda.noBloco(novo("bloco", bloco("2026-12-10", "h1200"), "lista", "feita"), DIA, "h1200", "12:00", "14:30"));
    }

    @Test
    public void noBlocoNullDoJsonEhAusente() throws Exception {
        // o optString do org.json devolve "null" para o null do JSON: quando, bloco e feitoEm nulos valem como ausentes
        assertEquals("quando null: vale o bloco", "h1430", qual(novo("quando", JSONObject.NULL, "bloco", bloco(DIA, "h1430"))));
        assertEquals("quando vazio: vale o bloco", "h1430", qual(novo("quando", "", "bloco", bloco(DIA, "h1430"))));
        assertEquals("quando \"null\": vale o bloco", "h1430", qual(novo("quando", "null", "bloco", bloco(DIA, "h1430"))));
        assertNull("bloco null do JSON: em nenhum", qual(novo("bloco", JSONObject.NULL)));
        assertNull("sem quando e sem bloco: em nenhum", qual(novo()));
        assertNull("bloco sem dia nao vale", qual(novo("bloco", new JSONObject().put("dia", JSONObject.NULL).put("id", "h1430"))));
        assertEquals("feitoEm 0 e aberta", "h1200", qual(novo("quando", "2026-12-10T13:00", "feitoEm", 0)));
        assertEquals("sem feitoEm e aberta", "h1200", qual(new JSONObject().put("id", "y").put("lista", "proximas").put("quando", "2026-12-10T13:00")));
        assertNull("null no lugar do item", qual(null));
    }

    @Test
    public void noBlocoComparaEmMinutosESoNasListasAtivas() throws Exception {
        // "7:00" sem zero: em texto, "7:00" > "08:00" e a tarefa sumiria do bloco
        assertTrue(Agenda.noBloco(novo("quando", "2026-12-10T08:00"), DIA, "h0700", "7:00", "9:00"));
        assertFalse("9:00 e o fim", Agenda.noBloco(novo("quando", "2026-12-10T09:00"), DIA, "h0700", "7:00", "9:00"));
        assertTrue(Agenda.noBloco(novo("quando", "2026-12-10T10:00"), DIA, "h0900", "9:00", "12:00"));
        assertTrue("so a data: 09:00", Agenda.noBloco(novo("quando", DIA), DIA, "h0900", "9:00", "12:00"));
        assertTrue("hora sem minutos vale :00", Agenda.noBloco(novo("quando", "2026-12-10T12:30"), DIA, "h1200", "12", "13"));
        for (String lista : new String[]{"entrada", "proximas", "aguardando", "umdia"}) {
            assertEquals(lista, "h1200", qual(novo("quando", "2026-12-10T13:00", "lista", lista)));
        }
        for (String lista : new String[]{"referencia", "passo", "origem", "feito", "lixo"}) {
            assertNull(lista, qual(novo("bloco", bloco(DIA, "h1200"), "lista", lista)));
        }
    }

    private static JSONObject fimDoBloco(String id, String inicio, String fim, String... ids) throws Exception {
        JSONArray a = new JSONArray();
        for (String i : ids) a.put(i);
        return new JSONObject().put("fim", 1L).put("dia", DIA).put("id", id).put("nome", "Escola e almoço").put("horaInicio", inicio).put("horaFim", fim).put("ids", a);
    }

    @Test
    public void abertasNoBlocoContaSoAsAbertas() throws Exception {
        JSONArray itens = new JSONArray()
            .put(novo("id", "sem-hora", "bloco", bloco(DIA, "h1200")))
            .put(novo("id", "com-hora", "quando", "2026-12-10T13:15"))
            .put(novo("id", "feita", "bloco", bloco(DIA, "h1200"), "feitoEm", 7))
            .put(novo("id", "referencia", "quando", "2026-12-10T13:15", "lista", "referencia"))
            .put(novo("id", "outro-bloco", "quando", "2026-12-10T15:00"))
            .put(novo("id", "outro-dia", "bloco", bloco("2026-12-11", "h1200")))
            .put(novo("id", "quando-manda", "quando", "2026-12-10T15:00", "bloco", bloco(DIA, "h1200")));
        assertEquals(2, Agenda.abertasNoBloco(itens, fimDoBloco("h1200", "12:00", "14:30")));
        assertEquals(0, Agenda.abertasNoBloco(new JSONArray(), fimDoBloco("h1200", "12:00", "14:30")));
        assertEquals(0, Agenda.abertasNoBloco(null, fimDoBloco("h1200", "12:00", "14:30")));
    }

    @Test
    public void abertasPelaFotoTiraOsFeitosAqui() throws Exception {
        // sem internet: a foto da pagina, menos o que este celular concluiu (Feito na notificacao) depois dela
        List<JSONObject> locais = Arrays.asList(resposta("b", em(-30), "feito", null, null), resposta("c", em(-30), "adiado", em(30), null),
            resposta("a", em(-30), "visto", null, null));
        Set<String> feitos = Agenda.feitosAqui(locais);
        assertEquals(new HashSet<>(Arrays.asList("b")), feitos);
        JSONArray foto = fimDoBloco("h1200", "12:00", "14:30", "a", "b", "c").getJSONArray("ids");
        assertEquals(2, Agenda.abertasPelaFoto(foto, feitos));
        assertEquals(0, Agenda.abertasPelaFoto(new JSONArray().put("b"), feitos));
        assertEquals(0, Agenda.abertasPelaFoto(new JSONArray(), feitos));
        assertEquals(0, Agenda.abertasPelaFoto(null, feitos));
        assertEquals("repetido conta uma vez", 1, Agenda.abertasPelaFoto(new JSONArray().put("a").put("a"), NINGUEM));
    }

    @Test
    public void textoDoFimDeBlocoSingularEPlural() {
        assertEquals("Escola e almoço terminou: 1 tarefa aberta", Agenda.textoDoFimDeBloco("Escola e almoço", 1));
        assertEquals("Escola e almoço terminou: 3 tarefas abertas", Agenda.textoDoFimDeBloco("Escola e almoço", 3));
    }

    @Test
    public void timerSemItemAbreHoje() {
        assertEquals("planodevoo://hoje", Agenda.linkDoTimer("", ""));
        assertEquals("planodevoo://hoje", Agenda.linkDoTimer(null, null));
        assertEquals("planodevoo://item?id=abc&acao=fim-timer", Agenda.linkDoTimer("abc", ""));
        assertEquals("planodevoo://item?id=abc&acao=fim-timer&sub=s1", Agenda.linkDoTimer("abc", "s1"));
    }

    @Test
    public void verAbreOBlocoDoDia() throws Exception {
        assertEquals("planodevoo://bloco?dia=2026-12-10&id=h1200", Agenda.linkDoBloco(DIA, "h1200"));
        assertEquals("bloco:2026-12-10:h1200", Agenda.idDoFim(fimDoBloco("h1200", "12:00", "14:30")));
    }

    /* ---------- avisos antes da tarefa ---------- */
    private static JSONObject comAviso(String id, String quando) throws Exception {
        return new JSONObject().put("id", id).put("titulo", "Ana").put("lista", "proximas").put("quando", quando)
            .put("avisarAntes", new JSONArray().put(1));
    }

    @Test
    public void lembretesDosItensIncluiAvisos() throws Exception {
        long agora = Agenda.quandoEmMs("2027-01-01T08:00");
        JSONArray itens = new JSONArray().put(comAviso("t1", "2027-01-18T09:00"));
        JSONObject r = Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(),
            Collections.<String, String>emptyMap(), agora);
        assertEquals("t1:av1:2027-01-18T09:00,t1,", ids(r.getJSONArray("lembretes")));
        assertEquals(0, r.getJSONArray("vencidos").length());
        r = Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(),
            Collections.singletonMap("t1:av1:2027-01-18T09:00@2027-01-17T09:00", ""), Agenda.quandoEmMs("2027-01-17T10:00"));
        assertEquals("t1,", ids(r.getJSONArray("lembretes")));
        // a forma de 5 argumentos tambem arma os avisos, sem resposta nenhuma
        r = Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(), agora);
        assertEquals("t1:av1:2027-01-18T09:00,t1,", ids(r.getJSONArray("lembretes")));
    }

    @Test
    public void duzentosNoTotal() throws Exception {
        JSONArray itens = new JSONArray();
        for (int i = 0; i < 150; i++) itens.put(comAviso("t" + i, "2027-01-18T09:00"));
        JSONArray l = Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(),
            Collections.<String, String>emptyMap(), Agenda.quandoEmMs("2027-01-01T08:00")).getJSONArray("lembretes");
        assertEquals(200, l.length());
        int avisos = 0;
        for (int i = 0; i < l.length(); i++) if (Antecipados.ehAviso(l.getJSONObject(i))) avisos++;
        assertEquals(150, avisos);  // os mais proximos ganham: os 150 avisos vem antes das tarefas
    }

    @Test
    public void mesclarUsaATarefaDoAviso() throws Exception {
        JSONArray banco = new JSONArray().put(l("t1:av1:x", 10).put("tarefa", "t1")).put(l("b", 20).put("quandoTexto", "z"));
        JSONArray pagina = new JSONArray().put(l("t1:av5:y", 30).put("tarefa", "t1")).put(l("b", 99));
        Set<String> pend = Collections.singleton("t1");
        assertEquals("b,t1:av5:y,", ids(Agenda.mesclar(banco, pagina, pend)));
        assertEquals("b,t1:av5:y,", ids(Agenda.paginaSemBanco(banco, pagina, pend)));
    }

    @Test
    public void linkDoAviso() {
        assertEquals("planodevoo://item?id=a%20b&acao=adiar-aviso&q=2027-01-08T09%3A00&dias=10",
            Agenda.linkDoAviso("a b", "2027-01-08T09:00", 10));
    }

    /* ---------- pagamentos ---------- */
    private static JSONObject comPagamentos(JSONArray itens, JSONArray pags, long agora) throws Exception {
        return Agenda.lembretesDosItens(itens, new JSONArray(), TiposTest.fabrica(), Collections.<String>emptySet(),
            Collections.<String, String>emptyMap(), pags, "09:00", agora);
    }

    @Test
    public void lembretesDosItensIncluiPagamentos() throws Exception {
        long agora = Agenda.quandoEmMs("2027-01-08T08:00");
        JSONArray itens = new JSONArray().put(comAviso("t1", "2027-01-18T09:00"));
        JSONArray pags = new JSONArray().put(PagamentosTest.p("p2", "Aluguel", 150000, "2027-01-08"));
        JSONObject r = comPagamentos(itens, pags, agora);
        assertEquals("pag:p2:2027-01-08,t1:av1:2027-01-18T09:00,t1,", ids(r.getJSONArray("lembretes")));
        assertEquals(0, r.getJSONArray("vencidos").length());
        // passou da hora: nao volta como atrasado
        r = comPagamentos(new JSONArray(), pags, Agenda.quandoEmMs("2027-01-08T10:00"));
        assertEquals("", ids(r.getJSONArray("lembretes")));
        assertEquals(0, r.getJSONArray("vencidos").length());
    }

    @Test
    public void duzentosNoTotalComPagamentos() throws Exception {
        JSONArray itens = new JSONArray(), pags = new JSONArray();
        for (int i = 0; i < 120; i++) itens.put(comAviso("t" + i, "2027-01-18T09:00"));
        for (int i = 0; i < 50; i++) pags.put(PagamentosTest.p("p" + i, "Luz", 100, "2027-01-08"));
        JSONArray l = comPagamentos(itens, pags, Agenda.quandoEmMs("2027-01-01T08:00")).getJSONArray("lembretes");
        assertEquals(200, l.length());
        int contas = 0;
        for (int i = 0; i < l.length(); i++) if (Pagamentos.ehPagamento(l.getJSONObject(i))) contas++;
        assertEquals(50, contas);  // os mais proximos ganham
    }

    @Test
    public void linkDoPagamento() {
        assertEquals("planodevoo://pagamento?id=p2-20270208", Agenda.linkDoPagamento("p2-20270208"));
        assertEquals("planodevoo://pagamento?id=a%20b", Agenda.linkDoPagamento("a b"));
    }

    @Test
    public void pagamentoVaiPeloIdDeleNaFilaDaPagina() throws Exception {
        JSONArray banco = new JSONArray().put(l("pag:p1:x", 10).put("pagamento", "p1"));
        JSONArray pagina = new JSONArray().put(l("pag:p1:y", 30).put("pagamento", "p1"));
        Set<String> pend = Collections.singleton("p1");
        assertEquals("pag:p1:y,", ids(Agenda.mesclar(banco, pagina, pend)));
        assertEquals("pag:p1:y,", ids(Agenda.paginaSemBanco(banco, pagina, pend)));
    }

    @Test
    public void semLeituraOsPagamentosArmadosFicam() throws Exception {
        JSONArray novos = new JSONArray().put(l("a", 20));
        JSONArray armados = new JSONArray().put(l("velha", 5)).put(l("pag:p1:x", 10).put("pagamento", "p1"));
        assertEquals("pag:p1:x,a,", ids(Agenda.manterPagamentos(novos, armados)));
    }

    @Test
    public void pagamentoNaoTocaAtrasadoAoReligar() throws Exception {
        JSONArray armados = new JSONArray().put(l("a", 5)).put(l("pag:p1:x", 10).put("pagamento", "p1"));
        assertEquals("a,", ids(Agenda.atrasadosQueTocam(armados)));
    }
}
