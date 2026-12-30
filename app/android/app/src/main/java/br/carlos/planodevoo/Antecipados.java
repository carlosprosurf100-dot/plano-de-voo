package br.carlos.planodevoo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Os avisos antes da tarefa, sem nada do Android: as mesmas regras de src/antecipados.js, para o celular rearmar
 * com a pagina fechada. O id ("tarefa:avDIAS:ancora") e o momento sao chaves das respostas: tem de sair IGUAIS
 * aos da pagina, letra por letra. Mudou a regra la, muda aqui.
 *
 * Respostas = Map "id@momento" -> `ate` quando a resposta e "adiado"; "" para qualquer outra ("ja vi").
 */
final class Antecipados {
    private static final int DIAS_MIN = 1, DIAS_MAX = 365, QUANTOS = 5;
    private static final int MAX_ADIAMENTOS = 50;  // um adiamento que aponta para si mesmo nao prende nada
    private static final Pattern DIA = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern HORA = Pattern.compile("T(\\d{2}:\\d{2})");
    private static final Pattern ID = Pattern.compile("(.+):av(\\d{1,3}):(\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2})?)");

    private Antecipados() {}

    /* ---------- os dias ---------- */
    /** Inteiros de 1 a 365, sem repetir, do maior para o menor, no maximo 5. O que nao for lista vale vazia. */
    static List<Integer> normalizar(Object v) {
        TreeSet<Integer> dias = new TreeSet<>(Collections.<Integer>reverseOrder());
        JSONArray a = v instanceof JSONArray ? (JSONArray) v : new JSONArray();
        for (int i = 0; i < a.length(); i++) {
            Object x = a.opt(i);
            if (!(x instanceof Number)) continue;
            double d = ((Number) x).doubleValue();
            if (d == Math.rint(d) && d >= DIAS_MIN && d <= DIAS_MAX) dias.add((int) d);
        }
        List<Integer> saida = new ArrayList<>(dias);
        return saida.subList(0, Math.min(QUANTOS, saida.size()));
    }

    /* ---------- data, hora e id ---------- */
    static String ancora(JSONObject it) {
        String q = Agenda.texto(it, "quando");
        if (!q.isEmpty()) return q;
        String d = Agenda.texto(it, "dia");
        return d.isEmpty() ? Agenda.texto(it, "prazo") : d;
    }

    private static String horaNoTexto(String s) {
        Matcher m = HORA.matcher(s == null ? "" : s);
        return m.find() ? m.group(1) : "";
    }

    static String hora(JSONObject it) {
        String h = horaNoTexto(Agenda.texto(it, "quando"));
        if (h.isEmpty()) h = horaNoTexto(Agenda.texto(it, "prazo"));
        return h.isEmpty() ? "09:00" : h;
    }

    private static String soDia(String s) { return s.substring(0, Math.min(10, s.length())); }

    private static boolean ehData(String d) { return DIA.matcher(d).matches(); }

