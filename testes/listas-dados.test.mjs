// Listas: como o item de lista convive com o resto do app (src/dados.js, operacoes.js, mapa.js...): fica na memoria, nao vaza
// para as outras telas, nao da milhas e volta do lixo para o lugar certo.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const ONTEM = AGORA - 864e5;
const FILMES = { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "Ideia" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Visto" }] };
const mundo = (itens = [], cfg = { "lista.f": FILMES }) => {
  const m = carregar({ agoraEm: AGORA, itens: itens.map(i => Object.assign({ plano: null, escala: null }, i)) });
  m.r(`PV.cfg = ${J(cfg)}`);
  return m;
};
/* a ultima gravacao do item (o concluido comum sai da memoria e vai para o arquivo) */
const gravado = (m, id) => m.r("__gravou").filter(g => g[0] === "item" && g[1].id === id).pop()[1];
const ids = lista => lista.map(i => i.id);

test("guardado no aparelho: o item de lista e o ticado de lista ficam na memoria", () => {
  const m = mundo();
  const fica = c => m.r(`ficaNaMemoria(${J(c)})`);
  assert.equal(fica({ lista: "colecao", colecao: "f" }), true);
  assert.equal(fica({ lista: "feito", colecao: "f", feitoEm: 1 }), true);
  assert.equal(fica({ lista: "feito", feitoEm: 1 }), false, "concluida comum, sem plano nem lista, vai para o arquivo");
  assert.equal(fica({ lista: "lixo", colecao: "f" }), false);
});

test("Um dia concluído continua na lista", () => {
  const m = mundo([{ id: "livro", lista: "umdia", feitoEm: ONTEM }, { id: "mae", lista: "umdia", feitoEm: ONTEM },
    { id: "passo", lista: "umdia", pai: "mae", feitoEm: ONTEM }]);
  m.r("guardarConcluidas()");
  const livro = m.it("livro");
  assert.deepEqual([livro.lista, livro.colecao, livro.eraItem], ["feito", "umdia", true]);
  assert.equal(m.r(`ticadoNaLista(PV.itens.get("livro"))`), true);
  assert.equal(m.r(`listaDoItem(PV.itens.get("livro"))`), "umdia");
  const passo = gravado(m, "passo");
  assert.equal(passo.lista, "feito");
  assert.equal(passo.colecao, undefined, "passo de tarefa nao e item de lista");
  assert.equal(passo.eraItem, undefined);
});

test("item ticado de lista não é varrido e não dá milhas", () => {
  const m = mundo([{ id: "filme", lista: "colecao", colecao: "f", feitoEm: AGORA }, { id: "tarefa", lista: "proximas", feitoEm: ONTEM }]);
  assert.equal(m.r("contaComoFeita(PV.itens.get('filme'))"), false);
  assert.equal(m.r("contaComoFeita({ lista: 'feito', colecao: 'f', feitoEm: 1 })"), true);
  assert.equal(m.r("contaComoFeita({ lista: 'proximas', feitoEm: 0 })"), false);
  assert.equal(m.r(`milhasDoDia(PV.itens.values(), diaISO())`), 0);
  assert.equal(m.r(`ultimaDoDia(PV.itens.values(), diaISO())`), false);
  m.r(`PV.itens.get("tarefa").feitoEm = Date.now()`);
  assert.ok(m.r(`milhasDoDia(PV.itens.values(), diaISO())`) > 0, "controle: a tarefa comum da milhas");
  m.r(`PV.itens.get("tarefa").feitoEm = ${ONTEM}`);
  assert.deepEqual(ids(m.r("revFeitasDaSemana(Date.now())")), ["tarefa"]);
  assert.deepEqual(ids(m.r("pgFeitas()")), ["tarefa"]);
  const rotas = m.r("equilibrioDasRotas()");
  assert.equal(rotas.reduce((s, x) => s + x.milhas, 0), m.r(`milhasVoadas(PV.itens.get("tarefa"), idsDeMaes([...PV.itens.values()]))`));
  m.r("guardarConcluidas()");
  assert.deepEqual([m.it("filme").lista, m.it("filme").feitoEm], ["colecao", AGORA], "fica na lista");
  assert.equal(gravado(m, "tarefa").lista, "feito");
});

test("fora das outras telas", () => {
  const solto = { id: "filme", lista: "colecao", colecao: "f", titulo: "Filme" };
  const m = mundo([solto, Object.assign({}, solto, { id: "marcado", hoje: "2026-12-21", dia: "2026-12-21", quando: "2026-12-21T10:00", prazo: "2026-12-21" })]);
  const dia = "2026-12-21";
  assert.deepEqual(ids(m.r("listaDeHoje()")), []);
  assert.deepEqual(ids(m.r("agendados()")), []);
  for (const l of m.r("ATIVAS")) assert.deepEqual(ids(m.r(`abertos(${J(l)})`)), [], l);
  assert.equal(m.r(`mapaAberto(PV.itens.get("filme"))`), false);
  assert.deepEqual(m.r(`eventosDaAgenda(PV.itens.values(), "2026-12-01", "2026-12-31")`), []);
  assert.deepEqual(ids(m.r(`semTarefasDoDia(PV.itens.values(), ${J(dia)}, ${AGORA})`)), []);
  assert.deepEqual(ids(m.r(`semTarefasDoDia(PV.itens.values(), ${J(dia)}, ${AGORA}, true)`)), []);
  assert.deepEqual(ids(m.r(`semSemDia(PV.itens.values(), ${AGORA})`)), []);
  assert.equal(m.r(`congestionamento(${AGORA})`), null);
  for (const modo of ["hoje", "dias"]) {
    const x = m.r(`missaoAgora("", 0, "", ${J(modo)})`);
    assert.deepEqual([x.missao, x.fila], [null, []], modo);
  }
});

test("lixo e volta", () => {
  const m = mundo([{ id: "so", lista: "colecao", colecao: "f", titulo: "Filme" }, { id: "dia", lista: "umdia", titulo: "Curso" },
    { id: "sumiu", lista: "colecao", colecao: "apagada", titulo: "Velho" }, { id: "tarefa", lista: "proximas", colecao: "f", titulo: "Tarefa" },
    { id: "ticado", lista: "colecao", colecao: "f", feitoEm: AGORA }]);
  /* o lixo sai da memoria; a Memoria o poe no arquivo, de onde o Restaurar o acha */
  const ir = id => { m.r(`mandarParaOLixoComRastro(${J(id)})`); const x = gravado(m, id); m.r(`PV.arquivo.push(${J(x)})`); return x; };
  const so = ir("so");
  assert.deepEqual([so.lista, so.eraItem, so.colecao], ["lixo", true, "f"]);
  const dia = ir("dia");
  assert.deepEqual([dia.lista, dia.eraItem, dia.colecao], ["lixo", true, "umdia"], "lembra de onde veio");
  assert.equal(ir("tarefa").eraItem, undefined);
  ir("sumiu"); ir("ticado");
  const volta = id => { const x = m.r(`tirarDoLixoComPassos(${J(id)})`); return { x, it: gravado(m, id) }; };
  let v = volta("so");
  assert.deepEqual([v.it.lista, v.it.colecao, v.it.eraItem, v.it.feitoEm, v.x.paraLista], ["colecao", "f", undefined, null, "f"]);
  v = volta("dia");
  assert.deepEqual([v.it.lista, v.it.eraItem, v.x.paraLista], ["umdia", undefined, "umdia"]);
  v = volta("ticado");
  assert.deepEqual([v.it.lista, v.it.feitoEm, v.x.paraLista], ["colecao", null, "f"], "volta aberto");
  m.r(`delete PV.cfg["lista.apagada"]`);
  v = volta("sumiu");
  assert.deepEqual([v.it.lista, v.it.eraItem, v.x.paraLista], ["proximas", undefined, ""], "lista que sumiu: vai para Proximas");
  v = volta("tarefa");
  assert.deepEqual([v.it.lista, v.it.colecao, v.x.paraLista], ["proximas", "f", ""], "tarefa continua na lista, mas volta como tarefa");
});

test("o que foi para o lixo junto com o de cima volta junto, como item da lista", () => {
  const m = mundo([{ id: "pai", lista: "colecao", colecao: "f", titulo: "Pai" }, { id: "filho", lista: "lixo", colecao: "f", eraItem: true, lixoCom: "pai", dentroDe: "pai", titulo: "Filho" }]);
  m.r(`mandarParaOLixoComRastro("pai")`);
  m.r(`PV.arquivo.push(${J(gravado(m, "pai"))})`);
  m.r(`tirarDoLixoComPassos("pai")`);
  const f = gravado(m, "filho");
  assert.deepEqual([f.lista, f.lixoCom, f.eraItem], ["colecao", null, undefined]);
});

test("lembrarDaLista: so o item de Um dia, sem de cima e sem lista viva", () => {
  const m = mundo();
  const lembra = c => m.r(`var x = ${J(c)}; lembrarDaLista(x); x.colecao`);
  assert.equal(lembra({ lista: "umdia" }), "umdia");
  assert.equal(lembra({ lista: "umdia", pai: "m" }), undefined);
  assert.equal(lembra({ lista: "umdia", colecao: "f" }), "f");
  assert.equal(lembra({ lista: "proximas" }), undefined);
  assert.equal(lembra({ lista: "umdia", colecao: "sumiu" }), "umdia");
});
