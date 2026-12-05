package br.carlos.planodevoo;

import android.content.Context;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Collections;
import java.util.Set;

/**
 * Um bloco da grade acabou: conta as tarefas abertas nele e, se sobrou alguma, avisa uma vez. Conta
 * com o banco (a mesma leitura do ConferirWorker); sem internet, com a foto que a pagina mandou
 * junto com o fim do bloco, menos o que foi concluido neste celular. Na duvida, avisa.
 */
public class FimDeBlocoWorker extends Worker {
    private static final String FIM = "fim";
    private static final int IDS_SE_NAO_COUBER = 100;

    public FimDeBlocoWorker(@NonNull Context ctx, @NonNull WorkerParameters p) { super(ctx, p); }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try {
            JSONObject fim = new JSONObject(getInputData().getString(FIM));
            int n;
            try {
                JSONArray itens = Nuvem.itensAtivos(ctx);
                if (itens == null) throw new IllegalStateException("sem login");  // sem prova: vale a foto
                // as respostas deste celular lidas DEPOIS do banco: um Feito que ainda nao subiu ja conta
                n = Agenda.abertasNoBloco(Agenda.comRespostas(itens, Insistencia.respostasLocais(ctx)), fim);
            } catch (Exception semBanco) {
                n = Agenda.abertasPelaFoto(fim.optJSONArray("ids"), feitosAqui(ctx));
            }
            if (n > 0) Avisos.mostrarFimDeBloco(ctx, fim, n);
        } catch (Exception estragado) { /* fim ilegivel: nada a avisar */ }
        return Result.success();  // nunca tenta de novo: o aviso e daquela hora
    }

    private static Set<String> feitosAqui(Context ctx) {
        try { return Agenda.feitosAqui(Insistencia.respostasLocais(ctx)); }
        catch (Exception semRespostas) { return Collections.emptySet(); }
    }

    /** Chamado pelo alarme: o trabalho sai ja, sem esperar rede (sem internet, conta pela foto). */
    static void agora(Context ctx, String fim) {
        OneTimeWorkRequest.Builder b = new OneTimeWorkRequest.Builder(FimDeBlocoWorker.class).setInputData(dados(fim));
        if (Build.VERSION.SDK_INT >= 31) b.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST);
        String nome;
        try { nome = Agenda.idDoFim(new JSONObject(fim)); } catch (Exception estragado) { nome = "bloco"; }
        WorkManager.getInstance(ctx).enqueueUniqueWork("fim-" + nome, ExistingWorkPolicy.KEEP, b.build());
    }

    /** O WorkManager recusa mais de 10 KB: uma foto enorme vai cortada (avisa com menos, mas avisa). */
    private static Data dados(String fim) {
        try { return new Data.Builder().putString(FIM, fim).build(); }
        catch (IllegalStateException grandeDemais) {
            try {
                JSONObject f = new JSONObject(fim);
                JSONArray ids = f.optJSONArray("ids"), menos = new JSONArray();
                for (int i = 0; ids != null && i < Math.min(ids.length(), IDS_SE_NAO_COUBER); i++) menos.put(ids.opt(i));
                return new Data.Builder().putString(FIM, f.put("ids", menos).toString()).build();
            } catch (Exception semJeito) {
                return new Data.Builder().putString(FIM, "{}").build();
            }
        }
    }
}
