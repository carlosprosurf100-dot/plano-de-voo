package br.carlos.planodevoo;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;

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
            JSONArray itens = Nuvem.itensAtivos(ctx);
            if (itens == null) return Result.success();  // ninguem entrou: nada a fazer
            Agenda.reagendar(ctx, Agenda.paraOConferidor(ctx, Agenda.lembretesDosItens(itens)));
            PlanoWidget.atualizar(ctx, Agenda.paraHoje(itens));
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }

    static void agendarPeriodico(Context ctx) {
        PeriodicWorkRequest pedido = new PeriodicWorkRequest.Builder(ConferirWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("conferir-lembretes", ExistingPeriodicWorkPolicy.KEEP, pedido);
    }
}
