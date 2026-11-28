package br.carlos.planodevoo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/** Widget da tela inicial: botao "+" (captura na caixa de entrada) e "N para hoje". */
public class PlanoWidget extends AppWidgetProvider {
    static final String PREFS = "pv_widget";

    static PendingIntent link(Context ctx, String endereco, int codigo) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(endereco), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews desenhar(Context ctx) {
        int n = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt("paraHoje", -1);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_plano);
        v.setTextViewText(R.id.widget_hoje, n < 0 ? "Plano de Voo" : n == 0 ? "Dia livre" : n == 1 ? "1 para hoje" : n + " para hoje");
        v.setOnClickPendingIntent(R.id.widget_mais, link(ctx, "planodevoo://captura?tipo=entrada", 7101));
        v.setOnClickPendingIntent(R.id.widget_hoje, link(ctx, "planodevoo://hoje", 7102));
        return v;
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager am, int[] ids) {
        for (int id : ids) am.updateAppWidget(id, desenhar(ctx));
    }

    /** Chamado pelo app e pelo conferidor de fundo quando a contagem muda. */
    static void atualizar(Context ctx, int paraHoje) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt("paraHoje", paraHoje).apply();
        AppWidgetManager am = AppWidgetManager.getInstance(ctx);
        int[] ids = am.getAppWidgetIds(new ComponentName(ctx, PlanoWidget.class));
        for (int id : ids) am.updateAppWidget(id, desenhar(ctx));
    }
}
