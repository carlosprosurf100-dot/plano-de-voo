// O bloco "Sem data" do Hoje (src/semdata.js): quem entra, os pesos, o rodizio e o estado do aparelho.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 29, 12, 0).getTime();
const DIA = 864e5, MIN = 60000;
/* tarefa solta e recente (o apoio poe os itens de teste num plano) */
const t = (id, mais = {}) => Object.assign({ id, lista: "proximas", plano: null, escala: null, criado: AGORA - DIA }, mais);
const passo = (id, mais = {}) => Object.assign({ id, lista: "passo", criado: AGORA - DIA }, mais);
const voo = (id, mais = {}) => Object.assign({ id, estado: "em_voo", escalas: [{ id: "e1", nome: "Um", feita: false }, { id: "e2", nome: "Dois", feita: false }] }, mais);
const mundo = (itens = [], mais = {}) => carregar(Object.assign({ agoraEm: AGORA, itens }, mais));
const ids = m => m.r("candidatosSemData().map(i => i.id)").sort();
const vez = m => { const v = m.r("semDataDaVez(agora())"); return v && v.item.id; };
const outra = m => { m.r("verOutraSemData()"); return vez(m); };
const disco = (inicial) => {
  const d = new Map(inicial === undefined ? [] : [["pv:semdata", inicial]]);
  return { d, globais: { localStorage: { getItem: k => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: k => d.delete(k) } } };
};

test("entra so proximas e aguardando sem data", () => {
  const m = mundo([t("a"), t("b", { lista: "aguardando" }), t("dia", { dia: "2027-01-05" }),
    t("quando", { quando: "2027-01-05T09:00" }), t("prazo", { prazo: "2027-01-05" })]);
  assert.deepEqual(ids(m), ["a", "b"]);
});

test("fica de fora entrada um dia referencia lista lixo e concluida", () => {
  const m = mundo([t("e", { lista: "entrada" }), t("u", { lista: "umdia" }), t("r", { lista: "referencia" }),
    t("c", { lista: "colecao", colecao: "x" }), t("l", { lista: "lixo" }), t("f", { lista: "feito", feitoEm: AGORA }),
    t("pf", { feitoEm: AGORA })]);
  assert.deepEqual(ids(m), []);
});

test("estrela de hoje tira do bloco", () => {
  const m = mundo([t("a", { hoje: "2026-12-29" }), t("velha", { hoje: "2026-12-01" }), t("b")]);
  assert.deepEqual(ids(m), ["b"]);
});

test("do plano so o proximo passo sem data", () => {
  const m = mundo([passo("s2", { escala: "e2" }), passo("feito", { feitoEm: AGORA }), passo("s1"), passo("s1b"),
    passo("solto", { escala: null })], { planos: [voo("p")] });
  assert.deepEqual(ids(m), ["s1"]);
});

test("escala feita fica para tras e o passo sem escala vem por ultimo", () => {
  const feita = voo("p", { escalas: [{ id: "e1", nome: "Um", feita: true }, { id: "e2", nome: "Dois", feita: false }] });
  assert.deepEqual(ids(mundo([passo("velho"), passo("solto", { escala: null }), passo("s2", { escala: "e2" })], { planos: [feita] })), ["s2"]);
  assert.deepEqual(ids(mundo([passo("velho"), passo("solto", { escala: null })], { planos: [feita] })), ["solto"]);
});

/* passo nao guarda data: "o proximo passo tem data" e o passo que virou tarefa (virarTarefa), com o plano e a escala */
const virar = (m, id, escolha) => assert.equal(m.r(`virarTarefa(PV.itens.get(${J(id)}), ${J(escolha)})`), "");
const tresPassos = () => mundo([passo("s1"), passo("s2"), passo("s3", { escala: "e2" })], { planos: [voo("p")] });
/* tarefa do plano: fica em Proximas com o plano e a escala */
const doPlano = (id, mais = {}) => t(id, Object.assign({ plano: "p", escala: "e1" }, mais));

