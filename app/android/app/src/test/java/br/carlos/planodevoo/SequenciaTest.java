package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

public class SequenciaTest {
    static final TimeZone SP = TimeZone.getTimeZone("America/Sao_Paulo");
    static final String HORA = "2026-12-01T10:00";
    static final long T0 = ms(HORA + ":00");
    static final Set<String> NINGUEM = Collections.emptySet();

    static long ms(String texto) {
        try {
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US);
            f.setTimeZone(SP);
            return f.parse(texto).getTime();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
    static long min(long n) { return n * 60000L; }
    static JSONObject padrao(String id) throws Exception { return TiposTest.fabrica().getJSONObject(id); }
    static JSONObject lembrete(JSONObject plano, long quandoMs) throws Exception {
        return new JSONObject().put("id", "a").put("titulo", "Pagar").put("quando", quandoMs).put("quandoTexto", HORA)
            .put("alarme", "urgente").put("plano", plano == null ? JSONObject.NULL : plano).put("escolhido", quandoMs - 1);
    }
    static JSONObject plano(int vezes, int esperaRepetir, Object... passos) throws Exception {
        JSONArray lista = new JSONArray();
        for (int i = 0; i < passos.length; i += 3)
            lista.put(new JSONObject().put("espera", passos[i]).put("jeito", passos[i + 1]).put("bipes", passos[i + 2]));
        return new JSONObject().put("simbolo", "sino").put("passos", lista)
            .put("repetir", new JSONObject().put("espera", esperaRepetir).put("vezes", vezes));
    }
    static JSONObject passo(String jeito, int bipes) throws Exception { return new JSONObject().put("espera", 1).put("jeito", jeito).put("bipes", bipes); }

    /* ---------- a sequencia no tempo ---------- */
    @Test
    public void urgenteDa56AvisosEm97Minutos() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        List<Long> horas = new ArrayList<>();
        while (e != null) { horas.add(e.getLong("proximo")); e = Sequencia.avancar(e, e.getLong("proximo")); }
        assertEquals(56, horas.size());
        assertEquals(T0, (long) horas.get(0));
        assertEquals(T0 + min(13), (long) horas.get(13));
        assertEquals(T0 + min(28), (long) horas.get(14));   // 13 + 15 de espera
        assertEquals(T0 + min(97), (long) horas.get(55));
    }

