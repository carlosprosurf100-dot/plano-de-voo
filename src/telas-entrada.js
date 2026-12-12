"use strict";
/* telas-entrada.js: a aba Entrada. O campo grande "Tirar da cabeca" e uma captura do tipo entrada (o C de
   captura.js): Enter guarda, Shift+Enter quebra a linha (a dica so aparece no PC: o celular nao tem Shift), varias
   linhas perguntam "N itens ou 1?". Microfone (quando o navegador tem reconhecimento de voz) e anexo ao lado.
   Embaixo, o que espera decisao, com a origem e a idade, e o
   botao Fazer a triagem. No PC (ponteiro fino) o campo recebe o foco ao chegar na aba e aparece a dica do Ditado;
   no celular o foco nao e roubado (o teclado subiria sozinho). */

const entNoPC = () => { try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: fine)").matches; } catch (e) { return false; } };

/* O Ditado do PC (Ctrl direito + Shift direito) manda a frase direto para a caixa de entrada; so faz sentido no PC. */
function blocoDicaDeVoz() {
  if (!entNoPC()) return "";
  return `<p class="sub dica-voz">Por voz, de qualquer programa do PC: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>`;
}

function telaEntrada() {
  const lista = abertos("entrada"), noPC = entNoPC();
  if (noPC) setTimeout(entFocar, 0);  // depois de a tela ir para a pagina; so poe o foco, nao espera nada
  const captura = `<form class="cartao ent-captura" data-form="ent-capturar" autocomplete="off">
    <div class="rotulo-linha"><label class="rotulo" for="entrada-texto">Tirar da cabeça</label>${ajuda("entrada")}</div>
    <textarea id="entrada-texto" name="t" rows="3" placeholder="O que está na sua cabeça?${noPC ? " Enter guarda; Shift+Enter quebra a linha." : ""}" enterkeyhint="done"${noPC ? " autofocus" : ""}>${esc(C.tipo === "entrada" ? C.texto : "")}</textarea>
    ${blocoAnexosDaCaptura()}
    <div class="ent-linha">${botoesDaCaptura("entrada-texto")}<button class="bt forte" type="submit">Guardar</button></div>
    ${blocoDicaDeVoz()}</form>`;
  const corpo = lista.length
    ? `<button type="button" class="bt forte ent-triar" data-acao="triar">${ICO.seta}Fazer a triagem</button>` +
      `<div class="fichas">${lista.map(i => fichaItem(i, { modo: "triar", etqExtra: etqDeOrigem(i) })).join("")}</div>`
    : vazio("Caixa vazia, mente limpa", "Nada esperando decisão. Tire da cabeça o que aparecer, aqui em cima ou pelo +.");
  return captura + secao(lista.length ? plural(lista.length, "item esperando decisão", "itens esperando decisão") : "Esperando decisão", "triagem", corpo);
}
/* Ao chegar na aba pelo PC: o foco vai para o campo, a menos que ele esteja usando outra coisa da tela. */
function entFocar() {
  if (T.rota !== "entrada" || folhaAtual) return;
  const el = document.getElementById("entrada-texto"), ativo = document.activeElement;
  if (!el || typeof el.focus !== "function" || ativo === el) return;
  if (ativo && ativo !== document.body && !(ativo.closest && ativo.closest("#abas"))) return;
  el.focus({ preventScroll: true });
}
/* O toque duplo no Guardar (e o Enter repetido): o segundo, logo depois de guardar, nao vale (capDepoisDeGravar arma a trava). */
function entGuardar() {
  if (folhaAtual || toqueRepetido()) return;
  const el = document.querySelector("#entrada-texto");
  C.tipo = "entrada";
  if (el) C.texto = el.value;
  capturar();
}

registrarTela("entrada", telaEntrada);
registrarAba("entrada", "Entrada", ICO.entrada, 2);
registrarForms({ "ent-capturar"() { entGuardar(); return "folha"; } });

/* Enter no campo grande guarda (Shift+Enter quebra a linha); o que ele digita fica no C, para a tela poder ser
   refeita (dados chegando) sem perder o rascunho. */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("keydown", ev => {
    const el = ev.target;
    if (!el || el.id !== "entrada-texto" || ev.key !== "Enter" || ev.shiftKey || ev.altKey || ev.isComposing) return;
    ev.preventDefault();
    entGuardar();
  });
  document.addEventListener("input", ev => {
    const el = ev.target;
    if (el && el.id === "entrada-texto") { C.tipo = "entrada"; C.texto = el.value; }
  });
}
