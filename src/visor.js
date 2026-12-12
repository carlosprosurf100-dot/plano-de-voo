"use strict";
/* Visor de foto: tocar numa foto da ficha ou do plano abre a foto inteira, por cima de tudo.
   Aproxima com dois dedos, dois toques, a roda do mouse ou um clique. Fecha pelo X, pelo fundo,
   pelo Esc e pelo voltar do Android: o visor entra no historico, e o voltar o tira (popstate). */

const ZOOM_MAX = 5, ZOOM_DO_TOQUE = 2.5, ARRASTO_PARA_PASSAR = 60, DOIS_TOQUES_MS = 300;
const V = { ids: [], k: 0, escala: 1, x: 0, y: 0, dedos: new Map(), pinca: null, arrasto: null, moveu: false, ultimoToque: 0 };

const limitarZoom = e => Math.min(ZOOM_MAX, Math.max(1, e));
/* A foto aproximada anda no maximo o que sobra dela para cada lado. */
function limitarDeslocamento(x, y, escala, largura, altura) {
  const mx = (escala - 1) * largura / 2, my = (escala - 1) * altura / 2;
  return { x: Math.max(-mx, Math.min(mx, x)) || 0, y: Math.max(-my, Math.min(my, y)) || 0 };
}
function htmlDoVisor(ids, k) {
  const n = ids.length;
  const seta = (dir, rotulo, ico, ponta) => `<button type="button" class="visor-seta ${dir < 0 ? "ant" : "prox"}" data-acao="visor-passar" data-dir="${dir}" aria-label="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="visor-palco" data-acao="visor-fundo">${imgFoto(ids[k], "visor-img", n > 1 ? `foto ${k + 1} de ${n}` : "foto anexada")}</div>
    <button type="button" class="visor-x" data-acao="visor-fechar" aria-label="Fechar a foto">×</button>
    ${n > 1 ? seta(-1, "Foto anterior", "‹", k === 0) + seta(1, "Próxima foto", "›", k === n - 1) + `<span class="visor-conta">${k + 1} de ${n}</span>` : ""}`;
}
const fotosDoBloco = bt => [...((bt && bt.closest(".fotos")) || document).querySelectorAll("img[data-foto]")].map(i => i.dataset.foto);

function abrirVisor(ids, k) {
  if (!ids.length) return;
  let el = document.getElementById("visor");
  if (!el) {
    el = document.createElement("div");
    el.id = "visor";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Foto");
    document.body.appendChild(el);
    ligarGestosDoVisor(el);
    try { history.pushState({ visor: 1 }, "", location.href); } catch (e) { /* sem historico: fecha so pelo X */ }
  }
  V.ids = ids.slice();
  V.k = Math.max(0, Math.min(ids.length - 1, k || 0));
  desenharVisor(el);
}
function desenharVisor(el) {
  V.escala = 1; V.x = 0; V.y = 0; V.dedos.clear(); V.pinca = null; V.arrasto = null;
  el.classList.remove("perto");
  el.innerHTML = htmlDoVisor(V.ids, V.k);
  preencherFotos(el);
  const x = el.querySelector(".visor-x"); if (x) x.focus({ preventScroll: true });
}
/* peloVoltar: o historico ja saiu (voltar do Android ou do navegador). Senao, o visor tira a propria entrada pelo
   nucleo, que conta a volta: o eco dela nao fecha a folha que abrir logo depois. */
function fecharVisor(peloVoltar) {
  const el = document.getElementById("visor"); if (!el) return;
  el.remove();
  V.dedos.clear();
  if (!peloVoltar && history.state && history.state.visor) voltarNoHistorico(1);
}
function passarFoto(dir) {
  const k = V.k + dir, el = document.getElementById("visor");
  if (!el || k < 0 || k >= V.ids.length) return;
  V.k = k;
  desenharVisor(el);
}

