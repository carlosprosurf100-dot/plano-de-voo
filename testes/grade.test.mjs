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
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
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

/* ---------- blocos: id, pertencer, mudar de bloco ---------- */
const bl1 = (inicio, fim, nome = "b") => ({ inicio, fim, nome, tipo: "tarefas", contextos: [] });

test("id do bloco vem do inicio, com ou sem id gravado", () => {
  const { r } = mundo();
  assert.deepEqual(r('blocosDoDia("2026-12-10").map(b => b.id)'), ["h0700", "h0900", "h1200", "h1430", "h1630"]);
  const c = mundo({ cfg: { "grade.4": [bl1("07:00", "09:00"), bl1("12:00", "14:30")] } }).r;
  assert.deepEqual(c('blocosDoDia("2026-12-10").map(b => b.id)'), ["h0700", "h1200"]);
  const d = mundo({ cfg: { "grade.4": [Object.assign(bl1("12:00", "14:30"), { id: "h1200" })] } }).r;
  assert.deepEqual(d('blocosDoDia("2026-12-10").map(b => b.id)'), ["h1200"]);
  assert.equal(r('"id" in GRADE_DE_FABRICA[0]'), false, "a grade de fabrica nao ganha id");
  assert.equal(c('"id" in PV.cfg["grade.4"][0]'), false, "a cfg nao ganha id");
  assert.equal(r('blocosDoDia("2026-12-12")'), null);
});

test("pertence: com hora pela hora, sem hora pelo campo bloco", () => {
  const { r } = mundo();
  const em = (campos, id, dia = "2026-12-10") => r(`(() => { const i = novoItem(${JSON.stringify(Object.assign({ id: "x", lista: "proximas" }, campos))}); return noBloco(i, "${dia}", blocosDoDia("${dia}").find(b => b.id === "${id}")); })()`);
  const qual = campos => r(`blocoDoItem(novoItem(${JSON.stringify(Object.assign({ id: "x", lista: "proximas" }, campos))}), "2026-12-10")`);
  assert.equal(qual({ quando: "2026-12-10T13:00" }), "h1200");
  assert.equal(qual({ quando: "2026-12-10" }), "h0900", "so a data vale 09:00");
  assert.equal(qual({ bloco: { dia: "2026-12-10", id: "h1430" } }), "h1430");
  assert.equal(qual({ bloco: { dia: "2026-12-09", id: "h1430" } }), null);
  assert.equal(qual({ quando: "2026-12-09T13:00" }), null, "atrasado");
  assert.equal(qual({ quando: "2026-12-10T18:00" }), null, "fora de todo bloco");
  assert.equal(qual({ quando: "2026-12-10T13:00", feitoEm: 5 }), null);
  assert.equal(qual({ quando: "2026-12-10T13:00", lista: "referencia" }), null);
  assert.equal(qual({ quando: "2026-12-11T13:00", bloco: { dia: "2026-12-10", id: "h1200" } }), null);
  assert.equal(qual({ quando: "2026-12-10T12:00" }), "h1200", "o inicio conta");
  assert.equal(qual({ quando: "2026-12-10T14:30" }), "h1430", "o fim nao conta");
  assert.equal(em({ bloco: { dia: "2026-12-10", id: "h1200" } }, "h1200"), true);
  assert.equal(em({ bloco: { dia: "2026-12-10", id: "h1200" }, lista: "feita" }, "h1200"), false);
});

test("proximo bloco e o primeiro que ainda nao acabou", () => {
  assert.equal(mundo().r("proximoBloco(Date.now()).id"), "h1200");
  assert.equal(mundo({ hora: [16, 45] }).r("proximoBloco(Date.now()).id"), "h1630");
  assert.equal(mundo({ hora: [17, 30] }).r("proximoBloco(Date.now())"), null);
  assert.equal(mundo().r("blocoEmAndamento(Date.now()).id"), "h1200");
  assert.equal(mundo({ hora: [17, 30] }).r("blocoEmAndamento(Date.now())"), null);
});

