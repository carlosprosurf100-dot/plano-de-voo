// As regras puras das celebracoes (src/celebracao.js) e os efeitos (src/efeitos.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { carregar } from "./apoio-telas.mjs";

/* celebracao.js sozinho: ele e puro e carrega antes do nucleo */
function puro() {
  const ctx = vm.createContext({});
  /* as de rotas.js e passos.js, que carregam antes */
  vm.runInContext(`globalThis.milhasVoadas = (i, maes) => (maes && maes.has(i.id) ? 0 : [100, 250, 500].includes(i.milhas) ? i.milhas : i.plano ? 250 : 50);
    globalThis.idsDeMaes = itens => new Set([...itens].filter(i => i.pai).map(i => i.pai));`, ctx);
  vm.runInContext(readFileSync(new URL("../src/celebracao.js", import.meta.url), "utf8") + "\nglobalThis.__e = { NIVEIS, atualizarSequencia, milhasDoDia, ultimaDoDia };", ctx);
  return ctx.__e;
}
const dia = (iso, h = 12) => new Date(iso + "T" + String(h).padStart(2, "0") + ":00:00").getTime();

test("NIVEIS: passo 1, tarefa 2, dia 3, escala 3, plano 5, processo 4, entrada 3", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(puro().NIVEIS)), { passo: 1, tarefa: 2, dia: 3, escala: 3, plano: 5, processo: 4, entrada: 3 });
});

test("atualizarSequencia: dia seguinte soma, mesmo dia fica, buraco volta a 1", () => {
  const { atualizarSequencia } = puro();
  assert.deepEqual({ ...atualizarSequencia({ sequencia: { dia: "2026-12-10", dias: 3 } }, "2026-12-11") }, { dia: "2026-12-11", dias: 4 });
  assert.deepEqual({ ...atualizarSequencia({ sequencia: { dia: "2026-12-11", dias: 3 } }, "2026-12-11") }, { dia: "2026-12-11", dias: 3 });
  assert.deepEqual({ ...atualizarSequencia({ sequencia: { dia: "2026-12-01", dias: 9 } }, "2026-12-11") }, { dia: "2026-12-11", dias: 1 });
  assert.deepEqual({ ...atualizarSequencia({}, "2026-12-11") }, { dia: "2026-12-11", dias: 1 });
  assert.deepEqual({ ...atualizarSequencia({ sequencia: { dia: "2026-11-30", dias: 2 } }, "2026-12-01") }, { dia: "2026-12-01", dias: 3 }, "vira o mes");
});

test("milhasDoDia soma as milhas voadas das feitas hoje (sem milhas, fora de plano 50, em plano 250)", () => {
  const { milhasDoDia } = puro(), hoje = "2026-12-11";
  const itens = [{ id: "a", milhas: 500, feitoEm: dia(hoje) }, { id: "b", milhas: 100, feitoEm: dia(hoje, 8) }, { id: "c", feitoEm: dia("2026-12-10") }, { id: "d", milhas: 500 }];
  assert.equal(milhasDoDia(itens, hoje), 600);
  assert.equal(milhasDoDia([{ id: "x", feitoEm: dia(hoje) }], hoje), 50);
  assert.equal(milhasDoDia([{ id: "x", plano: "p", feitoEm: dia(hoje) }], hoje), 250);
});

test("milhasDoDia: a mae concluida hoje conta 0 e os passos contam as proprias milhas (500 + 50)", () => {
  const { milhasDoDia } = puro(), hoje = "2026-12-11", f = dia(hoje);
  const itens = [{ id: "m", feitoEm: f }, { id: "a", pai: "m", milhas: 500, feitoEm: f }, { id: "b", pai: "m", feitoEm: f }];
  assert.equal(milhasDoDia(itens, hoje), 550);
});