test("proximo passo virado tarefa com data esconde os seguintes", () => {
  const m = tresPassos();
  virar(m, "s1", { modo: "data", dia: "2027-01-05" });
  assert.deepEqual(ids(m), []);
});

test("proximo passo virado tarefa sem data e o unico do plano", () => {
  const m = tresPassos();
  virar(m, "s1", { modo: "sem" });
  assert.deepEqual(ids(m), ["s1"]);
});

test("tarefa de escala mais adiante nao entra junto do proximo passo", () => {
  assert.deepEqual(ids(mundo([passo("s1"), doPlano("t3", { escala: "e2" })], { planos: [voo("p")] })), ["s1"]);
});

test("a primeira acao do plano pode ser uma tarefa, e o passo seguinte fica de fora", () => {
  for (const lista of ["proximas", "aguardando"])
    assert.deepEqual(ids(mundo([doPlano("t1", { lista }), passo("s2")], { planos: [voo("p")] })), ["t1"], lista);
});

test("primeira acao numa lista que fica de fora: o plano nao mostra nada", () => {
  for (const lista of ["entrada", "umdia"])
    assert.deepEqual(ids(mundo([doPlano("t1", { lista }), passo("s2"), filho("f1", "t1")], { planos: [voo("p")] })), [], lista);
});

test("nota de referencia e item de lista no plano sao apoio: nao seguram o proximo passo", () => {
  for (const lista of ["referencia", "colecao"])
    assert.deepEqual(ids(mundo([doPlano("n", { lista }), passo("s2")], { planos: [voo("p")] })), ["s2"], lista);
});

test("tarefa que sobrou de escala concluida volta a seguir a lista", () => {
  const concluir = m => (m.r(`marcarEscala("p", "e1", true)`), ids(m));
  const com = (...itens) => mundo(itens, { planos: [voo("p")] });
  assert.deepEqual(concluir(com(doPlano("sobra"), passo("s2", { escala: "e2" }))), ["s2", "sobra"]);
  assert.deepEqual(concluir(com(doPlano("sobra"))), ["sobra"]);
  assert.deepEqual(concluir(com(doPlano("sobra"), filho("f1", "sobra"), passo("s2", { escala: "e2" }))), ["f1", "s2"]);
  assert.deepEqual(concluir(com(doPlano("sobra", { dia: "2027-01-05" }), filho("f1", "sobra"))), []);
  assert.deepEqual(concluir(com(doPlano("solta", { escala: null }), passo("s2", { escala: "e2" }))), ["s2"]);
});

test("o passo de uma tarefa do plano conta como do plano", () => {
  const com = (...itens) => ids(mundo(itens, { planos: [voo("p")] }));
  assert.deepEqual(com(doPlano("t1"), filho("f1", "t1")), ["f1"]);
  assert.deepEqual(com(passo("s1"), doPlano("t3", { escala: "e2" }), filho("f3", "t3")), ["s1"]);
  assert.deepEqual(com(doPlano("t1", { dia: "2027-01-05" }), filho("f1", "t1"), passo("s2")), []);
});

test("tarefa de plano que nao esta em voo segue a lista", () => {
  for (const estado of ["rascunho", "pousou"])
    assert.deepEqual(ids(mundo([doPlano("t1"), doPlano("t2", { escala: "e2" })], { planos: [voo("p", { estado })] })), ["t1", "t2"], estado);
});

test("plano que nao esta em voo nao entra", () => {
  const m = mundo([passo("r", { plano: "r" }), passo("x", { plano: "x" })],
    { planos: [voo("r", { estado: "rascunho" }), voo("x", { estado: "pousou" })] });
  assert.deepEqual(ids(m), []);
});

