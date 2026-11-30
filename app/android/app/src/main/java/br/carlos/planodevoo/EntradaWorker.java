package br.carlos.planodevoo;

import android.content.Context;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.TimeUnit;

/**
 * Leva a fila do "Compartilhar -> Caixa de entrada" para o banco, com o app aberto ou fechado.
 * Sem internet, o proprio Android espera a rede voltar e chama de novo (ate depois de reiniciar).
 */
public class EntradaWorker extends Worker {
    public EntradaWorker(@NonNull Context ctx, @NonNull WorkerParameters p) { super(ctx, p); }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        File pasta = EntradaActivity.pasta(ctx);
        if (!Entrada.temAlgo(pasta)) return Result.success();
        try {
            if (Nuvem.token(ctx) == null) return Result.success();  // sem login: PlanoPlugin chama de novo ao entrar
        } catch (Exception e) {
            return Result.retry();
        }
        String usuario = Nuvem.usuario(ctx);
        boolean acabou = Entrada.esvaziar(pasta, usuario, new Entrada.Banco() {
            @Override
            public String foto(String nome, String tipo, File arquivo) throws Exception {
                return Nuvem.subirFoto(ctx, usuario + "/" + nome, tipo, arquivo);
            }

            @Override
            public void item(JSONObject item) throws Exception { Nuvem.gravarItem(ctx, usuario, item); }
        });
        PlanoPlugin.avisarEntrada();  // app aberto: a lista mostra o item novo na hora
        return acabou ? Result.success() : Result.retry();
    }

    /** REPLACE: um compartilhamento novo nao fica preso na espera de uma tentativa que falhou. */
    static void enviar(Context ctx) {
        OneTimeWorkRequest.Builder b = new OneTimeWorkRequest.Builder(EntradaWorker.class)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS);
        // antes do Android 12, "urgente" exigiria mostrar uma notificacao fixa durante o envio
        if (Build.VERSION.SDK_INT >= 31) b.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST);
        WorkManager.getInstance(ctx).enqueueUniqueWork("enviar-entrada", ExistingWorkPolicy.REPLACE, b.build());
    }

    static void enviarSeTiver(Context ctx) {
        if (Entrada.temAlgo(EntradaActivity.pasta(ctx))) enviar(ctx);
    }
}
