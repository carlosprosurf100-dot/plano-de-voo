package br.carlos.planodevoo;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * O icone "Caixa de entrada" (pedido do Carlos, 30/11/2026). Nao tem tela propria:
 * - tocado na tela inicial, abre o Plano de Voo na caixa de entrada;
 * - no Compartilhar (imagem, link ou texto), guarda na fila, avisa e some, sem abrir o app.
 *
 * Fica viva (transparente) so enquanto copia as imagens: a permissao de ler o que o outro app
 * compartilhou acaba quando ela fecha.
 */
public class EntradaActivity extends Activity {
    static final int MAIS_IMAGENS = 10;
    static final long MAIOR_IMAGEM = 15L * 1024 * 1024;

    @Override
    protected void onCreate(Bundle salvo) {
        super.onCreate(salvo);
        Intent in = getIntent();
        String acao = in.getAction();
        if (!Intent.ACTION_SEND.equals(acao) && !Intent.ACTION_SEND_MULTIPLE.equals(acao)) {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("planodevoo://entrada"), this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
            return;
        }
        boolean repetida = salvo != null || (in.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (repetida) { finish(); return; }  // o Android recriou a tela: este compartilhamento ja foi tratado
        new Thread(() -> {
            String aviso = guardar(in);
            runOnUiThread(() -> {
                Toast.makeText(getApplicationContext(), aviso, Toast.LENGTH_LONG).show();
                finish();
            });
        }, "plano-entrada").start();
    }

    static File pasta(Context ctx) {
        File p = new File(ctx.getFilesDir(), "entrada");  // nao e cache: o Android nao apaga para ganhar espaco
        p.mkdirs();
        return p;
    }

    /** Copia tudo para a fila e devolve o aviso para mostrar. */
    private String guardar(Intent in) {
        File pasta = pasta(this);
        String id = UUID.randomUUID().toString();
        List<Entrada.Imagem> imagens = new ArrayList<>();
        try {
            String texto = Entrada.juntarTexto(in.getCharSequenceExtra(Intent.EXTRA_SUBJECT), in.getCharSequenceExtra(Intent.EXTRA_TEXT));
            List<Uri> uris = urisDe(in);
            int fora = Math.max(0, uris.size() - MAIS_IMAGENS);
            for (Uri u : uris.subList(0, uris.size() - fora)) {
                Entrada.Imagem img = copiar(u, in.getType(), pasta, id + "-" + imagens.size());
                if (img == null) fora++; else imagens.add(img);
            }
            if (texto.isEmpty() && imagens.isEmpty()) {
                return fora > 0 ? "Não consegui guardar: a imagem não abriu ou passa de 15 MB." : "Não havia nada para guardar.";
            }
            Entrada.guardar(pasta, id, Nuvem.usuario(this), texto, imagens, System.currentTimeMillis());
            EntradaWorker.enviar(this);
            String falta = fora == 0 ? "" : fora == 1 ? " 1 imagem ficou de fora." : " " + fora + " imagens ficaram de fora.";
            if (!Nuvem.entrou(this)) return "Guardado no celular. Entre na conta no Plano de Voo para ele subir." + falta;
            if (getSystemService(ConnectivityManager.class).getActiveNetwork() == null) return "Guardado. Sobe quando a internet voltar." + falta;
            return "Guardado na caixa de entrada." + falta;
        } catch (Exception e) {
            for (Entrada.Imagem img : imagens) new File(pasta, img.nome).delete();
            return "Não consegui guardar. Tente compartilhar de novo.";
        }
    }

    private static List<Uri> urisDe(Intent in) {
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(in.getAction())) {
            Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else {
            ArrayList<Uri> varias = in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (varias != null) for (Uri u : varias) if (u != null) uris.add(u);
        }
        // a miniatura que o navegador manda junto do link vem so no ClipData: no texto puro, nao e anexo
        ClipData clip = in.getClipData();
        boolean soTexto = in.getType() != null && in.getType().startsWith("text/");
        if (uris.isEmpty() && clip != null && !soTexto) {
            for (int k = 0; k < clip.getItemCount(); k++) if (clip.getItemAt(k).getUri() != null) uris.add(clip.getItemAt(k).getUri());
        }
        return uris;
    }

    /** Copia uma imagem para a fila. null se nao e imagem, nao abre ou passa de 15 MB. */
    private Entrada.Imagem copiar(Uri u, String tipoDoEnvio, File pasta, String base) {
        // so o que outro app entregou por "content:": um "file:" poderia apontar para dentro do proprio app
        if (!ContentResolver.SCHEME_CONTENT.equals(u.getScheme())) return null;
        File destino = null;
        try {
            String tipo = getContentResolver().getType(u);
            if (tipo == null || !tipo.startsWith("image/")) tipo = tipoDoEnvio;
            if (tipo == null || !tipo.startsWith("image/")) return null;
            if (tipo.endsWith("/*")) tipo = "image/jpeg";
            String ext = tipo.substring(6).replace("jpeg", "jpg").replace("+xml", "").replaceAll("[^a-z0-9]", "");
            destino = new File(pasta, base + "." + (ext.isEmpty() ? "png" : ext));
            try (InputStream de = getContentResolver().openInputStream(u); OutputStream para = new FileOutputStream(destino)) {
                if (de == null) throw new IOException("imagem nao abriu");
                byte[] buf = new byte[65536];
                long total = 0;
                int n;
                while ((n = de.read(buf)) > 0) {
                    total += n;
                    if (total > MAIOR_IMAGEM) throw new IOException("imagem grande demais");
                    para.write(buf, 0, n);
                }
            }
            return new Entrada.Imagem(destino.getName(), tipo);
        } catch (Exception e) {
            if (destino != null) destino.delete();
            return null;
        }
    }
}