test("mae com passo aberto da lugar ao passo da vez", () => {
  const m = mundo([t("mae"), t("f1", { pai: "mae", ordem: 0 }), t("f2", { pai: "mae", ordem: 1 })]);
  assert.deepEqual(ids(m), ["f1"]);
  const datado = mundo([t("mae"), t("f1", { pai: "mae", ordem: 0, dia: "2027-01-05" }), t("f2", { pai: "mae", ordem: 1 })]);
  assert.deepEqual(ids(datado), []);
  const umdia = mundo([t("mae"), t("f1", { pai: "mae", ordem: 0, lista: "umdia" }), t("f2", { pai: "mae", ordem: 1 })]);
  assert.deepEqual(ids(umdia), []);
});

test("passo de mae com estrela de hoje nao entra", () => {
  const m = mundo([t("mae", { hoje: "2026-12-29" }), t("f1", { pai: "mae", ordem: 0 }), t("f2", { pai: "mae", ordem: 1 })]);
  assert.deepEqual(ids(m), []);
});

test("passo de mae com prazo futuro nao entra", () => {
  const m = mundo([t("mae", { prazo: "2027-01-05" }), t("f1", { pai: "mae", ordem: 0 }), t("b")]);
  assert.deepEqual(ids(m), ["b"]);
});

/* o passo do plano com passos dentro dele (a tarefa com passos que virou "Passo do plano") */
const filho = (id, pai, mais = {}) => t(id, Object.assign({ pai, ordem: 0 }, mais));

test("passo do plano com subpasso datado nao mostra nada", () => {
  assert.deepEqual(ids(mundo([passo("s1"), filho("f1", "s1", { dia: "2027-01-05" })], { planos: [voo("p")] })), []);
});

test("passo do plano com subpasso sem data mostra so o subpasso", () => {
  const itens = [passo("s1"), filho("f1", "s1"), filho("f2", "s1", { ordem: 1 })];
  assert.deepEqual(ids(mundo(itens, { planos: [voo("p")] })), ["f1"]);
  assert.deepEqual(ids(mundo([passo("s1", { dia: "2027-01-05" }), filho("f1", "s1")], { planos: [voo("p")] })), []);
  assert.deepEqual(ids(mundo([passo("s1"), filho("f1", "s1", { lista: "umdia" })], { planos: [voo("p")] })), []);
});

test("subpasso de plano em rascunho nao entra", () => {
  assert.deepEqual(ids(mundo([passo("s1"), filho("f1", "s1")], { planos: [voo("p", { estado: "rascunho" })] })), []);
});

test("subpasso do segundo passo do plano nao entra", () => {
  assert.deepEqual(ids(mundo([passo("s1"), passo("s2"), filho("f1", "s2")], { planos: [voo("p")] })), ["s1"]);
});

test("passo de mae de lista que fica de fora nao entra", () => {
  for (const lista of ["entrada", "umdia", "referencia", "colecao", "lixo", "feito"])
    assert.deepEqual(ids(mundo([t("mae", { lista }), filho("f1", "mae"), t("b")])), ["b"], lista);
});

test("importante e parada ha 30 dias pesam mais", () => {
  const m = mundo();
  const peso = i => m.r(`pesoSemData(${J(i)}, ${AGORA})`);
  const velha = AGORA - 30 * DIA;
  assert.equal(peso({ criado: AGORA - DIA }), 1);
  assert.equal(peso({ criado: AGORA - DIA, importante: true }), 2);
  assert.equal(peso({ criado: velha }), 2);
  assert.equal(peso({ criado: velha, mudado: AGORA - DIA }), 1);
  assert.equal(peso({ criado: velha + 1 }), 1);
  assert.equal(peso({ criado: velha, mudado: velha, importante: true }), 3);
});

test("o sorteio segue os pesos", () => {
  const m = mundo();
  const c = [{ id: "a", criado: AGORA }, { id: "b", criado: AGORA, importante: true }];
  const sai = x => m.r(`escolherSemData(${J(c)}, [], () => ${x}, ${AGORA}).id`);
  assert.equal(sai(0.33), "a");
  assert.equal(sai(0.34), "b");
  assert.equal(sai(0.999999), "b");
});

