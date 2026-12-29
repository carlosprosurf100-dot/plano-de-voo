// As contas da Performance (5.4, src/desempenho.js): os periodos no fuso de Sao Paulo, o tipo de cada tarefa,
// as atrasadas e a quebra por area e por lista. So contas, sem tela.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, PLANO } from "./apoio-telas.mjs";

const J = JSON.stringify;
/* Sao Paulo esta em -03:00 (sem horario de verao): o instante sai igual em qualquer fuso de quem roda o teste */
const sp = (a, m, d, h = 0, mi = 0) => Date.UTC(a, m - 1, d, h + 3, mi);
const AGORA = sp(2026, 12, 10, 10);  // quinta, 10/12/2026, 10h
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const feita = (id, mais = {}) => tarefa(id, Object.assign({ lista: "feito", feitoEm: sp(2026, 12, 10, 9) }, mais));
const com = (itens = [], cfg = {}, agoraEm = AGORA) => {
  const m = carregar({ agoraEm, planos: [PLANO], itens });
  m.r(`PV.cfg = Object.assign({}, PV.cfg, ${J(cfg)})`);
  return m;
};
const conta = (m, ms = AGORA) => m.r(`desempenhoDe(PV.itens.values(), ${ms})`);
const zero = { hoje: { n: 0, antes: 0 }, semana: { n: 0, antes: 0 }, mes: { n: 0, antes: 0 } };
const umaHoje = { hoje: { n: 1, antes: 0 }, semana: { n: 1, antes: 0 }, mes: { n: 1, antes: 0 } };

test("spPartes conta no dia de Sao Paulo", () => {
  const m = com();
  const p = m.r(`spPartes(${Date.UTC(2026, 11, 28, 2, 30)})`);
  assert.deepEqual(p, { ano: 2026, mes: 12, dia: 27, hora: 23, minuto: 30, segundo: 0, semana: 0 });
  assert.equal(m.r(`spPartes(${sp(2026, 12, 28)}).hora`), 0, "meia-noite é 0, não 24");
  assert.equal(m.r("msDeSP(2026, 12, 27, 23, 30)"), Date.UTC(2026, 11, 28, 2, 30), "a volta");
});

test("semana comeca na segunda", () => {
  const m = com();
  const ms = sp(2026, 12, 27, 10);  // domingo
  assert.equal(m.r("msDeSP(2026, 12, 27, 10)"), ms);
  const s = m.r(`periodosSP(${ms}).semana`);
  assert.deepEqual(s, { de: sp(2026, 12, 21), ate: ms, antesDe: sp(2026, 12, 14), antesAte: ms - 7 * 864e5 });
  assert.equal(m.r(`periodosSP(${sp(2026, 12, 21, 0, 5)}).semana.de`), sp(2026, 12, 21), "na segunda, começa nela");
});

test("mes anterior para no fim dele", () => {
  const m = com();
  const p = m.r(`periodosSP(${sp(2027, 3, 31, 9)}).mes`);
  assert.equal(p.de, sp(2027, 3, 1));
  assert.equal(p.antesDe, sp(2027, 2, 1));
  assert.equal(p.antesAte, sp(2027, 3, 1) - 1);
  const jan = m.r(`periodosSP(${sp(2027, 1, 10, 9)}).mes`);
  assert.deepEqual([jan.antesDe, jan.antesAte], [sp(2026, 12, 1), sp(2026, 12, 10, 9)], "janeiro compara com dezembro");
});

test("hoje compara com ontem ate a mesma hora", () => {
  const m = com([feita("cedo", { feitoEm: sp(2026, 12, 9, 8) }), feita("tarde", { feitoEm: sp(2026, 12, 9, 11) }), feita("hojeCedo")]);
  assert.deepEqual(conta(m).geral.hoje, { n: 1, antes: 1 });
  assert.deepEqual(conta(m).geral.semana, { n: 3, antes: 0 });
});

test("passo de tarefa de plano conta como plano", () => {
  const m = com([tarefa("mae", { plano: "p", escala: "e1" }), feita("passo", { pai: "mae", ordem: 0 })]);
  assert.deepEqual(conta(m).planos, umaHoje);
});

test("rotina vence o plano", () => {
  const m = com([feita("r", { plano: "p", escala: "e1", rotina: true })]);
  const d = conta(m);
  assert.deepEqual(d.planos, zero);
  assert.deepEqual(d.geral, umaHoje);
});

test("lixo, so item e repetido ficam de fora", () => {
  const m = com([feita("lixo", { lista: "lixo" })]);
  assert.deepEqual(conta(m).geral, zero);
  const n = com([feita("so", { lista: "colecao" })]);
  assert.deepEqual(conta(n).geral, zero);
  const o = com([feita("a")]);
  assert.deepEqual(o.r(`desempenhoDe([PV.itens.get("a"), PV.itens.get("a")], ${AGORA}).geral`), umaHoje);
  assert.deepEqual(o.r(`desempenhoDe([Object.assign(copia(PV.itens.get("a")), { lista: "lixo" }), PV.itens.get("a")], ${AGORA}).geral`), zero, "vale a primeira cópia");
});

