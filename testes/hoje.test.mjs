// Testes da ordem do Hoje e do sinal do horario (anotacao do Carlos, 04/12/2026).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* a pagina com um relogio de mentira: agora e 10/12/2026, 12:00 */
function carregar(itens = []) {
  const elemento = () => ({ innerHTML: "", dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { body: elemento(), createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()), querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, document: documento });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "ajuda.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var desenhar = () => {}; var preencherFotos = () => {}; var Nativo = { P: null }; var imgFoto = id => "";
    var brinde = () => {}; var Banco = { item: () => {} }; PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", hoje: "2026-12-10", criado: k + 1 }, i))}))`));
  return r;
}
const ids = r => r("paraHoje().map(i => i.id)");
const as = (r, hh, mm, ss = 0) => r(`__agora = new Date(2026, 11, 10, ${hh}, ${mm}, ${ss}).getTime()`);
const faixa = (r, q) => r(`faixaDoHorario(${JSON.stringify(q)}, Date.now())`);

test("Hoje: primeiro as sem horário (sapo no topo), depois as com horário na ordem do relógio, feitas no fim", () => {
  const r = carregar([
    { id: "solta1" },
    { id: "as15", quando: "2026-12-10T15:00" },
    { id: "feita", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
    { id: "as09", quando: "2026-12-10T09:00" },
    { id: "sapo", sapo: true },
    { id: "solta2" },
    { id: "ontem", hoje: null, quando: "2026-12-09T18:00" },
    { id: "sapoComHora", sapo: true, quando: "2026-12-10T13:00" },
  ]);
  assert.deepEqual(ids(r), ["sapo", "solta1", "solta2", "ontem", "as09", "sapoComHora", "as15", "feita"]);
});

test("sinal do horário: neutro, âmbar, laranja e vermelho, com as fronteiras de 60 e 15 min", () => {
  const r = carregar();
  assert.deepEqual(faixa(r, "2026-12-10T14:00"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10T13:01"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10T13:00"), { classe: "hora-breve", texto: "em 60 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:30"), { classe: "hora-breve", texto: "em 30 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:16"), { classe: "hora-breve", texto: "em 16 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:15"), { classe: "hora-perto", texto: "em 15 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:01"), { classe: "hora-perto", texto: "em 1 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:00"), { classe: "hora-atrasada", texto: "agora" });
  assert.deepEqual(faixa(r, "2026-12-10T11:40"), { classe: "hora-atrasada", texto: "há 20 min" });
  assert.deepEqual(faixa(r, "2026-12-10T09:00"), { classe: "hora-atrasada", texto: "há 3 h" });
  assert.deepEqual(faixa(r, "2026-12-08T09:00"), { classe: "hora-atrasada", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, ""), { classe: "", texto: "" });
  as(r, 12, 0, 30);
  assert.deepEqual(faixa(r, "2026-12-10T12:01"), { classe: "hora-perto", texto: "em 1 min" });
});

test("a etiqueta da hora leva o sinal só enquanto a tarefa está aberta", () => {
  const r = carregar([{ id: "a", quando: "2026-12-10T12:30" }, { id: "b", quando: "2026-12-10T12:30", feitoEm: 1 }]);
  const a = r('etiquetas(PV.itens.get("a"))'), b = r('etiquetas(PV.itens.get("b"))');
  assert.match(a, /class="etq ceu hora-breve">hoje 12:30 · em 30 min</);
  assert.match(b, /class="etq ceu">hoje 12:30</);
});

test("a marca dos horários muda só quando algum sinal muda", () => {
  const r = carregar([{ id: "a", quando: "2026-12-10T13:00" }, { id: "solta" }]);
  as(r, 12, 20);
  const m1 = r("marcaDosHorarios()");
  as(r, 12, 20, 30);
  assert.equal(r("marcaDosHorarios()"), m1);
  as(r, 12, 44);
  const m2 = r("marcaDosHorarios()");
  assert.notEqual(m2, m1);
  as(r, 12, 46);
  const m3 = r("marcaDosHorarios()");
  assert.notEqual(m3, m2);
  assert.match(m3, /hora-perto/);
});

test("Hoje: Vence hoje no topo, depois sapo, soltas pelos pontos e com hora pelo relogio", () => {
  const r = carregar([
    { id: "prazoOntem", hoje: null, prazo: "2026-12-09" },
    { id: "solta" },
    { id: "soltaG", milhas: 500 },
    { id: "sapo", sapo: true },
    { id: "as15", quando: "2026-12-10T15:00" },
    { id: "feita", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
  ]);
  assert.deepEqual(ids(r), ["prazoOntem", "sapo", "soltaG", "solta", "as15", "feita"]);
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["prazoOntem"]);
});

test("prazo puxa para hoje sem acender a estrela, e a estrela continua pondo em hoje", () => {
  const r = carregar([{ id: "a", hoje: null, prazo: "2026-12-10" }]);
  assert.equal(r('ehDeHoje(PV.itens.get("a"))'), true);
  assert.match(r('ficha(PV.itens.get("a"))'), /data-acao="hoje"[^>]*aria-pressed="false"/);
  r('alternarHoje("a")');
  assert.equal(r('PV.itens.get("a").hoje'), "2026-12-10");
  assert.equal(r('PV.itens.get("a").prazo'), "2026-12-10");
});

test("etiqueta do prazo: venceu, vence hoje, prazo futuro e 500 milhas", () => {
  const r = carregar([
    { id: "v", prazo: "2026-12-09" }, { id: "v2", prazo: "2026-12-08" }, { id: "h", prazo: "2026-12-10" }, { id: "hp", prazo: "2026-12-10T09:00" },
    { id: "hf", prazo: "2026-12-10T15:00" }, { id: "f", prazo: "2026-12-11" }, { id: "g", milhas: 500, prazo: "2026-12-20" },
    { id: "feito", prazo: "2026-12-09", feitoEm: 5 },
  ]);
  const e = id => r(`etiquetas(PV.itens.get("${id}"))`);
  assert.match(e("v"), />venceu ontem</);
  assert.match(e("v2"), />venceu 08\/12</);
  assert.match(e("h"), />vence hoje</);
  assert.match(e("hp"), />venceu hoje</);
  assert.match(e("hf"), />vence hoje</);
  assert.match(e("f"), />prazo amanhã</);
  assert.match(e("g"), />500 milhas</);
  assert.ok(!e("feito").includes("venceu"));
});

test("passo nunca tem prazo", () => {
  const r = carregar([{ id: "a", prazo: "2026-12-11" }]);
  r('voltarAPasso(PV.itens.get("a"))');
  assert.equal(r('PV.itens.get("a").lista'), "passo");
  assert.ok(!r('PV.itens.get("a").prazo'));
});

test("prazo so, concluido hoje, continua em Hoje no grupo das feitas, no fim", () => {
  const r = carregar([
    { id: "aberta", hoje: null, prazo: "2026-12-10" },
    { id: "feitaPrazo", hoje: null, prazo: "2026-12-10", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
    { id: "feitaOntem", hoje: null, prazo: "2026-12-10", feitoEm: new Date(2026, 11, 9, 9, 0).getTime() },
  ]);
  assert.deepEqual(ids(r), ["aberta", "feitaPrazo"]);
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["aberta"]);
});

test("faixa de congestionamento aparece e some sozinha", () => {
  const quatro = ["a", "b", "c", "d"].map((id, k) => ({ id, hoje: null, minutos: 90, prazo: "2026-12-11", criado: k + 1 }));
  const r = carregar(quatro);
  r("var blocoAjustesDoCelular = () => ''");
  const texto = "Congestionamento: 6h de tarefas com prazo até amanhã, e você tem 4h livres até lá";
  const html = r("telaHoje()");
  assert.ok(html.includes(texto));
  /* o "?" fica dentro da mesma caixa, ao lado do botao que abre a folha (no celular ele caia fora da caixa) */
  assert.ok(html.includes(`<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${texto}</button><button type="button" class="ajuda" data-ajuda="congestionamento"`));
  assert.ok(html.indexOf("congest") > html.indexOf("</header>") && html.indexOf("congest") < html.indexOf('class="torre"'));
  r('PV.itens.get("a").feitoEm = Date.now(); PV.itens.get("b").feitoEm = Date.now()');
  assert.ok(!r("telaHoje()").includes("congest"));
});

test("Um dia nao e puxado pelo prazo: fica fora de Hoje e de Vence hoje, e o prazo continua guardado", () => {
  const r = carregar([
    { id: "umdiaVenceu", lista: "umdia", hoje: null, prazo: "2026-12-09" },
    { id: "umdiaHoje", lista: "umdia", hoje: null, prazo: "2026-12-10T09:00" },
    { id: "umdiaEstrela", lista: "umdia", prazo: "2026-12-09" },
    { id: "proxVenceu", hoje: null, prazo: "2026-12-09" },
  ]);
  assert.deepEqual(ids(r), ["proxVenceu", "umdiaEstrela"], "a estrela continua valendo no Um dia; o prazo, nao");
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["proxVenceu"]);
  assert.deepEqual(["umdiaVenceu", "umdiaHoje"].map(id => r(`[ehDeHoje(PV.itens.get("${id}")), venceHoje(PV.itens.get("${id}"), Date.now())]`)), [[false, false], [false, false]]);
  assert.deepEqual([r('PV.itens.get("umdiaVenceu").prazo'), r('PV.itens.get("umdiaHoje").prazo')], ["2026-12-09", "2026-12-10T09:00"]);
});
