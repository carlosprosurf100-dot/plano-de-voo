"use strict";
/* telas-listas.js: a tela de uma lista (filmes, ideias, links...), a mesma em Memoria › Listas (a primeira parte da aba,
   com a fileira das listas e a busca da Memoria) e em Acoes › Um dia (telaDaLista("umdia")). As regras moram em
   listas.js e o que grava, em listas-acoes.js: aqui so o desenho e os toques. Todo texto do usuario passa por esc().

   - A fileira mostra as listas e "+ Lista". A ultima aberta fica lembrada no aparelho (lsAberta); se ela sumiu (apagada
     em outro aparelho), abre Um dia.
   - Cabecalho: o nome, o Relembrar e o menu (renomear, colunas, mover na fileira, apagar; Um dia nao muda de nome nem se
     apaga). Os quatro formatos sao so jeitos de ver: trocar grava so o `ver` da lista, nenhum item.
   - A arvore da lista e montada uma vez por desenho (listaArvore) e cada formato anda nela.
   - Ticar a tarefa (ou o item de Um dia) e concluir pelo app (ACOES.concluir: milhas, sequencia, animacao); o resto tica
     na lista (ticarItemDaLista). Levar para a ultima coluna do kanban e o mesmo que ticar.
   - Arrastar (arrastar.js): as zonas "lista-ordem:<de cima|raiz>" (a ordem entre os irmaos; soltar no grupo de dentro de
     um item poe dentro dele) e "lista-coluna:<coluna>". So valem para item da lista que esta na tela. As setas do Mudar
     ordem e os botoes do cartao fazem a mesma chamada que o soltar.
   - O que e so da tela (ramo recolhido, ticados abertos, Mudar ordem, o rascunho da linha) nunca vai para o banco.
   - Toda acao que grava avisa com Desfazer (desfazerLista). Trocar de formato nao: e so um jeito de ver.
   - A folha do item (abrirItemDaLista, lsAcoesDoItem) e a porta de tudo o que se faz com ele: virar tarefa ou plano (as
     folhas de sempre, folhas-tarefa.js e assistente.js), voltar a ser so item, abrir, novo item dentro, colocar dentro
     de outro, mudar de lista e o lixo. As folhas de escolha abrem por cima dela; escolher fecha as duas. */

const LS_FORMATOS = [["lista", "Lista"], ["tick", "Com tick"], ["quadro", "Kanban"], ["arvore", "Organograma"]];
const LS_CHAVE = "pv:lista-aberta";
const LS_CHECK = '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
/* a lista aberta neste aparelho (null: ainda nao lida), a desenhada agora e a com o Mudar ordem ligado */
let lsAbertaAqui = null, lsNaTela = "", lsOrdenando = "";
/* so na tela: os ramos recolhidos do organograma, as listas com os ticados abertos e o que esta escrito na linha */
const lsRamosFechados = new Set(), lsTicadosAbertos = new Set(), lsRascunho = new Map();

/* ---------- a lista aberta ---------- */
function lsAberta() {
  if (lsAbertaAqui === null) lsAbertaAqui = (typeof lerDoAparelho === "function" && lerDoAparelho(LS_CHAVE)) || "";
  return lsAbertaAqui && listaPorId(lsAbertaAqui) ? lsAbertaAqui : LISTA_UMDIA;
}
function lsAbrir(id) {
  lsAbertaAqui = id;
  if (typeof gravarNoAparelho === "function") gravarNoAparelho(LS_CHAVE, id);
}

/* ---------- pequenas pecas ---------- */
/* O aviso com Desfazer: nada volta se o que a acao gravou ja mudou depois. */
function lsAvisar(texto, rastro) {
  brinde(texto, () => { if (!desfazerLista(rastro)) brinde("Isso já mudou. Nada foi desfeito."); });
}
/* Uma acao de listas-acoes.js: a recusa vira o aviso, e nada muda. */
function lsTentar(fn) {
  try { return fn(); } catch (e) { brinde(e && e.message ? e.message : "Não deu certo."); return null; }
}
/* A tarefa e o item de Um dia concluem pelo app; o resto tica na lista. Vale a lista a que o item pertence, como no
   laTicar: a linha antiga "umdia" de Filmes (colecao f) e so item de Filmes e tica na lista. */
