// As regras das listas (src/listas.js): so contas sobre os dados, sem tela. As listas moram em PV.cfg["lista.<id>"].
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, esc as escala } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "colecao", colecao: "f", plano: null, escala: null }, mais);
const FILMES = { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "Ideia" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Visto" }] };
const mundo = (itens = [], cfg = { "lista.f": FILMES }, mais = {}) => {
  const m = carregar(Object.assign({ agoraEm: AGORA, itens }, mais));
  m.r(`PV.cfg = ${J(cfg)}`);
  return m;
};
const ids = lista => lista.map(i => i.id);

test("umdia existe sempre", () => {
  const m = mundo([], {});
  const l = m.r("listasCompletas()");
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].id, l[0].nome, l[0].relembrar, l[0].ver], ["umdia", "Um dia", true, "tick"]);
  assert.equal(l[0].colunas.length, 3);
  m.r(`PV.cfg = { "lista.umdia": null }`);
  assert.equal(m.r("listasCompletas()[0].nome"), "Um dia", "um null guardado nao apaga o Um dia");
  m.r(`PV.cfg = { "lista.umdia": { nome: "X" } }`);
  assert.equal(m.r("listasCompletas()[0].nome"), "Um dia", "o nome guardado e ignorado");
  m.r(`PV.cfg = { "lista.umdia": { relembrar: false } }`);
  assert.equal(m.r("listasCompletas()[0].relembrar"), false);
});

test("lista nova nasce com os padroes, em ordem, e null apaga", () => {
  const m = mundo([], { "lista.z": { nome: "Zeta", ordem: 2 }, "lista.f": FILMES, "lista.x": null, "lista.sem": { ordem: 5 } });
  const l = m.r("listasCompletas()");
  assert.deepEqual(ids(l), ["umdia", "f", "z", "sem"]);
  const z = l[2];
  assert.deepEqual([z.ver, z.relembrar], ["tick", false]);
  assert.deepEqual(z.colunas.map(c => c.nome), ["Ideia", "Em andamento", "Feito"]);
  assert.equal(m.r(`listaPorId("x")`), null);
  assert.equal(m.r(`listaPorId("f").nome`), "Filmes");
});

test("lista com dado ruim usa o padrão", () => {
  const um = { id: "a", nome: "A" };
  for (const colunas of [[um], Array.from({ length: 9 }, (_, k) => ({ id: "c" + k, nome: "C" + k })), "x", [um, { id: "", nome: "B" }]]) {
    const m = mundo([], { "lista.f": { nome: "Filmes", ver: "xyz", colunas } });
    const f = m.r(`listaPorId("f")`);
    assert.equal(f.ver, "tick");
    assert.deepEqual(f.colunas.map(c => c.nome), ["Ideia", "Em andamento", "Feito"]);
  }
  const m = mundo([], { "lista.f": { nome: "Filmes", ver: "quadro", colunas: [{ id: "a", nome: "A" }, { id: "b", nome: "B" }] } });
  assert.equal(m.r(`listaPorId("f").ver`), "quadro");
  assert.equal(m.r(`listaPorId("f").colunas.length`), 2);
});

test("quem está na lista", () => {
  const m = mundo([
    item("in"), item("lixo", { lista: "lixo" }),
    item("dia", { lista: "umdia", colecao: undefined }),
    item("filho", { lista: "umdia", colecao: undefined, pai: "dia" }),
    item("dentro", { lista: "umdia", colecao: "f" }),
    item("sumiu", { lista: "colecao", colecao: "sumida" }),
    item("tarefa-sem-lista", { lista: "proximas", colecao: "sumida" }),
    item("tarefa-de-f", { lista: "proximas", colecao: "f" }),
  ]);
  assert.deepEqual(ids(m.r(`itensDaLista("f")`)).sort(), ["dentro", "in", "tarefa-de-f"]);
  assert.deepEqual(ids(m.r(`itensDaLista("umdia")`)).sort(), ["dia", "sumiu"]);
  assert.equal(m.r(`listaDoItem(PV.itens.get("filho"))`), "", "passo de outra tarefa nao e da lista");
  assert.equal(m.r(`listaDoItem(PV.itens.get("lixo"))`), "");
  assert.equal(m.r(`listaDoItem(PV.itens.get("tarefa-sem-lista"))`), "", "tarefa de lista que sumiu e so tarefa");
  assert.equal(m.r(`listaDoItem(PV.itens.get("in"))`), "f");
});