test("bloco depois do da tarefa: o primeiro seguinte que ainda nao acabou", () => {
  const q = (hora, campos) => mundo({ hora }).r(`(b => b && b.id)(blocoDepoisDoItem(novoItem(${JSON.stringify(Object.assign({ id: "x", lista: "proximas" }, campos))}), Date.now()))`);
  assert.equal(q([15, 0], { bloco: { dia: "2026-12-10", id: "h0900" } }), "h1430", "o h1200 acabou as 14:30");
  assert.equal(q([12, 0], { quando: "2026-12-10T16:00" }), "h1630", "nunca para tras: o do relogio seria o h1200");
  assert.equal(q([16, 40], { bloco: { dia: "2026-12-10", id: "h1630" } }), null, "ultimo bloco");
  assert.equal(q([17, 30], { bloco: { dia: "2026-12-10", id: "h1200" } }), null, "todos acabaram");
  assert.equal(q([12, 0], {}), null, "fora de bloco");
});

test("mover sem horario", () => {
  const i = { id: "x", titulo: "x" };
  const m = (hora, para) => mundo({ hora }).r(`mudarDeBloco(${JSON.stringify(i)}, ${JSON.stringify(para)}, Date.now())`);
  assert.deepEqual(m([15, 0], "proximo"), { bloco: { dia: "2026-12-10", id: "h1430" }, hoje: "2026-12-10" });
  assert.deepEqual(m([15, 0], "qualquer"), { bloco: null, hoje: "2026-12-10" });
  assert.deepEqual(m([15, 0], "amanha"), { bloco: { dia: "2026-12-11", id: "h0700" }, hoje: "2026-12-11", dia: "2026-12-11" });
  assert.deepEqual(m([12, 0], { id: "h1630" }), { bloco: { dia: "2026-12-10", id: "h1630" }, hoje: "2026-12-10" });
  assert.deepEqual(m([17, 30], "proximo"), { bloco: { dia: "2026-12-11", id: "h0700" }, hoje: "2026-12-11", dia: "2026-12-11" }, "sem proximo bloco: amanha cedo");
});

test("mover com horario para bloco ja comecado nao volta no tempo", () => {
  const i = { id: "x", titulo: "x", quando: "2026-12-10T16:00" };
  const m = (hora, para) => mundo({ hora }).r(`mudarDeBloco(${JSON.stringify(i)}, ${JSON.stringify(para)}, Date.now())`);
  assert.deepEqual(m([14, 42], "proximo"), { quando: "2026-12-10T14:45" });
  assert.deepEqual(m([12, 0], { id: "h1430" }), { quando: "2026-12-10T14:30" });
  assert.deepEqual(m([12, 0], "qualquer"), { quando: null, hoje: "2026-12-10", bloco: null });
  assert.deepEqual(m([17, 30], "proximo"), { quando: "2026-12-11T07:00" }, "amanha cedo com horario");
});

test("Qualquer hora sempre solta o bloco: um bloco velho nao volta a mandar quando o horario sai", () => {
  // posta num bloco e depois com horario na ficha: guardava os dois campos. 16:40: o h1430 (16:30) acabou com ela aberta
  const { r } = mundo({ hora: [16, 40], itens: [["a", { hoje: "2026-12-10", quando: "2026-12-10T15:00", bloco: { dia: "2026-12-10", id: "h0900" } }]] });
  assert.equal(r("fimDeBlocoPendente(Date.now()).bloco.id"), "h1430", "com horario, conta no bloco da hora");
  const c = r(`mudarDeBloco(PV.itens.get("a"), "qualquer", Date.now())`);
  assert.deepEqual(c, { quando: null, hoje: "2026-12-10", bloco: null });
  r(`Object.assign(PV.itens.get("a"), ${JSON.stringify(c)})`);
  assert.equal(r(`blocoDoItem(PV.itens.get("a"), "2026-12-10")`), null, "nao volta para o h0900");
  assert.equal(r("fimDeBlocoPendente(Date.now())"), null, "nenhum fim de bloco avisa por ela");
});

