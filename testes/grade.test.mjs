// Testes da grade de slots e do congestionamento (src/grade.js). So contas, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* relogio de mentira: 10/12/2026, 12:00 (quinta) */
function mundo({ cfg = {}, itens = [], hora = [12, 0] } = {}) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, ${hora[0]}, ${hora[1]}).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  r(`PV.cfg = ${JSON.stringify(cfg)}`);
  for (const [id, c] of itens) r(`PV.itens.set(${JSON.stringify(id)}, novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: 1 }, c))}))`);
  return { r };
}
const tarefas = (n, c = {}) => Array.from({ length: n }, (_, k) => ["t" + k, Object.assign({ minutos: 90, prazo: "2026-12-11", criado: k + 1 }, c)]);

test("grade de fabrica em dia util, nada no fim de semana, [] e null apagam", () => {
  const { r } = mundo();
  assert.equal(r('gradeDoDia("2026-12-10")').length, 5);
  assert.deepEqual(r('gradeDoDia("2026-12-10")[2]'), { inicio: "12:00", fim: "14:30", nome: "Escola e almoço", tipo: "tarefas", contextos: ["carro"] });
  assert.equal(r('gradeDoDia("2026-12-12")'), null);
  assert.equal(r('gradeDoDia("2026-12-13")'), null);
  const a = mundo({ cfg: { "grade.4": [], "grade.5": null, "grade.6": [{ inicio: "10:00", fim: "11:00", nome: "x", tipo: "tarefas", contextos: [] }], "grade.1": "lixo" } }).r;
  assert.equal(a('gradeDoDia("2026-12-10")'), null);
  assert.equal(a('gradeDoDia("2026-12-11")'), null);
  assert.equal(a('gradeDoDia("2026-12-12")').length, 1);
  assert.equal(a('gradeDoDia("2026-12-14")').length, 5, "valor que nao e lista conta como ausente");
});

test("avisoDaGrade", () => {
  const { r } = mundo();
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", "")'), "13:00 cai em Escola e almoço: ali só cabe tarefa No carro");
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", "carro")'), "");
  assert.equal(r('avisoDaGrade("2026-12-10T08:00", "")'), "08:00 cai em Rotina pessoal");
  assert.equal(r('avisoDaGrade("2026-12-10T15:00", "")'), "");
  assert.equal(r('avisoDaGrade("2026-12-10T20:00", "")'), "");
  assert.equal(r('avisoDaGrade("2026-12-10", "")'), "");
  assert.equal(r('avisoDaGrade("2026-12-10T09:00", "")'), "09:00 cai em Rotina e agenda do trabalho", "o inicio do bloco conta, o fim nao");
  assert.equal(r('avisoDaGrade("2026-12-12T08:00", "")'), "");
});

test("livre de hoje so conta o que resta", () => {
  const { r } = mundo();
  assert.deepEqual(r("livreNoDia(\"2026-12-10\", Date.now())"), { geral: 120, porContexto: { carro: 150 } });
  const t = mundo({ hora: [15, 30] }).r;
  assert.deepEqual(t("livreNoDia(\"2026-12-10\", Date.now())"), { geral: 60, porContexto: {} });
  assert.equal(t("livreNoDia(\"2026-12-10\", Date.now())").porContexto.carro || 0, 0);
  assert.deepEqual(r("livreNoDia(\"2026-12-11\", Date.now())"), { geral: 120, porContexto: { carro: 150 } });
});

test("dia sem grade usa livreSemGrade", () => {
  assert.equal(mundo().r('livreNoDia("2026-12-12", Date.now())').geral, 120);
  assert.equal(mundo({ cfg: { livreSemGrade: 4 } }).r('livreNoDia("2026-12-12", Date.now())').geral, 240);
  assert.equal(mundo({ cfg: { livreSemGrade: null } }).r('livreNoDia("2026-12-12", Date.now())').geral, 120, "null vale o padrao, nao zero");
  const noite = mundo({ cfg: { "grade.4": [], livreSemGrade: 4 }, hora: [22, 0] }).r;
  assert.equal(noite('livreNoDia("2026-12-10", Date.now())').geral, 120, "hoje: so ate as 24:00");
});

test("congestionamento: cabe, nao avisa", () => {
  assert.equal(mundo({ itens: [["a", { minutos: 60, prazo: "2026-12-11" }]] }).r("congestionamento(Date.now())"), null);
  assert.equal(mundo().r("congestionamento(Date.now())"), null);
});

test("congestionamento: o primeiro dia que estoura", () => {
  const { r } = mundo({ itens: tarefas(4) });
  const c = r("congestionamento(Date.now())");
  assert.equal(c.ate, "2026-12-11");
  assert.equal(c.esforco, 360);
  assert.equal(c.livre, 240);
  assert.equal(c.itens.length, 4);
  assert.equal(c.semEstimativa, 0);
  assert.equal(r(`textoDoCongestionamento(congestionamento(Date.now()))`), "Congestionamento: 6h de tarefas com prazo até amanhã, e você tem 4h livres até lá");
});

