// Listas compartilhadas: de quem e cada lista e cada item (src/compartilhar.js). So regras, sem tela e sem banco.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const RETRATO = { dono: "u2", lista: "l9", convidado: "u1", estado: "aceito", nome_lista: "Compras", ver: "quadro", colunas: null, mudado: 1 };
const PESSOAS = [["u2", { nome: "Bia", email: "bia@exemplo.com" }], ["u1", { nome: "Ana", email: "ana@exemplo.com" }]];
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "colecao", colecao: "l9" }, mais);
function mundo({ comp = [RETRATO], cfg = {}, itens = [], donos = {} } = {}) {
  const m = carregar({ itens: itens.map(i => Object.assign({ plano: null, escala: null }, i)) });
  m.r(`PV.cfg = ${J(cfg)}; PV.compartilhamentos = ${J(comp)}; PV.pessoas = new Map(${J(PESSOAS)});
    PV.donoDe = new Map(${J(Object.entries(donos))})`);
  return m;
}

test("lista aceita aparece com o dono e o retrato", () => {
  const m = mundo();
  assert.deepEqual(m.r("listasDeOutros()").map(({ id, nome, ver, dono, deOutro, relembrar, ordem }) => ({ id, nome, ver, dono, deOutro, relembrar, ordem })),
    [{ id: "l9", nome: "Compras", ver: "quadro", dono: "u2", deOutro: true, relembrar: false, ordem: 100 }]);
  assert.equal(mundo({ comp: [{ ...RETRATO, estado: "convite" }] }).r("listasDeOutros().length"), 0);
  assert.equal(mundo({ comp: [{ ...RETRATO, convidado: "u3" }] }).r("listasDeOutros().length"), 0);
});

test("umdia nunca vem de outro", () => {
  assert.equal(mundo({ comp: [{ ...RETRATO, lista: "umdia" }] }).r("listasDeOutros().length"), 0);
});

test("id repetido: vale a minha", () => {
  const m = mundo({ cfg: { "lista.l9": { nome: "Minha", ordem: 1 } } });
  assert.equal(m.r("listasDeOutros().length"), 0);
  const l9 = m.r("listasVisiveis()").filter(l => l.id === "l9");
  assert.equal(l9.length, 1);
  assert.equal(l9[0].nome, "Minha");
  assert.equal(l9[0].deOutro, undefined);
  assert.equal(m.r("ehListaDeOutro('l9')"), false);
});

test("relembrar e ordem sao meus", () => {
  const m = mundo({ cfg: { "listaDeOutro.l9": { relembrar: true, ordem: 3 } } });
  const l = m.r("listasDeOutros()")[0];
  assert.equal(l.relembrar, true);
  assert.equal(l.ordem, 3);
  assert.equal(m.r("listaPorId('l9').dono"), "u2");
  assert.equal(m.r("donoDaLista('l9')"), "u2");
  assert.equal(m.r("ehListaDeOutro('l9')"), true);
});

test("item alheio fica na lista dele e nunca em Um dia", () => {
  const m = mundo({ itens: [item("a"), item("b", { colecao: "sumiu" })], donos: { a: "u2" } });
  assert.equal(m.r("listaDoItem(PV.itens.get('a'))"), "l9");
  assert.equal(m.r("listaDoItem(PV.itens.get('b'))"), "umdia");  // meu, com a lista sumida: como hoje
  const sem = mundo({ comp: [], itens: [item("a")], donos: { a: "u2" } });
  assert.equal(sem.r("listaDoItem(PV.itens.get('a'))"), "");
});

test("listaArvore da lista alheia", () => {
  const m = mundo({ itens: [item("a", { ordemLista: 2 }), item("b", { ordemLista: 1 }), item("c", { dentroDe: "b" })], donos: { a: "u2", b: "u2", c: "u2" } });
  const arv = m.r("listaArvore('l9')");
  assert.deepEqual(arv.raizes.map(n => n.it.id), ["b", "a"]);
  assert.deepEqual(arv.raizes[0].filhos.map(n => n.it.id), ["c"]);
});

test("membros", () => {
  const dono = mundo({ comp: [{ ...RETRATO, dono: "u1", convidado: "u2" }, { ...RETRATO, dono: "u1", convidado: "u4", estado: "convite" }, { ...RETRATO, dono: "u1", convidado: "u5", estado: "saiu" }],
    cfg: { "lista.l9": { nome: "Minha" } } });
  assert.deepEqual(dono.r("membrosDaLista('l9')"), [{ id: "u2", nome: "Bia", estado: "aceito" }, { id: "u4", nome: "alguém", estado: "convite" }]);
  const conv = mundo({ comp: [RETRATO, { ...RETRATO, convidado: "u4" }] });
  conv.r("PV.pessoas.set('u4', { nome: 'Caio', email: '' })");
  assert.deepEqual(conv.r("membrosDaLista('l9')"), [{ id: "u2", nome: "Bia", estado: "dono" }, { id: "u4", nome: "Caio", estado: "aceito" }]);
  assert.deepEqual(mundo().r("membrosDaLista('xx')"), []);
});

test("convites para mim", () => {
  const m = mundo({ comp: [{ ...RETRATO, estado: "convite" }, { ...RETRATO, lista: "l8", convidado: "u3", estado: "convite" }] });
  assert.deepEqual(m.r("convitesParaMim()"), [{ dono: "u2", lista: "l9", nome: "Compras", deNome: "Bia" }]);
});

test("esquecer as listas que sairam", () => {
  const m = mundo({ itens: [item("a"), item("b", { colecao: "sumiu" })], donos: { a: "u2" } });
  assert.equal(m.r("esquecerListasQueSairam()"), 0);
  m.r("PV.compartilhamentos[0].estado = 'saiu'");
  assert.equal(m.r("esquecerListasQueSairam()"), 1);
  assert.equal(m.r("PV.itens.has('a')"), false);
  assert.equal(m.r("PV.donoDe.has('a')"), false);
  assert.equal(m.r("PV.itens.has('b')"), true);
});

test("itemComum e nome desconhecido", () => {
  const m = mundo();
  assert.equal(m.r("nomeDaPessoa('zzz')"), "alguém");
  assert.equal(m.r("nomeDaPessoa('u2')"), "Bia");
  assert.equal(m.r("itemComum({ lista: 'colecao', colecao: 'l9' })"), true);
  assert.equal(m.r("itemComum({ lista: 'colecao', colecao: '' })"), false);
  assert.equal(m.r("itemComum({ lista: 'lixo', eraItem: true, colecao: 'l9' })"), true);
  assert.equal(m.r("itemComum({ lista: 'lixo', colecao: 'l9' })"), false);
  assert.equal(m.r("itemComum({ lista: 'proximas', colecao: 'l9' })"), false);
});
