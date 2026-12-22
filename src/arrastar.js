"use strict";
/* Arrastar com o dedo e com o mouse, sem biblioteca: eventos de ponteiro e setPointerCapture.
   Serve a matriz (mudar de quadrante muda milhas ou prazo), o "Mudar ordem" do plano e as listas (a ordem, o de
   dentro e as colunas do kanban: telas-listas.js).

   - Mouse: o arrasto comeca depois de 6 px de movimento.
   - Dedo: depois de segurar 300 ms sem mexer mais de 6 px. Mexeu antes disso: e rolagem, e a pagina rola.
     Soltou antes, ou segurou e soltou sem mexer: e um toque, e o clique segue (abre a ficha).
   - Uma copia flutuante segue o ponteiro, a zona embaixo dele acende e, perto da borda, a pagina rola.
   - Soltar chama aoSoltar(zona, id, antesDeId). Esc, pointercancel ou a janela perder o foco desistem.
   - Arrastando, a tela nao e refeita: a gravacao anterior voltando do banco tiraria o item da mao dele.
     O desenho espera ele soltar (adiarDesenho, chamado no comeco de desenhar).
   - Depois de um arrasto de verdade, o clique que o navegador manda logo ao soltar e engolido (so ele:
     um clique que vem depois, por exemplo do teclado, vale). */

const LIMIAR_PX = 6, SEGURAR_MS = 300, BORDA_PX = 56, CLIQUE_DO_SOLTAR_MS = 400;
let gesto = null;  // o gesto em andamento
/* Ate quando um clique e o do fim do arrasto. Infinity: desistiu com o botao ainda apertado, e a
   contagem comeca quando ele soltar. */
let engolirCliqueAte = 0, ouvindoAPagina = false, desenhoAdiado = false;

const ehQuadrante = z => /^q[1-4]$/.test(z);
/* Onde pode soltar: um quadrante aceita outro; a lista do plano so aceita ela mesma. */
/* "bloco:<id>" = o dia de hoje; "blocodia:<dia>:<id>" = um bloco de outro dia (Amanha, semTelaAmanha) */
const ehBloco = z => z.startsWith("bloco:") || z.startsWith("blocodia:");
/* "lista-ordem:<de cima>" = um grupo de irmaos de uma lista (soltar em outro grupo poe dentro de outro item);
   "lista-coluna:<coluna>" = uma coluna do kanban. Cada familia aceita so ela mesma. */
const ehListaOrdem = z => z.startsWith("lista-ordem:"), ehListaColuna = z => z.startsWith("lista-coluna:");
const zonaAceita = (origem, alvo) => (ehQuadrante(origem) ? ehQuadrante(alvo) : ehBloco(origem) ? ehBloco(alvo)
  : ehListaOrdem(origem) ? ehListaOrdem(alvo) : ehListaColuna(origem) ? ehListaColuna(alvo) : alvo === origem);