/* ---- zoom e arrasto ---- */
function aplicarZoom(el) {
  const img = el.querySelector(".visor-img"); if (!img) return;
  const d = limitarDeslocamento(V.x, V.y, V.escala, img.clientWidth, img.clientHeight);
  V.x = d.x; V.y = d.y;
  img.style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.escala})`;
  el.classList.toggle("perto", V.escala > 1);
}
/* aproxima mantendo parado o ponto da foto que esta embaixo do dedo (ou do mouse) */
function zoomEm(escala, cx, cy, el) {
  const palco = el.querySelector(".visor-palco"); if (!palco) return;
  const r = palco.getBoundingClientRect(), nova = limitarZoom(escala);
  const px = cx - (r.left + r.width / 2), py = cy - (r.top + r.height / 2);
  const qx = (px - V.x) / V.escala, qy = (py - V.y) / V.escala;
  V.x = nova === 1 ? 0 : px - nova * qx;
  V.y = nova === 1 ? 0 : py - nova * qy;
  V.escala = nova;
  aplicarZoom(el);
}
function ligarGestosDoVisor(el) {
  el.addEventListener("pointerdown", ev => {
    const palco = ev.target.closest && ev.target.closest(".visor-palco"); if (!palco) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { palco.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
    if (V.dedos.size === 2) {
      const [a, b] = [...V.dedos.values()];
      V.pinca = { dist: Math.hypot(a.x - b.x, a.y - b.y), escala: V.escala };
      V.arrasto = null;
    } else if (V.dedos.size === 1) {
      V.arrasto = { x0: ev.clientX, y0: ev.clientY, x: V.x, y: V.y };
      V.moveu = false;
    }
  });
  el.addEventListener("pointermove", ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (V.pinca && V.dedos.size >= 2) {
      const [a, b] = [...V.dedos.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (V.pinca.dist > 0) zoomEm(V.pinca.escala * dist / V.pinca.dist, (a.x + b.x) / 2, (a.y + b.y) / 2, el);
      V.moveu = true;
      return;
    }
    const A = V.arrasto; if (!A) return;
    const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) V.moveu = true;
    if (V.escala > 1) { V.x = A.x + dx; V.y = A.y + dy; aplicarZoom(el); }
  });
  const soltar = ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.delete(ev.pointerId);
    const A = V.arrasto;
    if (V.dedos.size < 2) V.pinca = null;
    if (V.dedos.size === 1) {
      const [d] = [...V.dedos.values()];
      V.arrasto = { x0: d.x, y0: d.y, x: V.x, y: V.y };
      return;
    }
    V.arrasto = null;
    if (A && V.escala === 1 && ev.type === "pointerup") {
      const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
      if (Math.abs(dx) >= ARRASTO_PARA_PASSAR && Math.abs(dx) > Math.abs(dy) * 1.5) { V.moveu = true; passarFoto(dx < 0 ? 1 : -1); }
    }
  };
  el.addEventListener("pointerup", soltar);
  el.addEventListener("pointercancel", soltar);
  el.addEventListener("wheel", ev => {
    if (!ev.target.closest || !ev.target.closest(".visor-palco")) return;
    ev.preventDefault();
    zoomEm(V.escala * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev.clientX, ev.clientY, el);
  }, { passive: false });
}
/* Toque no fundo fecha. Na foto: clique do mouse, ou dois toques do dedo, aproxima ou afasta. */
function tocouNoVisor(ev) {
  if (V.moveu) { V.moveu = false; return; }  // fim de um arrasto ou de uma pinca, nao um toque
  const el = document.getElementById("visor"); if (!el) return;
  if (!(ev.target.classList && ev.target.classList.contains("visor-img"))) return fecharVisor();
  if (ev.pointerType === "touch" || ev.pointerType === "pen") {
    const t = Date.now();
    if (t - V.ultimoToque > DOIS_TOQUES_MS) { V.ultimoToque = t; return; }
    V.ultimoToque = 0;
  }
  if (V.escala > 1) { V.escala = 1; V.x = 0; V.y = 0; aplicarZoom(el); } else zoomEm(ZOOM_DO_TOQUE, ev.clientX, ev.clientY, el);
}
