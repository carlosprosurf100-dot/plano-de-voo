package br.carlos.planodevoo;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.service.quicksettings.TileService;

/**
 * Botao "+ Plano de Voo" na barra de notificacoes (configuracoes rapidas). Abre a captura da caixa
 * de entrada. Com o celular bloqueado, o Android pede o desbloqueio antes (decisao do desenho:
 * ninguem com o aparelho na mao anota na conta dele).
 */
public class CapturaTile extends TileService {
    @Override
    public void onClick() {
        unlockAndRun(this::abrir);
    }

    private void abrir() {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("planodevoo://captura?tipo=entrada"), this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 7201, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else {
            startActivityAndCollapse(i);
        }
    }
}
