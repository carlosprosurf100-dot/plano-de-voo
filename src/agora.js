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
  return `${passo ? `<p class="sub">Passo: ${esc(passo.texto)}</p>${blocoDetalhesDoPasso(passo)}` : ""}${camposDeTempo(A)}${voltar}`;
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
  const doPasso = () => { const vivo = sub && acharItem(item); return vivo ? passoDe(vivo, sub) : null; };  // o passo pode ter sido apagado com o timer correndo
  botoesMudaram();
  abrirFolha({
    item, sub, titulo,
    desenhar: () => cabecalho("Tempo!", "tempo") + `<p>Terminou ${esc(titulo)}?</p>${blocoDetalhesDoPasso(doPasso())}
      <div class="rodape"><button type="button" class="bt" data-acao="tempo-ainda-nao">Ainda não</button><button type="button" class="bt" data-acao="tempo-mais">Mais 5 min</button><button type="button" class="bt forte" data-acao="tempo-feito">Feito</button></div>`,
  });
}
const tempoAberto = () => (folhaAtual && folhaAtual.item && !folhaAtual.A ? folhaAtual : null);

/* ---------- Quando: adiar para um dia/hora de verdade ---------- */
const quandoAberto = () => (folhaAtual && folhaAtual.Q ? folhaAtual : null);
/* voltar: o que fazer ao fechar esta folha (a lista de Fim de bloco, quando foi ela que a abriu). */
function abrirQuando(id, voltar) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({
    id, Q: true, aoFechar: voltar || null,
    desenhar: () => {
      const it = acharItem(id); if (!it) return cabecalho("Quando", "quando") + `<p class="sub">Esta tarefa não está mais aqui.</p>`;
      const noBloco = !!blocoDoItem(it, diaDeAgora(agora())), rotulo = blocoDepoisDoItem(it, agora()) ? "Próximo bloco" : "Amanhã cedo";
      return cabecalho("Quando", "quando") + `<p class="sub">${esc(it.titulo)}</p>
        <div class="av-botoes"><button type="button" class="bt forte" data-acao="quando-amanha">Amanhã</button>${noBloco ? `<button type="button" class="bt" data-acao="quando-proximo">${rotulo}</button>` : ""}</div>
        <form data-form="quando-escolher"><div class="linha2"><label class="campo"><span class="rotulo">Escolher dia e hora</span><input type="datetime-local" id="q-quando" value=""></label>
        <button type="submit" class="bt">Adiar</button></div></form>`;
    },
  });
}
/* Grava `campos` numa copia fresca do item vivo. Se ele tinha lembrete, cala o aparelho (a hora antiga) e conta como adiado. */
function gravarMudanca(id, campos) {
  const vivo = acharItem(id); if (!vivo) return false;
  const antes = vivo.quando;
  if (antes && typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: vivo.id, quando: antes }));
  Banco.item(Object.assign(copia(vivo), campos), { porAdiar: !!antes });
  return true;
}
/* "para onde foi", para o "Adiada para …" */
function nomeDoDestino(c) {
  if (c.quando) return quandoCurto(c.quando);
  if (c.bloco) {
    const b = (blocosDoDia(c.bloco.dia) || []).find(x => x.id === c.bloco.id);
    return (b ? b.nome : "outro bloco") + (c.bloco.dia === diaDeAgora(agora()) ? "" : " " + nomeDoDia(c.bloco.dia));
  }
  return c.dia ? nomeDoDia(c.dia) : "qualquer hora";
}
function adiarDaFolha(campos) {
  const f = quandoAberto(); if (!f || toqueRepetido()) return;
  if (!gravarMudanca(f.id, campos)) return fecharFolha();
  fecharFolha();
  brinde(`Adiada para ${nomeDoDestino(campos)}.`);
}