test("situação na ordem da spec", () => {
  const plano = (id, mais = {}) => Object.assign({ id, origem: "pl", estado: "em_voo", escalas: [escala("e1")] }, mais);
  const m = mundo([
    item("pl", { lista: "aguardando", plano: "p1", antes: { lista: "aguardando" }, dia: "2027-01-10" }),
    item("rasc", { plano: "p2", antes: { lista: "colecao" } }),
    item("proc", { lista: "origem", processo: "pr1" }),
    item("it"), item("an", { lista: "referencia" }), item("ta", { lista: "proximas" }),
    item("pa", { lista: "passo", plano: "p1", escala: "e1" }),
  ], { "lista.f": FILMES }, { planos: [plano("p1"), plano("p2", { origem: "rasc", estado: "rascunho" })], processos: [{ id: "pr1", estado: "andamento" }] });
  const sit = id => m.r(`situacaoNaLista(PV.itens.get("${id}"))`);
  assert.deepEqual(["pl", "rasc", "proc", "it", "an", "ta", "pa"].map(sit), ["plano", "item", "processo", "item", "anotacao", "tarefa", "tarefa"]);
  m.r(`PV.itens.get("pl").antes = null`);
  assert.equal(sit("pl"), "tarefa", "o item que ja voltou do plano nao e plano (aqui ficou em Aguardando)");
});

test("ticado", () => {
  const plano = (estado, mais = {}) => Object.assign({ id: "p1", origem: "pl", estado, escalas: [escala("e1")] }, mais);
  const m = mundo([
    item("feito", { lista: "feito", feitoEm: 1 }), item("aberto"),
    item("pl", { plano: "p1", antes: { lista: "colecao" } }),
    item("proc", { lista: "origem", processo: "pr1" }), item("arq", { lista: "origem", processo: "pr2" }),
    item("rep", { lista: "feito", feitoEm: 1, serie: { id: "s1", data: "2026-12-20" } }),
  ], { "lista.f": FILMES, "serie.s1": { regra: { tipo: "dia" }, modelo: {}, datas: {}, inicio: "2026-12-01", ate: null, geradaAte: "2026-12-21" } },
  { planos: [plano("pousou")], processos: [{ id: "pr1", estado: "resolvido" }, { id: "pr2", estado: "arquivado" }] });
  const tic = id => m.r(`ticadoNaLista(PV.itens.get("${id}"))`);
  assert.deepEqual(["feito", "aberto", "pl", "proc", "arq"].map(tic), [true, false, true, true, false]);
  assert.equal(tic("rep"), false, "a repeticao segue: so ticada quando acabar");
  assert.equal(m.r(`marcaNaLista(PV.itens.get("rep"), ${AGORA})`), "tarefa · se repete");
  m.r(`PV.cfg["serie.s1"].ate = "2026-12-20"`);
  assert.equal(tic("rep"), true, "a serie acabou: ticada");
  assert.equal(m.r(`marcaNaLista(PV.itens.get("rep"), ${AGORA})`), "tarefa");
  m.r(`PV.planos.get("p1").estado = "em_voo"`);
  assert.equal(tic("pl"), false);
});

test("coluna mostrada", () => {
  const m = mundo([item("t", { coluna: "b" }), item("feito", { coluna: "a", feitoEm: 1, lista: "feito" }), item("velha", { coluna: "zzz" }), item("nova")]);
  const col = id => m.r(`colunaMostrada(PV.itens.get("${id}"), listaPorId("f"))`);
  assert.deepEqual(["t", "feito", "velha", "nova"].map(col), ["b", "c", "a", "a"]);
});

test("coluna mostrada: o aberto nunca fica na última, a dos feitos", () => {
  const m = mundo([item("na-ultima", { coluna: "c" }), item("no-meio", { coluna: "b" }), item("feito", { coluna: "a", feitoEm: 1, lista: "feito" })]);
  const col = id => m.r(`colunaMostrada(PV.itens.get("${id}"), listaPorId("f"))`);
  assert.deepEqual(["na-ultima", "no-meio", "feito"].map(col), ["a", "b", "c"], "aberto guardado na coluna dos feitos aparece na primeira");
  /* as colunas mudaram de ordem: a "b" virou a ultima */
  m.r(`PV.cfg["lista.f"] = Object.assign({}, PV.cfg["lista.f"], { colunas: [{ id: "a", nome: "Ideia" }, { id: "c", nome: "Visto" }, { id: "b", nome: "Vendo" }] })`);
  assert.deepEqual(["na-ultima", "no-meio", "feito"].map(col), ["c", "a", "b"]);
});

