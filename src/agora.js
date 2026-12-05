"use strict";
/* As folhas de agir na hora: "Agora" (fazer ja, com timer ou dividindo em passos) e "Tempo!" (o timer acabou:
   terminou?). Os links dos avisos abrem a Agora por abrirAgora(id). O timer carrega a tarefa (e o passo) em
   cfg.timer, entao o Tempo! sabe o que perguntar. */

const PILULAS_DE_TEMPO = [5, 15, 25, 45, 60];

/* A folha Agora: tres caminhos. A = { vista: "menu" | "tempo" | "dividir", sub: id do passo ou null, min: texto do campo } */
function abrirAgora(id) {
  const it = acharItem(id); if (!it) return;
  const A = { vista: "menu", sub: null, min: it.minutos ? String(it.minutos) : "" };
  botoesMudaram();
  abrirFolha({
    id, A,
    fazerPasso: true,  // a lista de passos desta folha leva "Fazer este" (redesenharSubtarefas)
    desenhar: () => {
      const vivo = acharItem(id); if (!vivo) return cabecalho("Agora", "agora") + `<p class="sub">Esta tarefa não está mais aqui.</p>`;
      return cabecalho("Agora", "agora") + `<p class="sub">${esc(vivo.titulo)}</p>` + corpoDaAgora(vivo, A);
    },
  });
}
function corpoDaAgora(it, A) {
  const voltar = `<div class="rodape"><button type="button" class="bt" data-acao="agora-voltar">Voltar</button></div>`;
  if (A.vista === "menu") return `<div class="av-botoes">
      <button type="button" class="bt forte" data-acao="agora-2" data-id="${esc(it.id)}">Em 2 min</button>
      <button type="button" class="bt" data-acao="agora-definir" data-id="${esc(it.id)}">Definir tempo</button>
      <button type="button" class="bt" data-acao="agora-dividir" data-id="${esc(it.id)}">Dividir</button></div>`;
  if (A.vista === "dividir") return `<div id="e-subs">${campoDeSubtarefas(it, "", true)}</div>${voltar}`;
  const passo = A.sub && subtarefasDe(it).find(s => s.id === A.sub);
  return `${passo ? `<p class="sub">Passo: ${esc(passo.texto)}</p>` : ""}${camposDeTempo(A)}${voltar}`;
}
/* As pilulas e o campo de minutos. O campo e um formulario: Enter tambem comeca. */
function camposDeTempo(A) {
  const pil = m => `<button type="button" class="pilula" data-acao="agora-min" data-v="${m}" aria-pressed="${Number(A.min) === m}">${m}</button>`;
  return `<div class="trilho" role="group" aria-label="Minutos">${PILULAS_DE_TEMPO.map(pil).join("")}</div>
    <form data-form="agora-tempo"><div class="linha2"><label class="campo"><span class="rotulo">Minutos (1 a 600)</span><input type="number" id="a-min" min="1" max="600" inputmode="numeric" value="${esc(A.min)}"></label>
    <button type="submit" class="bt forte">Começar</button></div></form>`;
}
const agoraAberta = () => (folhaAtual && folhaAtual.A ? folhaAtual : null);
/* Liga o timer da folha Agora, com o tempo que esta no campo. Titulo "tarefa › passo" quando e um passo. */
function comecarDaAgora() {
  const f = agoraAberta(); if (!f || toqueRepetido()) return;
  const texto = valor("#a-min").trim(), min = Number(texto);
  if (!/^\d+$/.test(texto) || min < 1 || min > 600) { f.A.min = texto; return brinde("Digite entre 1 e 600 minutos."); }
  const it = acharItem(f.id); if (!it) return fecharFolha();
  const passo = f.A.sub && subtarefasDe(it).find(s => s.id === f.A.sub);
  iniciarTimer(min, passo ? `${it.titulo} › ${passo.texto}` : it.titulo, it.id, passo ? passo.id : null);
  fecharFolha();
  brinde(`Timer de ${min} min ligado.`);
}

/* A folha Tempo!: o timer acabou. `t` e o cfg.timer: { item, sub, titulo }. */
function abrirTempo(t) {
  const item = t.item, sub = t.sub || null;
  const it = acharItem(item), titulo = String(t.titulo || (it && it.titulo) || "a tarefa");
  botoesMudaram();
  abrirFolha({
    item, sub, titulo,
    desenhar: () => cabecalho("Tempo!", "tempo") + `<p>Terminou ${esc(titulo)}?</p>
      <div class="rodape"><button type="button" class="bt" data-acao="tempo-ainda-nao">Ainda não</button><button type="button" class="bt" data-acao="tempo-mais">Mais 5 min</button><button type="button" class="bt forte" data-acao="tempo-feito">Feito</button></div>`,
  });
}
const tempoAberto = () => (folhaAtual && folhaAtual.item && !folhaAtual.A ? folhaAtual : null);

const ACOES_AGORA = {
  "agora-2"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id); if (!it) return;
    iniciarTimer(2, it.titulo, it.id);
    fecharFolha();
    brinde("Timer de 2 min ligado.");
  },
  "agora-definir"() { const f = agoraAberta(); if (!f) return; f.A.vista = "tempo"; f.A.sub = null; botoesMudaram(); redesenharFolha(); },
  "agora-dividir"() { const f = agoraAberta(); if (!f) return; f.A.vista = "dividir"; f.A.sub = null; botoesMudaram(); redesenharFolha(); },
  "agora-passo"(d) { const f = agoraAberta(); if (!f) return; f.A.vista = "tempo"; f.A.sub = d.sub; botoesMudaram(); redesenharFolha(); },
  "agora-voltar"() {
    const f = agoraAberta(); if (!f) return;
    f.A.vista = f.A.vista === "tempo" && f.A.sub ? "dividir" : "menu"; f.A.sub = null; botoesMudaram(); redesenharFolha();
  },
  "agora-min"(d) {  // a pilula poe o valor no campo; o que ele ja digitou ali some, de proposito
    const f = agoraAberta(); if (!f) return;
    f.A.min = String(d.v); redesenharFolha();
  },
  "tempo-feito"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    const { item, sub } = f;
    fecharFolha();
    if (!sub) { alternarConclusao(item, "feita"); return; }
    const r = mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, true, agora()));
    if (r && r.concluiu) brinde("Todos os passos feitos — tarefa concluída", () => {
      mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, false, agora()));
    });
    else if (r) brinde("Passo feito.");
  },
  "tempo-mais"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    iniciarTimer(5, f.titulo, f.item, f.sub);
    fecharFolha();
    brinde("Timer de 5 min ligado.");
  },
  "tempo-ainda-nao"() { if (tempoAberto()) fecharFolha(); },
};
const FORMS_AGORA = {
  "agora-tempo"() { comecarDaAgora(); return "folha"; },
};
