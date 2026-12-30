package br.carlos.planodevoo;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

/**
 * As notificacoes dos lembretes, com Feito, Adiar e Visto. As dos avisos insistentes ficam num canal
 * SEM som: quem toca e o Tocador, que sabe respeitar ou furar o silencioso.
 */
final class Avisos {
    static final String CANAL = "avisos_insistentes", CANAL_FUNDO = "avisos_fundo";
    private static final int ID = 1;  // quem diferencia e a etiqueta (a chave do lembrete)
    private static final int DESTAQUE = 0xFF5A3FD6;

    private Avisos() {}

    static void criarCanais(Context ctx) {
        Agenda.criarCanal(ctx);
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CANAL, "Avisos insistentes", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Lembretes que avisam de novo até você responder. O som é do próprio app.");
        ch.setSound(null, null);
        ch.enableVibration(false);
        nm.createNotificationChannel(ch);
        NotificationChannel fundo = new NotificationChannel(CANAL_FUNDO, "Trabalho em segundo plano", NotificationManager.IMPORTANCE_MIN);
        fundo.setDescription("Aparece por instantes enquanto um aviso é preparado.");
        fundo.setShowBadge(false);
        nm.createNotificationChannel(fundo);
    }

    static boolean canalLigado(Context ctx, String canal) {
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel ch = ctx.getSystemService(NotificationManager.class).getNotificationChannel(canal);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** As notificacoes deste canal aparecem? Sem elas nao ha botao para parar, entao tambem nao se toca. */
    static boolean aparecem(Context ctx, String canal) {
        boolean permitido = Build.VERSION.SDK_INT < 33 || ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        return permitido && NotificationManagerCompat.from(ctx).areNotificationsEnabled() && canalLigado(ctx, canal);
    }

    static PendingIntent abrirTarefa(Context ctx, String item) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("planodevoo://item?id=" + Uri.encode(item)), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static NotificationCompat.Action botao(Context ctx, JSONObject lembrete, String detalhe, String rotulo, String opcao) {
        Intent i = new Intent(ctx, RespostaReceiver.class).setAction(RespostaReceiver.ACAO)
            // a "data" deixa cada botao de cada lembrete unico; sem ela, um usaria os dados do outro
            .setData(Uri.fromParts("planodevoo-resposta", Sequencia.chaveDoLembrete(lembrete) + "|" + opcao, null))
            .putExtra("opcao", opcao).putExtra("detalhe", detalhe).putExtra("lembrete", lembrete.toString());
        PendingIntent toque = PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Action.Builder(0, rotulo, toque).setAuthenticationRequired(false).setShowsUserInterface(false).build();
    }

    /** As linhas de botoes: {rotulo, tipo ("resposta" | "abrir"), opcao}. Pura, para testar. */
    static List<String[]> rotulos(boolean adiando, boolean comFeito) {
        List<String[]> l = new ArrayList<>();
        if (adiando) {
            l.add(new String[]{"10 min", "resposta", "10"});
            l.add(new String[]{"1 hora", "resposta", "60"});
            l.add(comFeito ? new String[]{"Outro…", "abrir", "quando"} : new String[]{"Amanhã", "resposta", "amanha"});
            return l;
        }
        if (comFeito) {
            l.add(new String[]{"Feito", "resposta", "feito"});
            l.add(new String[]{"Faço agora", "abrir", "agora"});
            l.add(new String[]{"Adiar", "resposta", "adiar"});
        } else {
            l.add(new String[]{"Adiar", "resposta", "adiar"});
            l.add(new String[]{"Visto", "resposta", "visto"});
        }
        return l;
    }

    /** Os botoes do aviso antes da tarefa (so os rotulos); adiando, o "Amanhã" some quando ja nao cabe. Pura, para testar. */
    static String[] rotulosDoAviso(boolean adiando, boolean podeAmanha) {
        if (!adiando) return new String[]{"Adiar aviso", "Abrir tarefa", "Já vi"};
        return podeAmanha ? new String[]{"Amanhã", "Outro dia…"} : new String[]{"Outro dia…"};
    }

    /** As linhas de botoes do aviso antes, como em rotulos. Pura, para testar. */
    static List<String[]> botoesDoAviso(boolean adiando, boolean podeAmanha) {
        List<String[]> l = new ArrayList<>();
        String[] r = rotulosDoAviso(adiando, podeAmanha);
        if (!adiando) {
            l.add(new String[]{r[0], "resposta", "adiar"});
            l.add(new String[]{r[1], "abrir", "tarefa"});
            l.add(new String[]{r[2], "resposta", "visto"});
            return l;
        }
        if (podeAmanha) l.add(new String[]{r[0], "resposta", "amanha"});
        l.add(new String[]{r[r.length - 1], "abrir", "outro-dia"});
        return l;
    }

    /** Os botoes do alarme de pagamento (so os rotulos). Pura, para testar. */
    static String[] rotulosDoPagamento() { return new String[]{"Paguei", "Amanhã", "Abrir"}; }

    /** As linhas de botoes do pagamento, como em rotulos; sem o Paguei na tela bloqueada. Pura, para testar. */
    static List<String[]> botoesDoPagamento(boolean comPaguei) {
        List<String[]> l = new ArrayList<>();
        String[] r = rotulosDoPagamento();
        if (comPaguei) l.add(new String[]{r[0], "resposta", "feito"});
        l.add(new String[]{r[1], "resposta", "amanha"});
        l.add(new String[]{r[2], "abrir", "pagamento"});
        return l;
    }

    /** Abre o app no pagamento e para o som neste celular (ver MainActivity); nada e gravado. */
    private static PendingIntent abrirDoPagamento(Context ctx, JSONObject lembrete) {
        String chave = Sequencia.chaveDoLembrete(lembrete), link = Agenda.linkDoPagamento(Antecipados.tarefaDe(lembrete));
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("calar", chave);
        return PendingIntent.getActivity(ctx, Agenda.codigo(chave + "|abrir"), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** O pagamento sem calar nada: o que o relogio do Android abre (ver Insistencia.armar). */
    static PendingIntent abrirPagamento(Context ctx, String pid) {
        return abrirLink(ctx, Agenda.linkDoPagamento(pid), Agenda.codigo("pag:" + pid));
    }

    /**
     * Abre o app a partir de um aviso antes: a tarefa, ou a folha de adiar o aviso ("outro-dia"). O `calar` para o
     * som neste celular (ver MainActivity); nada e gravado, e a tarefa nao muda.
     */
    private static PendingIntent abrirDoAviso(Context ctx, JSONObject aviso, String opcao) {
        String chave = Sequencia.chaveDoLembrete(aviso), tarefa = Antecipados.tarefaDe(aviso);
        String link = "outro-dia".equals(opcao) ? Agenda.linkDoAviso(tarefa, aviso.optString("quandoTexto"), aviso.optInt("dias"))
            : "planodevoo://item?id=" + Uri.encode(tarefa);
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("calar", chave);
        // codigo proprio: com o 0 de abrirTarefa, um tomaria os extras do outro
        return PendingIntent.getActivity(ctx, Agenda.codigo(chave + "|" + opcao), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Botao que abre o app na tarefa: Activity direta (o Android 12+ barra "trampolim"), e a MainActivity cala o aviso. */
    private static NotificationCompat.Action abrir(Context ctx, JSONObject lembrete, String rotulo, String opcao) {
        String chave = Sequencia.chaveDoLembrete(lembrete);
        String link = Agenda.linkDeAcao(lembrete.optString("id"), opcao, lembrete.optString("quandoTexto", ""), null);
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("calar", chave);
        PendingIntent toque = PendingIntent.getActivity(ctx, Agenda.codigo(chave + "|" + opcao), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Action.Builder(0, rotulo, toque).setAuthenticationRequired(false).setShowsUserInterface(true).build();
    }

    private static void botoes(Context ctx, NotificationCompat.Builder n, JSONObject lembrete, String detalhe, boolean adiando, boolean comFeito) {
        if (Antecipados.ehAviso(lembrete)) {  // os mesmos com a tela bloqueada: nenhum deles conclui nada
            boolean podeAmanha = Antecipados.podeAmanha(lembrete, System.currentTimeMillis(), TimeZone.getDefault());
            for (String[] r : botoesDoAviso(adiando, podeAmanha)) {
                n.addAction("abrir".equals(r[1])
                    ? new NotificationCompat.Action.Builder(0, r[0], abrirDoAviso(ctx, lembrete, r[2]))
                        .setAuthenticationRequired(false).setShowsUserInterface(true).build()
                    : botao(ctx, lembrete, detalhe, r[0], r[2]));
            }
            return;
        }
        if (Pagamentos.ehPagamento(lembrete)) {
            for (String[] r : botoesDoPagamento(comFeito)) {
                n.addAction("abrir".equals(r[1])
                    ? new NotificationCompat.Action.Builder(0, r[0], abrirDoPagamento(ctx, lembrete))
                        .setAuthenticationRequired(false).setShowsUserInterface(true).build()
                    : botao(ctx, lembrete, detalhe, r[0], r[2]));
            }
            return;
        }
        for (String[] r : rotulos(adiando, comFeito)) {
            n.addAction("abrir".equals(r[1]) ? abrir(ctx, lembrete, r[0], r[2]) : botao(ctx, lembrete, detalhe, r[0], r[2]));
        }
    }

    /**
     * Mostra (ou atualiza) a notificacao. `lembrete` = { id, titulo, quandoTexto, plano... }; com plano,
     * e insistente. `adiando` troca os botoes pelas opcoes de adiar, sem chamar atencao de novo.
     */
    static void mostrar(Context ctx, JSONObject lembrete, String detalhe, boolean adiando) {
        criarCanais(ctx);
        boolean insistente = lembrete.optJSONObject("plano") != null;
        String canal = insistente ? CANAL : Agenda.CANAL, titulo = lembrete.optString("titulo", "Lembrete");
        if (!aparecem(ctx, canal)) return;
        // com a tela bloqueada e o conteudo escondido: sem titulo e sem Feito (para nao concluir as cegas)
        NotificationCompat.Builder escondida = base(ctx, canal, lembrete, insistente)
            .setContentTitle("Plano de Voo").setContentText("Você tem um aviso").setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        botoes(ctx, escondida, lembrete, detalhe, adiando, false);
        NotificationCompat.Builder n = base(ctx, canal, lembrete, insistente)
            .setContentTitle(insistente ? titulo : "Lembrete").setContentText(insistente ? detalhe : titulo)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(insistente ? detalhe : titulo))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(escondida.build())
            .setOnlyAlertOnce(adiando);
        botoes(ctx, n, lembrete, detalhe, adiando, true);
        try { NotificationManagerCompat.from(ctx).notify(Sequencia.chaveDoLembrete(lembrete), ID, n.build()); }
        catch (SecurityException semPermissao) { /* tirou a permissao agora mesmo */ }
    }

    private static NotificationCompat.Builder base(Context ctx, String canal, JSONObject lembrete, boolean insistente) {
        return new NotificationCompat.Builder(ctx, canal).setSmallIcon(R.drawable.ic_stat_aviao).setColor(DESTAQUE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(insistente ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(!insistente)  // tocar no texto abre a tarefa; nos insistentes isso nao e resposta
            .setContentIntent(Pagamentos.ehPagamento(lembrete) ? abrirDoPagamento(ctx, lembrete)
                : Antecipados.ehAviso(lembrete) ? abrirDoAviso(ctx, lembrete, "tarefa") : abrirTarefa(ctx, lembrete.optString("id")));
    }

    private static PendingIntent abrirLink(Context ctx, String link, int codigo) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * "‹bloco› terminou: N tarefas abertas", no canal dos lembretes: toca uma vez, nunca insiste, nao pede resposta.
     * O toque abre o Hoje; "Ver" abre a folha Fim de bloco (Activity direta: o Android 12+ barra "trampolim").
     */
    static void mostrarFimDeBloco(Context ctx, JSONObject fim, int n) {
        criarCanais(ctx);
        if (!aparecem(ctx, Agenda.CANAL)) return;
        String etiqueta = Agenda.idDoFim(fim), texto = Agenda.textoDoFimDeBloco(Agenda.texto(fim, "nome"), n);
        PendingIntent ver = abrirLink(ctx, Agenda.linkDoBloco(Agenda.texto(fim, "dia"), Agenda.texto(fim, "id")), Agenda.codigo(etiqueta + "|ver"));
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, Agenda.CANAL).setSmallIcon(R.drawable.ic_stat_aviao).setColor(DESTAQUE)
            .setContentTitle(texto)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true).setOnlyAlertOnce(true)
            .setContentIntent(abrirLink(ctx, "planodevoo://hoje", Agenda.codigo(etiqueta)))
            .addAction(new NotificationCompat.Action.Builder(0, "Ver", ver).setShowsUserInterface(true).build());
        try { NotificationManagerCompat.from(ctx).notify(etiqueta, ID, b.build()); }
        catch (SecurityException semPermissao) { /* tirou a permissao agora mesmo */ }
    }

    static void tirar(Context ctx, String chave) { NotificationManagerCompat.from(ctx).cancel(chave, ID); }

    static void tirarTodas(Context ctx) { NotificationManagerCompat.from(ctx).cancelAll(); }

    /** Tira da tela o que ja foi respondido em outro aparelho. */
    static void tirarRespondidas(Context ctx, Set<String> respondidos) {
        for (StatusBarNotification s : ctx.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (s.getTag() != null && respondidos.contains(s.getTag())) tirar(ctx, s.getTag());
        }
    }

    /** A notificacao discreta que o Android exige enquanto o servico trabalha. */
    static Notification deFundo(Context ctx) {
        criarCanais(ctx);
        return new NotificationCompat.Builder(ctx, CANAL_FUNDO).setSmallIcon(R.drawable.ic_stat_aviao).setColor(DESTAQUE)
            .setContentTitle("Preparando um aviso").setPriority(NotificationCompat.PRIORITY_MIN).setSilent(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED).build();
    }
}