    /** Contas de data em UTC, como somarDias na pagina: horario de verao nao mexe no dia. */
    private static String somarDias(String iso, int n) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
        c.clear();
        c.set(Integer.parseInt(iso.substring(0, 4)), Integer.parseInt(iso.substring(5, 7)) - 1, Integer.parseInt(iso.substring(8, 10)));
        c.add(Calendar.DAY_OF_MONTH, n);
        return formatar("yyyy-MM-dd", c.getTimeInMillis(), c.getTimeZone());
    }

    private static String formatar(String formato, long ms, TimeZone fuso) {
        SimpleDateFormat f = new SimpleDateFormat(formato, Locale.US);
        f.setTimeZone(fuso);
        return f.format(new Date(ms));
    }

    /** Quando o aviso de `dias` dias toca; "" sem data. */
    static String momento(JSONObject it, int dias) {
        String dia = soDia(ancora(it));
        return ehData(dia) ? somarDias(dia, -dias) + "T" + hora(it) : "";
    }

    static String idDoAviso(String item, int dias, String ancora) { return item + ":av" + dias + ":" + ancora; }

    /** {tarefa, dias, ancora}, ou null se nao e id de aviso. */
    static String[] lerId(String aid) {
        Matcher m = ID.matcher(String.valueOf(aid));
        return m.matches() ? new String[]{m.group(1), String.valueOf(Integer.parseInt(m.group(2))), m.group(3)} : null;
    }

    /* ---------- titulo ---------- */
    /** "Em N dias: titulo", N = dias do momento em que toca ate a data (tituloDoAviso, na pagina). */
    static String titulo(String momento, String ancora, String daTarefa) {
        int n = 0;
        while (n <= DIAS_MAX && somarDias(soDia(momento), n).compareTo(soDia(ancora)) < 0) n++;
        String t = "Em " + n + (n == 1 ? " dia: " : " dias: ") + daTarefa;
        return t.substring(0, Math.min(120, t.length()));
    }

    /** O titulo de um aviso ja montado, levado para outro momento: so o numero de dias muda. */
    static String tituloAdiado(JSONObject lembrete, String ate) {
        String antes = Agenda.texto(lembrete, "titulo");
        return titulo(ate, Agenda.texto(lembrete, "ancora"), antes.replaceFirst("^Em \\d+ dias?: ", ""));
    }

    /* ---------- respostas ---------- */
    /** Segue os adiamentos a partir de `base`: {momento, "1" se ja foi visto, "0" se nao}. */
    static String[] momentoEfetivo(String aid, String base, Map<String, String> respostas) {
        String momento = base;
        for (int k = 0; k < MAX_ADIAMENTOS; k++) {
            String chave = Sequencia.chave(aid, momento);
            if (!respostas.containsKey(chave)) break;
            String ate = respostas.get(chave);
            if (Agenda.quandoEmMs(ate) < 0) return new String[]{momento, "1"};
            momento = ate;
        }
        return new String[]{momento, "0"};
    }

    /* ---------- os avisos de uma tarefa ---------- */
    private static boolean avisa(JSONObject it) {
        if (it == null || Agenda.concluida(it)) return false;
        String lista = Agenda.texto(it, "lista");
        return !"referencia".equals(lista) && Sequencia.LISTAS_ATIVAS.contains(lista);
    }

    /**
     * O que o aparelho deve armar (avisosParaTocar, na pagina): os avisos que ainda vao chegar e o atual que foi
     * adiado, se ainda cabe antes do proximo e do dia da tarefa. Aviso que ja passou nao toca atrasado.
     */
    static List<JSONObject> lembretes(JSONArray itens, JSONArray tipos, JSONObject fabrica, Map<String, String> respostas, long agora) {
        List<JSONObject> saida = new ArrayList<>();
        String hoje = formatar("yyyy-MM-dd", agora, TimeZone.getDefault());
        for (int i = 0; itens != null && i < itens.length(); i++) {
            try {
                daTarefa(saida, itens.optJSONObject(i), tipos, fabrica, respostas, agora, hoje);
            } catch (Exception itemEstranho) { /* os outros avisos nao dependem deste */ }
        }
        return saida;
    }

    private static void daTarefa(List<JSONObject> saida, JSONObject it, JSONArray tipos, JSONObject fabrica,
            Map<String, String> respostas, long agora, String hoje) throws Exception {
        if (!avisa(it)) return;
        String ancora = ancora(it), dia = soDia(ancora), tarefa = it.optString("id");
        if (!ehData(dia) || hoje.compareTo(dia) >= 0) return;
        List<Integer> dias = normalizar(it.opt("avisarAntes"));  // mais dias primeiro = ordem de tempo
        int atual = -1;  // o ultimo que ja chegou
        for (int k = 0; k < dias.size(); k++) if (Agenda.quandoEmMs(momento(it, dias.get(k))) <= agora) atual = k;
        for (int k = 0; k < dias.size(); k++) {
            int n = dias.get(k);
            String id = idDoAviso(tarefa, n, ancora), momento = momento(it, n);
            if (Agenda.quandoEmMs(momento) <= agora) {
                if (k != atual) continue;
                String[] efetivo = momentoEfetivo(id, momento, respostas);
                long quando = Agenda.quandoEmMs(efetivo[0]);
                if ("1".equals(efetivo[1]) || quando <= agora || soDia(efetivo[0]).compareTo(dia) >= 0
                    || k + 1 < dias.size() && quando >= Agenda.quandoEmMs(momento(it, dias.get(k + 1)))) continue;
                momento = efetivo[0];
            }
            Object alarme = it.isNull("alarme") ? "lembrete" : it.opt("alarme");
            JSONObject plano = Tipos.planoDoItem(new JSONObject().put("alarme", alarme), tipos, fabrica);
            saida.add(new JSONObject().put("id", id).put("tarefa", tarefa).put("dias", n).put("ancora", ancora)
                .put("titulo", titulo(momento, ancora, Agenda.texto(it, "titulo"))).put("quando", Agenda.quandoEmMs(momento))
                .put("quandoTexto", momento).put("alarme", Tipos.assinatura(alarme))
                .put("plano", plano == null ? JSONObject.NULL : plano).put("escolhido", 0));
        }
    }

    /** O aviso armado ou na tela ainda vale para a tarefa como ela esta agora? (avisoVigente, na pagina) */
    static boolean vigente(JSONObject tarefa, int dias, String ancora, String hoje) {
        return avisa(tarefa) && ancora(tarefa).equals(ancora) && normalizar(tarefa.opt("avisarAntes")).contains(dias)
            && hoje.compareTo(soDia(ancora)) < 0;
    }

    /* ---------- adiar ---------- */
    /**
     * O novo momento ao adiar no celular, que so oferece "amanha" (outro dia abre a pagina); a hora continua a
     * mesma. null = nao pode: cairia no dia da tarefa ou no passado.
     */
    static String adiarPara(String momento, String ancora, String opcao, long agora, TimeZone fuso) {
        if (!"amanha".equals(opcao)) return null;
        String dia = somarDias(formatar("yyyy-MM-dd", agora, fuso), 1), hora = horaNoTexto(momento);
        if (dia.compareTo(soDia(ancora)) >= 0) return null;
        String novo = dia + "T" + (hora.isEmpty() ? "09:00" : hora);
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
            f.setTimeZone(fuso);
            return f.parse(novo).getTime() > agora ? novo : null;
        } catch (ParseException e) {
            return null;
        }
    }

    static boolean podeAmanha(JSONObject lembrete, long agora, TimeZone fuso) {
        return adiarPara(Agenda.texto(lembrete, "quandoTexto"), Agenda.texto(lembrete, "ancora"), "amanha", agora, fuso) != null;
    }

    /* ---------- de quem e ---------- */
    /** A tarefa de um lembrete ou de um estado de sequencia (no aviso antes, o id e o do aviso; no de pagamento, e o pagamento). */
    static String tarefaDe(JSONObject o) {
        String t = Agenda.texto(o, "tarefa");
        if (t.isEmpty()) t = Agenda.texto(o, "pagamento");
        if (t.isEmpty()) t = Agenda.texto(o, "id");
        return t.isEmpty() ? Agenda.texto(o, "item") : t;
    }

    static boolean ehAviso(JSONObject o) { return !Agenda.texto(o, "tarefa").isEmpty(); }
}
