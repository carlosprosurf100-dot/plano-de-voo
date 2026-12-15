// Passos com detalhes: as regras de editar, mudar a ordem, notas, links e fotos (src/subtarefas.js) e as frases do
// registro (src/registro.js). A ficha, a folha do Passo e o Dividir sao das telas (ficha.js e folhas-tarefa.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "registro.js", "ajuda.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r };
}
const S = (id, mais = {}) => Object.assign({ id, texto: id, feito: null }, mais);
const tarefa = (subs, mais = {}) => JSON.stringify(Object.assign({ id: "a", titulo: "Pagar boleto", nota: "", lista: "proximas", quando: null, feitoEm: null, fotos: [], criado: 1, subtarefas: subs }, mais));

/* ---------- regras puras ---------- */
test("editar: texto e detalhes mudam so o passo pedido; vazio nao apaga o texto; detalhes vazios tiram o campo", () => {
  const { r } = carregar();
  const it = tarefa([S("a"), S("b", { nota: "velha", fotos: ["f1"] })]);
  let o = r(`editarSubtarefa(${it}, "a", { texto: "  novo  ", nota: " ligar 0800 " })`);
  assert.deepEqual(o.map(s => [s.id, s.texto, s.nota]), [["a", "novo", "ligar 0800"], ["b", "b", "velha"]]);
  o = r(`editarSubtarefa(${it}, "a", { texto: "   " })`);
  assert.equal(o[0].texto, "a");
  o = r(`editarSubtarefa(${it}, "b", { nota: "  " })`);
  assert.equal("nota" in o[1], false);
  assert.deepEqual(o[1].fotos, ["f1"]);
  // nunca mexe no item recebido
  const { r: r2 } = carregar();
  r2(`var it0 = ${it}; var antes = JSON.stringify(it0); editarSubtarefa(it0, "b", { texto: "x", nota: "" }); moverSubtarefa(it0, "a", 1); fotosDaSubtarefa(it0, "a", ["z"]);`);
  assert.equal(r2("JSON.stringify(it0) === antes"), true);
  // passo que nao existe: copia igual
  assert.deepEqual(r(`editarSubtarefa(${it}, "zz", { texto: "x" })`).map(s => s.texto), ["a", "b"]);
});
test("mover: setas trocam com o vizinho, na ponta nada muda, e nenhum passo some ou repete", () => {
  const { r } = carregar();
  const it = tarefa([S("a"), S("b"), S("c")]);
  const o = (cod) => r(cod).map(s => s.id).join("");
  assert.equal(o(`moverSubtarefa(${it}, "b", -1)`), "bac");
  assert.equal(o(`moverSubtarefa(${it}, "b", 1)`), "acb");
  assert.equal(o(`moverSubtarefa(${it}, "a", -1)`), "abc");
  assert.equal(o(`moverSubtarefa(${it}, "c", 1)`), "abc");
  assert.equal(o(`moverSubtarefa(${it}, "zz", 1)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", 2)`), "bca");
  assert.equal(o(`moverSubtarefaPara(${it}, "c", 0)`), "cab");
  assert.equal(o(`moverSubtarefaPara(${it}, "c", 99)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", -5)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", "x")`), "abc");
  assert.equal(r(`moverSubtarefa(${tarefa([S("a", { feito: 5, nota: "n" }), S("b")])}, "a", 1)`)[1].nota, "n");  // leva o que e dele
});
test("fotos do passo: sem repetir, e vazio tira o campo", () => {
  const { r } = carregar();
  const it = tarefa([S("a", { fotos: ["f1"] }), S("b")]);
  assert.deepEqual(r(`fotosDaSubtarefa(${it}, "a", ["f1", "f2", "f2", "", 3])`)[0].fotos, ["f1", "f2"]);
  assert.equal("fotos" in r(`fotosDaSubtarefa(${it}, "a", [])`)[0], false);
  assert.deepEqual(r(`fotosDaSubtarefa(${it}, "b", ["x"])`)[1].fotos, ["x"]);
});
test("etiquetas e links: so http e https, sem a pontuacao do fim", () => {
  const { r } = carregar();
  assert.deepEqual(r(`rotulosDoPasso({ nota: "x", fotos: ["a"] })`), ["nota", "1 foto"]);
  assert.deepEqual(r(`rotulosDoPasso({ nota: "  ", fotos: ["a", "b"] })`), ["2 fotos"]);
  assert.deepEqual(r(`rotulosDoPasso({})`), []);
  assert.deepEqual(r(`linksDoTexto("veja https://a.com/x, e http://b.org. javascript:alert(1) ftp://c.com data:text/html,x https://a.com/x")`), ["https://a.com/x", "http://b.org"]);
});

/* ---------- registro ---------- */
test("registro: texto, detalhes e ordem tem frase propria; o resto continua 'Mudou os passos'", () => {
  const { r } = carregar();
  const f = (a, b) => r(`regFrasesItem({ acao: "mudou", campos: { subtarefas: [${JSON.stringify(a)}, ${JSON.stringify(b)}] } }, null, 0)`);
  const base = [S("a", { texto: "ligar" }), S("b", { texto: "pagar" })];
  assert.deepEqual(f(base, [S("a", { texto: "ligar pro banco" }), base[1]]), ["Mudou o passo: ligar → ligar pro banco"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { nota: "0800" }), base[1]]), ["Pôs detalhes no passo ligar"]);
  assert.deepEqual(f(base, [base[1], base[0]]), ["Mudou a ordem dos passos"]);
  assert.deepEqual(f(base, [...base, S("c")]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [base[0]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { feito: 5 }), base[1]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { fotos: ["x"] }), base[1]]), ["Mudou os passos"]);
  // passo novo e movido: ordem dos que ja existiam nao mudou
  assert.deepEqual(f(base, [S("c"), ...base]), ["Mudou os passos"]);
});

/* ---------- ajuda ---------- */
test("os controles novos tem ?", () => {
  const { r } = carregar();
  for (const k of ["passo", "ordempassos"]) assert.ok(r(`AJUDA.${k}[1].length`) > 30, k);
});

test("o ? do Ver passo existe", () => {
  const { r } = carregar();
  assert.ok(r("AJUDA.verpasso[1].length") > 30);
});
