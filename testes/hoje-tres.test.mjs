// O Hoje em tres blocos (5.3): Planos de voo, Tarefas avulsas e Rotina (telas-hoje.js), a regra ehRotina
// (recorrencia.js) e a marca Rotina na ficha (ficha.js).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, PLANO } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia (grade de fabrica)
const SABADO = new Date(2026, 11, 12, 12, 0).getTime();  // sem grade
const HOJE = "2026-12-10";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null, hoje: HOJE }, mais);
const SERIE = { regra: { tipo: "dia" }, modelo: { titulo: "Regar", lista: "proximas" }, datas: { lembrete: null, prazo: null, dia: null }, inicio: "2026-12-01", ate: null, geradaAte: "2026-12-20" };
const ocorrencia = (id, mais = {}) => tarefa(id, Object.assign({ hoje: null, dia: HOJE, serie: { id: "s1", data: HOJE } }, mais));
const com = (its, agoraEm = AGORA, cfg = { "serie.s1": SERIE }) => {
  const m = carregar({ agoraEm, planos: [PLANO], itens: its });
  m.r(`PV.cfg = Object.assign({}, PV.cfg, ${J(cfg)})`);
  return m;
};
const tres = m => m.r("(() => { const t = hojeEmTres(Date.now()); return { planos: t.planos.map(i => i.id), avulsas: t.avulsas.map(i => i.id), rotina: t.rotina.map(i => i.id) }; })()");

/* ---------- a regra: o que e rotina ---------- */
test("ehRotina: marcada à mão, ou repetição de uma série viva que ele não desmarcou", () => {
  const m = com([tarefa("marcada", { rotina: true }), ocorrencia("rep"), ocorrencia("desmarcada", { rotina: false }), tarefa("comum"),
    tarefa("orfa", { serie: { id: "s9", data: HOJE } })]);
  const e = id => m.r(`ehRotina(PV.itens.get(${J(id)}))`);
  assert.deepEqual(["marcada", "rep", "desmarcada", "comum", "orfa"].map(e), [true, true, false, false, false], "série apagada (sem serie.s9) não é rotina");
  m.r('PV.cfg["serie.s1"] = null');
  assert.equal(e("rep"), false, "a série apagada deixa a repetição de ser rotina");
});

test("tipoNoHoje: rotina vence plano, plano vence avulsa; passo de tarefa vale pelo plano da mãe", () => {
  const m = com([
    tarefa("rotPlano", { rotina: true, plano: "p", escala: "e1" }),
    tarefa("doPlano", { plano: "p", escala: "e1" }),
    tarefa("planoApagado", { plano: "nao-existe" }),
    tarefa("mae", { plano: "p", escala: "e1", hoje: null }),
    tarefa("passoDaMae", { hoje: null, pai: "mae", ordem: 0 }),
    tarefa("maeLixo", { plano: "p", lista: "lixo" }),
    tarefa("passoOrfao", { pai: "maeLixo", ordem: 0 }),
    tarefa("solta"),
  ]);
  const t = id => m.r(`tipoNoHoje(PV.itens.get(${J(id)}))`);
  assert.deepEqual(["rotPlano", "doPlano", "planoApagado", "passoDaMae", "passoOrfao", "solta"].map(t), ["rotina", "plano", "avulsa", "plano", "avulsa", "avulsa"]);
  assert.equal(m.r('hjPlanoDe(PV.itens.get("passoDaMae")).id'), "p");
  assert.equal(m.r('hjPlanoDe(PV.itens.get("solta"))'), null);
});

/* ---------- a ordem dentro de cada bloco ---------- */
test("hojeEmTres com grade: vence hoje, depois os horários pelo relógio, depois qualquer hora; feitas no fim do bloco delas", () => {
  const m = com([
    tarefa("solta"),
    tarefa("tarde", { bloco: { dia: HOJE, id: "h1430" } }),
    tarefa("manha", { bloco: { dia: HOJE, id: "h0900" } }),
    tarefa("vence", { hoje: null, prazo: HOJE }),
    tarefa("feita", { feitoEm: AGORA - 60000 }),
    tarefa("pTarde", { plano: "p", escala: "e1", quando: "2026-12-10T15:00" }),
    tarefa("pVence", { plano: "p", escala: "e1", hoje: null, prazo: "2026-12-09" }),
    tarefa("pFeita", { plano: "p", escala: "e1", feitoEm: AGORA - 120000 }),
    ocorrencia("rep"),
    tarefa("rotFeita", { rotina: true, feitoEm: AGORA - 30000 }),
  ]);
  assert.deepEqual(tres(m), { planos: ["pVence", "pTarde", "pFeita"], avulsas: ["vence", "manha", "tarde", "solta", "feita"], rotina: ["rep", "rotFeita"] });
  const todas = Object.values(tres(m)).flat();
  assert.equal(new Set(todas).size, todas.length, "cada tarefa num bloco só");
  assert.deepEqual([...todas].sort(), m.r("paraHoje().map(i => i.id)").sort(), "nenhuma de hoje fica de fora");
});

test("hojeEmTres sem grade: a ordem do paraHoje, partida nos três", () => {
  const sab = "2026-12-12";
  const m = com([tarefa("b", { hoje: sab, quando: "2026-12-12T15:00" }), tarefa("a", { hoje: sab }), tarefa("v", { hoje: null, prazo: sab }), tarefa("p", { hoje: sab, plano: "p", escala: "e1" })], SABADO);
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  const ordem = m.r("paraHoje().map(i => i.id)");
  assert.deepEqual(tres(m), { planos: ["p"], avulsas: ordem.filter(id => id !== "p"), rotina: [] });
});

/* ---------- o historico e o modelo da serie ---------- */
test("registro: marcar e desmarcar como rotina", () => {
  const m = com([]);
  const f = campos => m.r(`regFrasesItem({ acao: "editou", campos: ${J(campos)} }, null, Date.now())`);
  assert.deepEqual(f({ rotina: [null, true] }), ["Marcou como rotina"]);
  assert.deepEqual(f({ rotina: [true, false] }), ["Deixou de ser rotina"]);
});

test("a repetição que nasce copia a marca do modelo da série", () => {
  const m = com([]);
  assert.equal(m.r(`novaOcorrencia(${J(Object.assign({}, SERIE, { modelo: { titulo: "Regar", lista: "proximas", rotina: false } }))}, "s1", "2026-12-11").rotina`), false);
  assert.equal(m.r(`"rotina" in novaOcorrencia(${J(SERIE)}, "s1", "2026-12-11")`), false, "sem marca no modelo, nada nasce");
  assert.equal(m.r(`modeloDe(${J(tarefa("x", { rotina: true }))}).rotina`), true);
});
