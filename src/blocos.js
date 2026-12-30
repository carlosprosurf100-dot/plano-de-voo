"use strict";
/* blocos.js: arrastar um bloco da tela para o lado o esconde por 30 minutos (5.4).

   Bloco: cada peca de cima da tela, os filhos de #palco; quando o filho e so um embrulho (#mem-corpo na Memoria, .hg no
   Hangar), os filhos dele. Navegacao e controles nunca somem (BLOCOS_NAO). A tela e refeita a cada mudanca, entao o bloco
   e reconhecido pela chave: a tela (aba, sub, plano ou processo aberto) + data-secao, senao id, senao a digital (tag,
   classes e o titulo sem os algarismos: "Rotina 2 de 5" e "Rotina 3 de 5" sao o mesmo bloco) + a ordem entre iguais.
   A tela de entrar e a de carregar nao sao abas: ali nada vira bloco.
   O estado e so desta pagina (nada no banco, no localStorage ou no cfg): fechar e abrir o app traz tudo de volta, e cada
   bloco volta sozinho 30 minutos depois de escondido, no proximo desenho. Trocar de aba nao traz de volta.

   O gesto comeca no puxador (o titulo; sem titulo nem area que role de lado, o bloco inteiro), nunca numa linha de tarefa
   (gestos.js), num item que se arrasta (arrastar.js), num campo ou numa area que rola de lado. Os primeiros 10 px escolhem
   o eixo, como no gestos.js. No PC, o x do canto (so com mouse) faz o mesmo. */
const BLOCOS_VOLTAM_MS = 30 * 60 * 1000;
const blocosEscondidos = new Map();  // chave -> quando escondeu (ms)
/* nunca sao blocos: a navegacao (abas, sub-abas, segmentos), a busca e cada fileira que e so controle ou filtro: a barra de
   cima da Agenda (Semana/Mes, setas, Hoje, filtros), o Quem faz?, Montar o dia 1-3-5, Novo plano / destino / processo,
   os botoes do fim do plano e do processo, os filtros do Mapa, o cabecalho da Memoria (+ Anotacao, Esvaziar o lixo), a
   captura da Entrada, uma fileira de pilulas solta (o recorte da Performance), o cabecalho do plano e do processo abertos
   (o unico voltar da tela, "Planos" / "Processos", mais Editar e Ver no mapa); e a tela de entrar */
const BLOCOS_NAO = "nav, .segmentos-linha, .campo, .pg-nav, .pg-per, .pc-topo, .ls-fileira, .ag-topo, .hj-quem, .hj-ferramentas, .pl-novo, " +
  ".pl-fim, .pl-cab, .mp-ctrl, .mem-cab, .fin-cab, .fin-mesnav, .fin-nome, .ent-captura, .trilho, .entrar, .blocos-escondidos";
const BLOCOS_EMBRULHO = "#mem-corpo, .hg, .fin-bloco";  // .fin-bloco: cada faixa se esconde sozinha, nunca o financeiro inteiro
const BLOCOS_ROLAM = ".trilho, .av-grafico, .ls-quadro, .ls-arvore, .pg-dias.mes, .ag-rolo, canvas";
const BLOCOS_NAO_PUXA = "[data-deslizar], [data-solta] [data-arrasta], input, textarea, select, [contenteditable], " + BLOCOS_ROLAM;
/* o titulo da digital: o primeiro que existir, nesta ordem; o puxador e o titulo de verdade (sem os de dentro do corpo).
   details:only-of-type: a dobra que e o bloco todo (a Rotina do Hoje); uma lista de dobras nao tem titulo (o da primeira
   traria o contador dela, e o plural muda a digital). As pastas das Anotacoes, que podem ficar numa so (a busca), e a faixa
   das nao confirmadas ("Não confirmada" / "Não confirmadas") tem data-secao: a chave delas nem olha o titulo */
const BLOCOS_TITULO = [":scope > header h2", ":scope > header", ":scope > summary", ":scope > details:only-of-type > summary", ".faixa-cab", "h2", "h3", "label.rotulo"];
const BLOCOS_PUXADOR = ":scope > header, :scope > summary, :scope > details:only-of-type > summary, .faixa-cab";
/* classes de estado, que mudam com o uso e nao fazem outro bloco: o ceu do dia muda com a hora e ao pousar (hjCeu) */
const BLOCOS_ESTADOS = ["madrugada", "manha", "tarde", "noite", "pousou"];
/* onde um botao dentro seria invalido ou nao apareceria: o bloco continua (o puxar vale), sem o x */
const BLOCOS_SEM_X = "button, a, ul, ol, dl, table, select, canvas";

