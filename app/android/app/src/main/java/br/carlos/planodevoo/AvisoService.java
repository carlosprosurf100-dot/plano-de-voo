package br.carlos.planodevoo;

import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.LinkedBlockingQueue;

/**
 * Mostra e toca os avisos, mesmo com o app fechado. E um servico curto (o Android da ate ~3 minutos),
 * ligado pelo proprio alarme. Espera 1,5 s para juntar os avisos do mesmo minuto.
 */
public class AvisoService extends Service {
    private static final int ID = 7300;
    private static final long JUNTAR_MS = 1500, CONSULTA_MS = 4000, SOM_MS = 30000;
    private static final LinkedBlockingQueue<JSONObject> FILA = new LinkedBlockingQueue<>();
    private static PowerManager.WakeLock acordado = null;
    private boolean trabalhando = false;
    private int ultimo = 0;

    /** Segura o processador ligado por ate 1 minuto: entre o alarme e o servico, o celular poderia dormir. */
    private static synchronized void segurarAcordado(Context ctx) {
        if (acordado == null) {
            acordado = ctx.getApplicationContext().getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "planodevoo:aviso");
            acordado.setReferenceCounted(false);
        }
        acordado.acquire(60000);
    }

    private static synchronized void soltar() {
        if (acordado != null && acordado.isHeld()) acordado.release();
    }

    /** Solta o processador, se nao chegou outro aviso. false = chegou, e quem chamou deve continuar. */
    private static boolean soltarSeVazia() {
        synchronized (FILA) {
            if (!FILA.isEmpty()) return false;
            soltar();
            return true;
        }
    }

    /** Chamar de dentro de um alarme. `estado` = o aviso que sai agora (null: nada a fazer). */
    static void tocar(Context ctx, JSONObject estado, @Nullable BroadcastReceiver receptor) {
        if (estado == null) return;
        synchronized (FILA) {  // junto com soltarSeVazia: um aviso que termina nunca solta o processador que este segurou
            FILA.add(estado);
            segurarAcordado(ctx);
        }
        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, AvisoService.class));
        } catch (RuntimeException negado) {
            semServico(ctx.getApplicationContext(), receptor);
        }
    }

    /** O Android nao deixou comecar o servico: faz o que der em poucos segundos, sem ele. */
    private static void semServico(Context ctx, @Nullable BroadcastReceiver receptor) {
        final BroadcastReceiver.PendingResult espera = receptor == null ? null : receptor.goAsync();
        new Thread(() -> {
            try {
                List<JSONObject> lote = new ArrayList<>();
                FILA.drainTo(lote);
                if (!lote.isEmpty()) Insistencia.processar(ctx, lote, 1500, 6000);
            } finally {
                soltarSeVazia();
                if (espera != null) espera.finish();
            }
        }, "plano-aviso-direto").start();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            ServiceCompat.startForeground(this, ID, Avisos.deFundo(this),
                Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE : 0);
        } catch (RuntimeException negado) { /* segue sem o modo de primeiro plano: melhor curto do que nada */ }
        synchronized (this) {
            ultimo = startId;
            if (!trabalhando) {
                trabalhando = true;
                new Thread(this::trabalhar, "plano-aviso").start();
            }
        }
        return START_NOT_STICKY;  // se o Android matar, o proximo alarme ja esta marcado
    }

    private void trabalhar() {
        while (true) {
            try {
                Thread.sleep(JUNTAR_MS);
                List<JSONObject> lote = new ArrayList<>();
                FILA.drainTo(lote);
                if (!lote.isEmpty()) Insistencia.processar(getApplicationContext(), lote, CONSULTA_MS, SOM_MS);
            } catch (InterruptedException | RuntimeException e) {
                // um aviso com problema nao pode prender os outros
            }
            synchronized (this) {
                if (!soltarSeVazia()) continue;
                trabalhando = false;
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
                stopSelf(ultimo);
                return;
            }
        }
    }

    /** O Android avisa que o tempo do servico curto acabou (nao deveria: cada aviso leva segundos). */
    @Override
    public void onTimeout(int startId) {
        Tocador.parar(this, null);
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) { return null; }
}