test("nada some da árvore", () => {
  const m = mundo([
    item("raiz", { ordemLista: 1 }), item("filho", { dentroDe: "raiz", ordemLista: 2 }), item("neto", { dentroDe: "filho", ordemLista: 3 }),
    item("orfao", { dentroDe: "no-lixo" }), item("no-lixo", { lista: "lixo" }),
    item("de-fora", { dentroDe: "outra-lista" }), item("outra-lista", { colecao: "g" }),
    item("a", { dentroDe: "b", criado: 10 }), item("b", { dentroDe: "a", criado: 20 }),
    item("eu", { dentroDe: "eu" }),
  ], { "lista.f": FILMES, "lista.g": Object.assign({}, FILMES, { nome: "G" }) });
  const arv = m.r(`arvoreDaLista("f")`);
  const todos = [];
  (function andar(nos) { for (const n of nos) { todos.push(n.it.id); andar(n.filhos); } })(arv);
  assert.deepEqual(todos.slice().sort(), ["a", "b", "de-fora", "eu", "filho", "neto", "orfao", "raiz"]);
  assert.equal(new Set(todos).size, todos.length);
  assert.deepEqual(ids(m.r(`itensDaLista("f")`)).slice().sort(), todos.slice().sort());
  const nivel = id => { let r = null; (function andar(nos) { for (const n of nos) { if (n.it.id === id) r = n.nivel; andar(n.filhos); } })(arv); return r; };
  assert.deepEqual(["raiz", "filho", "neto", "orfao", "de-fora", "eu"].map(nivel), [0, 1, 2, 0, 0, 0]);
  assert.deepEqual([nivel("a"), nivel("b")], [0, 1], "no circulo, o mais antigo vai para a raiz");
  assert.deepEqual(ids(m.r(`dentroNaLista("raiz")`)), ["filho", "neto"]);
  assert.deepEqual(m.r(`dentroNaLista("eu")`), []);
  assert.deepEqual(ids(m.r(`dentroNaLista("a")`)), ["b"]);
});

test("marcas", () => {
  const plano = { id: "p1", origem: "pl", estado: "em_voo", escalas: [escala("e1", { feita: true }), escala("e2")] };
  const m = mundo([
    item("dia", { lista: "proximas", dia: "2026-12-25" }), item("hora", { lista: "proximas", quando: "2026-12-25T15:00" }),
    item("prazo", { lista: "proximas", prazo: "2026-12-25" }), item("hoje", { lista: "proximas", dia: "2026-12-21" }),
    item("amanha", { lista: "proximas", prazo: "2026-12-22" }), item("nada", { lista: "proximas" }),
    item("ag", { lista: "aguardando" }), item("an", { lista: "referencia" }), item("pr", { lista: "origem", processo: "pr1" }),
    item("pa", { lista: "passo", plano: "p1", escala: "e1" }), item("pl", { plano: "p1", antes: { lista: "colecao" } }), item("solo"),
    item("ano", { lista: "proximas", dia: "2027-01-05" }),
  ], { "lista.f": FILMES }, { planos: [plano], processos: [{ id: "pr1", estado: "andamento" }] });
  const marca = id => m.r(`marcaNaLista(PV.itens.get("${id}"), ${AGORA})`);
  assert.equal(marca("dia"), "tarefa · sex, 25/12");
  assert.equal(marca("hora"), "tarefa · sex, 25/12, 15:00");
  assert.equal(marca("prazo"), "tarefa · até sex, 25/12");
  assert.equal(marca("hoje"), "tarefa · hoje");
  assert.equal(marca("amanha"), "tarefa · até amanhã");
  assert.equal(marca("nada"), "tarefa");
  assert.equal(marca("ag"), "aguardando");
  assert.equal(marca("an"), "anotação");
  assert.equal(marca("pr"), "processo");
  assert.equal(marca("pa"), "passo do plano");
  assert.equal(marca("solo"), "");
  assert.equal(marca("ano"), "tarefa · ter, 05/01/27");
  const pct = Math.round(m.r(`progressoDoPlano(PV.planos.get("p1"))`) * 100);
  assert.ok(pct > 0 && pct < 100);
  assert.equal(marca("pl"), `plano de voo · ${pct}%`);
});

