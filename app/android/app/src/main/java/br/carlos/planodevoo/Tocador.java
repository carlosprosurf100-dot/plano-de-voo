package br.carlos.planodevoo;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import org.json.JSONObject;

import java.util.function.BooleanSupplier;

/**
 * O som e a vibracao dos avisos. Os que furam o silencioso saem pelo canal de ALARME do Android; se
 * o volume de alarme estiver abaixo de 70%, sobe so enquanto bipa e volta ao que era, mesmo que o app
 * morra no meio (o valor antigo fica gravado e volta em devolverSePreciso). Se o dono mexer no volume
 * durante o bipe, vale o que ele escolheu.
 */
final class Tocador {
    private static final String PREFS = "pv_volume";
    private static final String TESTE = "teste";
    private static final int MS_POR_BIPE = 600, MS_LIGADO = 260, TAXA = 44100;
    private static final Object UM_POR_VEZ = new Object(), SINAL = new Object(), VOLUME = new Object();
    private static volatile String chaveAtual = null;
    private static volatile boolean parado = false, usandoVolume = false;
    private static volatile int teste = 0;

    private Tocador() {}

    // ---- o celular agora ----------------------------------------------------------------
    private static int modoDeToque(AudioManager am) {
        int m = am.getRingerMode();
        return m == AudioManager.RINGER_MODE_SILENT ? Sequencia.SILENCIOSO : m == AudioManager.RINGER_MODE_VIBRATE ? Sequencia.VIBRAR : Sequencia.NORMAL;
    }

    static int filtro(Context ctx) {
        switch (ctx.getSystemService(NotificationManager.class).getCurrentInterruptionFilter()) {
            case NotificationManager.INTERRUPTION_FILTER_PRIORITY: return Sequencia.PRIORIDADE;
            case NotificationManager.INTERRUPTION_FILTER_ALARMS: return Sequencia.ALARMES;
            case NotificationManager.INTERRUPTION_FILTER_NONE: return Sequencia.NADA;
            default: return Sequencia.TUDO;
        }
    }

    private static Vibrator vibrador(Context ctx) {
        return Build.VERSION.SDK_INT >= 31 ? ctx.getSystemService(VibratorManager.class).getDefaultVibrator() : ctx.getSystemService(Vibrator.class);
    }

    // ---- tocar e parar ------------------------------------------------------------------
    /**
     * Toca um aviso e so volta quando acaba, quando `continua` fica falso ou em `limiteMs`. Um por vez.
     * Chamar numa linha de fundo.
     */
    static void tocar(Context ctx, String chave, JSONObject plano, int passo, long limiteMs, BooleanSupplier continua) {
        synchronized (UM_POR_VEZ) {
            synchronized (SINAL) {
                chaveAtual = chave;
                parado = false;
            }
            try {
                if (!continua.getAsBoolean()) return;
                JSONObject p = plano.getJSONArray("passos").getJSONObject(passo);
                AudioManager am = ctx.getSystemService(AudioManager.class);
                int modo = am.getMode();
                boolean emLigacao = modo == AudioManager.MODE_IN_CALL || modo == AudioManager.MODE_IN_COMMUNICATION;
                Sequencia.Som som = Sequencia.comoTocar(p, modoDeToque(am), filtro(ctx), emLigacao);
                float forca = Sequencia.forca(plano, passo);
                int bipes = p.optInt("bipes", 0);
                long fim = System.currentTimeMillis() + limiteMs;
                if (som.vibra) vibrar(ctx, bipes, forca, som.alarme);
                if (som.bipa && bipes > 0) bipar(ctx, am, bipes, forca, som.alarme, fim, continua);
                else if (som.vibra) esperar(Math.min(limiteMs, bipes > 0 ? (long) bipes * MS_POR_BIPE : duracaoDaVibracao(forca)), continua);
            } catch (Exception ignorado) {
                // um erro de som nao pode derrubar a sequencia: a notificacao ja esta na tela
            } finally {
                cancelarVibracao(ctx);
                chaveAtual = null;
            }
        }
    }

    /** Corta o som agora. chave = null corta qualquer um. */
    static void parar(Context ctx, String chave) {
        synchronized (SINAL) {
            if (chaveAtual == null || (chave != null && !chave.equals(chaveAtual))) return;
            parado = true;
            SINAL.notifyAll();
        }
        cancelarVibracao(ctx);
    }

    /** Espera ate `ms`, acordando na hora se mandarem parar. false = parar. */
    private static boolean esperar(long ms, BooleanSupplier continua) {
        long fim = System.currentTimeMillis() + ms;
        synchronized (SINAL) {
            for (long falta = ms; !parado && falta > 0; falta = fim - System.currentTimeMillis()) {
                try { SINAL.wait(falta); } catch (InterruptedException e) { return false; }
            }
            if (parado) return false;
        }
        return continua.getAsBoolean();
    }

    // ---- vibracao -----------------------------------------------------------------------
    private static long duracaoDaVibracao(float forca) { return 200 + (long) (1000 * forca * forca); }

