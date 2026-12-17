"use strict";
/* telas-gatilhos.js: Ajustes > Gatilhos do Ditado. O modelo (ler, validar, link de teste, gravar) mora em gatilhos.js;
   aqui so se desenha e se responde aos toques.
   - O bloco dos Ajustes (gatCorpoDoBloco): a contagem e o botao que abre a lista.
   - A lista (abrirGatilhos), uma folha viva: uma linha por gatilho (frase, atalho, link curto) e "Criar um gatilho".
   - O editor (abrirEditorDeGatilho): frase, atalho e link. Salvar valida a lista INTEIRA com a linha aplicada e mostra,
     ao lado de cada campo, so os erros da linha que se edita. Testar e um link (<a target="_blank">), como os de dados.js:
     o href acompanha o campo do link a cada tecla, sem redesenhar a folha. */

registrarAjuda({
  gatilhos: ["Gatilhos do Ditado", "Um gatilho é uma frase que abre uma página com a sua pesquisa dentro. Diga, por exemplo, “James, pesquisar produto GV2374”: o Ditado abre o link do gatilho com GV2374 no lugar de {busca}. No PC também dá para digitar: Shift esquerdo duas vezes, depois o atalho e a busca (pp GV2374). O que você muda aqui chega ao PC em até 1 minuto."],
});

const GAT_AVISO_PC = "O Ditado pega em até 1 minuto.";
const gatEhHttp = link => /^https?:\/\/\S/i.test(String(link || "").trim());

/* o endereco sem o https:// e cortado, so para caber na linha da lista */
function gatLinkCurto(link) {
  const s = String(link || "").replace(/^https?:\/\//i, "");
  return s.length > 42 ? s.slice(0, 41) + "…" : s;
}

function gatCorpoDoBloco() {
  const n = gatLista().length;
  return `<p class="sub">${n ? esc(plural(n, "gatilho", "gatilhos")) : "Nenhum ainda"}</p>` +
    `<div class="aj-botoes"><button type="button" class="bt" data-acao="gat-lista">Gatilhos do Ditado</button></div>`;
}

/* ---------- a lista ---------- */
function abrirGatilhos() {
  botoesMudaram();
  abrirFolha({
    gatilhos: true, viva: true,
    desenhar() {
      const lista = gatLista();
      const linha = (t, k) => `<button type="button" class="escolha" data-acao="gat-editar" data-id="${k}"><span><b>${esc(t.frase)}</b>` +
        `<small>${t.atalho ? `<span class="etq mono">${esc(t.atalho)}</span> ` : ""}${esc(gatLinkCurto(t.link))}</small></span></button>`;
      return cabecalhoFolha("Gatilhos do Ditado", "gatilhos") +
        (lista.length ? `<div class="escolhas">${lista.map(linha).join("")}</div>` : '<p class="sub">Nenhum gatilho ainda.</p>') +
        rodape('<button type="button" class="bt forte" data-acao="gat-novo">Criar um gatilho</button>');
    },
  });
}

/* ---------- o editor ---------- */
/* { indice (null: um gatilho novo), g: a linha como esta na tela, erros: [{linha, campo, texto}] da linha, fora: texto do
   conflito que esta em OUTRA linha da lista }. */
function abrirEditorDeGatilho(indice) {
  const lista = gatLista();
  const g = indice === null ? { frase: "", atalho: "", link: "" } : Object.assign({}, lista[indice]);
  botoesMudaram();
  abrirFolha({
    Gat: { indice, g, erros: [], fora: "", original: indice === null ? null : lista[indice].frase },
    guardar() { gatGuardarDigitado(); },
    desenhar() { return gatDesenharEditor(this.Gat); },
  });
}
const gatEditor = () => (folhaAtual && folhaAtual.Gat) || null;

/* o que esta escrito nos campos vai para o estado da folha (ela guarda ao ser coberta pela de confirmar e ao fechar) */
function gatGuardarDigitado(Gat = gatEditor()) {
  if (!Gat) return;
  for (const c of ["frase", "atalho", "link"]) {
    const el = document.querySelector("#folha #gat-" + c);
    if (el) Gat.g[c] = el.value;
  }
}

function gatDesenharEditor(Gat) {
  const g = Gat.g, erroDe = c => Gat.erros.find(e => e.campo === c);
  const comErro = (c, atributos) => (erroDe(c) ? `${atributos} aria-invalid="true" aria-describedby="gat-erro-${c}"` : atributos);
  const msg = c => (erroDe(c) ? `<p class="gat-erro" id="gat-erro-${c}" role="alert">${esc(erroDe(c).texto)}</p>` : "");
  const testavel = gatEhHttp(g.link);
  const testar = testavel
    ? `<a id="gat-testar" class="bt" href="${esc(gatLinkDeTeste({ link: String(g.link).trim() }))}" target="_blank" rel="noopener">Testar</a>`
    : '<a id="gat-testar" class="bt" target="_blank" rel="noopener" aria-disabled="true">Testar</a>';
  const lado = Gat.indice === null ? "" : `<button type="button" class="bt perigo" data-acao="gat-apagar">${ICO.lixo}Apagar</button>`;
  return cabecalhoFolha(Gat.indice === null ? "Novo gatilho" : "Gatilho", "gatilhos") +
    campo("Frase", `<input type="text" id="gat-frase" value="${esc(g.frase)}" placeholder="Ex.: pesquisar produto" autocomplete="off"${comErro("frase", "")}>` + msg("frase")) +
    campo("Atalho (opcional)", `<input type="text" id="gat-atalho" value="${esc(g.atalho)}" maxlength="12" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Ex.: pp"${comErro("atalho", "")}>` +
      '<p class="sub">Para digitar no PC: Shift esquerdo duas vezes, o atalho e a busca.</p>' + msg("atalho")) +
    campo("Link", `<input type="url" id="gat-link" inputmode="url" value="${esc(g.link)}" placeholder="https://exemplo.com/busca?q={busca}" autocomplete="off" spellcheck="false"${comErro("link", "")}>` +
      '<p class="sub">Ponha {busca} onde entra a pesquisa. Sem {busca}, a página abre como está.</p>' + msg("link")) +
    (Gat.fora ? `<div class="aviso" role="alert"><span>${esc(Gat.fora)}</span></div>` : "") +
    `<div class="aj-botoes">${testar}</div>` +
    `<div class="rodape entre"><span>${lado}</span><button type="button" class="bt forte" data-acao="gat-salvar">Salvar</button></div>`;
}

/* onde a linha deste editor esta na lista de agora: no mesmo indice se ainda tem a frase de quando abriu; senao, onde
   essa frase foi parar (outro aparelho mexeu na lista); -1 se sumiu. Gatilho novo: -1. */
function gatAcharLinha(lista, Gat) {
  if (Gat.indice === null) return -1;
  const o = Gat.original;
  if (lista[Gat.indice] && lista[Gat.indice].frase === o) return Gat.indice;
  return lista.findIndex(t => t.frase === o);
}

/* a lista com a linha editada no lugar (ou no fim, se e nova ou se a linha sumiu em outro aparelho) */
function gatListaComALinha(Gat) {
  const lista = gatLista(), linha = { frase: Gat.g.frase, atalho: Gat.g.atalho, link: Gat.g.link };
  const achada = gatAcharLinha(lista, Gat), k = achada >= 0 ? achada : lista.length;
  lista[k] = linha;
  return { lista, k };
}

/* Os erros que valem para esta gravacao: os da linha editada e os que ela CAUSA em outra linha (o gatValidar culpa a
   linha de baixo de um par repetido, entao editar a de cima faz o erro cair na outra). Erro que ja existia sem a linha
   editada (uma linha velha invalida) nao trava ninguem. Os causados viram mensagem no mesmo campo da linha editada;
   o que nao der para ligar a um campo vai para "fora" (a faixa). */
function gatErrosDaGravacao(lista, k) {
  const todos = gatValidar(lista);
  const sem = lista.slice(); sem[k] = { frase: "", atalho: "", link: "" };
  const antes = gatValidar(sem).filter(e => e.linha !== k).map(e => e.linha + "|" + e.campo + "|" + e.texto);
  const proprios = todos.filter(e => e.linha === k), erros = proprios.slice(), nomeados = new Set(proprios.map(e => e.campo));
  let fora = "";
  const meu = String(lista[k].atalho || "").trim().toLowerCase();
  for (const e of todos) {
    if (e.linha === k || antes.includes(e.linha + "|" + e.campo + "|" + e.texto)) continue;
    const campo = e.campo === "frase" ? "frase" : e.campo === "atalho" && meu && meu === lista[e.linha].atalho ? "atalho" : "";
    if (campo && !nomeados.has(campo)) { nomeados.add(campo); erros.push({ linha: k, campo, texto: campo === "frase" ? "Já existe outro gatilho com essa frase" : "Já existe outro gatilho com esse atalho" }); }
    else if (!campo && !fora) fora = `Isso conflita com o gatilho “${String(lista[e.linha].frase).trim()}”: ${e.texto}.`;
  }
  return { erros, fora };
}

/* "Testar" acompanha o link digitado: href com a busca "teste"; sem http(s), sem href e desligado */
function gatAtualizarTeste(texto) {
  const a = document.getElementById("gat-testar");
  if (!a) return;
  const link = String(texto || "").trim();
  if (gatEhHttp(link)) { a.setAttribute("href", gatLinkDeTeste({ link })); a.removeAttribute("aria-disabled"); }
  else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); }
}