const chaveDaTelaDosBlocos = () => [T.rota, subAtual() || "", T.planoAberto || "", T.processoAberto || ""].join("|");
function digitalDoBloco(el) {
  const t = BLOCOS_TITULO.map(s => el.querySelector(s)).find(Boolean);
  const classes = [...el.classList].filter(c => !c.startsWith("bloco-") && !BLOCOS_ESTADOS.includes(c));
  const titulo = t ? String(t.textContent || "").replace(/\d+/g, "").replace(/\s+/g, " ").trim() : "";
  return [String(el.tagName).toLowerCase(), ...classes].join(".") + "|" + titulo;
}
/* data-fin: a mesma faixa de dois financeiros sao dois blocos */
const baseDoBloco = el => (el.dataset && el.dataset.secao ? "s:" + el.dataset.secao + (el.dataset.fin ? "@" + el.dataset.fin : "") : el.id ? "i:" + el.id : "d:" + digitalDoBloco(el));
/* n: quantos blocos com a mesma base vieram antes deste na tela */
const chaveDoBloco = (tela, el, n, base = baseDoBloco(el)) => tela + "/" + base + "#" + n;
function blocosDe(raiz) {
  const filhos = el => (el && el.children ? [...el.children] : []), blocos = [];
  for (const f of filhos(raiz)) {
    if (f.matches(BLOCOS_EMBRULHO)) blocos.push(...filhos(f).filter(d => !d.matches(BLOCOS_NAO)));
    else if (!f.matches(BLOCOS_NAO)) blocos.push(f);
  }
  return blocos;
}
function vencerBlocos(ms) {
  let venceu = false;
  for (const [k, quando] of blocosEscondidos) if (ms - quando >= BLOCOS_VOLTAM_MS) { blocosEscondidos.delete(k); venceu = true; }
  return venceu;
}
const esconderBloco = chave => { blocosEscondidos.set(chave, agora()); };
const mostrarTodosOsBlocos = () => { blocosEscondidos.clear(); };
const blocoSaida = largura => Math.max(80, 0.3 * (Number(largura) || 0));
const linhaDosBlocosEscondidos = n => (n > 0 ? `<p class="blocos-escondidos">${plural(n, "bloco escondido", "blocos escondidos")} · ` +
  `<button type="button" data-acao="blocos-ver-todos">Ver todos os blocos</button></p>` : "");
const botaoEsconderBloco = () => `<button type="button" class="bloco-x" data-acao="bloco-esconder" title="Esconder este bloco" aria-label="Esconder este bloco">${ICO.mais}</button>`;

/* Depois de todo desenho (pintarPagina, e a busca da Memoria, que refaz so o #mem-corpo): chave, puxador e x em cada bloco,
   o hidden nos escondidos e a linha do fim. Vale sempre para o palco inteiro, para a ordem entre iguais nao mudar. So
   mexe no hidden que ele mesmo pos (data-bloco-escondido). */
function aplicarBlocos(raiz) {
  const palco = raiz && typeof raiz.closest === "function" ? raiz.closest("#palco") || raiz : raiz;
  if (!palco || !palco.children || typeof palco.querySelector !== "function") return;
  if (PV.precisaEntrar || !PV.pronto) return;  // entrar e carregar: nao sao abas
  vencerBlocos(agora());
  const tela = chaveDaTelaDosBlocos(), vistos = new Map();
  let escondidos = 0;
  for (const el of blocosDe(palco)) {
    const base = baseDoBloco(el), n = vistos.get(base) || 0, chave = chaveDoBloco(tela, el, n, base);
    vistos.set(base, n + 1);
    el.dataset.bloco = chave;
    const puxa = el.querySelector(BLOCOS_PUXADOR) || (el.matches(BLOCOS_ROLAM) || el.querySelector(BLOCOS_ROLAM) ? null : el);
    if (puxa) puxa.classList.add("bloco-puxa");
    /* a dobra fechada so mostra o summary: o x dela mora ali */
    const ondeX = (el.tagName === "DETAILS" && el.querySelector(":scope > summary")) || el;
    if (!el.matches(BLOCOS_SEM_X) && !ondeX.querySelector(":scope > .bloco-x")) ondeX.insertAdjacentHTML("beforeend", botaoEsconderBloco());
    if (blocosEscondidos.has(chave)) { el.hidden = true; el.dataset.blocoEscondido = "1"; escondidos++; }
    else if (el.dataset.blocoEscondido) { el.hidden = false; delete el.dataset.blocoEscondido; }
  }
  const linha = palco.querySelector(":scope > .blocos-escondidos");
  if (linha) linha.remove();
  if (escondidos) palco.insertAdjacentHTML("beforeend", linhaDosBlocosEscondidos(escondidos));
}

