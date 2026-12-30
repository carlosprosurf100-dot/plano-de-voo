package br.carlos.planodevoo;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import java.util.List;

import org.junit.Test;

public class AvisosTest {
    private static void confere(List<String[]> linha, String[]... esperado) {
        assertEquals(esperado.length, linha.size());
        for (int i = 0; i < esperado.length; i++) assertArrayEquals(esperado[i], linha.get(i));
    }

    @Test public void linhaNormalTemFeitoFacoAgoraAdiar() {
        confere(Avisos.rotulos(false, true),
            new String[]{"Feito", "resposta", "feito"},
            new String[]{"Faço agora", "abrir", "agora"},
            new String[]{"Adiar", "resposta", "adiar"});
    }

    @Test public void telaBloqueadaNaoMuda() {
        confere(Avisos.rotulos(false, false),
            new String[]{"Adiar", "resposta", "adiar"},
            new String[]{"Visto", "resposta", "visto"});
        confere(Avisos.rotulos(true, false),
            new String[]{"10 min", "resposta", "10"},
            new String[]{"1 hora", "resposta", "60"},
            new String[]{"Amanhã", "resposta", "amanha"});
    }

    @Test public void adiandoTemOutroSoDesbloqueado() {
        confere(Avisos.rotulos(true, true),
            new String[]{"10 min", "resposta", "10"},
            new String[]{"1 hora", "resposta", "60"},
            new String[]{"Outro…", "abrir", "quando"});
    }

    @Test public void linkDeAcaoCodificaEOmiteVazios() {
        assertEquals("planodevoo://item?id=a%20b&acao=agora&q=2026-12-10T15%3A00",
            Agenda.linkDeAcao("a b", "agora", "2026-12-10T15:00", null));
        assertEquals("planodevoo://item?id=x&acao=quando", Agenda.linkDeAcao("x", "quando", "", ""));
        assertEquals("planodevoo://item?id=x&acao=fim-timer&sub=s1", Agenda.linkDeAcao("x", "fim-timer", null, "s1"));
    }

    @Test public void rotulosDoAviso() {
        assertArrayEquals(new String[]{"Adiar aviso", "Abrir tarefa", "Já vi"}, Avisos.rotulosDoAviso(false, true));
        assertArrayEquals(new String[]{"Adiar aviso", "Abrir tarefa", "Já vi"}, Avisos.rotulosDoAviso(false, false));
        assertArrayEquals(new String[]{"Amanhã", "Outro dia…"}, Avisos.rotulosDoAviso(true, true));
        assertArrayEquals(new String[]{"Outro dia…"}, Avisos.rotulosDoAviso(true, false));
    }

    @Test public void botoesDoAvisoNormaisNaoTemFeito() {
        confere(Avisos.botoesDoAviso(false, true),
            new String[]{"Adiar aviso", "resposta", "adiar"},
            new String[]{"Abrir tarefa", "abrir", "tarefa"},
            new String[]{"Já vi", "resposta", "visto"});
    }

    @Test public void botoesDoAvisoAdiando() {
        confere(Avisos.botoesDoAviso(true, true),
            new String[]{"Amanhã", "resposta", "amanha"},
            new String[]{"Outro dia…", "abrir", "outro-dia"});
        confere(Avisos.botoesDoAviso(true, false),
            new String[]{"Outro dia…", "abrir", "outro-dia"});
    }

    @Test public void rotulosDoPagamento() {
        assertArrayEquals(new String[]{"Paguei", "Amanhã", "Abrir"}, Avisos.rotulosDoPagamento());
        confere(Avisos.botoesDoPagamento(true),
            new String[]{"Paguei", "resposta", "feito"},
            new String[]{"Amanhã", "resposta", "amanha"},
            new String[]{"Abrir", "abrir", "pagamento"});
        confere(Avisos.botoesDoPagamento(false),  // tela bloqueada: nao marca como pago as cegas
            new String[]{"Amanhã", "resposta", "amanha"},
            new String[]{"Abrir", "abrir", "pagamento"});
    }
}
