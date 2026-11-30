package br.carlos.planodevoo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

public class TiposTest {
    /** O MESMO arquivo da pagina e do Ditado (o caminho vem do build.gradle). */
    static JSONObject fabrica() throws Exception {
        return new JSONObject(new String(Files.readAllBytes(Paths.get(System.getProperty("tipos.padrao"))), StandardCharsets.UTF_8));
    }
    private static JSONObject item(Object alarme) throws Exception {
        JSONObject i = new JSONObject().put("id", "a");
        return alarme == null ? i : i.put("alarme", alarme);
    }
    private static JSONArray banco(Object... pares) throws Exception {
        JSONArray a = new JSONArray();
        for (int k = 0; k < pares.length; k += 2) a.put(new JSONObject().put("id", pares[k]).put("dados", pares[k + 1]));
        return a;
    }
    private static JSONObject umPasso(String nome, int bipes) throws Exception {
        return SequenciaTest.plano(0, 15, 0, "furar", bipes).put("nome", nome);
    }
    private static int avisos(JSONObject plano) throws Exception { return plano.getJSONArray("passos").length(); }
    private static int bipes(JSONObject plano) throws Exception { return plano.getJSONArray("passos").getJSONObject(0).getInt("bipes"); }

    @Test
    public void osTiposDeFabricaSaoValidos() throws Exception {
        for (String id : new String[] { "lembrete", "urgente", "um" }) assertTrue(id, Tipos.valido(fabrica().getJSONObject(id)));
    }

    @Test
    public void semAlarmeOuUmEhUmAvisoSo() throws Exception {
        JSONArray b = banco("um", umPasso("x", 9));
        assertNull(Tipos.planoDoItem(item(null), b, fabrica()));
        assertNull(Tipos.planoDoItem(item(JSONObject.NULL), b, fabrica()));
        assertNull(Tipos.planoDoItem(item("um"), b, fabrica()));
    }

    @Test
    public void fabricaBancoEPlanoDaPropriaTarefa() throws Exception {
        assertEquals(14, avisos(Tipos.planoDoItem(item("urgente"), new JSONArray(), fabrica())));
        assertEquals(7, bipes(Tipos.planoDoItem(item("urgente"), banco("urgente", umPasso("Urgente", 7)), fabrica())));
        assertEquals(5, bipes(Tipos.planoDoItem(item("meu"), banco("meu", umPasso("Meu", 5)), fabrica())));
        assertEquals(4, bipes(Tipos.planoDoItem(item(umPasso("so", 4)), new JSONArray(), fabrica())));
        assertEquals(4, bipes(Tipos.planoDoItem(item(SequenciaTest.plano(0, 15, 0, "furar", 4)), null, fabrica())));  // sem nome tambem vale
    }

    @Test
    public void tipoApagadoDesconhecidoOuSemNomeViraOLembreteAtual() throws Exception {
        JSONArray b = banco("lembrete", umPasso("Lembrete", 6), "meu", umPasso("Meu", 5).put("apagado", true), "semnome", umPasso("  ", 5));
        for (String id : new String[] { "meu", "nunca-existiu", "semnome" }) assertEquals(id, 6, bipes(Tipos.planoDoItem(item(id), b, fabrica())));
        assertEquals(14, avisos(Tipos.planoDoItem(item("urgente"), banco("urgente", umPasso("U", 1).put("apagado", true)), fabrica())));
        assertEquals(3, avisos(Tipos.planoDoItem(item("x"), banco("lembrete", umPasso("L", 1).put("apagado", true)), fabrica())));
    }

    @Test
    public void planoEstragadoUsaOLembreteDeFabricaNuncaFicaMudo() throws Exception {
        Object[] ruins = { new JSONObject(), new JSONArray(), 7, true, new JSONObject().put("passos", new JSONArray()),
            SequenciaTest.plano(0, 15, 0, "gritar", 1), SequenciaTest.plano(0, 15, 0, "bipar", 99), SequenciaTest.plano(0, 15, 1, "bipar", 1) };
        for (Object ruim : ruins) {
            assertEquals(ruim.toString(), 3, avisos(Tipos.planoDoItem(item(ruim), new JSONArray(), fabrica())));
            assertEquals(ruim.toString(), 3, avisos(Tipos.planoDoItem(item("meu"), banco("meu", ruim, "lembrete", umPasso("L", 6)), fabrica())));
        }
    }

    @Test
    public void validacaoIgualADaPagina() throws Exception {
        assertTrue(Tipos.valido(SequenciaTest.plano(10, 1, 0, "bipar", 20, 1, "vibrar", 0)));
        assertTrue(Tipos.valido(SequenciaTest.plano(0, 240, 0, "furar", 1, 120, "furar", 20)));
        assertTrue("720 min", Tipos.valido(SequenciaTest.plano(2, 240, 0, "furar", 1, 80, "furar", 1)));
        assertFalse("721 min ou mais", Tipos.valido(SequenciaTest.plano(2, 240, 0, "furar", 1, 81, "furar", 1)));
        Object[][] ruins = { { 1, "bipar", 1 }, { 0, "bipar", 0 }, { 0, "bipar", 21 }, { 0, "bipar", 1.5 }, { 0, "bipar", "1" }, { 0, "vibrar", 1 },
            { 0, "bipar", 1, 0, "bipar", 1 }, { 0, "bipar", 1, 121, "bipar", 1 } };
        for (Object[] r : ruins) assertFalse(java.util.Arrays.toString(r), Tipos.valido(SequenciaTest.plano(0, 15, r)));
        assertFalse(Tipos.valido(SequenciaTest.plano(11, 1, 0, "bipar", 1)));
        assertFalse(Tipos.valido(SequenciaTest.plano(-1, 1, 0, "bipar", 1)));
        assertFalse(Tipos.valido(SequenciaTest.plano(0, 0, 0, "bipar", 1)));
        assertFalse(Tipos.valido(SequenciaTest.plano(0, 241, 0, "bipar", 1)));
        assertFalse(Tipos.valido(SequenciaTest.plano(0, 15, 0, "bipar", 1).put("simbolo", "buzina")));
        Object[] muitos = new Object[63];
        for (int k = 0; k < 21; k++) { muitos[k * 3] = k == 0 ? 0 : 1; muitos[k * 3 + 1] = "bipar"; muitos[k * 3 + 2] = 1; }
        assertFalse(Tipos.valido(SequenciaTest.plano(0, 15, muitos)));
        assertFalse(Tipos.valido(null));
    }

    @Test
    public void assinaturaIgualADaPaginaESemDependerDaOrdem() throws Exception {
        JSONObject a = SequenciaTest.plano(1, 15, 0, "bipar", 1, 2, "furar", 3).put("nome", "A");
        assertEquals("sino|0,bipar,1;2,furar,3|15,1", Tipos.assinatura(a));
        assertEquals(Tipos.assinatura(a), Tipos.assinatura(new JSONObject(a.toString()).put("nome", "B")));
        assertEquals("um", Tipos.assinatura(null));
        assertEquals("um", Tipos.assinatura(JSONObject.NULL));
        assertEquals("um", Tipos.assinatura("um"));
        assertEquals("urgente", Tipos.assinatura("urgente"));
        assertEquals("invalido", Tipos.assinatura(new JSONObject()));
    }
}
