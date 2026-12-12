"use strict";
/* A ponte do Ditado (o programa de voz do PC) e o aviso de lembrete com a pagina aberta.

   O Ditado preenche o campo escondido #voz-texto (pagina.html) pela acessibilidade do Windows, com
   {"id","texto","quando"}, e aperta #voz-anotar. A resposta volta no proprio campo, e o Ditado a le: "AGUARDE:<id>"
   enquanto grava, "OK:<id>" so depois de salvo de verdade (ao ler OK ele apaga a frase da fila dele) ou
   "ERRO:<motivo>" (formato, vazio, carregando, banco), e entao tenta de novo depois. O item e "voz-<id>": a mesma
   frase chegando duas vezes nao duplica. A dica do Ditado na Entrada (blocoDicaDeVoz) mora no telas-entrada.js. */

const lembretesAvisados = new Set();  // id + quando de cada lembrete ja avisado (ou que ja tinha passado da janela)

async function receberFraseDitada() {
  const caixa = document.getElementById("voz-texto"); if (!caixa) return;
  let dado; try { dado = JSON.parse(caixa.value); } catch (e) { caixa.value = "ERRO:formato"; return; }
  const texto = String((dado && dado.texto) || "").trim(), bruto = String((dado && dado.id) || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  if (!texto || !bruto) { caixa.value = "ERRO:vazio"; return; }
  if (!PV.pronto) { caixa.value = "ERRO:carregando"; return; }
  caixa.value = "AGUARDE:" + bruto;
  try {
    const id = "voz-" + bruto;
    if (!(await Banco.existeItem(id))) await Banco.gravarItem(novoItem({ id, titulo: texto.slice(0, 280), nota: texto.length > 280 ? texto : "", origem: "voz", criado: Date.parse(dado.quando) || agora() }));
    caixa.value = "OK:" + bruto; desenhar();
  } catch (e) { caixa.value = "ERRO:banco"; }
}

/* Lembrete com dia e hora: avisa quando chega a hora, se a pagina estiver aberta (nos 5 min seguintes; o que ja
   tinha passado disso fica marcado e nao avisa mais). A hora mudada e outro lembrete. */
function conferirLembretes() {
  if (!PV.pronto) return;
  const agoraMs = agora();
  for (const i of PV.itens.values()) {
    if (!i.quando || i.feitoEm || !ATIVAS.includes(i.lista) || lembretesAvisados.has(i.id + i.quando)) continue;
    const t = new Date(i.quando).getTime();
    if (t <= agoraMs && agoraMs - t < 5 * 60000) {
      lembretesAvisados.add(i.id + i.quando); brinde("Lembrete: " + i.titulo);
      desenhar();  // a tela Hoje passa a mostrar "Nao confirmada"
    } else if (t <= agoraMs) lembretesAvisados.add(i.id + i.quando);
  }
}