test("a estrela vai junto quando a tarefa passa para outro dia", () => {
  const m = (item, hora, para, cfg) => mundo({ hora, cfg }).r(`mudarDeBloco(${JSON.stringify(item)}, ${JSON.stringify(para)}, Date.now())`);
  const estrela = { id: "x", titulo: "x", quando: "2026-12-10T16:00", hoje: "2026-12-10" };
  assert.deepEqual(m(estrela, [17, 30], "proximo"), { quando: "2026-12-11T07:00", hoje: "2026-12-11" }, "Amanhã cedo");
  assert.deepEqual(m(estrela, [12, 0], "amanha"), { quando: "2026-12-11T07:00", hoje: "2026-12-11" });
  assert.deepEqual(m(estrela, [16, 58], { id: "h1630" }), { quando: "2026-12-11T07:00", hoje: "2026-12-11" }, "passou do fim do bloco: amanha cedo");
  assert.deepEqual(m(estrela, [16, 58], { id: "h1630" }, { "grade.5": null }), { quando: "2026-12-11T16:00", hoje: "2026-12-11" }, "amanha sem grade");
  assert.deepEqual(m(estrela, [14, 42], "proximo"), { quando: "2026-12-10T14:45" }, "no mesmo dia a estrela fica como esta");
  assert.deepEqual(m({ id: "x", titulo: "x", quando: "2026-12-10T16:00" }, [17, 30], "proximo"), { quando: "2026-12-11T07:00" }, "sem estrela nao ganha estrela");
});

test("com horario, o destino nunca fica fora do bloco: passou do fim, vale o seguinte; sem seguinte, amanha cedo", () => {
  const i = { id: "x", titulo: "x", quando: "2026-12-10T16:00" };
  const m = (hora, para, cfg) => mundo({ hora, cfg }).r(`mudarDeBloco(${JSON.stringify(i)}, ${JSON.stringify(para)}, Date.now())`);
  assert.deepEqual(m([16, 58], { id: "h1630" }), { quando: "2026-12-11T07:00" }, "16:58 arredonda para 17:00 = fim do h1630");
  assert.deepEqual(m([16, 58], "proximo"), { quando: "2026-12-11T07:00" });
  assert.deepEqual(m([13, 2], { id: "h0900" }), { quando: "2026-12-10T13:05" }, "bloco que ja acabou: o seguinte");
  // hora sem zero na grade e comparacao em minutos, nunca em texto
  const grade = { "grade.4": [{ inicio: "7:00", fim: "9:00", nome: "a", tipo: "tarefas", contextos: [] }, { inicio: "10:00", fim: "11:00", nome: "b", tipo: "tarefas", contextos: [] }] };
  assert.deepEqual(m([6, 0], { id: "h0700" }, grade), { quando: "2026-12-10T07:00" });
  assert.deepEqual(m([8, 58], { id: "h0700" }, grade), { quando: "2026-12-10T10:00" }, "9:00 e fim de 9:00");
  // depois das 23:55 o arredondado cai no dia seguinte
  const noite = { "grade.4": [{ inicio: "22:00", fim: "23:59", nome: "n", tipo: "tarefas", contextos: [] }] };
  assert.deepEqual(m([23, 57], "proximo", noite), { quando: "2026-12-11T07:00" });
  // sem grade amanha: o mesmo dia seguinte, com a hora que ja tinha
  const sem = { "grade.5": null };
  assert.deepEqual(m([16, 58], { id: "h1630" }, sem), { quando: "2026-12-11T16:00" });
  // sem horario nao ha arredondamento: continua no bloco pedido
  const u = { id: "x", titulo: "x" };
  assert.deepEqual(mundo({ hora: [16, 58] }).r(`mudarDeBloco(${JSON.stringify(u)}, { id: "h1630" }, Date.now())`), { bloco: { dia: "2026-12-10", id: "h1630" }, hoje: "2026-12-10" });
});

test("mudar de bloco nao mexe no item nem na grade", () => {
  const { r } = mundo({ itens: [["a", { quando: "2026-12-10T16:00" }]] });
  assert.equal(r('(() => { const i = PV.itens.get("a"); const antes = JSON.stringify(i); mudarDeBloco(i, "proximo", Date.now()); mudarDeBloco(i, "amanha", Date.now()); return antes === JSON.stringify(i); })()'), true);
  assert.equal(r('(() => { blocosDoDia("2026-12-10")[0].nome = "mexi"; return GRADE_DE_FABRICA[0].nome; })()'), "Rotina pessoal");
});