/* ultimaDoDia usa a regra real de "de hoje" (ehDeHojeEm, dados.js): conferida contra ehDeHoje */
test("ultimaDoDia: so quando nada de hoje resta e algo foi feito; a mesma regra da tela Hoje", () => {
  const hoje = "2026-12-11", m = carregar({ agoraEm: dia(hoje, 10) });
  const feita = { id: "a", lista: "proximas", feitoEm: dia(hoje, 9) };
  const ult = extra => {
    const lista = [feita, ...extra].map(i => ({ lista: "proximas", ...i }));
    const r = m.r(`(() => { const l = ${JSON.stringify(lista)}.map(novoItem); return [ultimaDoDia(l, ${JSON.stringify(hoje)}), l.filter(i => !i.feitoEm && ehDeHoje(i)).length]; })()`);
    assert.equal(r[0], r[1] === 0, "ultimaDoDia concorda com a lista de Hoje");
    return r[0];
  };
  assert.equal(ult([]), true);
  assert.equal(ult([{ id: "e", hoje }]), false, "estrela de hoje aberta");
  assert.equal(ult([{ id: "f", dia: hoje }]), false, "dia marcado hoje aberto");
  assert.equal(ult([{ id: "g", dia: "2026-12-10" }]), false, "dia que ja passou puxa");
  assert.equal(ult([{ id: "p", prazo: "2026-12-09" }]), false, "prazo vencido conta como aberta");
  assert.equal(ult([{ id: "q", hoje: "2026-12-05", quando: "2026-12-14T09:00" }]), true, "estrela velha cancelada por lembrete futuro");
  assert.equal(ult([{ id: "r", hoje, lista: "referencia" }]), true, "referencia nao conta");
  assert.equal(ult([{ id: "s", prazo: "2026-12-20" }]), true, "prazo futuro nao conta");
  assert.equal(m.r(`ultimaDoDia([{ id: "z", feitoEm: ${dia("2026-12-10")}, lista: "proximas" }], "${hoje}")`), false, "nada feito hoje");
  assert.equal(m.r(`ultimaDoDia([], "${hoje}")`), false);
});

test("celebracao.js dentro da pagina inteira usa a milhasDe de verdade", () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas", milhas: 500, feitoEm: Date.now() }] });
  assert.equal(m.r("milhasDoDia([...PV.itens.values()], diaISO())"), 500);
  assert.equal(m.r("ultimaDoDia([...PV.itens.values()], diaISO())"), true);
});

/* ---------- efeitos ---------- */
const comAmbiente = (m, extra = "") => m.r(`var __vib = []; globalThis.navigator = { vibrate: p => { __vib.push(p); return true; } }; ${extra}`);

test("celebrar vibra pelo padrao do nivel e respeita cfg.celebracao.vibra === false", () => {
  const m = carregar();
  comAmbiente(m);
  const padroes = [[10], [15, 40, 15], [20, 40, 20, 40, 20], [30, 50, 30, 50, 30], [40, 60, 40, 60, 40, 60, 40]];
  padroes.forEach((p, k) => { m.r("__vib.length = 0"); m.r(`celebrar(${k + 1}, {})`); assert.deepEqual(m.r("__vib"), [p], "nivel " + (k + 1)); });
  m.r("PV.cfg = { celebracao: { vibra: false } }; __vib.length = 0; celebrar(3, {})");
  assert.deepEqual(m.r("__vib"), []);
  m.r("PV.cfg = {}; globalThis.navigator = {}; celebrar(3, {})");  // sem navigator.vibrate: nao quebra
});

test("quantidade de confete por nivel: 60, 120, 200, 320, 500", () => {
  const m = carregar();
  assert.deepEqual([1, 2, 3, 4, 5].map(n => m.r(`confetesDoNivel(${n})`)), [60, 120, 200, 320, 500]);
  assert.equal(m.r("confetesDoNivel(9)"), 500);
  assert.equal(m.r("confetesDoNivel(0)"), 60);
});

test("som so toca com cfg.celebracao.som === true", () => {
  const m = carregar();
  m.r(`var __ac = 0; globalThis.AudioContext = function () { __ac++; return { currentTime: 0, destination: {}, createOscillator: () => ({ frequency: { value: 0 }, connect() {}, start() {}, stop() {} }), createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }) }; };`);
  m.r("PV.cfg = {}; som('feito')");
  m.r("PV.cfg = { celebracao: { som: false } }; som('feito')");
  assert.equal(m.r("__ac"), 0);
  m.r("PV.cfg = { celebracao: { som: true } }; som('feito'); som('feito')");
  assert.equal(m.r("__ac"), 1, "o contexto nasce na primeira vez e e reaproveitado");
});

test("pousarAviao poe a classe pousou no .ceu-do-dia; reduzMovimento le a preferencia", () => {
  const m = carregar();
  m.r(`var __cls = []; document.querySelector = s => s === ".ceu-do-dia" ? { classList: { add: c => __cls.push(c) } } : null;`);
  m.r("pousarAviao()");
  assert.deepEqual(m.r("__cls"), ["pousou"]);
  m.r("window.matchMedia = () => ({ matches: true })");
  assert.equal(m.r("reduzMovimento()"), true);
  m.r("window.matchMedia = () => ({ matches: false })");
  assert.equal(m.r("reduzMovimento()"), false);
});

