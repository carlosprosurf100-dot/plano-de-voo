// gestos.js: deslizar e segurar nas fichas ([data-deslizar]). Um ouvinte so, na raiz, por delegacao.
const GES_LIMIAR = 44, GES_TRAVA = 10, GES_SEGURAR = 350;

/* A decisao pura: o que o dedo fez ate agora (dx, dy em px; dt em ms desde que encostou).
   Os primeiros `trava` px escolhem o eixo: mais vertical que horizontal e rolar. */
function decidirGesto(dx, dy, dt, { limiar = GES_LIMIAR, trava = GES_TRAVA } = {}) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ay > ax && ay >= trava) return "rolar";
  if (ax >= limiar && ax > ay) return dx > 0 ? "direita" : "esquerda";
  if (ax < trava && ay < trava && dt >= GES_SEGURAR) return "segurar";
  return null;
}

/* Direita conclui: a acao `concluir` e dona do brinde, do desfazer e da celebracao. Ela vai com para: "feita", entao uma
   tarefa ja feita nunca e reaberta pelo gesto (o brinde diz que ja estava concluida). Esquerda abre o menu rapido. */
function executarGesto(gesto, id) {
  if (gesto === "direita") {
    if (typeof ACOES.concluir === "function") ACOES.concluir({ id, origem: "gesto", para: "feita" });
  } else if (gesto === "esquerda" || gesto === "segurar") {
    if (typeof ACOES["menu-rapido"] === "function") ACOES["menu-rapido"]({ id });
  }
}

/* O arrastar.js pegou a ficha (o arrasto comecou: ele marca body.arrastando). Na mesma ficha, arrastar ganha: com o mouse
   ele comeca aos 6 px, antes de o deslizar travar o eixo (10 px); no toque, so depois de segurar. */
const gesArrastando = () => { const b = typeof document !== "undefined" && document.body; return !!(b && b.classList && b.classList.contains("arrastando")); };

function gesLimpar(g) {
  if (g.ficha) { g.ficha.style.transform = ""; g.ficha.classList.remove("deslizando"); delete g.ficha.dataset.lado; }
  if (g.fundo) g.fundo.remove();
  clearTimeout(g.relogio);
}

function ligarGestos(raiz) {
  if (!raiz || !raiz.dataset || raiz.dataset.gestos === "1") return;
  raiz.dataset.gestos = "1";
  let g = null, engoliu = 0;
  const soltar = () => { if (g) gesLimpar(g); g = null; };

  raiz.addEventListener("pointerdown", ev => {
    soltar();
    const ficha = ev.target.closest && ev.target.closest("[data-deslizar]");
    if (!ficha || ev.isPrimary === false || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    g = { ficha, id: ficha.dataset.id, x0: ev.clientX, y0: ev.clientY, t0: Date.now(), eixo: null, pointerId: ev.pointerId, toque: ev.pointerType !== "mouse", fundo: null, relogio: 0 };
    /* segurar no PC abre o menu; no celular quem cuida e o arrastar.js. A ficha que se arrasta (dentro de uma zona) nao:
       com o mouse parado um instante antes de arrastar, o menu abria por cima do arrasto. */
    const arrastavel = typeof ficha.matches === "function" && ficha.matches("[data-solta] [data-arrasta]");
    if (!g.toque && !arrastavel) g.relogio = setTimeout(() => { if (g && !g.eixo) { g.eixo = "segurar"; executarGesto("segurar", g.id); engoliu = Date.now(); } }, GES_SEGURAR);
  });

  raiz.addEventListener("pointermove", ev => {
    if (!g || ev.pointerId !== g.pointerId || g.eixo === "segurar" || g.eixo === "rolar") return;
    if (gesArrastando()) { soltar(); return; }  // o arrasto ganhou: a ficha volta ao lugar e soltar nao conclui
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
    if (!g.eixo) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < GES_TRAVA) return;
      g.eixo = Math.abs(dy) > Math.abs(dx) ? "rolar" : "lado";
      clearTimeout(g.relogio);
      if (g.eixo === "rolar") return;
      g.ficha.classList.add("deslizando");
      const f = g.ficha, p = f.parentNode;
      if (p && p.insertBefore && f.offsetWidth) {
        g.fundo = document.createElement("div");
        g.fundo.className = "fundo-deslizar";
        g.fundo.style.cssText = `top:${f.offsetTop}px;left:${f.offsetLeft}px;width:${f.offsetWidth}px;height:${f.offsetHeight}px`;
        p.insertBefore(g.fundo, f);
      }
      try { f.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
    }
    g.ficha.style.transform = `translateX(${dx}px)`;
    const lado = dx > 0 ? "direita" : "esquerda";
    g.ficha.dataset.lado = lado;
    if (g.fundo) { g.fundo.dataset.lado = lado; g.fundo.textContent = dx > 0 ? "Concluir" : "Mais"; }
  });

  const fim = ev => {
    if (!g || ev.pointerId !== g.pointerId) return;
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0, gesto = g.eixo === "lado" && ev.type === "pointerup" ? decidirGesto(dx, dy, Date.now() - g.t0) : null, id = g.id, lado = g.eixo === "lado";
    soltar();
    if (lado) engoliu = Date.now();  // o clique que sobra do deslizar nao abre a ficha
    if (gesto === "direita" || gesto === "esquerda") executarGesto(gesto, id);
  };
  raiz.addEventListener("pointerup", fim);
  raiz.addEventListener("pointercancel", fim);
  raiz.addEventListener("click", ev => { if (Date.now() - engoliu < 400) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}
