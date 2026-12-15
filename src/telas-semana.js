"use strict";
/* telas-semana.js: os segmentos Amanha e Semana da aba Hoje (o telas-hoje.js chama semTelaAmanha e semTelaSemana).
   Amanha e a mesma estrutura do Hoje para o dia seguinte: a linha do tempo dos blocos da grade de amanha, Qualquer
   hora e a linha rapida (que cria com o dia de amanha). Semana e sete dias de hoje a +6, cada um com a contagem e os
   minutos contra o tempo livre da grade (ambar quando nao cabe); tocar num dia abre a lista dele, com Mover para outro
   dia; abaixo, Sem dia: as proximas sem data, pelos pontos, cada uma com Pôr em… As regras moram no semana.js.
   Nada aqui e gravado a nao ser pelo Banco.item, e o aviso so vem depois que a gravacao foi feita. */

const SEM_ABREV = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SEM_MAXIMO_SEM_DIA = 20;
/* a tarefa cujo "Pôr em…" esta aberto na Semana */
let semPorId = null;


/* ---------- nomes ---------- */
const semData = dia => { const [, m, d] = String(dia).split("-"); return `${d}/${m}`; };
/* "seg 14/12", "Hoje", "Amanhã": o rotulo de um dia nos botoes */
function semRotulo(dia, agoraMs) {
  const hoje = diaDeAgora(agoraMs);
  if (dia === hoje) return "Hoje";
  if (dia === diaMais(agoraMs, 1)) return "Amanhã";
  return `${SEM_ABREV[dataLocal(dia).getDay()]} ${semData(dia)}`;
}
function semDataPorExtenso(dia) {
  const d = dataLocal(dia);
  return `${DIAS_DA_SEMANA[d.getDay()]}, ${d.getDate()} de ${HJ_MESES[d.getMonth()]}`;
}
const semSecao = (id, titulo, chave, corpo, zona) => `<section class="secao" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}>` +
  `<header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div></header>${corpo}</section>`;
/* a conta do dia como etiqueta: ambar quando as tarefas passam do tempo livre */
const semEtqCarga = (c, curta) => `<span class="etq${c.lotado ? " amb" : ""}">${fmtHoras(c.minutos)} de ${fmtHoras(c.livre)}${c.lotado && !curta ? " · não cabe" : ""}</span>`;

/* ---------- Amanha ---------- */
/* Amanha segue a regra do Hoje para os passos: a tarefa com passo aberto da o lugar ao passo da vez, com o nome dela em
   cima (semTarefasDoDia com os passos). */
function semTelaAmanha() {
  const ms = agora(), dia = diaMais(ms, 1), lista = semTarefasDoDia(PV.itens.values(), dia, ms, true), carga = semCargaDoDia(dia, ms, true), bs = blocosDoDia(dia);
  const cab = `<section class="cartao sem-cab"><div class="rotulo-linha"><span class="rotulo">Amanhã</span>${ajuda("amanha")}</div>` +
    `<h2 class="sem-data">${semDataPorExtenso(dia)}</h2><div class="meta">${semEtqCarga(carga)}<span class="etq">${plural(lista.length, "tarefa", "tarefas")}</span></div></section>`;
  const rapida = linhaRapida("amanha", "Algo para fazer amanhã…"), nada = vazio("Nada marcado para amanhã", "Escreva aqui embaixo ou arraste uma tarefa de Hoje.");
  const rota = rotinaDoDia(dia), aviso = rota ? `<p class="sub">Rotina de amanhã: ${esc(rota.nome || "sem nome")}.</p>` : "";
  if (!bs) return cab + aviso + semSecao("amanha", "Para amanhã", "amanha", (lista.length ? fichas(lista, { modo: "simples", arrastavel: true }) : nada) + rapida, `blocodia:${dia}:`);
  const blocos = bs.map(b => ({ bloco: b, itens: lista.filter(i => noBloco(i, dia, b)) })), qualquer = lista.filter(i => !blocos.some(g => g.itens.includes(i)));
  return [cab + aviso,
    `<section class="secao linha-do-tempo"><header><div class="esq"><h2>Blocos de amanhã</h2>${ajuda("amanha")}</div></header><ol class="tl">${blocos.map(g => semBlocoNaLinha(g, dia)).join("")}</ol></section>`,
    semSecao("qualquer", "Qualquer hora", "amanha", (qualquer.length ? fichas(qualquer, { modo: "simples", arrastavel: true }) : lista.length ? "" : nada) + rapida, `blocodia:${dia}:`),
  ].join("\n");
}
/* Um bloco de amanha na linha do tempo; solta aqui = bloco + dia de amanha (semSoltarNoBloco). Vazio e uma linha fina. */
function semBlocoNaLinha(g, dia) {
  const b = g.bloco, id = esc(b.id), zona = `data-secao="${id}" data-solta="blocodia:${dia}:${id}"`;
  if (!g.itens.length) return `<li class="tl-bloco fino depois" ${zona}><span class="tl-hora mono">${esc(b.inicio)}</span><div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}</span></div></li>`;
  return `<li class="tl-bloco depois" ${zona}><span class="tl-hora mono">${esc(b.inicio)}<small>${esc(b.fim)}</small></span>` +
    `<div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}</span>${fichas(g.itens, { modo: "simples", arrastavel: true })}</div></li>`;
}

