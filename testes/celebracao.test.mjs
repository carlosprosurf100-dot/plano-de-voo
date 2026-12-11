// As regras puras das celebracoes (src/celebracao.js) e os efeitos (src/efeitos.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { carregar } from "./apoio-telas.mjs";

/* celebracao.js sozinho: ele e puro e carrega antes do nucleo */
function puro() {
  const ctx = vm.createContext({});
  vm.runInContext("globalThis.milhasDe = i => (i && [100, 250, 500].includes(i.milhas) ? i.milhas : 250);", ctx);  // a de rotas.js, que carrega antes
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

test("milhasDoDia soma as milhas das feitas hoje (sem milhas vale 250)", () => {
  const { milhasDoDia } = puro(), hoje = "2026-12-11";
  const itens = [{ id: "a", milhas: 500, feitoEm: dia(hoje) }, { id: "b", milhas: 100, feitoEm: dia(hoje, 8) }, { id: "c", feitoEm: dia("2026-12-10") }, { id: "d", milhas: 500 }];
  assert.equal(milhasDoDia(itens, hoje), 600);
  assert.equal(milhasDoDia([{ id: "x", feitoEm: dia(hoje) }], hoje), 250);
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