/* esconder pelo gesto ou pelo x: o brinde de sempre, com Desfazer */
function esconderComBrinde(chave) {
  esconderBloco(chave);
  desenhar();
  brinde("Bloco escondido", () => { blocosEscondidos.delete(chave); desenhar(); });
}
registrarAcoes({
  "bloco-esconder"(d, bt, ev) {
    if (ev && ev.preventDefault) ev.preventDefault();  // o x de uma dobra mora no summary: o toque nao abre nem fecha
    const b = bt && bt.closest && bt.closest("[data-bloco]");
    if (b && b.dataset.bloco) esconderComBrinde(b.dataset.bloco);
  },
  "blocos-ver-todos"() { mostrarTodosOsBlocos(); desenhar(); },
});

/* ---------- o gesto ---------- */
const blocosSemMovimento = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function blocoVoltar(el) {
  el.classList.remove("bloco-puxando");
  if (!blocosSemMovimento()) { el.classList.add("bloco-voltando"); setTimeout(() => el.classList.remove("bloco-voltando"), 220); }
  el.style.transform = ""; el.style.opacity = "";
}
/* sai pelo lado e os de baixo sobem; com "reduzir movimento", some na hora */
function blocoSair(el, chave, lado) {
  el.classList.remove("bloco-puxando");
  if (blocosSemMovimento() || !el.isConnected) return esconderComBrinde(chave);
  el.classList.add("bloco-saindo");
  el.style.transform = `translateX(${lado * (el.offsetWidth + 24)}px)`;
  el.style.opacity = "0";
  setTimeout(() => {
    if (el.isConnected) { el.style.maxHeight = el.offsetHeight + "px"; void el.offsetHeight; el.classList.add("bloco-fecha"); }
    setTimeout(() => esconderComBrinde(chave), 260);
  }, 180);
}

let blocosOuvemAVolta = false;
function ligarBlocos(raiz) {
  if (!raiz || !raiz.dataset || raiz.dataset.blocos === "1") return;
  raiz.dataset.blocos = "1";
  let g = null, engoliu = 0;
  const soltar = () => { if (g && g.eixo === "lado") blocoVoltar(g.el); g = null; };

  raiz.addEventListener("pointerdown", ev => {
    soltar();
    if (ev.isPrimary === false || (ev.pointerType === "mouse" && ev.button !== 0) || gesArrastando()) return;
    const alvo = ev.target, puxa = alvo && alvo.closest && alvo.closest(".bloco-puxa");
    if (!puxa || alvo.closest(BLOCOS_NAO_PUXA)) return;
    const el = puxa.closest("[data-bloco]");
    if (!el || el.hidden) return;
    g = { el, chave: el.dataset.bloco, x0: ev.clientX, y0: ev.clientY, eixo: null, pointerId: ev.pointerId, largura: el.offsetWidth };
  });

  raiz.addEventListener("pointermove", ev => {
    if (!g || ev.pointerId !== g.pointerId) return;
    if (gesArrastando()) { soltar(); return; }  // o arrasto de uma ficha ganhou
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
    if (!g.eixo) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < GES_TRAVA) return;
      if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }  // vertical: e rolar a tela, e o gesto sai
      g.eixo = "lado";
      g.el.classList.add("bloco-puxando");
      try { g.el.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
      try { const s = window.getSelection && window.getSelection(); if (s) s.removeAllRanges(); } catch (e) { /* sem selecao */ }
    }
    g.el.style.transform = `translateX(${dx}px)`;
    g.el.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / ((g.largura || 1) * 1.2)));
  });

  const fim = ev => {
    if (!g || ev.pointerId !== g.pointerId) return;
    const { el, chave, largura, eixo } = g, dx = ev.clientX - g.x0;
    g = null;
    if (eixo !== "lado") return;
    engoliu = Date.now();  // o clique que sobra do arrasto nao abre nada
    if (ev.type === "pointerup" && Math.abs(dx) >= blocoSaida(largura)) blocoSair(el, chave, dx > 0 ? 1 : -1);
    else blocoVoltar(el);
  };
  raiz.addEventListener("pointerup", fim);
  raiz.addEventListener("pointercancel", fim);
  raiz.addEventListener("click", ev => { if (Date.now() - engoliu < 400) { ev.stopPropagation(); ev.preventDefault(); } }, true);

  /* a volta do segundo plano: se algum bloco venceu enquanto o app estava fechado na mao, a tela se refaz */
  if (!blocosOuvemAVolta && typeof document !== "undefined" && document.addEventListener) {
    blocosOuvemAVolta = true;
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && vencerBlocos(agora())) desenhar(); });
  }
}
