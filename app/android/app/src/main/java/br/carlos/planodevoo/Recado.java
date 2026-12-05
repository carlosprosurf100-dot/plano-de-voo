package br.carlos.planodevoo;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;

/** O "recado" que toda escrita do celular leva ao banco: de onde veio e de qual aparelho. Sem Android aqui. */
final class Recado {
    static final String AVISO = "celular-aviso", CAPTURA = "celular-captura";
    private static final String LETRAS = "0123456789abcdefghijklmnopqrstuvwxyz";

    private Recado() {}

    /** 8 caracteres de 0-9 e a-z. */
    static String novoId(Random r) {
        StringBuilder s = new StringBuilder(8);
        for (int i = 0; i < 8; i++) s.append(LETRAS.charAt(r.nextInt(LETRAS.length())));
        return s.toString();
    }

    /** x-pv-origem e x-pv-aparelho, nessa ordem; valor nulo ou vazio fica de fora. */
    static Map<String, String> cabecalhos(String origem, String aparelho) {
        Map<String, String> m = new LinkedHashMap<>();
        if (origem != null && !origem.isEmpty()) m.put("x-pv-origem", origem);
        if (aparelho != null && !aparelho.isEmpty()) m.put("x-pv-aparelho", aparelho);
        return m;
    }
}
