// Varios lugares por tarefa: leitura, escrita, filtros, grade, registro e ficha.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { carregar } from "./apoio-telas.mjs";

const RAIZ = new URL("../src/", import.meta.url);
/* relogio de mentira: 10/12/2026, 12:00 (quinta), so as contas */
function mundo({ itens = [] } = {}) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  for (const [id, c] of itens) r(`PV.itens.set(${JSON.stringify(id)}, novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: 1 }, c))}))`);
  return { r };
}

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
  const { r } = mundo();
  r('PV.cfg = { "local.rua": null }');
  assert.deepEqual(r('lugaresVivos({ contexto: "carro", contextos: ["carro", "rua"] })'), ["carro"]);
  assert.equal(r('nomesDosLugares({ contexto: "carro", contextos: ["carro", "casa"] })'), "No carro · Em casa");
  assert.equal(r('nomesDosLugares({ contexto: "rua", contextos: ["rua"] })'), "");
});

test("cabeNoLocal: um dos lugares basta; sem lugar vivo passa", () => {
  const { r } = mundo();
  const c = { contexto: "casa", contextos: ["casa", "carro"] };
  assert.equal(r(`cabeNoLocal(${JSON.stringify(c)}, "carro")`), true);
  assert.equal(r(`cabeNoLocal(${JSON.stringify(c)}, "pc")`), false);
  assert.equal(r('cabeNoLocal({ contexto: "" }, "pc")'), true);
});