/* true = arrastando agora: quem ia desenhar desiste, e a tela e refeita quando ele soltar. */
function adiarDesenho() {
  if (!gesto || !gesto.ativo) return false;
  desenhoAdiado = true;
  return true;
}
/* Liga, a cada desenho, os itens arrastaveis ([data-arrasta]) que estao dentro de uma zona ([data-solta]). */
function ligarArrastar() {
  desistirDoArrasto();  // a tela foi refeita no meio de um aperto: o item apertado nao existe mais
  if (!ouvindoAPagina) {
    ouvindoAPagina = true;
    window.addEventListener("blur", desistirDoArrasto);  // trocou de janela com o botao apertado: o soltar nao chega aqui
    document.addEventListener("pointerdown", () => { engolirCliqueAte = 0; }, true);
    document.addEventListener("pointerup", () => { if (engolirCliqueAte === Infinity) engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS; }, true);
    document.addEventListener("click", ev => {
      if (performance.now() >= engolirCliqueAte) return;
      engolirCliqueAte = 0;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || !gesto) return;
      const arrastava = gesto.ativo;
      desistirDoArrasto();
      if (arrastava) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }
  for (const el of document.querySelectorAll("#palco [data-solta] [data-arrasta], #folha [data-solta] [data-arrasta]")) {
    el.addEventListener("pointerdown", apertouArrastavel);
    el.addEventListener("touchmove", segurarRolagem, { passive: false });
    el.addEventListener("contextmenu", impedirMenu);
    el.addEventListener("dragstart", impedirArrastoNativo);
  }
}
/* Arrastando, o dedo nao rola a pagina (o ouvinte precisa existir antes do toque para poder impedir). */
function segurarRolagem(ev) { if (gesto && gesto.ativo) ev.preventDefault(); }
/* Segurar o dedo nao abre o menu do navegador, nem comeca o arrastar nativo (de uma foto, por exemplo). */
function impedirMenu(ev) { if (gesto) ev.preventDefault(); }
function impedirArrastoNativo(ev) { ev.preventDefault(); }

function apertouArrastavel(ev) {
  if (gesto || !ev.isPrimary || (ev.pointerType === "mouse" && ev.button !== 0)) return;
  const el = ev.currentTarget, zona = el.closest("[data-solta]");
  if (!zona) return;
  gesto = { el, origem: zona.dataset.solta, id: el.dataset.arrasta, pid: ev.pointerId, dedo: ev.pointerType !== "mouse",
    x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, ativo: false, mexeu: false, relogio: 0, rolagem: 0, copia: null, alvo: null, marca: null };
  if (gesto.dedo) gesto.relogio = setTimeout(comecarArrasto, SEGURAR_MS);
  document.addEventListener("pointermove", moveuArrastando, true);
  document.addEventListener("pointerup", soltouArrasto, true);
  document.addEventListener("pointercancel", cancelouArrasto, true);
}
function moveuArrastando(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  gesto.x = ev.clientX; gesto.y = ev.clientY;
  const longe = Math.hypot(gesto.x - gesto.x0, gesto.y - gesto.y0) > LIMIAR_PX;
  if (!gesto.ativo) {
    if (!longe) return;
    if (gesto.dedo) return desistirDoArrasto();  // mexeu antes de segurar: e rolagem, nao arrasto
    comecarArrasto();
  }
  if (longe) gesto.mexeu = true;
  moverArrasto();
}
function comecarArrasto() {
  if (!gesto || gesto.ativo) return;
  clearTimeout(gesto.relogio);
  gesto.ativo = true;
  try { gesto.el.setPointerCapture(gesto.pid); } catch (e) { /* o ponteiro ja saiu */ }
  const r = gesto.el.getBoundingClientRect(), c = gesto.el.cloneNode(true);
  c.classList.add("copia-arrastada");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px" });
  document.body.appendChild(c);
  gesto.copia = c;
  gesto.el.classList.add("arrastado");
  document.body.classList.add("arrastando");
  moverArrasto();
}
function moverArrasto() {
  if (!gesto || !gesto.ativo) return;
  gesto.copia.style.transform = `translate(${gesto.x - gesto.x0}px, ${gesto.y - gesto.y0}px)`;
  const alvo = zonaEmbaixo(gesto.x, gesto.y);
  if (alvo !== gesto.alvo) {
    if (gesto.alvo) gesto.alvo.classList.remove("solta-aqui");
    if (alvo) alvo.classList.add("solta-aqui");
    gesto.alvo = alvo;
  }
  /* na lista do plano, uma linha mostra onde ele vai cair; na matriz a ordem e a dos pontos */
  let marca = null;
  if (alvo && !ehQuadrante(gesto.origem) && !ehBloco(gesto.origem) && !ehListaColuna(gesto.origem)) {
    const antes = itemAntesDe(alvo, gesto.y, gesto.el), outros = [...alvo.querySelectorAll("[data-arrasta]")].filter(o => o !== gesto.el);
    marca = antes ? { el: antes, cls: "antes-daqui" } : outros.length ? { el: outros[outros.length - 1], cls: "depois-daqui" } : null;
  }
  if (gesto.marca) gesto.marca.el.classList.remove(gesto.marca.cls);
  if (marca) marca.el.classList.add(marca.cls);
  gesto.marca = marca;
  rolarNaBorda();
}
function zonaEmbaixo(x, y) {
  const el = document.elementFromPoint(x, y), zona = el && el.closest("[data-solta]");
  return zona && zonaAceita(gesto.origem, zona.dataset.solta) ? zona : null;
}
/* O primeiro item da zona (fora o arrastado) cujo meio fica abaixo do ponteiro; null = no fim. */
function itemAntesDe(zona, y, arrastado) {
  for (const o of zona.querySelectorAll("[data-arrasta]")) {
    if (o === arrastado) continue;
    const r = o.getBoundingClientRect();
    if (y < r.top + r.height / 2) return o;
  }
  return null;
}
/* Perto da borda de cima ou de baixo, a pagina rola um pouco a cada quadro enquanto o ponteiro estiver la. */
/* O pai mais proximo que rola (a folha, por exemplo); null = a janela. */
function rolavelDe(el) {
  for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
function rolarNaBorda() {
  if (gesto.rolagem) return;
  const painel = rolavelDe(gesto.el), area = painel ? painel.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const sentido = gesto.y < area.top + BORDA_PX ? -1 : gesto.y > area.bottom - BORDA_PX ? 1 : 0;
  if (!sentido) return;
  gesto.rolagem = requestAnimationFrame(() => {
    if (!gesto || !gesto.ativo) return;
    gesto.rolagem = 0;
    if (painel) painel.scrollTop += sentido * 8; else window.scrollBy(0, sentido * 8);
    moverArrasto();
  });
}
function soltouArrasto(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  if (!gesto.ativo || !gesto.mexeu) return limparArrasto();  // um toque, mesmo demorado: o clique segue e abre a ficha
  const alvo = zonaEmbaixo(ev.clientX, ev.clientY), antes = alvo && itemAntesDe(alvo, ev.clientY, gesto.el), id = gesto.id;
  engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS;
  limparArrasto();
  if (alvo) aoSoltar(alvo.dataset.solta, id, antes ? antes.dataset.arrasta : null);
}
/* O navegador tomou o ponteiro (rolagem, por exemplo): nada muda, e nenhum clique vem depois. */
function cancelouArrasto(ev) { if (gesto && ev.pointerId === gesto.pid) limparArrasto(); }
/* Esc ou a tela refeita: nada muda. Se ja arrastava, o clique de quando ele soltar nao conta. */
function desistirDoArrasto() {
  if (!gesto) return;
  if (gesto.ativo) engolirCliqueAte = Infinity;
  limparArrasto();
}
function limparArrasto() {
  const g = gesto;
  if (!g) return;
  gesto = null;
  clearTimeout(g.relogio);
  if (g.rolagem) cancelAnimationFrame(g.rolagem);
  document.removeEventListener("pointermove", moveuArrastando, true);
  document.removeEventListener("pointerup", soltouArrasto, true);
  document.removeEventListener("pointercancel", cancelouArrasto, true);
  if (g.copia) g.copia.remove();
  g.el.classList.remove("arrastado");
  if (g.alvo) g.alvo.classList.remove("solta-aqui");
  if (g.marca) g.marca.el.classList.remove(g.marca.cls);
  document.body.classList.remove("arrastando");
  try { if (g.el.hasPointerCapture(g.pid)) g.el.releasePointerCapture(g.pid); } catch (e) { /* ja solto */ }
  if (desenhoAdiado) { desenhoAdiado = false; desenhar(); }
}
function aoSoltar(zona, id, antesDeId) {
  if (ehQuadrante(zona)) soltarNaMatriz(id, zona);
  else if (zona.startsWith("ordem:")) soltarNaOrdem(zona, id, antesDeId);
  else if (zona.startsWith("passos:")) soltarPasso(zona, id, antesDeId);
  else if (zona.startsWith("blocodia:")) { const [, dia, bloco] = zona.split(":"); semSoltarNoBloco(id, dia, bloco || ""); }
  else if (ehBloco(zona)) soltarNoBloco(id, zona.slice(6));
  else if (ehListaOrdem(zona) || ehListaColuna(zona)) lsSoltar(zona, id, antesDeId);
}

/* ---------- a matriz ---------- */
/* Grava so o que mudou, numa copia nova da tarefa como ela esta agora. */
function gravarNaMatriz(id, campos) {
  const it = PV.itens.get(id);
  if (!it) return false;
  const x = copia(it);
  Object.assign(x, campos);
  Banco.item(x);
  return true;
}
/* Soltou num quadrante: so o eixo que mudou e gravado (mudancaAoSoltar, em fila.js). Nunca o lembrete. */
function soltarNaMatriz(id, quadrante) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "proximas" || it.feitoEm) return desenhar();
  const { recusa, perguntarPrazo, ...campos } = mudancaAoSoltar(it, quadrante, agora());
  if (recusa) return mostrarRecusa(id, recusa);
  if (perguntarPrazo) return abrirNovoPrazo(id, perguntarPrazo, campos);
  if (!Object.keys(campos).length) return;  // o mesmo quadrante
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* ---------- os blocos do Hoje ---------- */
/* Soltou num bloco ("" = Qualquer hora). Com horario marcado o horario manda: recusa e nao grava. Sem horario grava
   so {bloco, hoje} numa copia nova da tarefa como ela esta agora, e so se algo mudou. */
function soltarNoBloco(id, blocoId) {
  const it = PV.itens.get(id);
  if (!it || it.feitoEm) return desenhar();
  if (it.quando) { brinde("Tem horário marcado. Mude o horário na ficha"); return; }
  const campos = mudarDeBloco(it, blocoId ? { id: blocoId } : "qualquer", agora());
  if (!Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(it[k] == null ? null : it[k]))) return;
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* A recusa aparece no brinde, que se ve mesmo com o topo da matriz fora da tela (no celular, a matriz
   e mais alta que a tela). E fica numa linha em cima da matriz, com o botao Abrir ficha (o brinde so tem
   Desfazer), ate o proximo desenho; a pagina rola ate a linha. O leitor de tela ouve so o brinde. */
function mostrarRecusa(id, texto) {
  brinde(texto);
  const matriz = document.querySelector("#palco .matriz");
  if (!matriz) return;
  const velha = document.getElementById("recusa-matriz");
  if (velha) velha.remove();
  const linha = document.createElement("div");
  linha.id = "recusa-matriz";
  linha.className = "aviso";
  linha.innerHTML = `<span>${esc(texto)}</span><button class="bt" data-acao="editar" data-id="${esc(id)}">Abrir ficha</button>`;
  matriz.parentNode.insertBefore(linha, matriz);
  linha.scrollIntoView({ block: "nearest" });
  botoesMudaram();
}
/* Saiu de urgente: pergunta o prazo novo, com +7 dias ja preenchido. Cancelar nao grava nada; Salvar e
   Sem prazo gravam a resposta junto com as milhas, quando o quadrante novo tambem as mudou. */
function abrirNovoPrazo(id, sugerido, campos) {
  botoesMudaram();
  abrirFolha({
    NP: { id, campos },
    desenhar() {
      const it = PV.itens.get(id);
      return cabecalho("Novo prazo?", "prazo") + `<form data-form="novo-prazo" autocomplete="off" class="col">
        ${it ? `<p style="overflow-wrap:anywhere"><b>${esc(it.titulo)}</b></p>` : ""}
        <p class="sub">Urgente é prazo em até 2 dias. Escolha um prazo mais longe ou fique sem prazo.</p>
        <label class="campo"><span class="rotulo">Prazo</span><input type="date" id="np-prazo" value="${esc(sugerido)}"></label>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt" data-acao="np-sem-prazo">Sem prazo</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
function responderNovoPrazo(prazo) {
  const NP = folhaAtual && folhaAtual.NP;
  if (!NP || toqueRepetido()) return;
  const gravou = gravarNaMatriz(NP.id, Object.assign({}, NP.campos, { prazo, urgente: false }));
  botoesMudaram();
  fecharFolha();
  if (!gravou) brinde("Esta tarefa não existe mais.");
}

const ACOES_ARRASTAR = {
  "np-sem-prazo"() { responderNovoPrazo(null); },
};
const FORMS_ARRASTAR = {
  "novo-prazo"() { responderNovoPrazo(valor("#np-prazo") || null); return "folha"; },
};