    private static void vibrar(Context ctx, int bipes, float forca, boolean alarme) {
        Vibrator v = vibrador(ctx);
        if (v == null || !v.hasVibrator()) return;
        int pulsos = Math.max(1, bipes);
        long[] tempos = new long[pulsos * 2];
        for (int k = 0; k < pulsos; k++) {
            tempos[k * 2] = k == 0 ? 0 : MS_POR_BIPE / 2;
            tempos[k * 2 + 1] = bipes > 0 ? MS_POR_BIPE / 2 : duracaoDaVibracao(forca);
        }
        AudioAttributes audio = atributos(alarme);
        if (Build.VERSION.SDK_INT < 26) {
            v.vibrate(tempos, -1, audio);
            return;
        }
        int[] forcas = new int[tempos.length];
        for (int k = 0; k < forcas.length; k++) forcas[k] = k % 2 == 0 ? 0 : Math.min(255, 90 + Math.round(165 * forca));
        VibrationEffect efeito = VibrationEffect.createWaveform(tempos, forcas, -1);
        if (Build.VERSION.SDK_INT >= 33) {
            v.vibrate(efeito, VibrationAttributes.createForUsage(alarme ? VibrationAttributes.USAGE_ALARM : VibrationAttributes.USAGE_NOTIFICATION));
        } else {
            v.vibrate(efeito, audio);
        }
    }

    private static void cancelarVibracao(Context ctx) {
        try { vibrador(ctx).cancel(); } catch (RuntimeException ignorado) { /* aparelho sem vibracao */ }
    }

    // ---- bipes --------------------------------------------------------------------------
    private static AudioAttributes atributos(boolean alarme) {
        return new AudioAttributes.Builder().setUsage(alarme ? AudioAttributes.USAGE_ALARM : AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    private static short[] umBipe(boolean alarme) {
        short[] onda = new short[TAXA * MS_LIGADO / 1000];
        double frequencia = alarme ? 1760 : 1175, borda = TAXA * 0.01;  // 10 ms para entrar e sair, sem estalo
        for (int i = 0; i < onda.length; i++) {
            double envelope = Math.min(1, Math.min(i, onda.length - i) / borda);
            onda[i] = (short) (Math.sin(2 * Math.PI * frequencia * i / TAXA) * envelope * 0.9 * Short.MAX_VALUE);
        }
        return onda;
    }

    private static void bipar(Context ctx, AudioManager am, int bipes, float forca, boolean alarme, long fim, BooleanSupplier continua) {
        short[] onda = umBipe(alarme);
        AudioTrack faixa = new AudioTrack.Builder().setAudioAttributes(atributos(alarme))
            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(TAXA)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(onda.length * 2).setTransferMode(AudioTrack.MODE_STATIC).build();
        try {
            faixa.write(onda, 0, onda.length);
            faixa.setVolume(forca);
            if (alarme) subirVolume(ctx, am);
            for (int k = 0; k < bipes; k++) {
                if (k > 0) {
                    faixa.stop();
                    faixa.reloadStaticData();
                }
                faixa.play();
                if (!esperar(MS_POR_BIPE, continua) || System.currentTimeMillis() >= fim) break;
            }
        } finally {
            try { faixa.pause(); faixa.flush(); } catch (IllegalStateException ignorado) { /* ja parada */ }
            faixa.release();
            if (alarme) {
                usandoVolume = false;
                devolverSePreciso(ctx);
            }
        }
    }

    // ---- volume de alarme -----------------------------------------------------------------
    private static void subirVolume(Context ctx, AudioManager am) {
        devolverSePreciso(ctx);  // sobra de uma vez em que o app morreu no meio
        synchronized (VOLUME) {
            usandoVolume = true;
            int antes = am.getStreamVolume(AudioManager.STREAM_ALARM);
            int alvo = (int) Math.ceil(am.getStreamMaxVolume(AudioManager.STREAM_ALARM) * 0.7);
            if (antes >= alvo) return;
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            sp.edit().putInt("antes", antes).putInt("posto", alvo).commit();  // gravado ANTES de mexer
            try { am.setStreamVolume(AudioManager.STREAM_ALARM, alvo, 0); }
            catch (SecurityException negado) { /* o Android nao deixou: toca no volume atual */ }
            int ficou = am.getStreamVolume(AudioManager.STREAM_ALARM);
            if (ficou == antes) sp.edit().clear().commit();
            else if (ficou != alvo) sp.edit().putInt("posto", ficou).commit();
        }
    }

    /** Devolve o volume de alarme, se ficou alto por nossa causa e ninguem mexeu nele depois. */
    static void devolverSePreciso(Context ctx) {
        synchronized (VOLUME) {
            if (usandoVolume) return;
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            int posto = sp.getInt("posto", -1);
            if (posto < 0) return;
            AudioManager am = ctx.getSystemService(AudioManager.class);
            int v = Sequencia.volumeADevolver(am.getStreamVolume(AudioManager.STREAM_ALARM), posto, sp.getInt("antes", -1));
            try {
                if (v >= 0) am.setStreamVolume(AudioManager.STREAM_ALARM, v, 0);
            } catch (SecurityException negado) {
                return;  // tenta de novo na proxima chance
            }
            sp.edit().clear().commit();
        }
    }

    // ---- botao Testar ---------------------------------------------------------------------
    /** Toca a sequencia inteira com 3 s entre os avisos, sem gravar nada. */
    static void testar(Context ctx, JSONObject plano) {
        pararTeste(ctx);
        final int este = ++teste;
        new Thread(() -> {
            int total = plano.optJSONArray("passos").length();
            for (int k = 0; k < total && teste == este; k++) {
                tocar(ctx, TESTE, plano, k, 20000, () -> teste == este);
                for (int t = 0; t < 30 && k < total - 1 && teste == este; t++) {
                    try { Thread.sleep(100); } catch (InterruptedException e) { return; }
                }
            }
        }, "plano-teste").start();
    }

    static void pararTeste(Context ctx) {
        teste++;
        parar(ctx, TESTE);
    }
}
