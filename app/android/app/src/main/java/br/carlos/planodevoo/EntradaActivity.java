package br.carlos.planodevoo;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * O icone "Caixa de entrada" (pedido do Carlos, 30/11/2026). Nao tem tela propria:
 * - tocado na tela inicial, abre o Plano de Voo na caixa de entrada;
 * - no Compartilhar (imagem, audio, PDF, qualquer arquivo, link ou texto), guarda na fila, avisa e some, sem abrir o app.
 *
 * Fica viva (transparente) so enquanto copia os arquivos: a permissao de ler o que o outro app
 * compartilhou acaba quando ela fecha.
 */
public class EntradaActivity extends Activity {
    static final int MAIS_ARQUIVOS = 10;
    static final long MAIOR_IMAGEM = 15L * 1024 * 1024;
    static final long MAIOR_ARQUIVO = 50L * 1024 * 1024;  // o limite do balde de fotos no banco e 52428800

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
        List<Entrada.Anexo> arquivos = new ArrayList<>();
        try {
            String texto = Entrada.juntarTexto(in.getCharSequenceExtra(Intent.EXTRA_SUBJECT), in.getCharSequenceExtra(Intent.EXTRA_TEXT));
            List<Uri> uris = urisDe(in);
            int fora = Math.max(0, uris.size() - MAIS_ARQUIVOS);
            for (Uri u : uris.subList(0, uris.size() - fora)) {
                Entrada.Anexo arq = copiar(u, in.getType(), pasta, id + "-" + arquivos.size());
                if (arq == null) fora++; else arquivos.add(arq);
            }
            if (texto.isEmpty() && arquivos.isEmpty()) {
                return fora > 0 ? "Não consegui guardar: o arquivo não abriu ou passa do limite (15 MB para foto, 50 MB para outros)." : "Não havia nada para guardar.";
            }
            Entrada.guardar(pasta, id, Nuvem.usuario(this), texto, arquivos, System.currentTimeMillis());
            EntradaWorker.enviar(this);
            String falta = fora == 0 ? "" : fora == 1 ? " 1 arquivo ficou de fora." : " " + fora + " arquivos ficaram de fora.";
            if (!Nuvem.entrou(this)) return "Guardado no celular. Entre na conta no Plano de Voo para ele subir." + falta;
            if (getSystemService(ConnectivityManager.class).getActiveNetwork() == null) return "Guardado. Sobe quando a internet voltar." + falta;
            return "Guardado na caixa de entrada." + falta;
        } catch (Exception e) {
            for (Entrada.Anexo arq : arquivos) new File(pasta, arq.nome).delete();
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

    /** Copia um arquivo para a fila. null se nao abre ou passa do limite (15 MB foto, 50 MB o resto). */
    private Entrada.Anexo copiar(Uri u, String tipoDoEnvio, File pasta, String base) {
        // so o que outro app entregou por "content:": um "file:" poderia apontar para dentro do proprio app
        if (!ContentResolver.SCHEME_CONTENT.equals(u.getScheme())) return null;
        File destino = null;
        try {
            String original = nomeExibido(u);
            String tipo = tipoLimpo(getContentResolver().getType(u));
            if (tipo == null) tipo = tipoLimpo(tipoDoEnvio);
            if (tipo == null) tipo = tipoPelaExtensao(original);
            if (tipo == null) tipo = saoImagens(getContentResolver().getType(u), tipoDoEnvio) ? "image/jpeg" : "application/octet-stream";
            boolean imagem = Entrada.ehImagem(tipo);
            long limite = imagem ? MAIOR_IMAGEM : MAIOR_ARQUIVO;
            destino = new File(pasta, base + "." + extensao(original, tipo));
            try (InputStream de = getContentResolver().openInputStream(u); OutputStream para = new FileOutputStream(destino)) {
                if (de == null) throw new IOException("arquivo nao abriu");
                byte[] buf = new byte[65536];
                long total = 0;
                int n;
                while ((n = de.read(buf)) > 0) {
                    total += n;
                    if (total > limite) throw new IOException("arquivo grande demais");
                    para.write(buf, 0, n);
                }
            }
            return new Entrada.Anexo(destino.getName(), tipo, original);
        } catch (Exception e) {
            if (destino != null) destino.delete();
            return null;
        }
    }

    // sem parametros ("audio/ogg; codecs=opus" -> "audio/ogg"); null se vazio ou generico (curinga, octet-stream)
    private static String tipoLimpo(String tipo) {
        if (tipo == null) return null;
        String t = tipo.split(";")[0].trim().toLowerCase(Locale.ROOT);
        if (t.isEmpty() || t.equals("*/*") || t.equals("application/octet-stream")) return null;
        if (t.endsWith("/*")) return null;
        return t;
    }

    private static boolean saoImagens(String... tipos) {
        for (String t : tipos) if (t != null && t.trim().toLowerCase(Locale.ROOT).startsWith("image/")) return true;
        return false;
    }

    private static String tipoPelaExtensao(String nome) {
        int ponto = nome.lastIndexOf('.');
        if (ponto < 0 || ponto == nome.length() - 1) return null;
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(nome.substring(ponto + 1).toLowerCase(Locale.ROOT));
    }

    /** Extensao segura: a do nome se tiver ([a-z0-9] ate 8), senao a do subtipo, senao "bin". */
    private static String extensao(String nome, String tipo) {
        int ponto = nome.lastIndexOf('.');
        if (ponto >= 0) {
            String e = nome.substring(ponto + 1).toLowerCase(Locale.ROOT);
            if (e.matches("[a-z0-9]{1,8}")) return e;
        }
        int barra = tipo.indexOf('/');
        String sub = barra < 0 ? "" : tipo.substring(barra + 1).replace("jpeg", "jpg").replace("+xml", "").replaceAll("[^a-z0-9]", "");
        return sub.isEmpty() || sub.length() > 8 ? "bin" : sub;
    }

    /** O nome que o outro app mostra para o arquivo; "" se ele nao disser. A coluna e procurada pelo nome: um app que
     *  devolve outras colunas (ou nenhuma) nao faz ler a coluna errada. */
    private String nomeExibido(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                final Cursor cursor = c;
                return nomeDaColuna(c.getColumnIndex(OpenableColumns.DISPLAY_NAME), k -> cursor.isNull(k) ? null : cursor.getString(k));
            }
        } catch (Exception semNome) { /* segue sem nome */ }
        return "";
    }

    /** O texto da coluna DISPLAY_NAME: "" se ela nao veio (indice menor que 0) ou veio vazia. */
    static String nomeDaColuna(int indice, java.util.function.IntFunction<String> ler) {
        if (indice < 0) return "";
        String n = ler.apply(indice);
        return n == null ? "" : n.trim();
    }
}
