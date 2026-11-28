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

/** Na hora marcada: mostra a notificacao do lembrete (ou do fim do timer). */
public class AlarmeReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent in) {
        Agenda.criarCanal(ctx);
        String id = in.getStringExtra("id");
        if (id == null) return;
        String titulo = in.getStringExtra("titulo");
        boolean timer = Agenda.ID_TIMER.equals(id);
        Intent abrir = new Intent(Intent.ACTION_VIEW, Uri.parse("planodevoo://hoje"), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent toque = PendingIntent.getActivity(ctx, Agenda.codigo(id), abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, Agenda.CANAL)
            .setSmallIcon(R.drawable.ic_stat_aviao)
            .setColor(0xFFB0126B)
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