test("ordem", () => {
  const m = mundo([item("a", { ordemLista: 1 }), item("b", { ordemLista: 2 }), item("c", { criado: 7 })]);
  const irmaos = `[PV.itens.get("a"), PV.itens.get("b"), PV.itens.get("c")]`;
  assert.equal(m.r(`ordemListaAoSoltar(${irmaos}, "c", "b")`), 1.5, "entre a e b");
  assert.ok(m.r(`ordemListaAoSoltar(${irmaos}, "a", null)`) > 7, "no fim: maior que o ultimo (c vale o criado)");
  assert.ok(m.r(`ordemListaAoSoltar(${irmaos}, "c", "a")`) < 1, "no comeco");
  assert.equal(m.r(`ordemListaAoSoltar(${irmaos}, "b", "c")`), null, "o mesmo lugar");
  assert.equal(m.r(`ordemListaAoSoltar(${irmaos}, "c", null)`), null, "ja esta no fim");
});

test("caminho e ordem de mostrar", () => {
  const m = mundo([item("x", { ordemLista: 5 }), item("y", { ordemLista: 5, dentroDe: "x" }), item("z", { ordemLista: 6 }), item("w", { ordemLista: 5.5, dentroDe: "x" })]);
  const cam = id => m.r(`caminhoNaLista(PV.itens.get("${id}"))`);
  assert.deepEqual(cam("y"), [5, 5]);
  assert.deepEqual(cam("z"), [6]);
  assert.equal(m.r(`compararCaminhos([5], [5, 5])`), -1);
  assert.equal(m.r(`compararCaminhos([6], [5, 9])`), 1);
  assert.equal(m.r(`compararCaminhos([5, 5], [5, 5])`), 0);
  assert.deepEqual(ids(m.r(`itensDaLista("f")`)), ["x", "y", "w", "z"], "o de cima, os de dentro, depois o proximo");
});

test("dentro de", () => {
  const m = mundo([
    item("r"), item("a", { dentroDe: "r" }), item("b", { dentroDe: "a" }), item("c", { dentroDe: "b" }), item("d", { dentroDe: "c" }),
    item("solto"), item("par", { dentroDe: "solto" }), item("g", { colecao: "g" }), item("x"),
  ], { "lista.f": FILMES, "lista.g": Object.assign({}, FILMES, { nome: "G" }) });
  const pode = (id, de) => m.r(`podeFicarDentro(${J(id)}, ${J(de)})`);
  assert.equal(pode("x", "solto"), "");
  assert.equal(pode("x", null), "", "tirar de dentro e sempre possivel");
  assert.match(pode("x", "x"), /./, "nao cabe dentro de si");
  assert.match(pode("r", "d"), /./, "nem dentro de um descendente");
  assert.match(pode("x", "g"), /./, "nem dentro de outra lista");
  assert.match(pode("x", "nao-existe"), /./);
  assert.equal(pode("x", "c"), "", "o 5o nivel cabe");
  assert.match(pode("x", "d"), /./, "o 6o nivel nao");
  assert.equal(pode("par", "b"), "", "par (com solto fora dele) sai de solto e vai para o 4o nivel");
  assert.match(pode("solto", "c"), /./, "solto leva par junto: 5o + 1 passa de 5");
});

test("endereço", () => {
  const m = mundo([]);
  const end = it => m.r(`enderecoDoItem(${J(it)})`);
  assert.equal(end({ titulo: "ver https://exemplo.com/a" }), "https://exemplo.com/a");
  assert.equal(end({ titulo: "sem", nota: "leia (https://exemplo.com/a)." }), "https://exemplo.com/a");
  assert.equal(end({ titulo: "veja http://exemplo.com/b." }), "http://exemplo.com/b");
  assert.equal(end({ titulo: "javascript:alert(1)" }), "");
  assert.equal(end({ titulo: "data:text/html,<b>oi</b>", nota: "javascript:alert(1)" }), "");
  assert.equal(end({ titulo: "nada" }), "");
  assert.equal(end({}), "");
});

test("item que esta em lista nenhuma: dentroNaLista e caminhoNaLista respondem vazio", () => {
  const m = mundo([item("solto", { lista: "proximas", colecao: undefined })]);
  assert.deepEqual(m.r(`dentroNaLista("solto")`), []);
  assert.deepEqual(m.r(`caminhoNaLista(PV.itens.get("solto"))`), []);
  assert.deepEqual(m.r(`dentroNaLista("nao-existe")`), []);
});