test("rodizio nao repete antes de passar todas", () => {
  const m = mundo(["a", "b", "c", "d"].map(id => t(id)));
  for (const s of [0, 0.999999]) {
    const r = m.r(`(() => { let v = []; const sai = [];
      for (let k = 0; k < 12; k++) { const e = escolherSemData(candidatosSemData(), v, () => ${s}); v = e.vistos; sai.push(e.id); }
      return sai; })()`);
    for (let k = 0; k < 12; k += 4) assert.equal(new Set(r.slice(k, k + 4)).size, 4);
    for (let k = 1; k < 12; k++) assert.notEqual(r[k], r[k - 1]);  // nem na virada da rodada
  }
});

test("a da vez fica ate pedirem outra", () => {
  const m = mundo(["a", "b", "c"].map(id => t(id)));
  const primeira = vez(m);
  assert.equal(vez(m), primeira);
  assert.equal(m.r("semDataDaVez(agora()).total"), 3);
  assert.notEqual(outra(m), primeira);
});

test("a da vez que deixa de entrar da lugar a outra", () => {
  const m = mundo(["a", "b"].map(id => t(id)));
  const primeira = vez(m);
  m.r(`PV.itens.get(${J(primeira)}).dia = "2027-01-05"`);
  assert.equal(vez(m), primeira === "a" ? "b" : "a");
});

test("nova candidata entra na rodada", () => {
  const m = mundo(["a", "b"].map(id => t(id)));
  const sai = [vez(m)];
  m.r(`PV.itens.set("n", novoItem(${J(t("n", { titulo: "n" }))}))`);
  sai.push(outra(m), outra(m));
  assert.deepEqual(sai.sort(), ["a", "b", "n"]);
});

test("o aparelho guarda a da vez e as vistas; abrir do zero segue o rodizio", () => {
  const { d, globais } = disco();
  const itens = ["a", "b", "c"].map(id => t(id));
  const sai = [0, 1, 2].map(() => vez(mundo(itens, { globais })));
  assert.deepEqual(sai.sort(), ["a", "b", "c"]);
  assert.equal(JSON.parse(d.get("pv:semdata")).vistos.length, 3);
});

test("estado do aparelho estragado vale vazio", () => {
  for (const cru of ["{", "5", "null", J({ id: 7, vistos: "a" }), J({ id: "sumiu", vistos: [1, null, "sumiu"] })]) {
    assert.equal(vez(mundo([t("a")], { globais: disco(cru).globais })), "a", cru);
  }
});

test("volta depois de 15 min fora pede outra", () => {
  const m = mundo(["a", "b"].map(id => t(id)));
  const primeira = vez(m);
  const sair = min => m.r(`sdAoMudarVisibilidade("hidden", agora()); __agora += ${min * MIN}; sdAoMudarVisibilidade("visible", agora())`);
  assert.equal(sair(14), false);
  assert.equal(vez(m), primeira);
  assert.equal(sair(15), true);
  assert.notEqual(vez(m), primeira);
});

test("a partida liga a volta para a tela", () => {
  const acoes = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8");
  assert.match(acoes, /sdAoMudarVisibilidade\(document\.visibilityState, agora\(\)\)/);
});

test("uma candidata so: ver outra mostra a mesma", () => {
  const m = mundo([t("a")]);
  assert.equal(vez(m), "a");
  assert.equal(outra(m), "a");
  assert.equal(outra(m), "a");
});

test("sem candidata: null", () => {
  const m = mundo([]);
  assert.equal(m.r("semDataDaVez(agora())"), null);
  assert.equal(m.r("verOutraSemData()"), null);
  assert.equal(m.r("escolherSemData([], ['x']).id"), null);
});

test("mostrar nao grava no banco", () => {
  const m = mundo([t("a"), t("b"), passo("s1")], { planos: [voo("p")] });
  vez(m); outra(m); outra(m); outra(m);
  assert.equal(m.r("__gravou.length + __cfg.length"), 0);
});
