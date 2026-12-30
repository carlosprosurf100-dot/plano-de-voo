package br.carlos.planodevoo;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.TimeZone;

/**
 * Os botoes da notificacao: Feito, Adiar (e as tres opcoes) e Visto. Funcionam com a tela bloqueada e
 * sem internet: calam na hora, guardam a resposta no celular e ela sobe quando der.
 */
public class RespostaReceiver extends BroadcastReceiver {
    static final String ACAO = "br.carlos.planodevoo.RESPONDER";
    private static long ultimoToque = 0;

    @Override
    public void onReceive(Context ctx, Intent in) {
        try {
            JSONObject lembrete = new JSONObject(in.getStringExtra("lembrete"));
            String opcao = in.getStringExtra("opcao"), chave = Sequencia.chaveDoLembrete(lembrete);
            if (opcao == null) return;
            // toque duplo: o segundo cairia nas opcoes de adiar, ou na notificacao que subiu para o lugar desta
            long agora = System.currentTimeMillis();
            if (Sequencia.toqueRepetido(agora, ultimoToque)) return;
            ultimoToque = agora;
            if ("adiar".equals(opcao)) {
                // so mostra as opcoes: sem escolha, o proximo aviso volta com os botoes normais
                Tocador.parar(ctx, chave);
                Avisos.mostrar(ctx, lembrete, in.getStringExtra("detalhe"), true);
                return;
            }
            if (Antecipados.ehAviso(lembrete)) responderAviso(ctx, lembrete, chave, opcao);
            else responder(ctx, lembrete, chave, opcao);
        } catch (Exception estragado) {
            // botao de uma versao antiga, sem os dados: nada a fazer
        }
    }

    /**
     * A linha de uma resposta a um aviso antes: nunca se aplica na tarefa. Adiado leva junto a copia do aviso no
     * momento novo (`lembrete`, que so fica no celular).
     */
    static JSONObject linhaDoAviso(JSONObject lembrete, String resposta, String ate, long em) throws JSONException {
        JSONObject linha = new JSONObject().put("item", lembrete.getString("id")).put("quando", lembrete.getString("quandoTexto"))
            .put("resposta", resposta).put("ate", ate == null ? JSONObject.NULL : ate).put("aplicar", false).put("em", em);
        if (ate != null) linha.put("lembrete", new JSONObject(lembrete.toString()).put("quandoTexto", ate)
            .put("titulo", Antecipados.tituloAdiado(lembrete, ate)).put("quando", Agenda.quandoEmMs(ate)).put("escolhido", em));
        return linha;
    }

    /** "Já vi" e "Amanhã" de um aviso antes. Amanha que nao cabe mais (e qualquer outra opcao): so cala. */
    private static void responderAviso(Context ctx, JSONObject lembrete, String chave, String opcao) throws Exception {
        long agora = System.currentTimeMillis();
        String ate = "amanha".equals(opcao) ? Antecipados.adiarPara(lembrete.getString("quandoTexto"), lembrete.getString("ancora"),
            opcao, agora, TimeZone.getDefault()) : null;
        if (!"visto".equals(opcao) && ate == null) {
            Insistencia.parar(ctx, chave);
            return;
        }
        guardarECalar(ctx, linhaDoAviso(lembrete, ate == null ? "visto" : "adiado", ate, agora).put("dono", Nuvem.usuario(ctx)), chave);
    }

    private static void responder(Context ctx, JSONObject lembrete, String chave, String opcao) throws Exception {
        long agora = System.currentTimeMillis();
        boolean visto = "visto".equals(opcao), feito = "feito".equals(opcao);
        JSONObject linha = new JSONObject().put("dono", Nuvem.usuario(ctx)).put("item", lembrete.getString("id"))
            .put("quando", lembrete.getString("quandoTexto")).put("resposta", visto ? "visto" : feito ? "feito" : "adiado")
            .put("ate", JSONObject.NULL).put("aplicar", !visto).put("em", agora);
        if (!visto && !feito) {
            String ate = Sequencia.adiarPara(lembrete.getString("quandoTexto"), opcao, agora, TimeZone.getDefault());
            JSONObject novo = new JSONObject(lembrete.toString()).put("quandoTexto", ate).put("quando", Agenda.quandoEmMs(ate)).put("escolhido", agora);
            linha.put("ate", ate).put("lembrete", novo);  // `lembrete` so fica no celular (ver Agenda.comLocais)
        }
        guardarECalar(ctx, linha, chave);
    }

    /** Guarda a resposta, cala e, se foi um adiar (`lembrete` na linha), ja arma o momento novo. */
    private static void guardarECalar(Context ctx, JSONObject linha, String chave) throws Exception {
        boolean guardou;
        try {
            guardou = Respostas.guardar(Insistencia.pastaDasRespostas(ctx), linha);  // antes de calar: se o app morrer, a resposta vale
        } finally {
            Insistencia.parar(ctx, chave);
        }
        if (!guardou) return;  // toque repetido: ja vale a primeira
        JSONObject novo = linha.optJSONObject("lembrete");
        if (novo != null) Agenda.armarUm(ctx, novo);
        EntradaWorker.enviar(ctx);
        PlanoPlugin.avisarRespondeu(ctx);
    }
}
