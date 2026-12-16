// efeitos.js: confete, vibracao, som, contador rolando e celebrar(nivel). Nada aqui grava no Banco.
const EF_CONFETES = [60, 120, 200, 320, 500];
const EF_VIBRACAO = [[10], [15, 40, 15], [20, 40, 20, 40, 20], [30, 50, 30, 50, 30], [40, 60, 40, 60, 40, 60, 40]];
const EF_CORES = ["--destaque", "--ceu", "--ambar", "--verde"];
let efAudio = null, efConfete = null;

const efNivel = n => Math.max(1, Math.min(5, Math.round(Number(n)) || 1));
const confetesDoNivel = n => EF_CONFETES[efNivel(n) - 1];
function reduzMovimento() {
  try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
}
const efCfg = () => (PV.cfg && PV.cfg.celebracao) || {};
/* os Ajustes gravam { vibrar, som }; vibra (o nome antigo desta conta) tambem desliga */
const efVibra = () => { const c = efCfg(); return c.vibrar !== false && c.vibra !== false; };

function vibrar(padrao) {
  try { if (typeof navigator !== "undefined" && navigator && typeof navigator.vibrate === "function" && efVibra()) navigator.vibrate(padrao); } catch (e) { /* aparelho sem vibracao */ }
}

/* Duas notas curtas; o AudioContext nasce na primeira vez. So toca se o som estiver ligado nos ajustes. */
function som(tipo) {
  if (efCfg().som !== true) return;
  try {
    const Ctx = typeof AudioContext !== "undefined" ? AudioContext : (typeof webkitAudioContext !== "undefined" ? webkitAudioContext : null);
    if (!Ctx) return;
    if (!efAudio) efAudio = new Ctx();
    const notas = tipo === "plano" ? [523, 784] : [440, 660], t0 = efAudio.currentTime;
    notas.forEach((hz, k) => {
      const osc = efAudio.createOscillator(), ganho = efAudio.createGain(), ini = t0 + k * 0.12;
      osc.frequency.value = hz;
      ganho.gain.setValueAtTime(0.0001, ini);
      ganho.gain.exponentialRampToValueAtTime(0.12, ini + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, ini + 0.18);
      osc.connect(ganho); ganho.connect(efAudio.destination);
      osc.start(ini); osc.stop(ini + 0.2);
    });
  } catch (e) { /* sem audio: a celebracao segue sem som */ }
}

/* Um passo da fisica de um confete, pelo tempo que passou (dt, em ms): os numeros sao os de um quadro de 60 Hz, e a 120 Hz
   (o S25) cada quadro anda meio passo; sem isso o confete corria o dobro no celular. A queda e a conta exata da gravidade
   (y anda vy*k + g*k*k/2), entao 60 e 120 Hz caem igual. Um dt grande (a aba que volta do fundo) anda no maximo 50 ms. */
const EF_QUADRO = 1000 / 60;
function passoDoConfete(b, dt) {
  const k = Math.max(0, Math.min(Number(dt) || 0, 50)) / EF_QUADRO;
  b.x += b.vx * k;
  b.y += (b.vy + 0.125 * k) * k;
  b.vy += 0.25 * k;
  b.vx *= Math.pow(0.99, k);
}
/* O confete: uma passada no canvas fixo, de 1,2 s, saindo de (x, y). */
function confete(quantos, x, y) {
  const tela = document.getElementById("confete");
  if (!tela || !tela.getContext) return;
  const largura = tela.width = window.innerWidth, altura = tela.height = window.innerHeight, pincel = tela.getContext("2d");
  if (!pincel) return;
  const css = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement) : null;
  const cores = EF_CORES.map((v, k) => (css && css.getPropertyValue(v).trim()) || ["#5a3fd6", "#1b6aad", "#965800", "#19754d"][k]);
  const ox = x == null ? largura / 2 : x, oy = y == null ? altura * 0.6 : y;
  const bolas = Array.from({ length: quantos }, () => {
    const ang = Math.random() * Math.PI * 2, vel = 2 + Math.random() * 7;
    return { x: ox, y: oy, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel - 4, r: 2 + Math.random() * 3, cor: cores[Math.floor(Math.random() * cores.length)] };
  });
  const dur = 1200, ini = performance.now();
  let anterior = ini;
  tela.classList.add("ativo");
  efConfete = ini;
  const quadro = agora => {
    if (efConfete !== ini) return;  // outra celebracao tomou o canvas
    const t = agora - ini, dt = agora - anterior;
    anterior = agora;
    pincel.clearRect(0, 0, largura, altura);
    if (t >= dur) { tela.classList.remove("ativo"); return; }
    pincel.globalAlpha = 1 - t / dur;
    for (const b of bolas) { passoDoConfete(b, dt); pincel.fillStyle = b.cor; pincel.fillRect(b.x, b.y, b.r * 1.6, b.r); }
    requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
}

/* nivel 1 a 5: confete proporcional, vibracao do nivel e som se ligado; { texto } sobe como "+250".
   carimbo: o texto vira um carimbo (borda, inclinado, entra grande e assenta, depois some): POUSOU e RESOLVIDO.
   aviao: o aviao sobe junto com o texto e some (a caixa de entrada esvaziada). O desenho e todo do estilo.css. */
function celebrar(nivel, { x, y, texto, carimbo = false, aviao = false } = {}) {
  const n = efNivel(nivel);
  vibrar(EF_VIBRACAO[n - 1]);
  som(n >= 5 ? "plano" : "feito");
  if (reduzMovimento()) return;
  try { confete(confetesDoNivel(n), x, y); } catch (e) { /* sem canvas: fica sem confete */ }
  if (texto) {
    const el = document.createElement("div");
    el.className = "milhas-voa" + (carimbo ? " carimbo" : "") + (aviao ? " decola" : "");
    if (aviao) el.innerHTML = `<span class="decola-aviao" aria-hidden="true">${ICO.aviao}</span><span>${esc(texto)}</span>`;
    else el.textContent = texto;
    el.style.left = (x == null ? window.innerWidth / 2 : x) + "px";
    el.style.top = (y == null ? window.innerHeight * (carimbo ? 0.45 : 0.6) : y) + "px";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), carimbo || aviao ? 1700 : 900);
  }
}

/* O numero sobe de `de` a `para` em `ms`. Com movimento reduzido, so o valor final. */
function contadorRolando(el, de, para, ms = 600) {
  if (!el) return;
  if (reduzMovimento() || typeof requestAnimationFrame !== "function") { el.textContent = String(para); return; }
  const ini = performance.now();
  const passo = agora => {
    const f = Math.min(1, (agora - ini) / ms);
    el.textContent = String(Math.round(de + (para - de) * (1 - Math.pow(1 - f, 3))));
    if (f < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

/* O aviao encosta na pista do dia: a classe pousou no ceu. */
function pousarAviao() {
  const ceu = document.querySelector(".ceu-do-dia");
  if (ceu) ceu.classList.add("pousou");
}
