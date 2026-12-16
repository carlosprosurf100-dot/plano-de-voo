"use strict";
/* O mapa do plano de voo: uma rota curva da pista de HOJE ate o destino, com as
   escalas no caminho, os outros planos se juntando a ela (rotas de convergencia), nuvens
   passando, tempestades sobre os trechos de risco e o
   aviao na posicao do progresso real. Desenhado em canvas. */

const ROTA = { a: [0.07, 0.80], c1: [0.30, 0.20], c2: [0.62, 0.92], b: [0.93, 0.34] };
function pontoDaRota(t, W, H) {
  const u = 1 - t, { a, c1, c2, b } = ROTA;
  const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
  const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
  return [x * W, y * H];
}
function anguloDaRota(t, W, H) {
  const [x1, y1] = pontoDaRota(Math.max(0, t - 0.01), W, H), [x2, y2] = pontoDaRota(Math.min(1, t + 0.01), W, H);
  return Math.atan2(y2 - y1, x2 - x1);
}
const posicaoDaEscala = (i, n) => (i + 1) / (n + 1);

/* Onde cada plano que chega se junta a rota: ate 2 por ponto, um de cada lado; os outros viram "+N".
   A curva sai da borda de cima ou de baixo, (x0, y0), passa por (cx, cy) e termina na escala ou no destino. */
function rotasQueChegam(p, W, H) {
  const rotas = [], extras = [], n = p.escalas.length;
  const pontos = [...p.escalas.map((e, i) => [e.id, posicaoDaEscala(i, n), i]), [null, 1, n]];
  for (const [escalaId, t, i] of pontos) {
    const [x, y] = pontoDaRota(t, W, H), chegam = planosQueChegam(p.id, escalaId);
    chegam.slice(0, 2).forEach((q, k) => {
      const deCima = (i + k) % 2 === 0, y0 = deCima ? 24 : H - 24;
      const x0 = Math.max(deCima ? 16 : W * ROTA.a[0] + 62, x - Math.min(90, W * 0.22));  // embaixo, a esquerda, fica o HOJE
      rotas.push({ plano: q, estado: q.estado, progresso: progressoDoPlano(q), x0, y0, cx: x0 + 6, cy: (y0 + y) / 2, x, y });
    });
    if (chegam.length > 2) extras.push({ x, y, n: chegam.length - 2 });
  }
  return { rotas, extras };
}
const pontoDaChegada = (r, t) => [(1 - t) * (1 - t) * r.x0 + 2 * (1 - t) * t * r.cx + t * t * r.x, (1 - t) * (1 - t) * r.y0 + 2 * (1 - t) * t * r.cy + t * t * r.y];
function distanciaDaRota(r, x, y) {
  let menor = Infinity;
  for (let k = 0; k <= 30; k++) { const [a, b] = pontoDaChegada(r, k / 30); menor = Math.min(menor, Math.hypot(a - x, b - y)); }
  return menor;
}
/* Em cima da escala vale a escala; perto de uma rota, o plano dela; perto da escala, a escala. */
function oQueFoiTocado(p, rotas, W, H, x, y) {
  let escala = null, dEscala = 30, rota = null, dRota = 22;
  p.escalas.forEach((e, i) => { const [ex, ey] = pontoDaRota(posicaoDaEscala(i, p.escalas.length), W, H), d = Math.hypot(ex - x, ey - y); if (d < dEscala) { dEscala = d; escala = e; } });
  for (const r of rotas) { const d = distanciaDaRota(r, x, y); if (d < dRota) { dRota = d; rota = r; } }
  if (rota && !(escala && dEscala <= 14)) return { plano: rota.plano.id };
  return escala ? { escala: escala.id } : null;
}

/* As cores sao os tokens do estilo.css, lidos na hora (o tema pode ter mudado); a rota e o violeta da marca (--rota). */
const VOO_CORES = { ceu: "--ceu", tinta: "--tinta", tinta2: "--tinta-2", rota: "--rota", nuvem: "--nuvem", brava: "--nuvem-brava",
  verde: "--verde", ambar: "--ambar", folha: "--folha", linha: "--linha" };