/* ---------- Semana ---------- */
function semTelaSemana() {
  const ms = agora(), dias = semDiasDaSemana(ms), todas = [...PV.itens.values()];
  const cab = `<section class="cartao sem-cab"><div class="rotulo-linha"><span class="rotulo">Próximos 7 dias</span>${ajuda("semana")}</div>` +
    `<p class="sub">Toque num dia para ver a lista dele e mover tarefas. Âmbar: as tarefas passam do tempo livre.</p></section>`;
  return cab + `<div class="sem-grade">${dias.map(d => semColuna(d, ms)).join("")}</div>` + semSecaoSemDia(semSemDia(todas, ms), dias, ms);
}
function semColuna(dia, ms) {
  const n = semTarefasDoDia(PV.itens.values(), dia, ms).length, c = semCargaDoDia(dia, ms), pct = c.livre ? Math.min(100, Math.round(c.minutos / c.livre * 100)) : c.minutos ? 100 : 0;
  const nome = SEM_ABREV[dataLocal(dia).getDay()], conta = n ? plural(n, "tarefa", "tarefas") : "livre";
  const rotulo = `${semRotulo(dia, ms)}: ${conta}, ${fmtHoras(c.minutos)} de ${fmtHoras(c.livre)} livres${c.lotado ? ", não cabe" : ""}. Abrir o dia`;
  return `<button type="button" class="sem-dia${dia === diaDeAgora(ms) ? " hoje" : ""}${c.lotado ? " lotado" : ""}" data-acao="sem-dia" data-dia="${dia}" aria-label="${esc(rotulo)}">` +
    `<span class="sem-nome"><b>${nome}</b><small>${semData(dia)}</small></span>` +
    `<span class="sem-meio"><span class="sem-n">${conta}${c.lotado ? " · não cabe" : ""}</span><span class="sem-barra" aria-hidden="true"><i style="width:${pct}%"></i></span></span>${semEtqCarga(c, true)}</button>`;
}
function semSecaoSemDia(lista, dias, ms) {
  const mostra = lista.slice(0, SEM_MAXIMO_SEM_DIA);
  const corpo = mostra.length ? mostra.map(i => semLinhaSemDia(i, dias, ms)).join("") + (lista.length > mostra.length ? `<p class="sub">E mais ${lista.length - mostra.length} nas Ações.</p>` : "")
    : vazio("Tudo com dia", "Toda próxima ação já tem um dia ou uma estrela.");
  return `<section class="secao" data-secao="semdia"><header><div class="esq"><h2>Sem dia</h2>${ajuda("semdia")}<span class="conta mono">${lista.length}</span></div></header>${corpo}</section>`;
}
/* a ficha e, embaixo, Pôr em… (que abre os sete dias da semana) */
function semLinhaSemDia(i, dias, ms) {
  const id = esc(i.id), aberto = semPorId === i.id;
  return `<div class="sem-tarefa">${fichaItem(i, { modo: "simples" })}<div class="sem-acoes"><button type="button" class="bt leve" data-acao="sem-por-em" data-id="${id}" aria-expanded="${aberto}">Pôr em…</button></div>` +
    (aberto ? semPilulasDeDias("sem-por-em", id, dias, ms, "Pôr em") : "") + "</div>";
}
/* um botao por dia; `acao` recebe data-id e data-para */
const semPilulasDeDias = (acao, id, dias, ms, rotulo) => `<div class="sem-pilulas" role="group" aria-label="${rotulo}">` +
  dias.map(d => `<button type="button" class="pilula" data-acao="${acao}" data-id="${id}" data-para="${d}">${semRotulo(d, ms)}</button>`).join("") + "</div>";