test("congestionamento: itens por esforco, depois milhas, depois criado", () => {
  const { r } = mundo({ itens: [["a", { minutos: 90, prazo: "2026-12-11", milhas: 500, criado: 1 }], ["b", { minutos: 200, prazo: "2026-12-11", criado: 5 }],
    ["c", { minutos: 90, prazo: "2026-12-11", milhas: 100, criado: 9 }], ["d", { minutos: 90, prazo: "2026-12-11", milhas: 100, criado: 2 }]] });
  assert.deepEqual(r("congestionamento(Date.now()).itens.map(i => i.id)"), ["b", "d", "c", "a"]);
});

test("tarefa de carro usa o bloco do carro", () => {
  assert.equal(mundo({ itens: [["a", { minutos: 120, contexto: "carro", prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())"), null);
  const c = mundo({ itens: [["a", { minutos: 300, contexto: "carro", prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())");
  assert.equal(c.ate, "2026-12-10");
  assert.equal(c.livre, 270, "120 do geral + so 150 do carro");
});

test("sem estimativa conta 30 min e e contada; atrasada entra em todo dia", () => {
  const { r } = mundo({ itens: [["a", { prazo: "2026-12-09" }], ["b", { prazo: "2026-12-10T09:00", minutos: 200 }]] });
  const c = r("congestionamento(Date.now())");
  assert.equal(c.ate, "2026-12-10");
  assert.equal(c.esforco, 230);
  assert.equal(c.semEstimativa, 1);
  assert.equal(mundo({ itens: [["a", { prazo: "2026-12-11" }]] }).r("congestionamento(Date.now())"), null);
});

test("lembrete e item sem prazo nao entram; aguardando e umdia tambem nao", () => {
  const { r } = mundo({ itens: [["lemb", { minutos: 900, quando: "2026-12-10T18:00" }], ["sem", { minutos: 900 }],
    ["agu", { minutos: 900, prazo: "2026-12-11", lista: "aguardando" }], ["um", { minutos: 900, prazo: "2026-12-11", lista: "umdia" }],
    ["feito", { minutos: 900, prazo: "2026-12-11", feitoEm: 5 }]] });
  assert.equal(r("congestionamento(Date.now())"), null);
  const ambos = mundo({ itens: [["lemb", { minutos: 900, quando: "2026-12-10T18:00" }], ["os2", { minutos: 900, quando: "2026-12-10T18:00", prazo: "2026-12-11" }]] }).r("congestionamento(Date.now())");
  assert.deepEqual(ambos.itens.map(i => i.id), ["os2"], "com prazo conta, mesmo tendo quando; so lembrete nao");
  const e = mundo({ itens: [["ent", { minutos: 900, prazo: "2026-12-11", lista: "entrada" }]] }).r("congestionamento(Date.now())");
  assert.equal(e.esforco, 900);
});

test("fmtHoras e nomeDoDia", () => {
  const { r } = mundo();
  assert.deepEqual([45, 60, 90, 300, 125].map(m => r(`fmtHoras(${m})`)), ["45 min", "1h", "1h30", "5h", "2h05"]);
  const dias = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-24", "2026-12-09"];
  assert.deepEqual(dias.map(d => r(`nomeDoDia("${d}")`)), ["hoje", "amanhã", "sábado", "domingo", "segunda", "terça", "quarta", "17/12", "24/12", "09/12"]);
});

test("bloco com dois contextos conta uma vez so", () => {
  const bl = (inicio, fim, contextos) => ({ inicio, fim, nome: "b", tipo: "tarefas", contextos });
  const cfg = { "grade.4": [bl("12:00", "14:30", ["carro", "casa"]), bl("14:30", "16:30", [])] };
  const c = mundo({ cfg, itens: [["a", { minutos: 150, contexto: "carro", prazo: "2026-12-10" }], ["b", { minutos: 150, contexto: "casa", prazo: "2026-12-10" }], ["g", { minutos: 100, prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())");
  assert.equal(c.esforco, 400);
  assert.equal(c.livre, 270);
});

test("conjuntos de contextos que se cruzam nao contam a tarefa duas vezes", () => {
  const bl = (inicio, fim, contextos) => ({ inicio, fim, nome: "b", tipo: "tarefas", contextos });
  const cfg = { "grade.4": [bl("12:00", "13:40", ["carro"]), bl("13:40", "15:20", ["carro", "casa"])] };
  const c = mundo({ cfg, itens: [["a", { minutos: 150, contexto: "carro", prazo: "2026-12-10" }], ["g", { minutos: 100, prazo: "2026-12-10" }]] }).r("congestionamento(Date.now())");
  assert.equal(c.esforco, 250);
  assert.equal(c.livre, 150, "a tarefa de carro de 150 min nao ganha 200");
});