test("amanha sem grade", () => {
  const un = { id: "x", titulo: "x" }, tm = { id: "x", titulo: "x", quando: "2026-12-11T10:00" };
  // 11/12 (sexta) tem grade de fabrica; o sabado nao. Relogio na sexta 12:00:
  const m = (item, para) => mundo({ itens: [] }).r(`(() => { __agora = new __Data(2026, 11, 11, 12, 0).getTime(); return mudarDeBloco(${JSON.stringify(item)}, "${para}", __agora); })()`);
  assert.deepEqual(m(un, "amanha"), { bloco: null, hoje: "2026-12-12", dia: "2026-12-12" });
  assert.deepEqual(m(tm, "amanha"), { quando: "2026-12-12T10:00" });
});

test("fim de bloco pendente: o mais recente com tarefa aberta", () => {
  const { r } = mundo({ itens: [["a", { bloco: { dia: "2026-12-10", id: "h0900" } }], ["b", { bloco: { dia: "2026-12-10", id: "h1200" } }]] });
  const p = r("fimDeBlocoPendente(Date.now())");
  assert.equal(p.bloco.id, "h0900", "o h1200 ainda nao acabou");
  assert.deepEqual(p.itens.map(i => i.id), ["a"]);
  r('PV.itens.get("a").feitoEm = 5');
  assert.equal(r("fimDeBlocoPendente(Date.now())"), null);
  const t = mundo({ hora: [15, 0], itens: [["a", { bloco: { dia: "2026-12-10", id: "h0900" } }], ["b", { quando: "2026-12-10T13:00" }]] }).r("fimDeBlocoPendente(Date.now())");
  assert.equal(t.bloco.id, "h1200", "o mais recente que acabou");
  assert.deepEqual(t.itens.map(i => i.id), ["b"]);
});

test("fins para o aparelho", () => {
  const { r } = mundo({ itens: [["a", { bloco: { dia: "2026-12-10", id: "h1430" } }], ["b", { quando: "2026-12-10T13:00" }]] });
  const f = r("finsDeBlocoParaOAparelho(Date.now())");
  assert.deepEqual(f.slice(0, 3).map(x => x.id), ["h1200", "h1430", "h1630"]);
  assert.deepEqual(f.slice(0, 3).map(x => x.dia), ["2026-12-10", "2026-12-10", "2026-12-10"]);
  assert.equal(f.length, 3 + 5 + 5 + 5 + 5, "hoje, sexta, segunda, terca e quarta; fim de semana nao tem");
  assert.deepEqual(f[0], { fim: new Date(2026, 11, 10, 14, 30).getTime(), dia: "2026-12-10", id: "h1200", nome: "Escola e almoço", horaInicio: "12:00", horaFim: "14:30", ids: ["b"] });
  assert.deepEqual(f[1].ids, ["a"]);
  assert.ok(f.every(x => x.fim > new Date(2026, 11, 10, 12, 0).getTime()));
  assert.equal(r("finsDeBlocoParaOAparelho(Date.now(), 1).length"), 3);
});

test("blocosDoDia devolve os blocos na ordem do relogio, mesmo com a grade gravada fora de ordem", () => {
  const bloco = (inicio, fim, nome) => ({ inicio, fim, nome, tipo: "tarefas", contextos: [] });
  const { r } = mundo({ cfg: { "grade.4": [bloco("14:30", "16:00", "C"), bloco("9:00", "10:00", "A"), bloco("10:00", "12:00", "B")] } });
  assert.deepEqual(r('blocosDoDia("2026-12-10").map(b => b.nome)'), ["A", "B", "C"], "9:00 vem antes de 10:00 (nao pela comparacao de texto)");
  assert.deepEqual(r('blocosDoDia("2026-12-10").map(b => b.id)'), ["h0900", "h1000", "h1430"]);
});