function coresDoTema() {
  const cs = getComputedStyle(document.documentElement), cores = {};
  for (const [k, token] of Object.entries(VOO_CORES)) cores[k] = cs.getPropertyValue(token).trim();
  return cores;
}

/* As nuvens e o relogio sao da pagina, nao de cada mapa: a tela e redesenhada a
   cada mudanca e o ceu nao pode "pular" quando isso acontece. */
const NUVENS = Array.from({ length: 6 }, () => ({ x: Math.random(), y: 0.08 + Math.random() * 0.5, s: 0.6 + Math.random() * 0.9, v: 0.004 + Math.random() * 0.006 }));
const CEU_T0 = performance.now();

function ligarMapa(canvas, aoTocarEscala, aoTocarPlano) {
  const ctx = canvas.getContext("2d");
  const parado = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plano = null, alvo = 0, pos = 0, cores = coresDoTema(), W = 0, H = 0, vivo = true;
  let chegam = { rotas: [], extras: [] };  // calculadas so quando os dados ou o tamanho mudam
  const nuvens = NUVENS, t0 = CEU_T0;

  function medir() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(200, r.width); H = Math.max(140, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (plano) chegam = rotasQueChegam(plano, W, H);
  }
  function nuvem(x, y, s, cor, alfa) {
    ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.beginPath();
    for (const [dx, dy, rx, ry] of [[0, 0, 26, 11], [-16, 3, 15, 9], [15, 4, 17, 9], [2, -7, 14, 10]]) {
      ctx.moveTo(x + (dx + rx) * s, y + dy * s); ctx.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  function rotulo(texto, x, y, cor, alinhar) {
    ctx.font = "500 11px 'IBM Plex Mono', ui-monospace, monospace"; ctx.textAlign = alinhar || "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(texto).width + 8, x0 = alinhar === "left" ? x - 4 : alinhar === "right" ? x - w + 4 : x - w / 2;
    ctx.globalAlpha = 0.82; ctx.fillStyle = cores.folha; ctx.fillRect(Math.max(2, Math.min(W - w - 2, x0)), y - 8, w, 16); ctx.globalAlpha = 1;
    ctx.fillStyle = cor; ctx.textAlign = "left"; ctx.fillText(texto, Math.max(2, Math.min(W - w - 2, x0)) + 4, y + 0.5);
  }
  function aviao(x, y, angulo, tamanho, cor) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angulo); ctx.scale(tamanho, tamanho); ctx.fillStyle = cor; ctx.strokeStyle = cores.folha; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(4, -3); ctx.lineTo(-3, -14); ctx.lineTo(-7, -14); ctx.lineTo(-4, -3); ctx.lineTo(-12, -2.5);
    ctx.lineTo(-15, -7); ctx.lineTo(-17.5, -7); ctx.lineTo(-16, 0); ctx.lineTo(-17.5, 7); ctx.lineTo(-15, 7); ctx.lineTo(-12, 2.5); ctx.lineTo(-4, 3);
    ctx.lineTo(-7, 14); ctx.lineTo(-3, 14); ctx.lineTo(4, 3); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }
  /* pousado: linha cheia e verde; rascunho: clara e sem aviao */
  function desenharChegadas() {
    for (const r of chegam.rotas) {
      const pousou = r.estado === "pousou", cor = pousou ? cores.verde : cores.ceu;
      ctx.strokeStyle = cor; ctx.lineWidth = pousou ? 2.5 : 1.8; ctx.setLineDash(pousou ? [] : [3, 5]); ctx.globalAlpha = r.estado === "rascunho" ? 0.5 : 1;
      ctx.beginPath(); ctx.moveTo(r.x0, r.y0); ctx.quadraticCurveTo(r.cx, r.cy, r.x, r.y); ctx.stroke(); ctx.setLineDash([]);
      if (r.estado === "em_voo") {
        const t = Math.min(0.94, r.progresso), [x, y] = pontoDaChegada(r, t), [a, b] = pontoDaChegada(r, t + 0.05);
        aviao(x, y, Math.atan2(b - y, a - x), 0.6, cor);
      }
      ctx.globalAlpha = 1;
    }
    const letras = W < 420 ? (chegam.rotas.length > 3 ? 8 : 14) : 22;
    for (const r of chegam.rotas) rotulo(curto(r.plano.destino || "Plano", letras), r.x0, r.y0 < H / 2 ? r.y0 - 12 : r.y0 + 12, r.estado === "rascunho" ? cores.tinta2 : cores.tinta, "left");
    for (const e of chegam.extras) rotulo("+" + e.n, e.x + 22, e.y, cores.ceu);
  }
  const curto = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

  function desenhar(agora) {
    const seg = (agora - t0) / 1000, n = plano.escalas.length, pousou = plano.estado === "pousou";
    ctx.clearRect(0, 0, W, H);

    // nuvens de fundo, andando devagar
    for (const c of nuvens) {
      const x = ((c.x + (parado ? 0 : seg * c.v)) % 1.2 - 0.1) * W;
      nuvem(x, c.y * H, c.s, cores.nuvem, 0.55);
    }
    // rota: tracejada inteira, cheia no trecho ja voado (a tracejada a 0,8 fica acima de 3:1 contra o ceu, nos dois temas)
    ctx.lineWidth = 2; ctx.strokeStyle = cores.rota; ctx.setLineDash([5, 6]); ctx.globalAlpha = 0.8; ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const [x, y] = pontoDaRota(i / 60, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.beginPath();
    const passos = Math.max(1, Math.round(pos * 60));
    for (let i = 0; i <= passos; i++) { const [x, y] = pontoDaRota(pos * i / passos, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();

    desenharChegadas();

    // origem (pista de hoje) e destino
    const [ax, ay] = pontoDaRota(0, W, H), [bx, by] = pontoDaRota(1, W, H);
    ctx.fillStyle = cores.tinta; ctx.fillRect(ax - 14, ay + 6, 28, 4);
    rotulo("HOJE", ax, ay + 22, cores.tinta2);
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by + 8); ctx.lineTo(bx, by - 18); ctx.stroke();
    ctx.fillStyle = cores.rota; ctx.beginPath(); ctx.moveTo(bx, by - 18); ctx.lineTo(bx + 15, by - 13); ctx.lineTo(bx, by - 8); ctx.fill();
    if (pousou && !parado) for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = (Math.floor(seg * 4) % 5 === i) ? 1 : 0.25; ctx.fillStyle = cores.verde;
      ctx.beginPath(); ctx.arc(bx - 40 + i * 9, by + 12, 2.2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    rotulo(curto(plano.destino || "Destino", W < 420 ? 16 : 28), bx, by + (by < 40 ? 24 : -30), cores.tinta, "right");

    // escalas
    plano.escalas.forEach((e, i) => {
      const [x, y] = pontoDaRota(posicaoDaEscala(i, n), W, H);
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath();
      ctx.fillStyle = e.feita ? cores.verde : cores.folha; ctx.fill(); ctx.strokeStyle = e.feita ? cores.verde : cores.tinta; ctx.lineWidth = 2; ctx.stroke();
      const nome = W < 420 || n > 4 ? String(i + 1) : (i + 1) + " " + curto(e.nome, 18);
      rotulo(nome, x, y + (i % 2 ? -20 : 20), cores.tinta2);
    });

    // tempestades sobre o trecho que chega na escala de risco
    plano.tempestades.forEach((s, k) => {
      const idx = Math.max(0, plano.escalas.findIndex(e => e.id === s.escala));
      const tt = n ? (idx + 0.5) / (n + 1) : 0.5, [x, y0] = pontoDaRota(tt, W, H), y = y0 - 34 - (k % 2) * 8;
      if (s.resolvida) { nuvem(x, y, 0.8, cores.nuvem, 0.9); ctx.fillStyle = cores.ambar; ctx.beginPath(); ctx.arc(x + 18, y - 9, 6, 0, 7); ctx.fill(); return; }
      const treme = parado ? 0 : Math.sin(seg * 2 + k) * 2;
      nuvem(x + treme, y, 1.05, cores.brava, 0.95);
      const clarao = !parado && ((seg * 1.3 + k * 0.7) % 3) < 0.18;
      ctx.strokeStyle = cores.ambar; ctx.lineWidth = clarao ? 3 : 2; ctx.globalAlpha = clarao ? 1 : 0.75; ctx.beginPath();
      ctx.moveTo(x + 2, y + 8); ctx.lineTo(x - 5, y + 20); ctx.lineTo(x + 3, y + 20); ctx.lineTo(x - 3, y + 32); ctx.stroke(); ctx.globalAlpha = 1;
      if (!parado) { ctx.strokeStyle = cores.tinta2; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
        for (let g = 0; g < 4; g++) { const gx = x - 18 + g * 12, gy = y + 12 + ((seg * 40 + g * 9) % 18); ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy + 6); ctx.stroke(); }
        ctx.globalAlpha = 1; }
    });

    // o aviao
    const aqui = pontoDaRota(pos, W, H), px = aqui[0];
    let py = aqui[1];
    if (!parado && !pousou) py += Math.sin(seg * 2.2) * 2.5;
    aviao(px, py, anguloDaRota(pos, W, H), 1, cores.tinta);
  }
  function quadro(agora) {
    if (!vivo || !canvas.isConnected) { vivo = false; return; }
    if (plano) { pos += (alvo - pos) * 0.045; if (Math.abs(alvo - pos) < 0.0005) pos = alvo; desenhar(agora); }
    requestAnimationFrame(quadro);
  }
  canvas.addEventListener("click", ev => {
    if (!plano) return;
    const r = canvas.getBoundingClientRect(), alvoTocado = oQueFoiTocado(plano, chegam.rotas, W, H, ev.clientX - r.left, ev.clientY - r.top);
    if (alvoTocado && alvoTocado.plano) aoTocarPlano(alvoTocado.plano);
    else if (alvoTocado) aoTocarEscala(alvoTocado.escala);
  });
  const aoRedimensionar = () => { if (canvas.isConnected) { medir(); if (parado && plano) desenhar(performance.now()); } };
  window.addEventListener("resize", aoRedimensionar);
  medir();
  if (!parado) requestAnimationFrame(quadro);
  return {
    /* `de`: de onde o aviao parte (o progresso ja mostrado antes); ele voa dali ate o atual. */
    atualizar(p, de) {
      plano = p; cores = coresDoTema(); alvo = progressoDoPlano(p); chegam = rotasQueChegam(p, W, H);
      pos = parado || typeof de !== "number" ? alvo : de;
      if (parado) desenhar(performance.now());
    },
    parar() { vivo = false; window.removeEventListener("resize", aoRedimensionar); },
    /* onde o aviao esta agora (no meio do voo, entre o de partida e o alvo) e de que plano */
    posicao() { return { plano: plano ? plano.id : null, pos }; },
  };
}

/* Rota pequena e parada, para o cartao de cada plano: so tokens (var(--...)), nenhum estilo solto. */
function miniRota(p) {
  const W = 300, H = 74, n = p.escalas.length, prog = progressoDoPlano(p);
  const pt = t => pontoDaRota(t, W, H).map(v => v.toFixed(1)).join(" ");
  const caminho = ate => Array.from({ length: 25 }, (_, i) => (i ? "L" : "M") + pt(ate * i / 24)).join("");
  const ponto = (t, cor, larg) => `<path d="M${pt(t)}l0 0" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  const escalas = p.escalas.map((e, i) => ponto(posicaoDaEscala(i, n), e.feita ? "var(--verde)" : "var(--tinta-2)", 7)).join("");
  const riscos = p.tempestades.filter(s => !s.resolvida).length;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${caminho(1)}" fill="none" stroke="var(--rota)" stroke-width="2" stroke-dasharray="4 5" opacity=".8" vector-effect="non-scaling-stroke"/>
    <path d="${caminho(Math.max(prog, 0.001))}" fill="none" stroke="var(--rota)" stroke-width="3" vector-effect="non-scaling-stroke"/>
    ${escalas}${ponto(1, "var(--rota)", 9)}${ponto(prog, "var(--folha)", 15)}${ponto(prog, "var(--tinta)", 10)}
  </svg>${riscos ? `<span class="etq amb pl-risco">${riscos} tempestade${riscos > 1 ? "s" : ""}</span>` : ""}`;
}
