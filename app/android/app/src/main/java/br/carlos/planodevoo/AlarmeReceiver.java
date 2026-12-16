package br.carlos.planodevoo;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Na hora marcada: comeca a sequencia do lembrete, da o proximo aviso dela, mostra a notificacao
 * simples (um aviso so e fim do timer), ou passa um fim de bloco ao FimDeBlocoWorker.
 */
public class AlarmeReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent in) {
        Avisos.criarCanais(ctx);
        Tocador.devolverSePreciso(ctx);
        if (Insistencia.ACAO.equals(in.getAction())) {
            String chave = in.getStringExtra("chave");
            if (chave != null) AvisoService.tocar(ctx, Insistencia.proximo(ctx, chave), this);
            return;
        }
        String id = in.getStringExtra("id");
        if (id == null) return;
        if (id.startsWith(Agenda.PREFIXO_BLOCO)) {
            // contar pede o banco, e um receiver nao pode usar a rede: quem conta e avisa e o trabalho de fundo
            String fim = in.getStringExtra("fim");
            if (fim != null) FimDeBlocoWorker.agora(ctx, fim);
            return;
        }
        JSONObject lembrete = null;
        try { if (in.hasExtra("lembrete")) lembrete = new JSONObject(in.getStringExtra("lembrete")); }
        catch (JSONException estragado) { /* alarme de uma versao antiga: aviso simples */ }
        if (lembrete != null && !lembrete.optString("quandoTexto").isEmpty()) {
            if (lembrete.optJSONObject("plano") != null) Insistencia.comecar(ctx, lembrete, this);
            else if (!Respostas.chaves(Insistencia.respostasLocais(ctx)).contains(Sequencia.chaveDoLembrete(lembrete))) Avisos.mostrar(ctx, lembrete, "", false);
            return;
        }
        String titulo = in.getStringExtra("titulo");
        boolean timer = Agenda.ID_TIMER.equals(id);
        // o timer de uma tarefa abre a pergunta "Terminou?" dela; sem tarefa, o Hoje
        String link = timer ? Agenda.linkDoTimer(in.getStringExtra("item"), in.getStringExtra("sub")) : "planodevoo://hoje";
        Intent abrir = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent toque = PendingIntent.getActivity(ctx, Agenda.codigo(id), abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, Agenda.CANAL)
            .setSmallIcon(R.drawable.ic_stat_aviao)
            .setColor(0xFF5A3FD6)
            .setContentTitle(timer ? "Tempo!" : "Lembrete")
            .setContentText(titulo)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(titulo))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(timer ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(toque);
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManagerCompat.from(ctx).notify(Agenda.codigo(id), n.build());
    }
}