test("atrasada: prazo ou dia antes de hoje", () => {
  const ontem = "2026-12-09", hoje = "2026-12-10";
  const casos = [
    [tarefa("x", { dia: ontem }), 1],
    [tarefa("x", { prazo: ontem + "T15:00" }), 1],
    [tarefa("x", { dia: "2026-12-20", prazo: ontem }), 1],
    [feita("x", { dia: ontem }), 0],
    [tarefa("x", { lista: "lixo", dia: ontem }), 0],
    [tarefa("x", { lista: "referencia", dia: ontem }), 0],
    [tarefa("x", { lista: "colecao", dia: ontem }), 0],
    [tarefa("x", { lista: "feito", dia: ontem }), 0],
    [tarefa("x", { dia: hoje, prazo: hoje + "T00:01" }), 0],
    [tarefa("x"), 0],
  ];
  for (const [item, n] of casos) assert.equal(conta(com([item])).atrasadas, n, J(item));
  const m = com([tarefa("a", { dia: ontem })]);
  assert.equal(m.r(`desempenhoDe([PV.itens.get("a"), PV.itens.get("a")], ${AGORA}).atrasadas`), 1, "o id vale uma vez");
  assert.equal(m.r(`atrasadaAgora(PV.itens.get("a"), ${sp(2026, 12, 9, 23, 59)})`), false, "às 23h59 de ontem em São Paulo ainda não");
});

test("por area com Sem area no fim", () => {
  const m = com([
    feita("s1"), feita("s2"), feita("s3"),
    feita("t1", { rota: "trabalho" }),
    feita("a1", { rota: "saude" }), feita("a2", { rota: "saude", plano: "p", escala: "e1" }),
  ]);
  const d = conta(m), nome = id => m.r(`rotaPorId(${J(id)}).nome`);
  assert.deepEqual(d.porArea.geral.map(l => [l.id, l.nome, l.mes.n]), [["saude", nome("saude"), 2], ["trabalho", nome("trabalho"), 1], [null, "Sem área", 3]]);
  assert.deepEqual(d.porArea.planos, [Object.assign({ id: "saude", nome: nome("saude") }, umaHoje)]);
});

test("por lista sem o Um dia e sem linha zerada", () => {
  const cfg = { "lista.l1": { nome: "Bia" }, "lista.l2": { nome: "Ana" }, "lista.l3": { nome: "Vazia" }, "lista.l4": { nome: "Antiga" } };
  const m = com([
    feita("a", { colecao: "l1" }), feita("b", { colecao: "l2" }),
    feita("velha", { colecao: "l3", feitoEm: sp(2026, 9, 1) }),
    feita("passada", { colecao: "l4", feitoEm: sp(2026, 11, 2) }),
    feita("umdia", { colecao: "umdia" }), feita("solta"),
  ], cfg);
  const d = conta(m);
  assert.deepEqual(d.porLista.geral.map(l => [l.id, l.nome, l.mes.n, l.mes.antes]), [["l2", "Ana", 1, 0], ["l1", "Bia", 1, 0], ["l4", "Antiga", 0, 1]]);
  assert.deepEqual(d.porLista.planos, []);
});

test("setaDe", () => {
  const m = com();
  assert.deepEqual([[2, 1], [1, 2], [0, 0]].map(([n, antes]) => m.r(`setaDe(${J({ n, antes })})`)), ["↑", "↓", "="]);
});

test("tipoNoHoje continua igual", () => {
  const m = com([tarefa("rot", { rotina: true, plano: "p" }), tarefa("pla", { plano: "p" }), tarefa("avu"), tarefa("passo", { pai: "pla", ordem: 0 })]);
  const par = id => m.r(`[tipoDaTarefa(PV.itens.get(${J(id)})), tipoNoHoje(PV.itens.get(${J(id)}))]`);
  assert.deepEqual(["rot", "pla", "avu", "passo"].map(par), [["rotina", "rotina"], ["plano", "plano"], ["avulsa", "avulsa"], ["plano", "plano"]]);
  assert.equal(m.r('planoVivoDe(PV.itens.get("passo")).id'), "p");
  assert.equal(m.r('hjPlanoDe(PV.itens.get("avu"))'), null);
});

test("passo herda a area da mae pelo plano", () => {
  const m = carregar({ agoraEm: AGORA, planos: [Object.assign({}, PLANO, { rota: "saude" })], itens: [
    tarefa("mae", { lista: "feito", feitoEm: sp(2026, 12, 9, 9), plano: "p", escala: "e1" }),
    feita("passo", { pai: "mae", ordem: 0 }),
  ] });
  m.r('PV.arquivo = [PV.itens.get("mae")]; PV.itens.delete("mae")');  // a mae ja saiu para o arquivo
  const d = m.r(`desempenhoDe([...PV.itens.values(), ...PV.arquivo], ${AGORA})`);
  for (const chave of ["planos", "geral"])
    assert.deepEqual(d.porArea[chave].map(l => [l.id, l.hoje.n, l.hoje.antes]), [["saude", 1, 1]], chave);
});
