// Testes das rotas (src/rotas.js): fabrica, cfg, heranca e milhas. So dados, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);

function mundo({ planos = [], itens = [], cfg = {} } = {}) {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext("var acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);", ctx);  // o do nucleo.js, que precisa da tela
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  r(`PV.cfg = ${JSON.stringify(cfg)}`);
  planos.forEach((p, k) => r(`PV.planos.set(${JSON.stringify(p.id)}, ${JSON.stringify(Object.assign({ destino: p.id, escalas: [], chega: [], estado: "em_voo", criado: k }, p))})`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, ${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", plano: null, escala: null, feitoEm: null, criado: k }, i))})`));
  return { r, p: id => `PV.planos.get(${JSON.stringify(id)})`, i: id => `PV.itens.get(${JSON.stringify(id)})` };
}

test("rotas de fabrica", () => {
  const { r } = mundo();
  assert.deepEqual(r("rotas().map(x => x.nome)"), ["Trabalho", "Família", "Saúde", "Pessoal"]);
  assert.ok(r("rotas()").every(x => x.peso === 2));
});

test("rota do cfg substitui a de fabrica e null apaga", () => {
  const { r } = mundo({ cfg: { "rota.saude": { nome: "Saúde", peso: 3, ordem: 3, subs: [{ id: "ex", nome: "Exames" }] }, "rota.pessoal": null, "rota.lixo": 5 } });
  const saude = r(`rotaPorId("saude")`);
  assert.equal(saude.peso, 3);
  assert.equal(saude.subs.length, 1);
  assert.equal(r(`rotaPorId("pessoal")`), null);
  assert.equal(r(`rotas().some(x => x.id === "lixo")`), false);
});

test("rota apagada vale como sem rota", () => {
  const { r, i } = mundo({ cfg: { "rota.pessoal": null }, itens: [{ id: "a", rota: "pessoal" }] });
  assert.equal(r(`rotaDoItem(${i("a")})`), null);
});

test("heranca: item, voo, destino final pela cadeia chega", () => {
  const { r, i } = mundo({
    planos: [{ id: "v", chega: [{ plano: "f", escala: null }] }, { id: "f", final: true, rota: "saude" }],
    itens: [{ id: "a", plano: "v" }, { id: "b", plano: "v", rota: "trabalho" }],
  });
  assert.equal(r(`rotaDoItem(${i("a")})`), "saude");
  assert.equal(r(`rotaDoItem(${i("b")})`), "trabalho");
});

test("heranca termina em circulo", () => {
  const { r, p } = mundo({ planos: [{ id: "a", chega: [{ plano: "b", escala: null }] }, { id: "b", chega: [{ plano: "a", escala: null }] }] });
  assert.equal(r(`rotaDoPlano(${p("a")})`), null);
});

test("rumo antigo", () => {
  const { r, p } = mundo({ planos: [{ id: "x", rumo: "Família" }] });
  assert.equal(r(`rotaDoRumo(" saúde ")`), "saude");
  assert.equal(r(`rotaDoRumo("SAUDE")`), "saude");
  assert.equal(r(`rotaDoRumo("Crescer a empresa")`), null);
  assert.equal(r(`rotaDoPlano(${p("x")})`), "familia");
});

test("completarRota so preenche quando falta", () => {
  const { r } = mundo();
  assert.equal(r(`completarRota({ rumo: "Trabalho" }).rota`), "trabalho");
  assert.equal(r(`completarRota({ rumo: "Trabalho", rota: "saude" }).rota`), "saude");
});

test("sub de outra rota nao vale", () => {
  const { r, i } = mundo({ cfg: { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex", nome: "Exames" }] } },
    itens: [{ id: "a", rota: "trabalho", sub: "ex" }, { id: "b", rota: "saude", sub: "ex" }] });
  assert.equal(r(`subDoItem(${i("a")})`), null);
  assert.equal(r(`subDoItem(${i("b")})`).nome, "Exames");
});

test("milhas", () => {
  const { r } = mundo();
  assert.equal(r("milhasDe({})"), 250);
  assert.equal(r("milhasDe({ milhas: 500 })"), 500);
  assert.deepEqual([100, 250, 500].map(m => r(`baseDasMilhas(${m})`)), [1, 2, 4]);
  assert.equal(r("pesoDaRota(null)"), 2);
});

test("rota vazia (Sem rota escolhido) ganha do rumo antigo, mas a heranca pela cadeia continua", () => {
  const { r } = mundo({ planos: [{ id: "a", destino: "A", rota: "familia" }, { id: "b", destino: "B", rota: "", rumo: "Saúde" }, { id: "c", destino: "C", rota: "", rumo: "Saúde", chega: [{ plano: "a", escala: null }] }] });
  assert.equal(r('completarRota({ rota: "", rumo: "Saúde" }).rota'), "");
  assert.equal(r('completarRota({ rota: null, rumo: "Saúde" }).rota'), "saude");
  assert.equal(r('rotaDoPlano(PV.planos.get("b"))'), null);
  assert.equal(r('rotaDoPlano(PV.planos.get("c"))'), "familia");
});

test("rumo antigo casa tambem com o nome de fabrica de uma rota renomeada", () => {
  const { r, p } = mundo({ cfg: { "rota.trabalho": { nome: "Empresa", peso: 2, ordem: 1, subs: [] } }, planos: [{ id: "x", rumo: "Trabalho" }] });
  assert.deepEqual([r(`rotaDoRumo("Trabalho")`), r(`rotaDoRumo(" TRABALHO ")`), r(`rotaDoRumo("Empresa")`)], ["trabalho", "trabalho", "trabalho"]);
  assert.equal(r(`rotaDoPlano(${p("x")})`), "trabalho");
  assert.equal(r(`completarRota({ rumo: "Trabalho" }).rota`), "trabalho");
  assert.equal(mundo({ cfg: { "rota.saude": { nome: "Corpo", peso: 2, ordem: 3, subs: [] } } }).r(`rotaDoRumo("saude")`), "saude", "sem acento e sem caixa, como antes");
  assert.equal(mundo({ cfg: { "rota.trabalho": null } }).r(`rotaDoRumo("Trabalho")`), null, "a rota apagada nao volta pelo nome de fabrica");
  const outra = mundo({ cfg: { "rota.trabalho": { nome: "Empresa", peso: 2, ordem: 1, subs: [] }, "rota.novo": { nome: "Trabalho", peso: 2, ordem: 5, subs: [] } } });
  assert.equal(outra.r(`rotaDoRumo("Trabalho")`), "novo", "o nome de agora vale antes do nome de fabrica");
});

test("locais de fabrica: os 6 de sempre, em ordem, na forma [id, nome]", () => {
  const { r } = mundo();
  assert.deepEqual(r("locais()"), [["pc", "No PC"], ["celular", "No celular"], ["empresa", "Na empresa"], ["rua", "Na rua"], ["casa", "Em casa"], ["carro", "No carro"]]);
  assert.deepEqual(r("LOCAIS_DE_FABRICA.map(l => l.ordem)"), [1, 2, 3, 4, 5, 6]);
  assert.equal(r('localVivo("rua")'), true);
  assert.equal(r('localVivo("nada")'), false);
  assert.equal(r('localVivo("")'), false);
});

test("local do cfg: renomeia, cria depois do ultimo e null apaga; lixo nao entra", () => {
  const { r } = mundo({ cfg: { "local.rua": { nome: "Na estrada", ordem: 4 }, "local.sitio": { nome: "No sítio", ordem: 7 }, "local.carro": null, "local.pc": 5, "local.x": "lixo" } });
  assert.deepEqual(r("locais()"), [["celular", "No celular"], ["empresa", "Na empresa"], ["rua", "Na estrada"], ["casa", "Em casa"], ["sitio", "No sítio"]]);
  assert.equal(r('localVivo("carro")'), false);
  assert.equal(r('localVivo("pc")'), false, "valor que nao e objeto conta como apagado, como nas rotas");
  assert.equal(r('localVivo("sitio")'), true);
});

test("contextosVivos tira os locais apagados e deixa o resto", () => {
  const { r } = mundo({ cfg: { "local.carro": null } });
  assert.deepEqual(r('contextosVivos(["carro", "casa"])'), ["casa"]);
  assert.deepEqual(r('contextosVivos(["carro"])'), []);
  assert.deepEqual(r("contextosVivos(undefined)"), []);
});

/* ---------- varios lugares por tarefa (vindos de lugares.test.mjs, que saiu na 4.0) ---------- */
test("lugaresDe: o app velho que muda o contexto manda", () => {
  const { r } = mundo();
  assert.deepEqual(r('lugaresDe({ contexto: "pc", contextos: ["carro", "rua"] })'), ["pc"]);
  assert.deepEqual(r('lugaresDe({ contexto: "", contextos: ["carro"] })'), []);
  assert.deepEqual(r('lugaresDe({ contexto: "carro" })'), ["carro"]);
  assert.deepEqual(r('lugaresDe({ contexto: "carro", contextos: ["carro", "rua"] })'), ["carro", "rua"]);
  assert.deepEqual(r('lugaresDe({})'), []);
});

test("porLugares grava os dois campos sem repetir", () => {
  const { r } = mundo();
  assert.deepEqual(r('porLugares({}, ["carro", "carro", "rua"])'), { contextos: ["carro", "rua"], contexto: "carro" });
  assert.deepEqual(r('porLugares({ contexto: "pc", contextos: ["pc"] }, [])'), { contextos: [], contexto: "" });
});

test("lugaresVivos e nomesDosLugares ignoram local apagado", () => {
  const { r } = mundo({ cfg: { "local.rua": null } });
  assert.deepEqual(r('lugaresVivos({ contexto: "carro", contextos: ["carro", "rua"] })'), ["carro"]);
  assert.equal(r('nomesDosLugares({ contexto: "carro", contextos: ["carro", "casa"] })'), "No carro · Em casa");
  assert.equal(r('nomesDosLugares({ contexto: "rua", contextos: ["rua"] })'), "");
});

test("novoItem com contexto e sem contextos guarda o invariante", () => {
  const { r } = mundo();
  assert.deepEqual(r('(({ contexto, contextos }) => ({ contexto, contextos }))(novoItem({ contexto: "celular" }))'), { contexto: "celular", contextos: ["celular"] });
  assert.deepEqual(r('(({ contexto, contextos }) => ({ contexto, contextos }))(novoItem({}))'), { contexto: "", contextos: [] });
  assert.deepEqual(r('novoItem({ contexto: "casa", contextos: ["casa", "carro"] }).contextos'), ["casa", "carro"]);
});

/* ---------- milhas voadas (4.3): fora de plano 50; o marcado vale sempre; a mae voa a soma dos passos ---------- */
test("milhasVoadas: sem plano e sem milhas 50; marcado vale; com plano 250; passo de mae com plano 250; mae com passos 0", () => {
  const { r, i } = mundo({ planos: [{ id: "p" }], itens: [{ id: "solta" }, { id: "g", milhas: 500 }, { id: "pl", plano: "p" }, { id: "m", plano: "p" },
    { id: "f1", pai: "m", ordem: 0 }, { id: "f2", pai: "m", ordem: 1, milhas: 100 }, { id: "ms" }, { id: "s1", pai: "ms", ordem: 0 }, { id: "arq" }] });
  const v = id => r(`milhasVoadas(${i(id)})`);
  assert.equal(v("solta"), 50);
  assert.equal(v("g"), 500);
  assert.equal(v("pl"), 250);
  assert.equal(v("f1"), 250, "o passo herda o plano da mae");
  assert.equal(v("f2"), 100);
  assert.equal(v("m"), 0, "a mae com passos");
  assert.equal(v("ms"), 0);
  assert.equal(v("s1"), 50, "passo de mae sem plano");
  assert.equal(r(`planoDe(${i("f1")})`), "p");
  assert.equal(r(`planoDe(${i("solta")})`), null);
  assert.equal(r(`milhasDe(${i("solta")})`), 250, "milhasDe nao muda: a torre e os planos seguem com ele");
});

test("milhasVoadas: a mae no arquivo com os passos no arquivo tambem vale 0; um conjunto de maes montado uma vez serve a muitas", () => {
  const { r, i } = mundo({ itens: [{ id: "x" }] });
  r(`PV.arquivo = [novoItem({ id: "am", lista: "feito", feitoEm: 5 }), novoItem({ id: "a1", pai: "am", ordem: 0, lista: "feito", feitoEm: 5 }), novoItem({ id: "al", pai: "am", ordem: 1, lista: "lixo" })]`);
  assert.equal(r(`milhasVoadas(PV.arquivo[0])`), 0);
  assert.equal(r(`milhasVoadas(PV.arquivo[1])`), 50);
  assert.equal(r(`milhasVoadas(${i("x")})`), 50);
  assert.equal(r(`(() => { const maes = idsDeMaes([...PV.itens.values(), ...PV.arquivo]); return [milhasVoadas(PV.arquivo[0], maes), milhasVoadas(PV.arquivo[1], maes), maes.size]; })()`).join(), "0,50,1");
  assert.equal(r(`milhasVoadas(PV.arquivo[0], [])`), 50, "uma lista de itens sem passos: nao e mae");
});