const ACOES_GATILHOS = {
  "gat-lista"() { if (!toqueRepetido()) abrirGatilhos(); },
  "gat-novo"() { if (!toqueRepetido()) abrirEditorDeGatilho(null); },
  "gat-editar"(d) {
    const k = Number(d && d.id);
    if (toqueRepetido() || !Number.isInteger(k) || k < 0 || k >= gatLista().length) return;
    abrirEditorDeGatilho(k);
  },
  "gat-salvar"() {
    const Gat = gatEditor(); if (!Gat || toqueRepetido()) return;
    gatGuardarDigitado(Gat);
    const { lista, k } = gatListaComALinha(Gat), r = gatErrosDaGravacao(lista, k);
    Gat.erros = r.erros; Gat.fora = r.fora;
    if (Gat.erros.length || Gat.fora) return redesenharFolha("#" + (Gat.erros[0] ? "gat-" + Gat.erros[0].campo : "nenhum"));
    gatGravar(lista);
    botoesMudaram();
    fecharFolha();
    brinde("Gatilho salvo. " + GAT_AVISO_PC);
  },
  "gat-apagar"() {
    const Gat = gatEditor(); if (!Gat || Gat.indice === null || toqueRepetido()) return;
    confirmar("Apagar este gatilho?", "Apagar", () => {
      if (gatEditor() !== Gat) return;
      const lista = gatLista(), k = gatAcharLinha(lista, Gat);
      if (k < 0) { botoesMudaram(); fecharFolha(); return brinde("Esse gatilho já tinha sido apagado."); }
      lista.splice(k, 1);
      gatGravar(lista);
      botoesMudaram();
      fecharFolha();
      brinde("Gatilho apagado. " + GAT_AVISO_PC);
    });
  },
};

registrarAcoes(ACOES_GATILHOS);
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => {
    const el = ev.target;
    if (el && el.id === "gat-link" && el.closest && el.closest("#folha")) gatAtualizarTeste(el.value);
  });
}
