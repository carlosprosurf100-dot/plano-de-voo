package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Map;
import java.util.Random;

public class RecadoTest {
    @Test
    public void novoIdTem8CaracteresDe0a9eAaZ() {
        String a = Recado.novoId(new Random(1)), b = Recado.novoId(new Random(2));
        assertTrue(a.matches("[0-9a-z]{8}"));
        assertTrue(b.matches("[0-9a-z]{8}"));
        assertNotEquals(a, b);
    }

    @Test
    public void cabecalhosVemNaOrdemOrigemEAparelho() {
        Map<String, String> m = Recado.cabecalhos(Recado.AVISO, "ab12cd34");
        assertEquals(Arrays.asList("x-pv-origem", "x-pv-aparelho"), new ArrayList<>(m.keySet()));
        assertEquals("celular-aviso", m.get("x-pv-origem"));
        assertEquals("ab12cd34", m.get("x-pv-aparelho"));
        assertEquals("celular-captura", Recado.CAPTURA);
    }

    @Test
    public void valorVazioOuNuloFicaDeFora() {
        Map<String, String> m = Recado.cabecalhos("celular-aviso", "");
        assertEquals(Arrays.asList("x-pv-origem"), new ArrayList<>(m.keySet()));
        assertFalse(Recado.cabecalhos(null, null).containsKey("x-pv-origem"));
        assertTrue(Recado.cabecalhos(null, null).isEmpty());
    }
}