/* ---------- Fim de bloco: as tarefas que ficaram abertas, uma a uma ---------- */
const fimAberto = () => (folhaAtual && folhaAtual.F ? folhaAtual : null);
const abertasDoBloco = (dia, blocoId) => {
  const b = (blocosDoDia(dia) || []).find(x => x.id === blocoId);
  return b ? { bloco: b, itens: ordenarPorPontos(abertosNoBloco(dia, b), agora()) } : { bloco: null, itens: [] };
};
function abrirFimDeBloco(dia, blocoId) {
  if (!abertasDoBloco(dia, blocoId).itens.length) return brinde("Pista livre.");
  botoesMudaram();
  abrirLinhaFim(null);
  abrirFolha({
    F: { dia, blocoId },
    viva: true, reabrir: () => abrirFimDeBloco(dia, blocoId),  // o nome abre a ficha e, ao fechar, volta para esta lista
    aoFechar: () => abrirLinhaFim(null),
    desenhar: () => {
      const { bloco, itens } = abertasDoBloco(dia, blocoId);
      if (!bloco) return cabecalho("Fim de bloco", "fimdebloco");
      const prox = proximoBloco(agora());
      return cabecalho("Fim de bloco", "fimdebloco") + `<p class="sub">${esc(bloco.nome)} · ${esc(bloco.inicio)}–${esc(bloco.fim)}</p><div class="fichas">${itens.map(i => linhaFimDeBloco(i, prox, agora())).join("")}</div>`;
    },
  });
}
/* Depois de cada tarefa tratada: redesenha, ou fecha com "Pista livre." quando nao sobrou nenhuma. */
function seguirNoFim(f, texto) {
  if (abertasDoBloco(f.F.dia, f.F.blocoId).itens.length) { botoesMudaram(); redesenharFolha(); return brinde(texto); }
  fecharFolha();
  brinde("Pista livre.");
}
/* Uma tarefa do fim de bloco foi tratada: na folha, segue para a proxima; no aviso da Hoje, redesenha a tela. */
function depoisDoFim(texto) {
  abrirLinhaFim(null);
  const f = fimAberto();
  if (f) return seguirNoFim(f, texto);
  botoesMudaram(); desenhar(); brinde(texto);
}
const redesenharFim = () => { botoesMudaram(); if (fimAberto()) redesenharFolha(); else desenhar(); };
/* Dia e hora marcados a mao (fim de bloco e folha Quando): sem hora antes, solta o bloco; a estrela vai para o
   dia novo; e toca insistente: tarefa sem tipo de aviso ganha "lembrete" (sem isso, avisaria uma vez so). */
function marcarComHora(it, quando) {
  const c = estrelaNoDia(it, it.quando ? { quando } : { quando, bloco: null });
  if (it.alarme === undefined || it.alarme === null) c.alarme = "lembrete";
  return c;
}
/* O que o banner da Hoje mostra: o bloco que acabou. Sem dia/id no botao, vale o que esta pendente agora. */
function blocoDoBanner(d) {
  if (d && d.dia && d.id) return { dia: d.dia, id: d.id };
  const p = fimDeBlocoPendente(agora());
  return p ? { dia: diaDeAgora(agora()), id: p.bloco.id } : null;
}