test("a etiqueta junta os lugares e o filtro das Proximas pega qualquer um", () => {
  const m = carregar({ itens: [
    { id: "a", titulo: "Item a", lista: "proximas", plano: null, escala: null, contexto: "casa", contextos: ["casa", "carro"] },
    { id: "b", titulo: "Item b", lista: "proximas", plano: null, escala: null, contexto: "pc", contextos: ["pc"] },
    { id: "c", titulo: "Item c", lista: "proximas", plano: null, escala: null }] });
  m.r('T.rota = "acoes"; T.sub = "proximas"; T.ctx = "carro"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes("Item a") && !h.includes("Item b") && !h.includes("Item c"));
  assert.ok(h.includes('<span class="etq">Em casa · No carro</span>'));
});

test("ficha: marcar dois lugares e salvar grava os dois", async () => {
  const m = carregar({ itens: [{ id: "a", titulo: "Item a", lista: "proximas", plano: null, escala: null }] });
  m.r('abrirEdicao("a")');
  assert.ok(m.html().includes('data-acao="ficha-ctx"') && !m.html().includes("<select id=\"e-ctx\""));
  m.r('ACOES_TRIAGEM["ficha-ctx"]({ c: "carro" }); ACOES_TRIAGEM["ficha-ctx"]({ c: "rua" })');
  m.preencher({ "e-titulo": "Item a", "e-nota": "", "e-lista": "proximas", "e-min": "", "e-quem": "", "e-quando": "", "e-dia": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" });
  m.semTrava(); await m.r('salvarItem("a")');
  assert.deepEqual([m.it("a").contexto, m.it("a").contextos], ["carro", ["carro", "rua"]]);
  // desmarcar um deles
  m.r('abrirEdicao("a"); ACOES_TRIAGEM["ficha-ctx"]({ c: "carro" })');
  m.semTrava(); await m.r('salvarItem("a")');
  assert.deepEqual([m.it("a").contexto, m.it("a").contextos], ["rua", ["rua"]]);
});

test("ficha: salvar sem mexer no Onde mantem o id do local apagado e a lista inteira", async () => {
  const m = carregar({ itens: [{ id: "a", titulo: "Item a", lista: "proximas", plano: null, escala: null, contexto: "rua", contextos: ["rua", "carro"] }] });
  m.r('PV.cfg = { "local.rua": null }; abrirEdicao("a")');
  m.preencher({ "e-titulo": "Novo", "e-nota": "", "e-lista": "proximas", "e-min": "", "e-quem": "", "e-quando": "", "e-dia": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" });
  m.semTrava(); await m.r('salvarItem("a")');
  assert.deepEqual([m.it("a").titulo, m.it("a").contexto, m.it("a").contextos], ["Novo", "rua", ["rua", "carro"]]);
});

test("triagem com dois lugares grava os dois", async () => {
  const m = carregar({ itens: [{ id: "a", titulo: "Item a", lista: "entrada", plano: null, escala: null }] });
  m.r('abrirTriagem("a"); ACOES_TRIAGEM["tri-ctx"]({ c: "carro" }); ACOES_TRIAGEM["tri-ctx"]({ c: "rua" })');
  assert.deepEqual(m.r("folhaAtual.Tr.ctxs"), ["carro", "rua"]);
  m.r('ACOES_TRIAGEM["tri-ctx"]({ c: "rua" })');
  assert.deepEqual(m.r("folhaAtual.Tr.ctxs"), ["carro"]);
  m.r('ACOES_TRIAGEM["tri-ctx"]({ c: "rua" })');
  await m.r('gravarEscolhaDaTriagem(PV.itens.get("a"), folhaAtual.Tr, "hoje", false)');
  assert.deepEqual([m.it("a").contexto, m.it("a").contextos], ["carro", ["carro", "rua"]]);
});

test("avisoDaGrade nao avisa quando um dos lugares cabe no bloco", () => {
  const { r } = mundo();
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", ["casa", "carro"])'), "");
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", ["casa"])'), "13:00 cai em Escola e almoço: ali só cabe tarefa No carro");
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", [])'), "13:00 cai em Escola e almoço: ali só cabe tarefa No carro");
});

test("congestionamento conta a tarefa de varios lugares no bloco de um deles, uma vez so", () => {
  assert.equal(mundo({ itens: [["a", { minutos: 120, contexto: "casa", contextos: ["casa", "carro"], prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())"), null);
  const c = mundo({ itens: [["a", { minutos: 300, contexto: "casa", contextos: ["casa", "carro"], prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())");
  assert.ok(c && c.esforco === 300);
  assert.equal(mundo({ itens: [["a", { minutos: 150, contexto: "casa", contextos: ["casa", "carro"], prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())"), null);
});

test("registro: mudar os lugares gera uma frase so", () => {
  const m = carregar();
  const f = campos => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, null, Date.now())`);
  assert.deepEqual(f({ contextos: [["carro"], ["carro", "rua"]] }), ["Mudou onde: No carro → No carro · Na rua"]);
  assert.deepEqual(f({ contexto: ["carro", "rua"], contextos: [["carro"], ["rua"]] }), ["Mudou onde: No carro → Na rua"]);
  assert.deepEqual(f({ contexto: [null, "pc"], contextos: [null, ["pc"]] }), ["Mudou onde: Qualquer lugar → No PC"]);
  assert.deepEqual(f({ contexto: ["carro", null] }), ["Mudou onde: No carro → Qualquer lugar"]);
});

test("hangar: tarefas abertas num local contam as de varios lugares", () => {
  const m = carregar({ itens: [
    { id: "a", titulo: "a", lista: "proximas", plano: null, escala: null, contexto: "casa", contextos: ["casa", "carro"] },
    { id: "b", titulo: "b", lista: "proximas", plano: null, escala: null, contexto: "carro", contextos: ["carro"] }] });
  assert.equal(m.r('tarefasAbertasNoLocal("carro")'), 2);
  assert.equal(m.r('tarefasAbertasNoLocal("casa")'), 1);
});

test("registro: local apagado nao mostra id cru e sem local vivo vale Qualquer lugar", () => {
  const m = carregar();
  m.r('PV.cfg = { "local.rua": null }');
  const f = (campos, atual = null) => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, ${JSON.stringify(atual)}, Date.now())`);
  assert.deepEqual(f({ contexto: ["rua", "casa"], contextos: [["rua"], ["casa"]] }), ["Mudou onde: Qualquer lugar → Em casa"]);
  assert.deepEqual(f({ contexto: ["rua", "casa"], contextos: [["rua", "carro"], ["casa"]] }), ["Mudou onde: No carro → Em casa"]);
  assert.deepEqual(f({ contexto: ["rua", "casa"] }), ["Mudou onde: Qualquer lugar → Em casa"], "linha antiga so com contexto");
  assert.deepEqual(f({ contexto: ["casa", "rua"] }), ["Mudou onde: Em casa → Qualquer lugar"]);
});

test("registro: cada lado da frase segue a regra do lugaresDe, sem olhar a tarefa de hoje", () => {
  const m = carregar();
  const f = (campos, atual) => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, ${JSON.stringify(atual)}, Date.now())`);
  // um app velho trocou o contexto para pc e deixou a lista velha; depois a ficha nova marcou rua
  assert.deepEqual(f({ contextos: [["carro", "rua"], ["pc", "rua"]] }, { contexto: "celular" }), ["Mudou onde: No PC → No PC · Na rua"]);
  assert.deepEqual(f({ contextos: [["carro"], ["carro", "rua"]] }, { contexto: "celular" }), ["Mudou onde: No carro → No carro · Na rua"]);
});

test("novoItem com contexto e sem contextos guarda o invariante", () => {
  const { r } = mundo();
  assert.deepEqual(r('(({ contexto, contextos }) => ({ contexto, contextos }))(novoItem({ contexto: "celular" }))'), { contexto: "celular", contextos: ["celular"] });
  assert.deepEqual(r('(({ contexto, contextos }) => ({ contexto, contextos }))(novoItem({}))'), { contexto: "", contextos: [] });
  assert.deepEqual(r('novoItem({ contexto: "casa", contextos: ["casa", "carro"] }).contextos'), ["casa", "carro"]);
});

test("criacao rapida das Proximas grava contexto e contextos pelo formulario", () => {
  const FORMS = (() => { const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"); return f.slice(f.indexOf("const novoDaLinha"), f.indexOf("  aguardando: f =>")); })();
  const m = carregar();
  m.r(`var novoDaLinha, FORMS; ${FORMS.replace(/^const FORMS = \{/m, "FORMS = {").replace(/^const novoDaLinha/m, "novoDaLinha")}};`);
  m.r('T.ctx = "carro"; FORMS.proximas({ t: { value: "x" } })');
  let it = m.r('[...PV.itens.values()].find(i => i.titulo === "x")');
  assert.deepEqual([it.contexto, it.contextos], ["carro", ["carro"]]);
  m.r('PV.cfg = { "local.rua": null }; T.ctx = "rua"; FORMS.proximas({ t: { value: "y" } })');
  it = m.r('[...PV.itens.values()].find(i => i.titulo === "y")');
  assert.deepEqual([it.contexto, it.contextos], ["", []]);
});
