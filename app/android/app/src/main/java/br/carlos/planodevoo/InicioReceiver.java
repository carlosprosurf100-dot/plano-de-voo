package br.carlos.planodevoo;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Depois de reiniciar o celular (ou atualizar o app), os alarmes do Android somem: rearma tudo. */
public class InicioReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent in) {
        Avisos.criarCanais(ctx);
        Tocador.devolverSePreciso(ctx);
        Insistencia.rearmar(ctx);
        Agenda.reagendarDoGuardado(ctx);
        Agenda.reagendarBlocosDoGuardado(ctx);
        EntradaWorker.enviarSeTiver(ctx);
        ConferirWorker.agendarPeriodico(ctx);
    }
}