test("local apagado: o bloco que so valia para ele passa a valer para todas as tarefas", () => {
  const { r } = mundo({ cfg: { "local.carro": null } });
  assert.equal(r('avisoDaGrade("2026-12-10T13:00", "")'), "", "o bloco do carro ja nao restringe");
  assert.deepEqual(r('livreNoDia("2026-12-10", Date.now())'), { geral: 270, porContexto: {} }, "os 150 min do bloco entram no livre geral");
  assert.equal(r('gradeDoDia("2026-12-10")[2].contextos[0]'), "carro", "a grade gravada nao e reescrita");
});

test("local apagado: congestionamento conta a tarefa no bloco que virou geral", () => {
  const { r } = mundo({ cfg: { "local.carro": null }, itens: tarefas(2, { minutos: 120, contexto: "carro", prazo: "2026-12-10" }) });
  /* 4h de tarefas "do carro" (agora Qualquer lugar); hoje livre geral: 120 (14:30-16:30) + 150 (12:00-14:30) = 270 */
  assert.equal(r("congestionamento(Date.now())"), null);
});

test("local apagado dentro de um bloco com dois locais: sobra o vivo", () => {
  const bloco = { inicio: "10:00", fim: "11:00", nome: "x", tipo: "tarefas", contextos: ["carro", "casa"] };
  const { r } = mundo({ cfg: { "grade.4": [bloco], "local.carro": null } });
  assert.deepEqual(r('livreNoDia("2026-12-10", Date.now() - 4 * 3600e3)'), { geral: 0, porContexto: { casa: 60 } });
  assert.equal(r('avisoDaGrade("2026-12-10T10:30", "")'), "10:30 cai em x: ali só cabe tarefa Em casa");
  assert.equal(r('avisoDaGrade("2026-12-10T10:30", "carro")'), "10:30 cai em x: ali só cabe tarefa Em casa", "tarefa de local apagado vale como Qualquer lugar");
  assert.equal(r('avisoDaGrade("2026-12-10T10:30", "casa")'), "");
});

/* ---------- rotinas com periodo: cfg["rotina.<id>"] = { nome, de, ate, dias: { "0": [blocos], …, "6": [blocos] } } ---------- */
const blR = (inicio, fim, nome) => ({ inicio, fim, nome, tipo: "tarefas", contextos: [] });
const semanaR = porDia => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), porDia[d] || []]));
const rotinaR = (nome, de, ate, porDia = {}) => ({ nome, de, ate, dias: semanaR(porDia) });
const nomes = (r, dia) => r(`(gradeDoDia("${dia}") || []).map(b => b.nome)`);
const FAB = ["Rotina pessoal", "Rotina e agenda do trabalho", "Escola e almoço", "Agenda e tarefas", "Rotina"];

test("rotina: vale dentro do periodo, inclusive nos dois extremos; fora dele vale a Normal", () => {
  const { r } = mundo({ cfg: { "rotina.f": rotinaR("Férias", "2026-12-10", "2026-12-11", { 4: [blR("08:00", "10:00", "Praia")], 5: [blR("09:00", "11:00", "Passeio")] }) } });
  assert.deepEqual(nomes(r, "2026-12-10"), ["Praia"], "no primeiro dia");
  assert.deepEqual(nomes(r, "2026-12-11"), ["Passeio"], "no ultimo dia");
  assert.deepEqual(nomes(r, "2026-12-09"), FAB, "antes: a Normal");
  assert.deepEqual(nomes(r, "2026-12-14"), FAB, "depois: a Normal");
  assert.equal(r('rotinaDoDia("2026-12-10").id'), "f");
  assert.equal(r('rotinaDoDia("2026-12-11").nome'), "Férias");
  assert.equal(r('rotinaDoDia("2026-12-09")'), null);
  assert.equal(r('rotinaDoDia("2026-12-12")'), null);
  assert.deepEqual(r('(gradeNormalDoDia("2026-12-10") || []).map(b => b.nome)'), FAB, "a Normal continua a mesma por baixo");
  const g = mundo({ cfg: { "grade.1": [blR("10:00", "11:00", "Segunda normal")], "rotina.f": rotinaR("Férias", "2026-12-10", "2026-12-11", { 1: [blR("08:00", "09:00", "Segunda de férias")] }) } }).r;
  assert.deepEqual(nomes(g, "2026-12-14"), ["Segunda normal"], "fora do periodo vale a grade.<dia> gravada");
  assert.deepEqual(g('rotinas().map(x => [x.id, x.nome, x.de, x.ate])'), [["f", "Férias", "2026-12-10", "2026-12-11"]]);
});