test("com movimento reduzido: celebrar nao desenha confete e contadorRolando escreve o valor final", () => {
  const m = carregar();
  m.r(`window.matchMedia = () => ({ matches: true }); var __ini = 0; confete = () => { __ini++; }; var __el = { textContent: "" };`);
  m.r("celebrar(5, { x: 10, y: 10 })");
  assert.equal(m.r("__ini"), 0);
  m.r("contadorRolando(__el, 0, 500, 600)");
  assert.equal(m.r("__el.textContent"), "500");
});

/* O confete anda pelo tempo que passou, nao por quadro: no S25 (120 Hz) ele corria o dobro. */
test("confete: a fisica anda pelo tempo; a 120 Hz cai igual a 60 Hz, e um salto grande anda no maximo 50 ms", () => {
  const m = carregar();
  const voo = hz => m.r(`(() => { const b = { x: 0, y: 0, vx: 3, vy: -6 }, dt = 1000 / ${hz}; for (let k = 0; k < 0.6 * ${hz}; k++) passoDoConfete(b, dt); return b; })()`);
  const a = voo(60), b = voo(120);
  assert.ok(Math.abs(a.y - b.y) < 0.01, `y: ${a.y} a 60 Hz, ${b.y} a 120 Hz`);
  assert.ok(Math.abs(a.x - b.x) < 0.5, `x: ${a.x} a 60 Hz, ${b.x} a 120 Hz`);
  assert.ok(a.y < 0 && a.x > 10, "subiu e andou de lado");
  const salto = m.r("(() => { const b = { x: 0, y: 0, vx: 1, vy: 0 }; passoDoConfete(b, 5000); return b; })()");
  assert.equal(salto.x, 3, "5 s valem como 50 ms (3 quadros de 60 Hz)");
});

/* POUSOU e RESOLVIDO saem como carimbo; a caixa vazia, com o aviao subindo. O desenho e do estilo.css. */
test("celebrar: carimbo (POUSOU, RESOLVIDO) e o aviao que decola (caixa vazia), nos lugares certos", () => {
  const m = carregar({ planos: [{ id: "p", destino: "P", escalas: [] }], processos: [{ id: "pr", titulo: "Pr", estado: "andamento", eventos: [], protocolos: [] }],
    itens: [{ id: "e", titulo: "Entrada", lista: "entrada", plano: null, escala: null }] });
  m.r(`var __criados = []; { const criar = document.createElement; document.createElement = t => { const e = criar(t); __criados.push(e); return e; }; }`);
  const voou = () => m.r("(() => { const e = __criados.filter(x => /milhas-voa/.test(x.className)).pop(); return { classe: e.className, texto: e.textContent, html: e.innerHTML }; })()");
  m.r('celebrar(5, { texto: "POUSOU", carimbo: true })');
  assert.deepEqual(voou(), { classe: "milhas-voa carimbo", texto: "POUSOU", html: "" });
  m.r('celebrar(3, { texto: "Caixa vazia, mente limpa", aviao: true })');
  const d = voou();
  assert.equal(d.classe, "milhas-voa decola");
  assert.equal(d.html, `<span class="decola-aviao" aria-hidden="true">${m.r("ICO.aviao")}</span><span>Caixa vazia, mente limpa</span>`);
  m.r('celebrar(2, { texto: "+250 milhas" })');
  assert.deepEqual(voou(), { classe: "milhas-voa", texto: "+250 milhas", html: "" });
  // quem celebra pede o efeito certo
  m.r("var __pedidos = []; celebrar = (n, o) => { __pedidos.push(o || {}); }");
  m.r('PV.planos.get("p").estado = "em_voo"; pousarAgora("p"); procResolverComRetorno("pr"); abrirTriagem(); triar("lixo", "e")');
  m.r('procDepoisDeJuntar({ lista: "entrada", abrir: false, itemId: "x" }, { id: "pr", titulo: "Pr" })');
  assert.deepEqual(m.r("__pedidos.map(o => [o.texto, !!o.carimbo, !!o.aviao])"),
    [["POUSOU", true, false], ["RESOLVIDO", true, false], ["Caixa vazia, mente limpa", false, true], ["Caixa vazia, mente limpa", false, true]]);
  const css = readFileSync(new URL("../src/estilo.css", import.meta.url), "utf8");
  for (const regra of [".milhas-voa.carimbo", "@keyframes carimbo", ".milhas-voa.decola", ".decola-aviao", "@keyframes decola-aviao"]) assert.ok(css.includes(regra), regra);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?#confete, \.milhas-voa \{ display: none !important; \}/, "movimento reduzido: nada disso aparece");
});