    @Test
    public void guardaTudoQueOAvisoPrecisaENaoMexeNoEstadoAnterior() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertEquals("a@" + HORA, Sequencia.chave(e));
        assertEquals("Pagar", e.getString("titulo"));
        assertEquals("urgente", e.getString("alarme"));
        assertEquals(T0, e.getLong("quandoMs"));
        JSONObject depois = Sequencia.avancar(e, T0);
        assertEquals(0, e.getInt("passo"));
        assertEquals(1, depois.getInt("passo"));
        assertEquals(1, new JSONObject(depois.toString()).getInt("passo"));  // sobrevive a gravar e ler
    }

    @Test
    public void desligadoPorHorasDaUmAvisoESegueDeAgora() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        e = Sequencia.avancar(e, T0);                        // 2o aviso, marcado para T0 + 1 min
        long volta = T0 + min(240);
        assertTrue(Sequencia.podeTocar(e, volta));
        e = Sequencia.avancar(e, volta);
        assertEquals(2, e.getInt("passo"));
        assertEquals(volta + min(1), e.getLong("proximo"));
    }

    @Test
    public void atrasoPequenoNaoEmpurraASequencia() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertEquals(T0 + min(1), Sequencia.avancar(e, T0 + 20000).getLong("proximo"));
        assertEquals(T0 + min(1), Sequencia.avancar(e, T0 - 500).getLong("proximo"));  // relogio adiantou um pouco
        assertEquals(T0 + 61000 + min(1), Sequencia.avancar(e, T0 + 61000).getLong("proximo"));
    }

    @Test
    public void comecarAtrasadoTocaAgora() throws Exception {
        long agora = T0 + min(30);
        JSONObject e = Sequencia.nova(lembrete(padrao("lembrete"), T0), agora);
        assertEquals(agora, e.getLong("proximo"));
        assertEquals(T0, e.getLong("quandoMs"));
    }

    @Test
    public void nadaTocaDepoisDe12Horas() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(plano(0, 15, 0, "bipar", 1, 60, "bipar", 1), T0), T0);
        assertTrue(Sequencia.podeTocar(e, T0 + Sequencia.JANELA_MS));
        assertFalse(Sequencia.podeTocar(e, T0 + Sequencia.JANELA_MS + 1));
        assertNotNull(Sequencia.avancar(e, T0 + Sequencia.JANELA_MS - min(60)));
        assertNull(Sequencia.avancar(e, T0 + Sequencia.JANELA_MS - min(59)));
    }

    @Test
    public void umAvisoSemRepeticaoAcabaNoPrimeiro() throws Exception {
        assertNull(Sequencia.avancar(Sequencia.nova(lembrete(plano(0, 15, 0, "furar", 3), T0), T0), T0));
        JSONObject e = Sequencia.avancar(Sequencia.nova(lembrete(plano(1, 20, 0, "furar", 3), T0), T0), T0);
        assertEquals(T0 + min(20), e.getLong("proximo"));
        assertNull(Sequencia.avancar(e, T0 + min(20)));
    }

    /* ---------- pode comecar? ---------- */
    @Test
    public void soComecaUmaVezSemRespostaComPlanoEDentroDaJanela() throws Exception {
        JSONObject l = lembrete(padrao("lembrete"), T0);
        String chave = "a@" + HORA;
        assertTrue(Sequencia.podeComecar(l, T0, NINGUEM, NINGUEM));
        assertTrue(Sequencia.podeComecar(l, T0 + min(719), NINGUEM, NINGUEM));
        assertFalse(Sequencia.podeComecar(l, T0 + min(720) + 1, NINGUEM, NINGUEM));
        assertFalse(Sequencia.podeComecar(l, T0 - min(1), NINGUEM, NINGUEM));
        assertFalse(Sequencia.podeComecar(l, T0, new HashSet<>(Arrays.asList(chave)), NINGUEM));
        assertFalse(Sequencia.podeComecar(l, T0, NINGUEM, new HashSet<>(Arrays.asList(chave))));
        assertTrue(Sequencia.podeComecar(l, T0, new HashSet<>(Arrays.asList("a@outra")), new HashSet<>(Arrays.asList("b@" + HORA))));
        assertFalse(Sequencia.podeComecar(lembrete(null, T0), T0, NINGUEM, NINGUEM));
        assertFalse("hora escolhida depois de passada", Sequencia.podeComecar(l.put("escolhido", T0 + 1), T0 + 5, NINGUEM, NINGUEM));
    }

    /* ---------- segue, para ou troca ---------- */
    private static JSONObject item(Object... mudancas) throws Exception {
        JSONObject i = new JSONObject().put("id", "a").put("quando", HORA).put("feitoEm", JSONObject.NULL).put("lista", "proximas").put("alarme", "urgente");
        for (int k = 0; k < mudancas.length; k += 2) i.put((String) mudancas[k], mudancas[k + 1]);
        return i;
    }

    @Test
    public void faltaDeInformacaoNuncaCala() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, null, false, false));
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, item("feitoEm", 5), false, false));
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, item("quando", "2026-12-01T11:00"), false, false));
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, item("alarme", "lembrete"), false, false));
    }

    @Test
    public void comDadosDoBancoQualquerFimPara() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(e, item(), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, null, true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, item("feitoEm", 5), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, item("quando", "2026-12-01T11:00"), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, item("quando", JSONObject.NULL), true, false));
        for (String lista : new String[] { "lixo", "feito" }) assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, item("lista", lista), true, false));
        for (String lista : new String[] { "entrada", "proximas", "aguardando", "umdia", "referencia" })
            assertEquals(lista, Sequencia.Decisao.SEGUE, Sequencia.decidir(e, item("lista", lista), true, false));
    }

    @Test
    public void respondidoParaSempreETrocarOAvisoDaTarefaTroca() throws Exception {
        JSONObject e = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, null, false, true));
        assertEquals(Sequencia.Decisao.TROCA, Sequencia.decidir(e, item("alarme", "lembrete"), true, false));
        assertEquals(Sequencia.Decisao.TROCA, Sequencia.decidir(e, item("alarme", JSONObject.NULL), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(e, item("alarme", "lembrete", "feitoEm", 5), true, false));
    }

    /* ---------- como tocar ---------- */
    private static String som(String jeito, int toque, int filtro, boolean ligacao) throws Exception {
        Sequencia.Som s = Sequencia.comoTocar(passo(jeito, "vibrar".equals(jeito) ? 0 : 1), toque, filtro, ligacao);
        return (s.vibra ? "v" : "-") + (s.bipa ? "b" : "-") + (s.alarme ? "a" : "-");
    }

    @Test
    public void osQueRespeitamOSilenciosoObedecemAoCelular() throws Exception {
        for (String jeito : new String[] { "vibrar", "bipar" }) {
            assertEquals("---", som(jeito, Sequencia.SILENCIOSO, Sequencia.TUDO, false));
            assertEquals("v--", som(jeito, Sequencia.VIBRAR, Sequencia.TUDO, false));
            for (int filtro : new int[] { Sequencia.PRIORIDADE, Sequencia.ALARMES, Sequencia.NADA })
                assertEquals("---", som(jeito, Sequencia.NORMAL, filtro, false));
            assertEquals("v--", som(jeito, Sequencia.NORMAL, Sequencia.TUDO, true));
        }
        assertEquals("v--", som("vibrar", Sequencia.NORMAL, Sequencia.TUDO, false));
        assertEquals("vb-", som("bipar", Sequencia.NORMAL, Sequencia.TUDO, false));
        assertEquals("---", som("bipar", Sequencia.SILENCIOSO, Sequencia.TUDO, true));
    }

    @Test
    public void osQueFuramTocamComoDespertadorMenosNoSilencioTotalEEmLigacao() throws Exception {
        for (int toque : new int[] { Sequencia.SILENCIOSO, Sequencia.VIBRAR, Sequencia.NORMAL }) {
            for (int filtro : new int[] { Sequencia.TUDO, Sequencia.PRIORIDADE, Sequencia.ALARMES }) {
                assertEquals("vba", som("furar", toque, filtro, false));
                assertEquals("v-a", som("furar", toque, filtro, true));
            }
            assertEquals("---", som("furar", toque, Sequencia.NADA, false));
        }
    }

    @Test
    public void osSuavesFicamCadaVezMaisFortes() throws Exception {
        JSONObject u = padrao("urgente");
        float antes = 0;
        for (int k = 0; k < 4; k++) {
            float f = Sequencia.forca(u, k);
            assertTrue(f >= 0.25f && f <= 1f && f > antes);
            antes = f;
        }
        assertEquals(1f, Sequencia.forca(u, 4), 0.001f);
        assertEquals(1f, Sequencia.forca(plano(0, 15, 0, "bipar", 1), 0), 0.001f);
        JSONObject vinte = plano(0, 15, 0, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1, 1, "bipar", 1);
        assertEquals(0.25f, Sequencia.forca(vinte, 0), 0.001f);
        assertEquals(1f, Sequencia.forca(vinte, 7), 0.001f);
    }

    @Test
    public void doisNoMesmoMinutoSoOMaisForteFazSom() throws Exception {
        assertEquals(1, Sequencia.maisForte(Arrays.asList(passo("bipar", 9), passo("furar", 1))));
        assertEquals(1, Sequencia.maisForte(Arrays.asList(passo("furar", 2), passo("furar", 3), passo("bipar", 20))));
        assertEquals(1, Sequencia.maisForte(Arrays.asList(passo("vibrar", 0), passo("bipar", 1))));
        assertEquals(0, Sequencia.maisForte(Arrays.asList(passo("furar", 3), passo("furar", 3))));
        assertEquals(-1, Sequencia.maisForte(Collections.<JSONObject>emptyList()));
    }

    @Test
    public void volumeSoVoltaSeEleNaoMexeu() {
        assertEquals(3, Sequencia.volumeADevolver(11, 11, 3));
        assertEquals(0, Sequencia.volumeADevolver(11, 11, 0));
        assertEquals(-1, Sequencia.volumeADevolver(7, 11, 3));
        assertEquals(-1, Sequencia.volumeADevolver(11, -1, -1));
    }

    @Test
    public void toqueDuploNaNotificacaoNaoValeParaOBotaoQueApareceuNoLugar() {
        assertFalse(Sequencia.toqueRepetido(1000, 0));
        assertTrue(Sequencia.toqueRepetido(1000, 1000));
        assertTrue(Sequencia.toqueRepetido(1599, 1000));
        assertFalse(Sequencia.toqueRepetido(1600, 1000));
        assertFalse("relogio voltou", Sequencia.toqueRepetido(500, 1000));
    }

    @Test
    public void adiarComAsMesmasContasDaPagina() {
        assertEquals("2026-12-01T10:16", Sequencia.adiarPara(HORA, "10", ms("2026-12-01T10:05:30"), SP));
        assertEquals("2026-12-01T11:06", Sequencia.adiarPara(HORA, "60", ms("2026-12-01T10:05:30"), SP));
        assertEquals("2026-12-02T10:00", Sequencia.adiarPara(HORA, "amanha", ms("2026-12-01T10:05:30"), SP));
        assertEquals("2026-12-03T10:00", Sequencia.adiarPara(HORA, "amanha", ms("2026-12-02T00:10:00"), SP));
        assertEquals("2026-12-02T09:00", Sequencia.adiarPara("2026-12-01", "amanha", ms("2026-12-01T12:00:00"), SP));
        assertEquals("2027-01-01T00:05", Sequencia.adiarPara(HORA, "10", ms("2026-12-31T23:55:00"), SP));
    }

    /* ---------- avisos antes da tarefa ---------- */
    static final String ANCORA_AV = "2027-01-18T09:00", ID_AV = "t1:av10:2027-01-18T09:00";
    static JSONObject lembreteDeAviso() throws Exception {
        long q = ms("2027-01-08T09:00:00");
        return new JSONObject().put("id", ID_AV).put("tarefa", "t1").put("dias", 10).put("ancora", ANCORA_AV)
            .put("titulo", "Em 10 dias: Ana").put("quando", q).put("quandoTexto", "2027-01-08T09:00")
            .put("alarme", "lembrete").put("plano", padrao("lembrete")).put("escolhido", 0);
    }
    static JSONObject tarefaDoAviso() throws Exception {
        return new JSONObject().put("id", "t1").put("lista", "proximas").put("quando", ANCORA_AV)
            .put("avisarAntes", new JSONArray().put(10)).put("alarme", "lembrete");
    }
    static JSONObject estadoDeAviso() throws Exception { return Sequencia.nova(lembreteDeAviso(), ms("2027-01-08T09:00:00")); }
    static Sequencia.Decisao decide(JSONObject item, boolean fresco, boolean respondido) throws Exception {
        return Sequencia.decidir(estadoDeAviso(), item, fresco, respondido, "2027-01-08");
    }

    @Test
    public void novaCopiaTarefaDiasAncora() throws Exception {
        JSONObject e = estadoDeAviso();
        assertEquals("t1", e.getString("tarefa"));
        assertEquals(10, e.getInt("dias"));
        assertEquals(ANCORA_AV, e.getString("ancora"));
        assertEquals(ID_AV + "@2027-01-08T09:00", Sequencia.chave(e));
        JSONObject comum = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertFalse(comum.has("tarefa") || comum.has("dias") || comum.has("ancora"));
    }

    @Test
    public void avisoRespondidoPara() throws Exception {
        assertEquals(Sequencia.Decisao.PARA, decide(tarefaDoAviso(), true, true));
        assertEquals(Sequencia.Decisao.PARA, decide(null, false, true));
    }

    @Test
    public void avisoComDataNovaPara() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, decide(tarefaDoAviso(), true, false));
        assertEquals(Sequencia.Decisao.PARA, decide(tarefaDoAviso().put("quando", "2027-01-19T09:00"), true, false));
        assertEquals(Sequencia.Decisao.PARA, decide(null, true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDeAviso(), tarefaDoAviso(), true, false, "2027-01-18"));
        // a forma de 4 usa o dia de hoje: uma tarefa que ja passou para
        JSONObject velho = estadoDeAviso().put("ancora", "2000-01-01T09:00");
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(velho, tarefaDoAviso().put("quando", "2000-01-01T09:00"), true, false));
    }

    @Test
    public void avisoNuncaTroca() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, decide(tarefaDoAviso().put("alarme", "urgente"), true, false));
    }

    @Test
    public void avisoSemProvaSegue() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, decide(null, false, false));
        assertEquals(Sequencia.Decisao.SEGUE, decide(tarefaDoAviso().put("feitoEm", 5L), false, false));
    }

    /* ---------- pagamentos ---------- */
    private static final String ID_PAG = "pag:p2:2027-01-08";
    static JSONObject estadoDePagamento() throws Exception {
        long q = ms("2027-01-08T09:00:00");
        return Sequencia.nova(new JSONObject().put("id", ID_PAG).put("pagamento", "p2").put("vencimento", "2027-01-08")
            .put("titulo", "Vence hoje: Aluguel").put("quando", q).put("quandoTexto", "2027-01-08T09:00")
            .put("alarme", "lembrete").put("plano", padrao("lembrete")).put("escolhido", 0), q);
    }
    private static JSONObject conta() throws Exception { return PagamentosTest.p("p2", "Aluguel", 150000, "2027-01-08"); }

    @Test
    public void pagamentoNovaCopia() throws Exception {
        JSONObject e = estadoDePagamento();
        assertEquals("p2", e.getString("pagamento"));
        assertEquals("2027-01-08", e.getString("vencimento"));
        assertEquals(ID_PAG + "@2027-01-08T09:00", Sequencia.chave(e));
        JSONObject comum = Sequencia.nova(lembrete(padrao("urgente"), T0), T0);
        assertFalse(comum.has("pagamento") || comum.has("vencimento"));
    }

    @Test
    public void pagamentoRespondidoPara() throws Exception {
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), conta(), true, true));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), null, false, true));
    }

    @Test
    public void pagamentoPagoPara() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(estadoDePagamento(), conta(), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), conta().put("pagoEm", "2027-01-08"), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), conta().put("lixoEm", 5L), true, false));
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), null, true, false));
    }

    @Test
    public void pagamentoVencimentoMudouPara() throws Exception {
        assertEquals(Sequencia.Decisao.PARA, Sequencia.decidir(estadoDePagamento(), conta().put("vencimento", "2027-01-09"), true, false));
    }

    @Test
    public void pagamentoNuncaTroca() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(estadoDePagamento(), conta().put("alarme", "urgente"), true, false));
    }

    @Test
    public void pagamentoSemProvaSegue() throws Exception {
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(estadoDePagamento(), null, false, false));
        assertEquals(Sequencia.Decisao.SEGUE, Sequencia.decidir(estadoDePagamento(), conta().put("pagoEm", "2027-01-08"), false, false));
    }
}
