// Amanha e Semana (src/semana.js, regras puras, e src/telas-semana.js, as telas): quais tarefas caem em cada dia, a carga
// contra o tempo livre da grade, mover para outro dia, as sete colunas e o Sem dia por pontos.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10", AMANHA = "2026-12-11", SABADO = "2026-12-12";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const com = its => carregar({ agoraEm: AGORA, itens: its });
const doDia = (m, dia) => m.r(`semTarefasDoDia([...PV.itens.values()], ${J(dia)}, ${AGORA}).map(i => i.id)`);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const gravados = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).map(g => g[1])`);
const noHoje = m => m.r("paraHoje().map(i => i.id)");

test("Amanhã: dia, lembrete, bloco, estrela e prazo de amanhã entram; feita, referência e outro dia ficam de fora", () => {
  const m = com([
    tarefa("porDia", { dia: AMANHA }),
    tarefa("porQuando", { quando: AMANHA + "T21:00" }),
    tarefa("porBloco", { bloco: { dia: AMANHA, id: "h0900" } }),
    tarefa("porEstrela", { hoje: AMANHA }),
    tarefa("porPrazo", { prazo: AMANHA }),
    tarefa("feita", { dia: AMANHA, feitoEm: AGORA - 1000 }),
    tarefa("ref", { dia: AMANHA, lista: "referencia" }),
    tarefa("outroDia", { dia: SABADO }),
    tarefa("semData"),
  ]);
  assert.deepEqual(doDia(m, AMANHA).sort(), ["porBloco", "porDia", "porEstrela", "porPrazo", "porQuando"]);
});

test("Amanhã: a estrela de hoje vence — hoje + lembrete de amanhã aparece nos dois; estrela velha + lembrete de amanhã só em Amanhã", () => {
  const m = com([
    tarefa("nosDois", { hoje: HOJE, quando: AMANHA + "T21:00" }),
    tarefa("soAmanha", { hoje: "2026-12-08", quando: AMANHA + "T21:00" }),
    tarefa("soAmanhaSemEstrela", { quando: AMANHA + "T08:00" }),
  ]);
  assert.deepEqual(doDia(m, AMANHA).sort(), ["nosDois", "soAmanha", "soAmanhaSemEstrela"]);
  assert.deepEqual(noHoje(m), ["nosDois"]);
});

test("dia futuro ignora a estrela velha; hoje usa a regra do Hoje (estrela velha vale lá)", () => {
  const m = com([tarefa("velha", { hoje: "2026-12-08" }), tarefa("prazoOntem", { prazo: "2026-12-09" })]);
  assert.deepEqual(doDia(m, AMANHA), []);
  assert.deepEqual(doDia(m, HOJE).sort(), ["prazoOntem", "velha"]);
  assert.deepEqual(noHoje(m).sort(), ["prazoOntem", "velha"]);
});

test("carga do dia: minutos (30 quando não tem), livre da grade e lotado", () => {
  const m = com([tarefa("a", { dia: AMANHA, minutos: 45 }), tarefa("b", { dia: AMANHA })]);
  const c = m.r(`semCargaDoDia(${J(AMANHA)}, ${AGORA})`);
  assert.deepEqual(Object.keys(c).sort(), ["livre", "lotado", "minutos"]);
  assert.equal(c.minutos, 75);
  const l = m.r(`livreNoDia(${J(AMANHA)}, ${AGORA})`);
  assert.equal(c.livre, l.geral + Object.values(l.porContexto).reduce((s, v) => s + v, 0));
  assert.equal(c.lotado, c.minutos > c.livre);
});

test("carga do dia: sábado sem grade usa livreSemGrade (2 h) e fica lotado quando passa", () => {
  const cabe = com([tarefa("a", { dia: SABADO, minutos: 90 })]);
  assert.deepEqual(cabe.r(`semCargaDoDia(${J(SABADO)}, ${AGORA})`), { minutos: 90, livre: 120, lotado: false });
  const cheio = com([tarefa("a", { dia: SABADO, minutos: 90 }), tarefa("b", { dia: SABADO, minutos: 40 })]);
  assert.deepEqual(cheio.r(`semCargaDoDia(${J(SABADO)}, ${AGORA})`), { minutos: 130, livre: 120, lotado: true });
  cheio.r("PV.cfg = Object.assign({}, PV.cfg, { livreSemGrade: 4 })");
  assert.equal(cheio.r(`semCargaDoDia(${J(SABADO)}, ${AGORA})`).livre, 240);
});

test("mover para o dia: com lembrete mantém a hora e a estrela vai junto; sem lembrete grava dia, estrela só se for hoje, e solta o bloco", () => {
  const m = com([
    tarefa("hora", { quando: HOJE + "T15:30", hoje: HOJE }),
    tarefa("soData", { quando: HOJE }),
    tarefa("solta", { hoje: HOJE, bloco: { dia: HOJE, id: "h0900" } }),
    tarefa("comDia", { quando: HOJE + "T10:00", dia: HOJE }),
  ]);
  const mv = (id, dia) => m.r(`semMoverParaDia(PV.itens.get(${J(id)}), ${J(dia)}, ${AGORA})`);
  assert.deepEqual(mv("hora", SABADO), { quando: SABADO + "T15:30", hoje: SABADO });
  assert.equal(mv("soData", SABADO).quando, SABADO);
  assert.deepEqual(mv("solta", SABADO), { dia: SABADO, hoje: null, bloco: null });
  assert.deepEqual(mv("solta", HOJE), { dia: HOJE, hoje: HOJE, bloco: null });
  const c = mv("comDia", AMANHA);
  assert.equal(c.quando, AMANHA + "T10:00");
  assert.equal(c.dia, AMANHA, "o dia velho não pode manter a tarefa na coluna de antes");
});

test("Semana: sete colunas de hoje a +6, cada uma com contagem e minutos; âmbar só quando não cabe", () => {
  const m = com([
    tarefa("a", { dia: AMANHA, minutos: 30 }),
    tarefa("g1", { dia: SABADO, minutos: 90 }), tarefa("g2", { dia: SABADO, minutos: 90 }),
  ]);
  m.r('T.subs.hoje = "semana"');
  const h = m.r("telaHoje()");
  const colunas = [...h.matchAll(/data-acao="sem-dia" data-dia="([^"]+)"/g)].map(x => x[1]);
  assert.deepEqual(colunas, ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
  const col = d => h.slice(h.indexOf(`data-dia="${d}"`), h.indexOf("</button>", h.indexOf(`data-dia="${d}"`)));
  assert.match(col(SABADO), /class="etq amb"/);
  assert.match(col(SABADO), /3h de 2h/);
  assert.doesNotMatch(col(AMANHA), /etq amb/);
  assert.match(col(AMANHA), /1 tarefa/);
});

test("Sem dia: só as próximas sem nenhuma data, pelos pontos, cada uma com Pôr em…", () => {
  const m = com([
    tarefa("pouco"), tarefa("muito", { milhas: 500 }), tarefa("sapo", { sapo: true }),
    tarefa("comDia", { dia: AMANHA }), tarefa("comEstrela", { hoje: HOJE }), tarefa("noPrazo", { prazo: "2026-12-30" }),
    tarefa("aguardando", { lista: "aguardando" }), tarefa("feita", { feitoEm: AGORA - 1 }),
  ]);
  assert.deepEqual(m.r(`semSemDia([...PV.itens.values()], ${AGORA}).map(i => i.id)`), ["sapo", "muito", "pouco"]);
  m.r('T.subs.hoje = "semana"');
  const h = m.r("telaHoje()");
  const sem = h.slice(h.indexOf('data-secao="semdia"'));
  assert.deepEqual([...sem.matchAll(/class="ficha[^"]*" data-id="([^"]+)"/g)].map(x => x[1]), ["sapo", "muito", "pouco"]);
  assert.equal([...sem.matchAll(/data-acao="sem-por-em"/g)].length, 3);
});

test("texto do usuário escapado em Amanhã, Semana, Sem dia e na folha do dia", () => {
  const m = com([tarefa("x", { titulo: RUIM, dia: AMANHA }), tarefa("y", { titulo: RUIM })]);
  for (const seg of ["amanha", "semana"]) {
    m.r(`T.subs.hoje = ${J(seg)}`);
    assert.ok(!m.r("telaHoje()").includes("<img src=x"), seg);
  }
  acao(m, "sem-dia", { dia: AMANHA });
  assert.ok(m.html().includes("&lt;img"), "a folha mostra o título");
  assert.ok(!m.html().includes("<img src=x"));
});

test("Amanhã na tela: título do dia, carga, tarefas e a linha rápida; sem grade vira uma lista só", () => {
  const m = com([tarefa("a", { dia: AMANHA }), tarefa("b", { dia: AMANHA, bloco: { dia: AMANHA, id: "h0900" } })]);
  m.r('T.subs.hoje = "amanha"');
  const h = m.r("telaHoje()");
  assert.match(h, /data-id="a"/);
  assert.match(h, /data-id="b"/);
  assert.match(h, /data-form="amanha"/);
  assert.match(h, /data-solta="blocodia:2026-12-11:h0900"/);
  const sab = com([tarefa("a", { dia: SABADO })]);
  sab.r(`T.subs.hoje = "amanha"; __agora = new Date(2026, 11, 11, 12, 0).getTime()`);
  const s = sab.r("telaHoje()");
  assert.match(s, /data-id="a"/);
  assert.doesNotMatch(s, /blocodia:[^:"]+:hd/, "sem grade não há blocos, só a lista inteira como zona");
});

test("linha rápida de Amanhã cria a tarefa com o dia de amanhã", () => {
  const m = com([]);
  m.r(`FORMS.amanha({ querySelector: () => ({ value: "  Ligar para o contador " }) })`);
  const g = m.r('__gravou.filter(g => g[0] === "item").map(g => g[1])');
  assert.equal(g.length, 1);
  assert.equal(g[0].titulo, "Ligar para o contador");
  assert.equal(g[0].dia, AMANHA);
  assert.equal(g[0].lista, "proximas");
  assert.equal(g[0].hoje, null);
});

test("sem-dia abre a folha do dia; sem-mover abre o painel e depois grava; sem-por-em põe a tarefa num dia", () => {
  const m = com([tarefa("a", { dia: AMANHA }), tarefa("b")]);
  acao(m, "sem-dia", { dia: AMANHA });
  assert.equal(m.r("folhaAtual.sem.dia"), AMANHA);
  assert.match(m.html(), /data-acao="sem-mover" data-id="a"/);
  acao(m, "sem-mover", { id: "a" });
  assert.match(m.html(), /data-acao="sem-mover" data-id="a" data-para="2026-12-12"/);
  assert.equal(gravados(m, "a").length, 0, "abrir o painel não grava");
  acao(m, "sem-mover", { id: "a", para: SABADO });
  const g = gravados(m, "a");
  assert.equal(g.length, 1);
  assert.equal(g[0].dia, SABADO);
  assert.ok(m.r("__brindes").some(t => /sábado/.test(t)), "o brinde diz para onde foi");
  m.r('T.subs.hoje = "semana"');
  acao(m, "sem-por-em", { id: "b" });
  assert.match(m.r("telaHoje()"), /data-acao="sem-por-em" data-id="b" data-para="2026-12-14"/);
  acao(m, "sem-por-em", { id: "b", para: HOJE });
  assert.deepEqual([gravados(m, "b")[0].dia, gravados(m, "b")[0].hoje], [HOJE, HOJE]);
});

test("mover recusa dia fora da semana e item que sumiu; segundo toque colado não grava de novo", () => {
  const m = com([tarefa("a")]);
  m.semTrava();
  m.r(`ACOES["sem-por-em"]({ id: "a", para: "2027-05-01" })`);
  m.r(`ACOES["sem-por-em"]({ id: "nao-existe", para: ${J(AMANHA)} })`);
  assert.equal(gravados(m, "a").length, 0);
  m.r(`ACOES["sem-por-em"]({ id: "a", para: ${J(AMANHA)} })`);
  m.r(`ACOES["sem-por-em"]({ id: "a", para: ${J(SABADO)} })`);  // eco do toque: a trava segura
  assert.equal(gravados(m, "a").length, 1);
});

test("arrastar para os blocos de amanhã: grava bloco e dia; com horário marcado recusa", () => {
  const m = com([tarefa("a"), tarefa("h", { quando: HOJE + "T15:00" })]);
  m.r(`semSoltarNoBloco("a", ${J(AMANHA)}, "h0900")`);
  const a = gravados(m, "a")[0];
  assert.deepEqual([a.bloco, a.hoje, a.dia], [{ dia: AMANHA, id: "h0900" }, AMANHA, AMANHA]);
  m.r(`semSoltarNoBloco("h", ${J(AMANHA)}, "h0900")`);
  assert.equal(gravados(m, "h").length, 0);
  m.r(`semSoltarNoBloco("a", ${J(AMANHA)}, "")`);
  assert.equal(gravados(m, "a")[1].bloco, null);
});

test("as ajudas e os registros existem", () => {
  const m = com([]);
  assert.equal(m.r('["sem-mover", "sem-dia", "sem-por-em"].every(k => typeof ACOES[k] === "function")'), true);
  assert.equal(m.r('typeof FORMS.amanha'), "function");
  assert.equal(m.r('["amanha", "semana", "semdia"].every(k => !!AJUDA[k])'), true);
});

/* ---------- fix round 1: Amanha com o passo da vez ---------- */
test("Amanhã: a mãe com passo aberto dá o lugar ao passo da vez, com ↳ (a regra do Hoje, para amanhã); a Semana continua com a mãe", () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto", dia: AMANHA }), tarefa("p1", { pai: "mae", ordem: 0 }), tarefa("p2", { pai: "mae", ordem: 1 }),
    tarefa("p3", { pai: "mae", ordem: 2, quando: AMANHA + "T09:00" }), tarefa("solta", { dia: AMANHA }), tarefa("outra", { dia: SABADO }), tarefa("o1", { pai: "outra", ordem: 0 })]);
  assert.deepEqual(m.r(`semTarefasDoDia([...PV.itens.values()], ${J(AMANHA)}, ${AGORA}, true).map(i => i.id)`).sort(), ["p1", "p3", "solta"]);
  assert.deepEqual(doDia(m, AMANHA).sort(), ["mae", "p3", "solta"], "a Semana fica como era: a mae, que se move ali");
  const h = m.r("semTelaAmanha()");
  assert.ok(!h.includes('data-id="mae"') && !h.includes('data-id="p2"') && !h.includes('data-id="o1"'));
  assert.match(h, /<span class="de-mae">↳ Pagar boleto<\/span><span class="titulo">p1<\/span>/);
  assert.match(h, /3 tarefas/);
});