const ACOES_AGORA = {
  "quando-amanha"() {
    const f = quandoAberto(); if (!f) return;
    const it = acharItem(f.id); if (!it) return fecharFolha();
    if (it.quando) return adiarDaFolha(estrelaNoDia(it, { quando: adiarPara(it.quando, "amanha", agora()) }));
    const dia = diaMais(agora(), 1);
    adiarDaFolha({ hoje: dia, dia, bloco: null });  // outro dia: solta o bloco, senao ainda contaria no fim do bloco de hoje
  },
  "quando-proximo"() {
    const f = quandoAberto(); if (!f) return;
    const it = acharItem(f.id); if (!it) return fecharFolha();
    /* depois do bloco da propria tarefa e ainda por acabar; sem nenhum, amanha cedo (o mesmo que o botao diz) */
    const alvo = blocoDepoisDoItem(it, agora());
    adiarDaFolha(mudarDeBloco(it, alvo ? { id: alvo.id } : "amanha", agora()));
  },
  "bloco-passar"(d) {
    if (toqueRepetido()) return;
    const alvo = blocoDoBanner(d); if (!alvo) return;
    const { itens } = abertasDoBloco(alvo.dia, alvo.id);
    let destino = "";
    for (const i of itens) { const c = mudarDeBloco(i, "proximo", agora()); if (gravarMudanca(i.id, c)) destino = nomeDoDestino(c); }
    desenhar();
    if (destino) brinde(`${itens.length === 1 ? "1 tarefa passada" : itens.length + " tarefas passadas"} para ${destino}.`);
  },
  "bloco-ver"(d) { if (toqueRepetido()) return; const alvo = blocoDoBanner(d); if (alvo) abrirFimDeBloco(alvo.dia, alvo.id); },
  /* no aviso da Hoje ou na folha Fim de bloco */
  "fim-mover"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    const c = it && !it.feitoEm ? mudarDeBloco(it, d.para, agora()) : null;  // concluida em outro aparelho: nao mexe
    if (c && gravarMudanca(it.id, c)) return depoisDoFim(`Adiada para ${nomeDoDestino(c)}.`);
    redesenharFim();
  },
  "fim-dh"(d) { abrirLinhaFim(linhaFimAberta === d.id ? null : d.id); redesenharFim(); },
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
  "timer-passo"() {  // a barra do timer: ver o passo (nota, links, fotos) enquanto faz
    const t = PV.cfg.timer; if (!t || !t.item || !t.sub || toqueRepetido()) return;
    abrirVerPasso(t.item, t.sub);
  },
  "tempo-feito"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    const { item, sub } = f;
    fecharFolha();
    if (!sub) { alternarConclusao(item, "feita"); return; }
    if (!passoDe(acharItem(item) || {}, sub)) return brinde("Este passo não existe mais.");  // apagado com o timer correndo
    const r = mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, true, agora()));
    if (r && r.concluiu) brinde("Todos os passos feitos — tarefa concluída", () => {
      mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, false, agora()));
    });
    else if (r) brinde("Passo feito.");
  },
  "tempo-mais"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    const it = acharItem(f.item);  // so religa se a tarefa ainda esta aberta (ela pode ter sido concluida enquanto a folha esperava)
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) return fecharFolha();
    iniciarTimer(5, f.titulo, f.item, f.sub);
    fecharFolha();
    brinde("Timer de 5 min ligado.");
  },
  "tempo-ainda-nao"() { if (tempoAberto()) fecharFolha(); },
};
const FORMS_AGORA = {
  "quando-escolher"() {
    const f = quandoAberto(); if (!f) return "folha";
    const v = valor("#q-quando").trim();
    if (!v) { brinde("Escolha o dia e a hora."); return "folha"; }
    const it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    adiarDaFolha(marcarComHora(it, v));
    return "folha";
  },
  /* "Marcar" na linha do fim de bloco: le o proprio formulario (o aviso da Hoje e a folha podem ter a mesma linha aberta) */
  "fim-marcar"(form) {
    const it = form && form.dataset ? acharItem(form.dataset.id) : null;
    if (!it || it.feitoEm) { abrirLinhaFim(null); redesenharFim(); return "folha"; }  // sumiu ou foi concluida em outro aparelho
    const campo = n => { const el = form.querySelector(`[name="${n}"]`); return el ? String(el.value || "").trim() : ""; };
    const dia = campo("dia"), hora = campo("hora");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) { brinde("Escolha o dia e a hora."); return "folha"; }
    const quando = dia + "T" + hora;
    if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
    if (toqueRepetido()) return "folha";
    if (gravarMudanca(it.id, marcarComHora(it, quando))) depoisDoFim(`Adiada para ${quandoCurto(quando)}.`);
    return "folha";
  },
  "agora-tempo"() { comecarDaAgora(); return "folha"; },
};