/* ---------- a folha de um dia ---------- */
function semAbrirDia(diaISO) {
  const dia = String(diaISO || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
  botoesMudaram();
  const S = { dia, mover: null };
  abrirFolha({ sem: S, viva: true, desenhar: () => semDesenharDia(S) });
}
function semDesenharDia(S) {
  const ms = agora(), lista = semTarefasDoDia(PV.itens.values(), S.dia, ms), c = semCargaDoDia(S.dia, ms);
  const outros = semDiasDaSemana(ms).filter(d => d !== S.dia);
  const linha = i => {
    const id = esc(i.id), aberto = S.mover === i.id;
    return `<div class="sem-tarefa">${fichaItem(i, { modo: "simples", deslizar: false })}<div class="sem-acoes"><button type="button" class="bt leve" data-acao="sem-mover" data-id="${id}" aria-expanded="${aberto}">Mover para outro dia</button></div>` +
      (aberto ? semPilulasDeDias("sem-mover", id, outros, ms, "Mover para") : "") + "</div>";
  };
  return cabecalhoFolha(semDataPorExtenso(S.dia), "semana") +
    `<div class="meta sem-resumo">${semEtqCarga(c)}<span class="etq">${plural(lista.length, "tarefa", "tarefas")}</span></div>` +
    (lista.length ? `<div class="sem-lista">${lista.map(linha).join("")}</div>` : vazio("Dia livre", "Nada marcado para este dia.")) +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
}

/* ---------- gravar ---------- */
/* Leva a tarefa para um dia da semana; o brinde (com Desfazer) so aparece depois que o Banco gravou. */
function semMover(id, para) {
  const ms = agora(), vivo = acharItem(id);
  if (!vivo || !semAberta(vivo) || !semDiasDaSemana(ms).includes(para)) return false;
  const antes = copia(vivo);
  if (!ftGravarMudanca(id, semMoverParaDia(vivo, para, ms))) return false;
  botoesMudaram();
  semPorId = null;
  const S = folhaAtual && folhaAtual.sem;
  if (S) S.mover = null;
  brinde(`Movida para ${nomeDoDia(para)}`, () => Banco.item(antes, { porAdiar: !!antes.quando }));
  desenhar();
  if (S) redesenharFolha("#nenhum");
  return true;
}
/* Soltou uma tarefa num bloco de outro dia (arrastar.js): grava o bloco e o dia; "" = Qualquer hora desse dia.
   Com horario marcado o horario manda: recusa e nao grava. */
function semSoltarNoBloco(id, dia, blocoId) {
  const it = PV.itens.get(id);
  if (!it || it.feitoEm) return desenhar();
  if (it.quando) { brinde("Tem horário marcado. Mude o horário na ficha"); return; }
  if (blocoId && !(blocosDoDia(dia) || []).some(b => b.id === blocoId)) return desenhar();
  const campos = { bloco: blocoId ? { dia, id: blocoId } : null, hoje: dia, dia };
  if (!Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(it[k] == null ? null : it[k]))) return;
  ftGravarMudanca(id, campos);
  botoesMudaram();
  desenhar();
}

registrarAcoes({
  "sem-dia"(d) { if (!toqueRepetido()) semAbrirDia(d.dia); },
  /* sem `para` abre ou fecha os dias da tarefa; com `para` grava */
  "sem-mover"(d) {
    if (toqueRepetido()) return;
    const S = folhaAtual && folhaAtual.sem;
    if (!S || !d.id) return;
    if (!d.para) { botoesMudaram(); S.mover = S.mover === d.id ? null : d.id; redesenharFolha("#nenhum"); return; }
    semMover(d.id, d.para);
  },
  "sem-por-em"(d) {
    if (toqueRepetido() || !d.id) return;
    if (!d.para) { botoesMudaram(); semPorId = semPorId === d.id ? null : d.id; desenhar(); return; }
    semMover(d.id, d.para);
  },
});
registrarForms({
  /* a linha rapida de Amanha: uma tarefa com o dia de amanha */
  amanha(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
    if (!t) return;
    el.value = "";
    Banco.item(novoItem({ titulo: t, lista: "proximas", dia: diaMais(agora(), 1) }));
  },
});