test("rotina: dia sem blocos fica sem grade (horas livres) e nao cai na Normal", () => {
  const dias = semanaR({ 4: [blR("08:00", "10:00", "Praia")] });
  delete dias["1"];
  dias["3"] = "lixo";
  const { r } = mundo({ cfg: { "rotina.f": { nome: "Férias", de: "2026-12-06", ate: "2026-12-19", dias } } });
  assert.equal(r('gradeDoDia("2026-12-11")'), null, "lista vazia");
  assert.equal(r('gradeDoDia("2026-12-14")'), null, "dia ausente");
  assert.equal(r('gradeDoDia("2026-12-16")'), null, "valor que nao e lista");
  assert.equal(r('blocosDoDia("2026-12-11")'), null);
  assert.equal(r('livreNoDia("2026-12-11", Date.now()).geral'), 120, "usa as horas livres de um dia sem grade");
  assert.equal(mundo({ cfg: { livreSemGrade: 4, "rotina.f": { nome: "Férias", de: "2026-12-06", ate: "2026-12-19", dias } } }).r('livreNoDia("2026-12-11", Date.now()).geral'), 240);
});

test("dois periodos: vale o que comecou por ultimo; no empate, o de menor id", () => {
  const { r } = mundo({ cfg: {
    "rotina.ferias": rotinaR("Férias", "2026-12-01", "2027-01-31", { 4: [blR("08:00", "10:00", "Praia")] }),
    "rotina.natal": rotinaR("Natal", "2026-12-10", "2026-12-12", { 4: [blR("19:00", "23:00", "Ceia")] }),
  } });
  assert.deepEqual(nomes(r, "2026-12-10"), ["Ceia"], "o Natal, dentro das Ferias, vence");
  assert.deepEqual(nomes(r, "2026-12-17"), ["Praia"], "depois do Natal voltam as Ferias");
  assert.equal(r('rotinaDoDia("2026-12-12").id'), "natal");
  assert.equal(r('rotinaDoDia("2026-12-13").id'), "ferias");
  assert.equal(r('rotinaDoDia("2027-02-01")'), null);
  assert.deepEqual(r("rotinas().map(x => x.id)"), ["ferias", "natal"], "em ordem de inicio");
  const e = mundo({ cfg: { "rotina.b": rotinaR("B", "2026-12-10", "2026-12-20", { 4: [blR("08:00", "09:00", "da B")] }), "rotina.a": rotinaR("A", "2026-12-10", "2026-12-12", { 4: [blR("08:00", "09:00", "da A")] }) } }).r;
  assert.deepEqual(nomes(e, "2026-12-10"), ["da A"], "mesmo inicio: o menor id");
  assert.deepEqual(e("rotinas().map(x => x.id)"), ["a", "b"]);
});

test("rotina estragada e ignorada", () => {
  const ok = rotinaR("Boa", "2026-12-10", "2026-12-10", { 4: [blR("08:00", "09:00", "Boa")] });
  const { r } = mundo({ cfg: {
    "rotina.nula": null, "rotina.texto": "férias", "rotina.lista": [1, 2],
    "rotina.semde": Object.assign({}, ok, { de: "" }), "rotina.databr": Object.assign({}, ok, { de: "10/12/2026" }), "rotina.ateruim": Object.assign({}, ok, { ate: "2026-12" }),
    "rotina.invertida": Object.assign({}, ok, { de: "2026-12-11", ate: "2026-12-09" }),
    "rotina.semdias": Object.assign({}, ok, { dias: null }), "rotina.diaslista": Object.assign({}, ok, { dias: [[], [], [], [], []] }), "rotina.diastexto": Object.assign({}, ok, { dias: "x" }),
    "rotina.ok": ok,
  } });
  assert.deepEqual(r("rotinas().map(x => x.id)"), ["ok"]);
  assert.deepEqual(nomes(r, "2026-12-10"), ["Boa"]);
  const so = mundo({ cfg: { "rotina.invertida": Object.assign({}, ok, { de: "2026-12-11", ate: "2026-12-09" }), "rotina.semdias": Object.assign({}, ok, { dias: null }) } }).r;
  assert.deepEqual(nomes(so, "2026-12-10"), FAB, "so estragadas: vale a Normal");
  assert.equal(so('rotinaDoDia("2026-12-10")'), null);
});