const lsPeloApp = it => { const s = situacaoNaLista(it); return s === "tarefa" || (s === "item" && it.lista === LISTA_UMDIA && listaDoItem(it) === LISTA_UMDIA); };
const lsTitulo = it => esc(it.titulo) || '<span class="apagado">(sem título)</span>';
function lsMeta(it, ctx) {
  const marca = marcaNaLista(it, ctx.ms), n = ctx.passos.get(it.id) || 0;
  const m = (marca ? `<span class="etq ${marca.startsWith("plano") ? "mag" : "ceu"}">${esc(marca)}</span>` : "") + (n ? `<span class="etq">${plural(n, "passo", "passos")}</span>` : "");
  return m ? `<span class="meta">${m}</span>` : "";
}
/* So http e https viram link (enderecoDoItem). */
function lsLink(it) {
  const url = enderecoDoItem(it);
  return url ? `<a class="bt-icone ls-link" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Abrir o site de “${esc(it.titulo)}”">${ICO.link}</a>` : "";
}
const lsCorpo = (it, ctx, deMae = "") => `<button type="button" class="corpo" data-acao="ls-item" data-id="${esc(it.id)}">${deMae}<span class="titulo">${lsTitulo(it)}</span>${lsMeta(it, ctx)}</button>`;
const lsDeMae = (it, ctx) => { const p = ctx.arv.pai.get(it.id), de = p ? ctx.arv.nos.get(p).it : null; return de ? `<span class="de-mae">↳ ${lsTitulo(de)}</span>` : ""; };
/* As setas do Mudar ordem: cada uma ja leva o irmao (visivel) que fica logo depois, como o soltar do arrastar. */
function lsSetas(it, irmaos, k, ctx) {
  if (!ctx.ordenar) return "";
  const seta = (antes, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="ls-ordem" data-lista="${esc(ctx.L.id)}" data-id="${esc(it.id)}" data-antes="${esc(antes)}" aria-label="${rotulo} “${esc(it.titulo)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<span class="setas">${seta(k > 0 ? irmaos[k - 1].it.id : "", "Subir", ICO.subir, k === 0)}${seta(irmaos[k + 2] ? irmaos[k + 2].it.id : "", "Descer", ICO.descer, k === irmaos.length - 1)}</span>`;
}

/* ---------- o que o desenho precisa, uma vez por tela ---------- */
/* ticados: os ids ticados; fim (Com tick): o de cima de cada ramo todo ticado, que desce para o fim; casam e vis (com
   busca): os que casam e, com eles, os de cima (o contexto); passos: quantos passos abertos cada item tem. */
function lsContexto(L, arv, termo) {
  const passos = new Map(), ticados = new Set(), fim = new Set();
  for (const i of PV.itens.values()) if (contaComoPasso(i) && !i.feitoEm) passos.set(i.pai, (passos.get(i.pai) || 0) + 1);
  for (const [id, no] of arv.nos) if (ticadoNaLista(no.it)) ticados.add(id);
  const ctx = { L, arv, ms: agora(), passos, ticados, fim, casam: null, vis: null, ordenar: !termo && lsOrdenando === L.id && L.ver !== "quadro" };
  if (termo) {
    ctx.casam = new Set(); ctx.vis = new Set();
    for (const [id, no] of arv.nos) {
      if (!semAcento(`${no.it.titulo || ""} ${no.it.nota || ""}`).includes(termo)) continue;
      ctx.casam.add(id);
      for (let p = id, voltas = 0; p && !ctx.vis.has(p) && voltas < 100; p = arv.pai.get(p), voltas++) ctx.vis.add(p);
    }
  }
  const todoTicado = nos => nos.reduce((tudo, n) => { const t = todoTicado(n.filhos) && ticados.has(n.it.id); if (t) fim.add(n.it.id); return tudo && t; }, true);
  if (L.ver === "tick") todoTicado(arv.raizes);
  return ctx;
}
const lsMostra = (nos, ctx) => nos.filter(n => !ctx.vis || ctx.vis.has(n.it.id));

/* ---------- Lista e Com tick ---------- */
function lsLinha(it, irmaos, k, ctx, caixa, extra = "") {
  const id = esc(it.id), tic = ctx.ticados.has(it.id), lado = lsLink(it) + (irmaos ? lsSetas(it, irmaos, k, ctx) : "");
  const tica = caixa ? `<button type="button" class="caixa" data-acao="ls-ticar" data-lista="${esc(ctx.L.id)}" data-id="${id}" aria-pressed="${tic}" aria-label="${tic ? "Desticar" : "Ticar"} “${esc(it.titulo)}”">${LS_CHECK}</button>` : "";
  return `<div class="ficha ls-item${caixa ? "" : " ls-sem-caixa"}${tic ? " feita" : ""}" data-id="${id}"${irmaos ? ` data-arrasta="${id}"` : ""}>${tica}${lsCorpo(it, ctx, extra)}${lado ? `<span class="ls-lado">${lado}</span>` : ""}</div>`;
}
/* Cada grupo de irmaos e uma zona de arrastar; os de dentro vem logo depois do de cima, recuados. No tick, o ramo todo
   ticado fica para o fim (o ticado com algum de dentro aberto fica no lugar). */
function lsGrupo(nos, pai, ctx, caixa) {
  const mostra = lsMostra(nos, ctx).filter(n => !ctx.fim.has(n.it.id));
  if (!mostra.length) return "";
  return `<div class="ls-grupo${pai ? " ls-dentro" : ""}" data-solta="lista-ordem:${esc(pai || "raiz")}">${mostra.map((n, k) =>
    lsLinha(n.it, mostra, k, ctx, caixa) + lsGrupo(n.filhos, n.it.id, ctx, caixa)).join("")}</div>`;
}
function lsTicados(ctx) {
  const lista = [];
  const andar = nos => { for (const n of nos) { if (ctx.fim.has(n.it.id)) lista.push(n.it, ...listaAchatada(n.filhos)); else andar(n.filhos); } };
  andar(ctx.arv.raizes);
  const vis = ctx.vis ? lista.filter(i => ctx.vis.has(i.id)) : lista;
  if (!vis.length) return "";
  return `<details class="dobra ls-ticados"${lsTicadosAbertos.has(ctx.L.id) ? " open" : ""}><summary data-acao="ls-ticados" data-lista="${esc(ctx.L.id)}"><span class="dobra-titulo">Ticados<span class="conta">${vis.length}</span></span></summary>` +
    `<div class="dobra-corpo ls-grupo">${vis.map(i => lsLinha(i, null, 0, ctx, true, lsDeMae(i, ctx))).join("")}</div></details>`;
}

/* ---------- Kanban: uma coluna por etapa, rolando de lado na propria caixa ---------- */
function lsCartao(it, k, ctx) {
  const cols = ctx.L.colunas, id = esc(it.id);
  const ir = (c, texto) => `<button type="button" class="bt leve" data-acao="ls-coluna" data-lista="${esc(ctx.L.id)}" data-id="${id}" data-col="${esc(c.id)}" aria-label="Levar para ${esc(c.nome)}">${texto}</button>`;
  const mover = (k > 0 ? ir(cols[k - 1], `‹ ${esc(cols[k - 1].nome)}`) : "<span></span>") + lsLink(it) + (k < cols.length - 1 ? ir(cols[k + 1], `${esc(cols[k + 1].nome)} ›`) : "");
  return `<div class="ls-cartao${ctx.ticados.has(it.id) ? " feita" : ""}" data-id="${id}" data-arrasta="${id}">${lsCorpo(it, ctx, lsDeMae(it, ctx))}<div class="ls-mover">${mover}</div></div>`;
}
function lsQuadro(ctx) {
  const cols = ctx.L.colunas, por = new Map(cols.map(c => [c.id, []]));
  for (const it of listaAchatada(ctx.arv.raizes)) if (!ctx.casam || ctx.casam.has(it.id)) por.get(colunaMostrada(it, ctx.L)).push(it);
  return `<div class="ls-quadro">${cols.map((c, k) => {
    const d = por.get(c.id), feitos = k === cols.length - 1 ? `<span class="ls-feitos" aria-label="a coluna dos feitos">${ICO.check}</span>` : "";
    return `<section class="ls-col" data-coluna="${esc(c.id)}" data-solta="lista-coluna:${esc(c.id)}"><header><h3>${esc(c.nome)}</h3><span class="conta mono">${d.length}</span>${feitos}</header>` +
      `<div class="ls-col-itens">${d.map(it => lsCartao(it, k, ctx)).join("") || '<p class="sub">Nada aqui.</p>'}</div></section>`;
  }).join("")}</div>`;
}

/* ---------- Organograma: de cima para baixo, com as linhas de ligacao e cada ramo recolhivel ---------- */
function lsRamo(nos, pai, ctx) {
  const mostra = lsMostra(nos, ctx);
  if (!mostra.length) return "";
  return `<ul class="ls-ramos" data-solta="lista-ordem:${esc(pai || "raiz")}">${mostra.map((n, k) => {
    const it = n.it, id = esc(it.id), fechado = !ctx.vis && lsRamosFechados.has(it.id), lado = lsLink(it) + lsSetas(it, mostra, k, ctx);
    const seta = lsMostra(n.filhos, ctx).length ? `<button type="button" class="bt-icone ls-ramo" data-acao="ls-ramo" data-id="${id}" aria-expanded="${!fechado}" aria-label="${fechado ? "Abrir" : "Recolher"} o ramo “${esc(it.titulo)}”"></button>` : "";
    return `<li><div class="ls-no${pai ? "" : " ls-raiz"}${ctx.ticados.has(it.id) ? " feita" : ""}" data-id="${id}" data-arrasta="${id}">${seta}${lsCorpo(it, ctx)}${lado}</div>${fechado ? "" : lsRamo(n.filhos, it.id, ctx)}</li>`;
  }).join("")}</ul>`;
}

/* ---------- a tela ---------- */
/* termo: a busca da Memoria (ja sem acento); em Acoes › Um dia nao ha busca. */
function telaDaLista(listaId, termo = "") {
  const L = listaPorId(listaId) || listaPorId(LISTA_UMDIA), arv = listaArvore(L.id), ctx = lsContexto(L, arv, termo), id = esc(L.id), n = arv.nos.size, selo = seloDaLista(L);
  lsNaTela = L.id;
  const cab = `<header class="ls-cab"><div class="esq"><h2>${esc(L.nome)}</h2>${L.id === LISTA_UMDIA ? ajuda("umdia") : ""}${selo ? `<span class="etq cp-selo">${esc(selo)}</span>` : ""}</div><div class="ls-cab-botoes">` +
    `<button type="button" class="bt ls-relembrar" data-acao="ls-relembrar" data-lista="${id}" aria-pressed="${L.relembrar}">${ICO.sino}<span>Relembrar: ${L.relembrar ? "ligado" : "desligado"}</span></button>${ajuda("relembrar")}` +
    `<button type="button" class="bt-icone" data-acao="ls-menu" data-lista="${id}" aria-label="Opções da lista ${esc(L.nome)}">${ICO.opcoes}</button></div></header>`;
  const formatos = L.deOutro ? "" : `<div class="segmentos-linha"><div class="segmentos ls-formatos" role="group" aria-label="Formato da lista">${LS_FORMATOS.map(([v, nome]) =>
    `<button type="button" class="segmento" data-acao="ls-formato" data-lista="${id}" data-v="${v}" aria-pressed="${L.ver === v}"><span>${nome}</span></button>`).join("")}</div>${ajuda("formatos")}</div>`;
  const ordenar = L.ver !== "quadro" && n >= 2 && !termo ? `<button type="button" class="bt leve" data-acao="ls-ordenar" data-lista="${id}" aria-pressed="${ctx.ordenar}">${ctx.ordenar ? "Pronto" : "Mudar ordem"}</button>` : "";
  const qual = L.ver === "quadro" ? ajuda("colunas") : L.ver === "arvore" ? ajuda("organograma") : "";
  const barra = `<div class="ls-barra"><span class="sub mono">${plural(n, "item", "itens")}</span>${qual}<span class="ls-barra-fim">${ordenar}</span></div>`;
  const corpo = !n ? vazio("Lista vazia", L.id === LISTA_UMDIA ? "Guarde aqui as vontades que ainda não têm hora." : "Escreva o primeiro item na linha de baixo.")
    : termo && !ctx.casam.size ? vazio("Nada aqui", "Nenhum item com esse texto.")
    : L.ver === "quadro" ? lsQuadro(ctx) : L.ver === "arvore" ? `<div class="ls-arvore">${lsRamo(arv.raizes, null, ctx)}</div>`
    : lsGrupo(arv.raizes, null, ctx, L.ver === "tick") + (L.ver === "tick" ? lsTicados(ctx) : "");
  const linha = `<form class="rapido ls-linha" data-form="ls-guardar" data-lista="${id}" autocomplete="off"><input type="text" id="ls-novo" name="t" data-lista="${id}" placeholder="Escreva e guarde aqui" ` +
    `aria-label="Novo item em ${esc(L.nome)}" enterkeyhint="done" value="${esc(lsRascunho.get(L.id) || "")}"><button class="bt forte" type="submit">Guardar</button></form>`;
  return `<div class="ls-tela">${cab}${formatos}${barra}${corpo}${linha}</div>`;
}
/* Memoria › Listas: a fileira das listas e a lista aberta, filtrada pela busca da aba. */
function telaListas() {
  const aberta = lsAberta();
  return blocoConvites() + `<div class="ls-fileira">${pilulas(listasVisiveis().map(l => [l.id, l.nome]), aberta, "ls-abrir")}` +
    `<button type="button" class="bt leve" data-acao="ls-nova">${ICO.mais}Lista</button>${ajuda("listas")}</div>` + telaDaLista(aberta, memTermo());
}

/* ---------- a linha de baixo ---------- */
/* Guarda e deixa o campo vazio, pronto para o proximo. Varias linhas fazem a pergunta do + (perguntarLinhas). O segundo
   Enter logo depois (o eco do teclado, ou o toque duplo no Guardar) nao guarda de novo. */
function lsGuardarDaLinha(form, listaId) {
  if (toqueRepetido()) return;
  const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, texto = el ? String(el.value || "") : "";
  if (!texto.trim()) return;
  if (capLinhas(texto).length >= 2) return lsPerguntarLinhas(listaId, texto);
  if (lsGuardar(listaId, [{ titulo: texto }]) && el) { el.value = ""; lsRascunho.delete(listaId); }
}
function lsGuardar(listaId, novos) {
  const r = lsTentar(() => guardarNaLista(listaId, novos)), L = listaPorId(listaId);
  botoesMudaram();
  if (r) lsAvisar(novos.length === 1 ? `Guardado em ${L.nome}.` : `${novos.length} itens guardados em ${L.nome}.`, r.rastro);
  return !!r;
}
function lsPerguntarLinhas(listaId, texto) {
  perguntarLinhas(capLinhas(texto).length, { onde: "da lista", chave: "variaslista", marca: { lsLinhas: { listaId, texto } }, um: "ls-linhas-1", todos: "ls-linhas-n" });
}
function lsResponderLinhas(separado) {
  const P = folhaAtual && folhaAtual.lsLinhas;
  if (!P || toqueRepetido()) return;
  const [titulo, ...resto] = capLinhas(P.texto);
  fecharFolha();
  if (!lsGuardar(P.listaId, separado ? [titulo, ...resto].map(t => ({ titulo: t })) : [{ titulo, nota: resto.join("\n") }])) return;
  lsRascunho.delete(P.listaId);
  const el = document.getElementById("ls-novo");
  if (el) el.value = "";
  desenhar();
}
/* Colar varias linhas no campo (que e de uma linha so) pergunta na hora, com o que ja estava escrito em volta. */
function lsColou(ev) {
  const el = ev && ev.target, dados = ev && ev.clipboardData;
  if (!el || el.id !== "ls-novo" || !dados || typeof dados.getData !== "function") return;
  const colado = String(dados.getData("text/plain") || "");
  if (capLinhas(colado).length < 2) return;
  ev.preventDefault();
  const v = String(el.value || ""), ini = Number.isFinite(el.selectionStart) ? el.selectionStart : v.length, fim = Number.isFinite(el.selectionEnd) ? el.selectionEnd : v.length;
  lsPerguntarLinhas((el.dataset && el.dataset.lista) || lsNaTela, v.slice(0, ini) + colado + v.slice(fim));
}

/* ---------- ticar, mudar de coluna, mudar de lugar ---------- */
/* A vez feita de uma repeticao que segue: tem feitoEm, mas nao conta como ticada. Ticar de novo (a caixa, o botao do
   cartao ou soltar no Feito) nao a conclui outra vez, e o concluir do app a reabriria: so avisa, e nada muda. */
function lsVezFeita(it) {
  if (!it || !it.feitoEm || ticadoNaLista(it)) return false;
  brinde("Esta vez já foi feita. A repetição segue.");
  return true;
}
function lsTicar(d, bt) {
  if (toqueRepetido()) return;
  const it = acharItem(d.id);
  if (!it || listaDoItem(it) !== d.lista) return desenhar();
  if (lsVezFeita(it)) return;
  const tic = ticadoNaLista(it);
  if (!tic && lsPeloApp(it)) return ACOES.concluir({ id: it.id }, bt);
  const r = lsTentar(() => ticarItemDaLista(it.id, !tic));
  botoesMudaram();
  if (r) lsAvisar(tic ? "Reaberto." : "Ticado.", r.rastro);
  desenhar();
}
/* O botao do cartao e o soltar numa coluna. A ultima coluna tica: a tarefa conclui pelo app (a vez feita de uma
   repeticao, nao: lsVezFeita). */
function lsMoverDeColuna(id, colId, listaId, bt) {
  const it = acharItem(id), L = listaPorId(listaId), k = L ? L.colunas.findIndex(c => c.id === colId) : -1;
  if (!it || k < 0 || listaDoItem(it) !== listaId || colunaMostrada(it, L) === colId) return desenhar();
  const paraOFeito = k === L.colunas.length - 1;
  if (paraOFeito && lsVezFeita(it)) return desenhar();
  if (paraOFeito && !ticadoNaLista(it) && lsPeloApp(it)) return ACOES.concluir({ id }, bt);
  const r = lsTentar(() => moverNaLista(id, { coluna: colId }));
  botoesMudaram();
  if (r) lsAvisar(`Foi para ${L.colunas[k].nome}.`, r.rastro);
  desenhar();
}
function lsMoverNaOrdem(id, campos) {
  const r = lsTentar(() => moverNaLista(id, campos));
  botoesMudaram();
  if (r && r.rastro.itens.length) lsAvisar("Mudou de lugar.", r.rastro);
  desenhar();
}
/* Soltou um item arrastado (arrastar.js). O item embaixo do dedo pode ser de um grupo de dentro: vale o irmao, neste
   grupo, que o contem, e o item fica logo depois dele (soltar sobre os de dentro de um irmao e soltar depois dele). */
function lsSoltar(zona, id, antesDeId) {
  const it = acharItem(id), listaId = it ? listaDoItem(it) : "";
  if (!listaId || listaId !== lsNaTela) return desenhar();
  if (zona.startsWith("lista-coluna:")) return lsMoverDeColuna(id, zona.slice(13), listaId);
  const arv = listaArvore(listaId), resto = zona.slice(12), pai = resto === "raiz" ? null : resto;
  if (pai && !arv.nos.has(pai)) return desenhar();
  let antes = null, a = antesDeId && arv.nos.has(antesDeId) ? antesDeId : null, dentro = false;
  for (let voltas = 0; a && (arv.pai.get(a) || null) !== pai && voltas < 100; voltas++) { a = arv.pai.get(a) || null; dentro = true; }
  if (a && !dentro) antes = a;
  else if (a) {
    const irmaos = pai ? arv.nos.get(pai).filhos : arv.raizes, k = irmaos.findIndex(n => n.it.id === a);
    antes = irmaos[k + 1] ? irmaos[k + 1].it.id : null;
  }
  lsMoverNaOrdem(id, { dentroDe: pai, antesDe: antes });
}

/* ---------- as folhas: menu, nome, colunas, apagar ---------- */
/* fecha as folhas de cima que tem a marca (o menu, o item), sem passar das outras */
const lsFecharAs = marca => { for (let k = 0; k < 9 && folhaAtual && folhaAtual[marca]; k++) fecharFolha(); };
const lsFecharMenu = () => lsFecharAs("lsMenu");
function lsDesenharMenu(listaId) {
  const L = listaPorId(listaId);
  if (!L) return cabecalhoFolha("Lista") + vazio("Esta lista não existe mais", "Ela foi apagada em outro aparelho.");
  const todas = listasVisiveis(), k = todas.findIndex(l => l.id === L.id), umdia = L.id === LISTA_UMDIA;
  const b = (acao, classe = "", mais = "") => `<button type="button" class="bt${classe}" data-acao="${acao}" data-lista="${esc(L.id)}"${mais}>`;
  const mover = `<div class="campo"><span class="rotulo">Mover na fileira</span><div class="ls-dois">${b("ls-fileira", "", ` data-dir="-1"${k <= 0 ? " disabled" : ""}`)}${ICO.voltar}Para a esquerda</button>` +
    `${b("ls-fileira", "", ` data-dir="1"${k >= todas.length - 1 ? " disabled" : ""}`)}Para a direita${ICO.seta}</button></div></div>`;
  if (L.deOutro) return cabecalhoFolha(esc(L.nome)) + `<div class="ls-menu">${mover}${b("cp-sair", " perigo")}Sair desta lista</button></div>`;
  return cabecalhoFolha(esc(L.nome)) + '<div class="ls-menu">' + (umdia ? "" : `${b("ls-renomear")}${ICO.lapis}Renomear</button>${b("cp-compartilhar")}${ICO.pessoa}Compartilhar</button>`) +
    `${b("ls-colunas")}Colunas do kanban</button>` + mover +
    (umdia ? '<p class="sub">A lista Um dia é de fábrica: não muda de nome nem se apaga.</p>' : `${b("ls-apagar", " perigo")}${ICO.lixo}Apagar a lista</button>`) + "</div>";
}
/* Renomear (listaId) ou criar (null) */
function lsAbrirNome(listaId) {
  const L = listaId ? listaPorId(listaId) : null;
  if (listaId && !L) return;
  lsFecharMenu();
  botoesMudaram();
  const N = { listaId: L ? L.id : null, nome: L ? L.nome : "" };
  abrirFolha({ lsNome: N, classe: "pequena", guardar() { if (temCampo("#ls-nome")) N.nome = valor("#ls-nome"); },
    desenhar: () => cabecalhoFolha(N.listaId ? "Renomear a lista" : "Nova lista", "listas") + '<form class="col" data-form="ls-nome" autocomplete="off">' +
      campo("Nome", `<input type="text" id="ls-nome" value="${esc(N.nome)}" maxlength="${LISTA_NOME_MAX}" placeholder="Ex.: Filmes, Ideias, Links de estudo" enterkeyhint="done" data-foco>`) +
      rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">${N.listaId ? "Salvar" : "Criar"}</button>`) + "</form>" });
}
function lsAbrirColunas(listaId) {
  const L = listaPorId(listaId);
  if (!L) return;
  lsFecharMenu();
  botoesMudaram();
  const C = { listaId: L.id, cols: L.colunas.map(c => ({ id: c.id, nome: c.nome })) };
  abrirFolha({ lsColunas: C, guardar() { lsLerColunas(C); }, desenhar: () => lsDesenharColunas(C) });
}
function lsLerColunas(C) { C.cols.forEach((c, k) => { if (temCampo("#ls-col-" + k)) c.nome = valor("#ls-col-" + k); }); }
const lsColunasAbertas = () => { const C = folhaAtual && folhaAtual.lsColunas; if (C) lsLerColunas(C); return C || null; };
function lsDesenharColunas(C) {
  const L = listaPorId(C.listaId), [min, max] = LISTA_COLUNAS, n = C.cols.length;
  if (!L) return cabecalhoFolha("Colunas") + vazio("Esta lista não existe mais", "Ela foi apagada em outro aparelho.");
  const seta = (k, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="ls-col-mover" data-k="${k}" data-dir="${dir}" aria-label="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = C.cols.map((c, k) => `<div class="ls-col-linha"><input type="text" id="ls-col-${k}" value="${esc(c.nome)}" maxlength="${LISTA_NOME_MAX}" aria-label="Nome da coluna ${k + 1}">` +
    (k === n - 1 ? '<span class="etq ver">feitos</span>' : "") + `<span class="setas">${seta(k, -1, "Subir a coluna", ICO.subir, k === 0)}${seta(k, 1, "Descer a coluna", ICO.descer, k === n - 1)}</span>` +
    `<button type="button" class="bt-icone" data-acao="ls-col-tirar" data-k="${k}" aria-label="Tirar a coluna ${esc(c.nome)}"${n <= min ? " disabled" : ""}>${ICO.lixo}</button></div>`).join("");
  return cabecalhoFolha("Colunas do kanban", "colunas") + '<form class="col" data-form="ls-colunas" autocomplete="off">' +
    `<p class="sub">De ${min} a ${max} colunas, na ordem do kanban. A última coluna é a dos feitos: levar um item para ela o tica, e tirar dela o destica. Tirar uma coluna não apaga nada: os itens dela vão para a primeira.</p>` +
    `<div class="ls-col-linhas">${linhas}</div><button type="button" class="bt" data-acao="ls-col-mais"${n >= max ? " disabled" : ""}>${ICO.mais}Coluna</button>` +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>') + "</form>";
}
function lsApagar(listaId) {
  const L = listaPorId(listaId);
  if (!L) return;
  if (L.id === LISTA_UMDIA) return brinde("A lista Um dia não se apaga.");
  lsFecharMenu();
  const n = itensDaLista(L.id).length, outras = listasCompletas().filter(l => l.id !== L.id);
  const gente = cpAvisoDeApagar(L.id);
  const fazer = para => { const r = lsTentar(() => apagarLista(L.id, { para })); botoesMudaram(); if (r) { lsAvisar(`Lista ${L.nome} apagada.`, r.rastro); if (gente) cpConferir(); } desenhar(); };
  if (!n) return confirmar(`Apagar a lista “${L.nome}”?${gente ? " " + gente : ""}`, "Apagar", () => fazer("lixo"));
  botoesMudaram();
  abrirFolha({ lsApagar: { fazer }, classe: "pequena", desenhar: () => cabecalhoFolha("Apagar a lista") +
    `<p class="pergunta">Apagar “${esc(L.nome)}”? ${plural(n, "item vai", "itens vão")} para:</p>${gente ? `<p class="sub">${esc(gente)}</p>` : ""}<p class="sub">O que já virou tarefa ou plano de voo não vai para o lixo: só deixa de ser da lista.</p>` +
    `<div class="ls-menu"><button type="button" class="bt perigo" data-acao="ls-apagar-para" data-para="lixo">${ICO.lixo}O lixo</button>` +
    outras.map(o => `<button type="button" class="bt" data-acao="ls-apagar-para" data-para="${esc(o.id)}">A lista ${esc(o.nome)}</button>`).join("") + "</div>" +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button>') });
}

/* ---------- a folha do item ---------- */
/* A porta de tudo o que se faz com um item da lista (tocar no item, em qualquer formato). */
function abrirItemDaLista(id) {
  if (!acharItem(id)) return brinde("Esse item não existe mais.");
  botoesMudaram();
  abrirFolha({ lsItem: id, classe: "pequena", viva: true, desenhar: () => lsDesenharItem(id) });
}
/* O item que saiu da lista (ou de tudo) em outro aparelho: as folhas dele mostram isso, sem botoes. */
const lsSaiu = (titulo, it) => cabecalhoFolha(titulo) + (it ? vazio("Este item saiu da lista", "Ele mudou em outro aparelho.") : vazio("Este item não existe mais", "Ele saiu da lista em outro aparelho."));
function lsDesenharItem(id) {
  const it = acharItem(id);
  if (!it || !listaDoItem(it)) return lsSaiu("Item", it);
  const marca = marcaNaLista(it);
  return cabecalhoFolha("Item da lista", "itemlista") + `<p class="pergunta ls-folha-titulo">${lsTitulo(it)}</p>` + (marca ? `<p><span class="etq ceu">${esc(marca)}</span></p>` : "") +
    `<div class="escolhas">${lsAcoesDoItem(it).join("")}</div>`;
}
const LS_ABRIR_VIROU = { tarefa: ["Abrir a tarefa", "A ficha, com as datas"], plano: ["Abrir o plano", "A tela do plano de voo"],
  processo: ["Abrir o processo", "A tela do processo"], anotacao: ["Abrir a anotação", "A ficha da anotação"] };
const LS_ICONE_VIROU = { tarefa: "acoes", plano: "planos", processo: "processo", anotacao: "arquivo" };
/* O endereco que o "Abrir o site" mostra embaixo: so o nome do site. */
const lsSite = url => url.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].replace(/^www\./i, "");
/* As escolhas da folha do item, na ordem em que aparecem. O item que ja virou algo troca as duas primeiras por Abrir
   (o que ele virou) e Voltar a ser so item; a tarefa e a anotacao ja abrem na ficha, e nao repetem o Abrir. */
function lsAcoesDoItem(it) {
  const i = esc(it.id), sit = situacaoNaLista(it), url = enderecoDoItem(it), n = dentroNaLista(it.id).length;
  const op = (acao, ico, titulo, sub, perigo) => `<button type="button" class="escolha${perigo ? " perigo" : ""}" data-acao="${acao}" data-id="${i}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const ops = [];
  const alheio = PV.donoDe.has(it.id);  // item da lista de outra pessoa: so vira tarefa minha, e ele continua na lista
  if (sit === "item" && alheio) ops.push(op("ls-virar-tarefa", ICO.acoes, "Virar tarefa", "Cria uma tarefa sua; o item continua na lista"));
  else if (sit === "item") ops.push(op("ls-virar-tarefa", ICO.acoes, "Virar tarefa", "Entra em Próximas ações e continua aqui"),
    op("ls-virar-plano", ICO.planos, "Virar plano de voo", n ? "Tem vários passos; os de dentro podem ir junto" : "Tem vários passos: abre o assistente"));
  else {
    const [titulo, sub] = it.lista === "passo" ? ["Abrir o passo", "A ficha do passo do plano"] : LS_ABRIR_VIROU[sit];
    ops.push(op("ls-abrir-virou", ICO[LS_ICONE_VIROU[sit]], titulo, sub), op("ls-voltar", ICO.voltar, "Voltar a ser só item", "Sem datas e sem plano, só um item da lista"));
  }
  if (sit === "item" || sit === "plano" || sit === "processo") ops.push(op("ls-ficha", ICO.lapis, "Abrir", "Detalhes, fotos e anexos"));
  if (url) ops.push(`<a class="escolha" href="${esc(url)}" target="_blank" rel="noopener">${ICO.link}<span><b>Abrir o site</b><small>${esc(lsSite(url))}</small></span></a>`);
  ops.push(op("ls-dentro-novo", ICO.mais, "Novo item dentro", "Guarda um item logo dentro deste"),
    op("ls-colocar", ICO.descer, "Colocar dentro de…", "Escolha outro item desta lista"),
    ...(alheio ? [] : [op("ls-mudar", ICO.seta, "Mudar de lista", n ? `${plural(n, "item de dentro vai", "itens de dentro vão")} junto` : "Para outra das suas listas")]),
    op("ls-lixo", ICO.lixo, "Lixo", "Dá para desfazer no aviso", true));
  return ops;
}
/* Fecha a folha de cima (Colocar, Mudar, Novo dentro) e a do item embaixo dela. */
const lsFecharComOItem = marca => { lsFecharAs(marca); lsFecharAs("lsItem"); };
/* Os nomes numa frase, SEM esc(): a confirmacao escapa. */
const lsNomes = its => { const n = its.map(i => `“${i.titulo}”`); return n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}` : n[0] || ""; };
/* O que fica na lista quando o de cima vai para o lixo: o plano e o processo de dentro (jogarForaDaLista). */
function lsQueFica(ficam) {
  if (!ficam.length) return "";
  const planos = ficam.filter(i => situacaoNaLista(i) === "plano").length;
  const virou = planos === ficam.length ? "plano de voo" : planos ? "plano de voo ou processo" : "processo";
  return ficam.length === 1 ? `${lsNomes(ficam)} fica na lista: virou ${virou}.` : `${lsNomes(ficam)} ficam na lista: viraram ${virou}.`;
}
/* antes: o que fecha logo antes de jogar fora (a ficha, quando o Lixo vem dela; a pergunta abre por cima dela). */
function lsLixo(id, antes) {
  const it = acharItem(id);
  if (!it) return;
  const dentro = dentroNaLista(id), ficam = dentro.filter(i => ["plano", "processo"].includes(situacaoNaLista(i))), vao = dentro.length - ficam.length;
  const fazer = () => {
    if (antes) antes();
    const r = lsTentar(() => jogarForaDaLista(id));
    botoesMudaram();
    if (r) lsAvisar(r.ficaram.length ? "Foi para o lixo. O que virou plano ou processo ficou na lista." : "Foi para o lixo.", r.rastro);
    desenhar();
  };
  lsFecharAs("lsItem");
  if (!dentro.length) return fazer();
  confirmar(`Mandar para o lixo “${it.titulo}”${vao ? ` e ${plural(vao, "item de dentro", "itens de dentro")}` : ""}? ${lsQueFica(ficam)}`.trim(), "Lixo", fazer);
}
/* Voltar a ser so item: a pergunta conta antes o que muda (oQueVoltaDesfaz). */
function lsVoltar(id) {
  const it = acharItem(id), q = it ? lsTentar(() => oQueVoltaDesfaz(id)) : null;
  if (!q) return;
  lsFecharAs("lsItem");
  const texto = [`Voltar “${it.titulo}” a ser só item da lista?`, "Datas, estrela, sapo, bloco e prazo saem.",
    q.passos ? `${plural(q.passos, "passo vira item", "passos viram itens")} dentro dele.` : "",
    q.repete ? "A repetição acaba." : "", q.plano ? "O plano continua em Planos." : "", q.processo ? "O processo continua em Processos." : ""];
  confirmar(texto.filter(Boolean).join(" "), "Voltar a ser só item", () => {
    const r = lsTentar(() => voltarASoItem(id));
    botoesMudaram();
    if (r) lsAvisar("Voltou a ser só item.", r.rastro);
    desenhar();
  });
}
/* Abrir o que ele virou: a ficha da tarefa (ou da anotacao), a tela do plano ou a do processo. */
function lsAbrirVirou(id) {
  const it = acharItem(id);
  if (!it) return;
  const sit = situacaoNaLista(it), plano = listaPlanoDoItem(it);
  lsFecharAs("lsItem");
  if (sit === "plano" && plano) return abrirPlano(plano.id);
  if (sit === "processo") return abrirProcesso(it.processo);
  abrirEdicao(id);
}

/* ---------- Novo item dentro ---------- */
function lsAbrirDentro(id) {
  const it = acharItem(id), listaId = it ? listaDoItem(it) : "";
  if (!listaId) return brinde("Esse item saiu da lista.");
  const no = listaArvore(listaId).nos.get(id);
  if (no && no.nivel + 1 >= LISTA_NIVEIS_MAX) return brinde(`Cabem no máximo ${LISTA_NIVEIS_MAX} níveis de item dentro de item.`);
  botoesMudaram();
  const D = { id, titulo: "" };
  abrirFolha({ lsDentro: D, classe: "pequena", guardar() { if (temCampo("#ls-dentro-t")) D.titulo = valor("#ls-dentro-t"); },
    desenhar() {
      const x = acharItem(id);
      if (!x || !listaDoItem(x)) return lsSaiu("Novo item dentro", x);
      return cabecalhoFolha("Novo item dentro") + `<p class="sub">Dentro de “${esc(x.titulo)}”</p><form class="col" data-form="ls-dentro" autocomplete="off">` +
        campo("O quê", `<input type="text" id="ls-dentro-t" value="${esc(D.titulo)}" placeholder="Ex.: a segunda temporada" enterkeyhint="done" data-foco>`) +
        '<p class="sub">Depois de guardar, o campo fica pronto para o próximo.</p>' +
        rodape(`<button type="button" class="bt leve" data-acao="ls-dentro-pronto" data-id="${esc(id)}">Pronto</button><button class="bt forte" type="submit">Guardar</button>`) + "</form>";
    } });
}
function lsGuardarDentro() {
  const D = folhaAtual && folhaAtual.lsDentro;
  if (!D || toqueRepetido()) return;
  folhaAtual.guardar();
  if (!D.titulo.trim()) return;
  const it = acharItem(D.id), r = lsTentar(() => guardarNaLista(it ? listaDoItem(it) : "", [{ titulo: D.titulo, dentroDe: D.id }]));
  botoesMudaram();
  if (!r) return;
  D.titulo = "";
  const el = document.querySelector("#folha #ls-dentro-t");
  if (el) el.value = "";
  lsAvisar(`Guardado dentro de “${it.titulo}”.`, r.rastro);
  desenhar();
}

/* ---------- Colocar dentro de… e Mudar de lista ---------- */
function lsAbrirEscolha(marca, id, desenhar) {
  if (!acharItem(id)) return brinde("Esse item não existe mais.");
  botoesMudaram();
  abrirFolha({ [marca]: id, classe: "pequena", viva: true, desenhar: () => desenhar(id) });
}
/* Os outros itens da lista, na ordem dela e recuados como na arvore, menos ele e os de dentro dele; quando ele esta
   dentro de alguem, primeiro a opcao de ficar solto. O que nao couber (os 5 niveis) e recusado no toque, com o motivo
   (podeFicarDentro). */
function lsDesenharColocar(id) {
  const it = acharItem(id), listaId = it ? listaDoItem(it) : "";
  if (!listaId) return lsSaiu("Colocar dentro de…", it);
  const arv = listaArvore(listaId), pai = arv.pai.get(id) || null;
  const alvo = (em, titulo, sub, nivel) => `<button type="button" class="escolha ls-alvo" data-acao="ls-colocar-em" data-id="${esc(id)}" data-em="${esc(em)}"${nivel ? ` style="--nivel:${Math.min(nivel, LISTA_NIVEIS_MAX)}"` : ""}><span><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ""}</span></button>`;
  const descer = nos => nos.flatMap(n => (n.it.id === id ? [] : [alvo(n.it.id, lsTitulo(n.it), n.it.id === pai ? "Ele já está dentro deste" : "", n.nivel)].concat(descer(n.filhos))));
  const ops = (pai ? [alvo("", "Solto na lista", `Sai de dentro de “${esc((acharItem(pai) || {}).titulo || "")}”`, 0)] : []).concat(descer(arv.raizes));
  return cabecalhoFolha("Colocar dentro de…", "organograma") + `<p class="pergunta">${lsTitulo(it)}</p>` +
    (ops.length ? `<div class="escolhas">${ops.join("")}</div>` : vazio("Nenhum outro item", "Esta lista só tem ele.")) +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button>');
}
function lsColocarEm(id, em) {
  const it = acharItem(id), listaId = it ? listaDoItem(it) : "";
  if (!listaId) return brinde("Esse item saiu da lista.");
  const pai = listaArvore(listaId).pai.get(id) || null;
  if (em === pai) return brinde(em ? "Ele já está dentro deste." : "Ele já está solto na lista.");
  const erro = podeFicarDentro(id, em);
  if (erro) return brinde(erro);
  const r = lsTentar(() => moverNaLista(id, { dentroDe: em }));
  if (!r) return;
  botoesMudaram();
  lsFecharComOItem("lsColocar");
  const de = acharItem(em || pai);
  lsAvisar(em ? `Foi para dentro de “${de ? de.titulo : ""}”.` : `Saiu de dentro de “${de ? de.titulo : ""}”.`, r.rastro);
  desenhar();
}
function lsDesenharMudar(id) {
  const it = acharItem(id), de = it ? listaDoItem(it) : "";
  if (!de) return lsSaiu("Mudar de lista", it);
  const n = dentroNaLista(id).length, outras = listasCompletas().filter(l => l.id !== de);
  const op = l => `<button type="button" class="escolha" data-acao="ls-mudar-para" data-id="${esc(id)}" data-para="${esc(l.id)}">${ICO.arquivo}<span><b>${esc(l.nome)}</b><small>${plural(itensDaLista(l.id).length, "item", "itens")}</small></span></button>`;
  return cabecalhoFolha("Mudar de lista") + `<p class="pergunta">${lsTitulo(it)}</p>` + (n ? `<p class="sub">${plural(n, "item de dentro vai", "itens de dentro vão")} junto.</p>` : "") +
    (outras.length ? `<div class="escolhas">${outras.map(op).join("")}</div>` : vazio("Nenhuma outra lista", "Crie uma em Memória › Listas, no + Lista.")) +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button>');
}
function lsMudarPara(id, para) {
  const r = lsTentar(() => mudarDeLista(id, para));
  if (!r) return;
  botoesMudaram();
  lsFecharComOItem("lsMudar");
  const L = listaPorId(para), n = r.levados.length, nome = L ? L.nome : "a outra lista";
  lsAvisar(n ? `Foi para ${nome}, com ${plural(n, "item de dentro", "itens de dentro")}.` : `Foi para ${nome}.`, r.rastro);
  desenhar();
}

/* ---------- os toques ---------- */
registrarAcoes({
  "ls-abrir"(d) { if (!listaPorId(d.v)) return desenhar(); lsAbrir(d.v); lsOrdenando = ""; desenhar(); },
  "ls-nova"() { if (!toqueRepetido()) lsAbrirNome(null); },
  "ls-formato"(d) {
    const L = listaPorId(d.lista);
    if (!L || !LISTA_FORMATOS.includes(d.v) || L.ver === d.v) return;
    if (lsTentar(() => editarLista(L.id, { ver: d.v }))) cpRetratar(L.id);
    desenhar();
  },
  "ls-relembrar"(d) {
    const L = listaPorId(d.lista);
    if (!L || toqueRepetido()) return;
    const r = lsTentar(() => editarLista(L.id, { relembrar: !L.relembrar }));
    botoesMudaram();
    if (r) lsAvisar(L.relembrar ? "Relembrar desligado." : "Relembrar ligado: os itens vão aparecer no Hoje, 2 de cada vez, trocando a cada abertura do app.", r.rastro);
    desenhar();
  },
  "ls-menu"(d) {
    if (toqueRepetido() || !listaPorId(d.lista)) return;
    botoesMudaram();
    abrirFolha({ lsMenu: d.lista, classe: "pequena", viva: true, desenhar: () => lsDesenharMenu(d.lista) });
  },
  "ls-renomear"(d) { if (!toqueRepetido()) lsAbrirNome(d.lista); },
  "ls-colunas"(d) { if (!toqueRepetido()) lsAbrirColunas(d.lista); },
  "ls-apagar"(d) { if (!toqueRepetido()) lsApagar(d.lista); },
  "ls-apagar-para"(d) {
    const A = folhaAtual && folhaAtual.lsApagar;
    if (!A || toqueRepetido()) return;
    fecharFolha();
    A.fazer(d.para);
  },
  "ls-fileira"(d) {
    if (toqueRepetido()) return;
    const nova = ordemAoMover(listasVisiveis().map(l => ({ id: l.id, ordem: l.ordem })), d.lista, Number(d.dir));
    if (nova === null) return;
    const r = lsTentar(() => editarLista(d.lista, { ordem: nova }));
    botoesMudaram();
    if (r) lsAvisar("Mudou de lugar na fileira.", r.rastro);
    if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
    desenhar();
  },
  "ls-col-mais"() {
    const C = lsColunasAbertas();
    if (!C || toqueRepetido() || C.cols.length >= LISTA_COLUNAS[1]) return;
    C.cols.push({ id: "", nome: "Nova coluna" });
    botoesMudaram();
    redesenharFolha("#ls-col-" + (C.cols.length - 1));
  },
  "ls-col-tirar"(d) {
    const C = lsColunasAbertas(), k = Number(d.k);
    if (!C || toqueRepetido() || C.cols.length <= LISTA_COLUNAS[0] || !C.cols[k]) return;
    C.cols.splice(k, 1);
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "ls-col-mover"(d) {
    const C = lsColunasAbertas(), k = Number(d.k), j = k + Number(d.dir);
    if (!C || toqueRepetido() || !C.cols[k] || !C.cols[j]) return;
    [C.cols[k], C.cols[j]] = [C.cols[j], C.cols[k]];
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "ls-ticar"(d, bt) { lsTicar(d, bt); },
  "ls-coluna"(d, bt) { if (!toqueRepetido()) lsMoverDeColuna(d.id, d.col, d.lista, bt); },
  "ls-ordenar"(d) { lsOrdenando = lsOrdenando === d.lista ? "" : d.lista; botoesMudaram(); desenhar(); },
  "ls-ordem"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it || listaDoItem(it) !== d.lista) return desenhar();
    lsMoverNaOrdem(it.id, { antesDe: d.antes || null });
  },
  "ls-ramo"(d) {
    if (!d.id || toqueRepetido()) return;
    if (lsRamosFechados.has(d.id)) lsRamosFechados.delete(d.id); else lsRamosFechados.add(d.id);
    botoesMudaram();
    desenhar();
  },
  /* o summary dos ticados: quem abre e fecha e o lsTicadosAbertos (o details nao muda sozinho) */
  "ls-ticados"(d, bt, ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (lsTicadosAbertos.has(d.lista)) lsTicadosAbertos.delete(d.lista); else lsTicadosAbertos.add(d.lista);
    desenhar();
  },
  "ls-linhas-n"() { lsResponderLinhas(true); },
  "ls-linhas-1"() { lsResponderLinhas(false); },
  "ls-item"(d) { if (!toqueRepetido()) abrirItemDaLista(d.id); },
  /* a folha do item: o ticado (feito) nao vira nada; destique antes */
  "ls-virar-tarefa"(d) {
    const it = acharItem(d.id);
    if (!it || toqueRepetido()) return;
    if (it.feitoEm) return brinde("Este item está ticado. Destique antes de virar tarefa.");
    lsFecharAs("lsItem");
    abrirVirarTarefa(d.id);
  },
  "ls-virar-plano"(d) {
    const it = acharItem(d.id);
    if (!it || toqueRepetido()) return;
    if (it.feitoEm) return brinde("Este item está ticado. Destique antes de virar plano.");
    lsFecharAs("lsItem");
    virarPlano(d.id);
  },
  "ls-abrir-virou"(d) { if (!toqueRepetido()) lsAbrirVirou(d.id); },
  "ls-voltar"(d) { if (!toqueRepetido()) lsVoltar(d.id); },
  "ls-ficha"(d) { if (toqueRepetido()) return; lsFecharAs("lsItem"); abrirEdicao(d.id); },
  "ls-dentro-novo"(d) { if (!toqueRepetido()) lsAbrirDentro(d.id); },
  "ls-dentro-pronto"() { lsFecharComOItem("lsDentro"); },
  "ls-colocar"(d) { if (!toqueRepetido()) lsAbrirEscolha("lsColocar", d.id, lsDesenharColocar); },
  "ls-colocar-em"(d) { if (!toqueRepetido()) lsColocarEm(d.id, d.em || null); },
  "ls-mudar"(d) { if (!toqueRepetido()) lsAbrirEscolha("lsMudar", d.id, lsDesenharMudar); },
  "ls-mudar-para"(d) { if (!toqueRepetido()) lsMudarPara(d.id, d.para); },
  "ls-lixo"(d) { if (!toqueRepetido()) lsLixo(d.id); },
});
registrarForms({
  /* Novo item dentro: guarda e deixa o campo pronto para o proximo */
  "ls-dentro"() { lsGuardarDentro(); return "folha"; },
  "ls-guardar"(form) { lsGuardarDaLinha(form, (form && form.dataset && form.dataset.lista) || lsNaTela || lsAberta()); },
  /* o nome repetido (ou vazio) e recusado com a mensagem, e a folha fica aberta */
  "ls-nome"() {
    const f = folhaAtual && folhaAtual.lsNome;
    if (!f) return "folha";
    folhaAtual.guardar();
    const r = lsTentar(() => (f.listaId ? editarLista(f.listaId, { nome: f.nome }) : criarLista({ nome: f.nome })));
    botoesMudaram();
    if (!r) return "folha";
    if (!f.listaId) lsAbrir(r.lista.id);  // antes de fechar: fechar redesenha, ja com a lista nova aberta
    fecharFolha();
    if (f.listaId) cpRetratar(f.listaId);
    lsAvisar(f.listaId ? "Nome trocado." : `Criou a lista ${r.lista.nome}.`, r.rastro);
    return "folha";
  },
  "ls-colunas"() {
    const C = lsColunasAbertas();
    if (!C) return "folha";
    const r = lsTentar(() => editarLista(C.listaId, { colunas: C.cols.map(c => ({ id: c.id, nome: c.nome })) }));
    botoesMudaram();
    if (!r) return "folha";
    fecharFolha();
    cpRetratar(C.listaId);
    lsAvisar("Colunas salvas.", r.rastro);
    return "folha";
  },
});
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => { const el = ev && ev.target; if (el && el.id === "ls-novo" && el.dataset) lsRascunho.set(el.dataset.lista, String(el.value || "")); });
  document.addEventListener("paste", lsColou);
}
