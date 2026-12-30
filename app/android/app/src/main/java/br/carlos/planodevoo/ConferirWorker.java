package br.carlos.planodevoo;

import android.content.Context;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * A cada 15 minutos, com o app fechado: le os itens no banco, reagenda os alarmes (lembrete criado
 * ou mudado no PC chega aqui) e atualiza a contagem do widget. Decisao do Carlos (27/11/2026):
 * conferencia periodica em vez de notificacao empurrada; limite aceito de ate 15 min de atraso.
 */
public class ConferirWorker extends Worker {
    public ConferirWorker(@NonNull Context ctx, @NonNull WorkerParameters p) { super(ctx, p); }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try {
            Tocador.devolverSePreciso(ctx);
            JSONArray itens = Nuvem.itensAtivos(ctx);
            if (itens == null) return Result.success();  // ninguem entrou: nada a fazer
            boolean inteira = itens.length() < 1000;  // o banco devolve no maximo 1.000: acima disso, ausencia nao prova nada
            JSONArray tipos = Nuvem.tipos(ctx);
            Set<String> respondidos = Nuvem.respondidos(ctx);
            Map<String, String> avisos = Nuvem.respostasDeAvisos(ctx);
            // Pagamentos. Falha aqui (ate a tabela que ainda nao existe) nao derruba os lembretes das tarefas
            String hora = Pagamentos.HORA_PADRAO;
            Set<String> vivos = null;  // null: sem a configuracao, nenhum pagamento e tirado
            try {
                JSONObject cfg = Nuvem.configDoFinanceiro(ctx);
                hora = Pagamentos.hora(Agenda.texto(cfg, "financeiroHora"));
                vivos = Pagamentos.financeirosVivos(cfg);
            } catch (Exception semConfig) { /* 09:00, e todos valem */ }
            JSONArray pagamentos = new JSONArray();
            boolean leuPagamentos = false, pagamentosInteiros = false;
            try {
                JSONArray doBanco = Nuvem.pagamentos(ctx);
                avisos.putAll(Nuvem.respostasDePagamentos(ctx));
                pagamentos = Pagamentos.dosVivos(doBanco, vivos);
                leuPagamentos = true;
                pagamentosInteiros = doBanco.length() < 1000;
            } catch (Exception semPagamentos) { /* os alarmes armados continuam (manterPagamentos) */ }
            // as deste celular, lidas DEPOIS do banco: um Feito sem internet nao volta a tocar, e um Adiar nao perde o alarme
            List<JSONObject> locais = Insistencia.respostasLocais(ctx);
            respondidos.addAll(Respostas.chaves(locais));
            Nuvem.somarAvisos(avisos, locais);  // um "Já vi" ou "Amanhã" ainda na fila tambem vale
            Nuvem.somarPagamentos(avisos, locais);
            itens = Agenda.comRespostas(itens, locais);
            JSONObject grupos = Agenda.lembretesDosItens(itens, tipos, Insistencia.fabrica(ctx), respondidos, avisos, pagamentos, hora,
                System.currentTimeMillis());
            JSONArray lembretes = grupos.getJSONArray("lembretes");
            if (!leuPagamentos) lembretes = Agenda.manterPagamentos(lembretes, Agenda.guardados(ctx));
            Agenda.reagendar(ctx, Agenda.paraOConferidor(ctx, lembretes));
            Set<String> mudados = Agenda.mudadosNaPagina(ctx);
            Insistencia.conciliar(ctx, porId(itens, pagamentos), inteira, pagamentosInteiros, respondidos, tipos, mudados);
            Insistencia.comecarAtrasados(ctx, grupos.getJSONArray("vencidos"), respondidos, mudados);
            Avisos.tirarRespondidas(ctx, respondidos);
            PlanoWidget.atualizar(ctx, Agenda.paraHoje(itens));
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }

    /** Id -> tarefa e id -> pagamento, para o conferir das sequencias (Antecipados.tarefaDe diz qual procurar). */
    static Map<String, JSONObject> porId(JSONArray itens, JSONArray pagamentos) {
        Map<String, JSONObject> m = new HashMap<>();
        for (JSONArray lista : new JSONArray[]{itens, pagamentos}) {
            for (int i = 0; i < lista.length(); i++) {
                JSONObject o = lista.optJSONObject(i);
                if (o != null) m.put(o.optString("id"), o);
            }
        }
        return m;
    }

    /** Uma conferencia extra, assim que houver internet. */
    static void agora(Context ctx) {
        OneTimeWorkRequest.Builder b = new OneTimeWorkRequest.Builder(ConferirWorker.class)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build());
        if (Build.VERSION.SDK_INT >= 31) b.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST);
        WorkManager.getInstance(ctx).enqueueUniqueWork("conferir-agora", ExistingWorkPolicy.REPLACE, b.build());
    }

    static void agendarPeriodico(Context ctx) {
        PeriodicWorkRequest pedido = new PeriodicWorkRequest.Builder(ConferirWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("conferir-lembretes", ExistingPeriodicWorkPolicy.KEEP, pedido);
    }
}