test("blocosDoDia e os fins de bloco para o aparelho seguem a rotina", () => {
  const { r } = mundo({ cfg: { "rotina.f": rotinaR("Férias", "2026-12-10", "2026-12-10", { 4: [blR("16:00", "18:00", "Museu"), blR("13:00", "15:00", "Praia")] }) },
    itens: [["a", { quando: "2026-12-10T13:30" }]] });
  assert.deepEqual(r('blocosDoDia("2026-12-10").map(b => b.id)'), ["h1300", "h1600"]);
  assert.equal(r('blocoDoItem(PV.itens.get("a"), "2026-12-10")'), "h1300");
  const f = r("finsDeBlocoParaOAparelho(Date.now())");
  assert.deepEqual(f.slice(0, 2).map(x => [x.dia, x.id, x.nome]), [["2026-12-10", "h1300", "Praia"], ["2026-12-10", "h1600", "Museu"]]);
  assert.deepEqual(f[0].ids, ["a"]);
  assert.equal(f.length, 2 + 5 + 5 + 5 + 5, "hoje pela rotina; sexta, segunda, terca e quarta pela Normal");
  assert.equal(r('(() => { blocosDoDia("2026-12-10")[0].nome = "mexi"; return PV.cfg["rotina.f"].dias["4"][1].nome; })()'), "Praia", "a cfg nunca e mexida");
  const vazia = mundo({ cfg: { "rotina.f": rotinaR("Férias", "2026-12-10", "2026-12-16") } }).r;
  assert.equal(vazia("finsDeBlocoParaOAparelho(Date.now()).length"), 0, "uma semana inteira sem blocos na rotina: nenhum fim de bloco");
});

test("cruzamentos: com quem a rotina cruza e quem vence no trecho em comum", () => {
  const { r } = mundo();
  const todas = [
    { id: "ferias", nome: "Férias", de: "2026-12-01", ate: "2027-01-31" },
    { id: "natal", nome: "Natal", de: "2026-12-20", ate: "2026-12-26" },
    { id: "carnaval", nome: "Carnaval", de: "2027-02-10", ate: "2027-02-17" },
    { id: "colada", nome: "Colada", de: "2027-01-31", ate: "2027-02-05" },
    { id: "nova", nome: "", de: "", ate: "" },
  ];
  const c = id => r(`cruzamentos(${JSON.stringify(todas)}.find(x => x.id === "${id}"), ${JSON.stringify(todas)}).map(x => [x.outra.id, x.vence.id])`);
  assert.deepEqual(c("natal"), [["ferias", "natal"]]);
  assert.deepEqual(c("ferias"), [["natal", "natal"], ["colada", "colada"]], "encostar no ultimo dia ja cruza");
  assert.deepEqual(c("carnaval"), []);
  assert.deepEqual(c("nova"), [], "sem periodo nao cruza com ninguem");
  const empate = [{ id: "b", nome: "B", de: "2026-12-10", ate: "2026-12-20" }, { id: "a", nome: "A", de: "2026-12-10", ate: "2026-12-12" }];
  assert.deepEqual(r(`cruzamentos(${JSON.stringify(empate[0])}, ${JSON.stringify(empate)}).map(x => [x.outra.id, x.vence.id])`), [["a", "a"]]);
});

/* ---------- varios lugares por tarefa (vindos de lugares.test.mjs, que saiu na 4.0) ---------- */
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
