// A Agenda (src/telas-agenda.js): Hoje › Agenda, um calendario so para olhar, na semana (domingo a sabado, horas das 6
// as 23) ou no mes. Os eventos (eventosDaAgenda) e as faixas lado a lado (agFaixas) sao contas puras; a tela so desenha.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 15, 10, 30).getTime();  // terca, 15/12/2026, 10h30: a semana vai de 13/12 (domingo) a 19/12
const DOM = "2026-12-13", SAB = "2026-12-19";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const com = (its, agoraEm = AGORA) => carregar({ agoraEm, itens: its });
const TODOS = { lembretes: true, dia: true, prazos: true, blocos: true };
const eventos = (m, ini = DOM, fim = SAB, filtros = TODOS) => m.r(`eventosDaAgenda([...PV.itens.values()], ${J(ini)}, ${J(fim)}, ${J(filtros)})`);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
/* a Agenda dentro do Hoje: o segmento e o estado da sessao */
const agenda = (m, est) => { m.r(`T.rota = "hoje"; T.subs.hoje = "agenda"; ${est ? `T.agenda = ${J(est)}` : "delete T.agenda"}`); return m.r("telaHoje()"); };
/* o pedaco do HTML de uma coluna do dia (do ag-col dela ate a proxima) */
const coluna = (h, dia) => { const a = h.indexOf(`data-col="${dia}"`); return a < 0 ? "" : h.slice(a, h.indexOf('data-col="', a + 1) >= 0 ? h.indexOf('data-col="', a + 1) : undefined); };

/* ---------- eventosDaAgenda ---------- */
const CINCO = () => [
  tarefa("lemb", { quando: "2026-12-15T15:00", minutos: 40 }),
  tarefa("tdia", { dia: "2026-12-16" }),
  // posta num bloco: a ficha e a grade sempre poem a estrela e o dia no mesmo dia do bloco (ficha.js, grade.js)
  tarefa("tbloco", { hoje: "2026-12-17", dia: "2026-12-17", bloco: { dia: "2026-12-17", id: "h1430" } }),
  tarefa("tprazo", { prazo: "2026-12-18" }),
  tarefa("feita", { dia: "2026-12-15", feitoEm: AGORA - 3600000 }),
];

test("eventosDaAgenda: lembrete no horario (minutos ou 30), dia sem hora, bloco no horario do bloco, prazo como 'vence'; a feita vem marcada", () => {
  const m = com(CINCO());
  const ev = eventos(m), de = id => ev.filter(e => e.id === id);
  assert.equal(ev.length, 5);
  assert.deepEqual(de("lemb"), [{ id: "lemb", tipo: "lembrete", dia: "2026-12-15", ini: "15:00", fim: "15:40", titulo: "lemb", feito: false }]);
  assert.deepEqual(de("tdia"), [{ id: "tdia", tipo: "dia", dia: "2026-12-16", titulo: "tdia", feito: false }]);
  assert.deepEqual(de("tbloco"), [{ id: "tbloco", tipo: "bloco", dia: "2026-12-17", ini: "14:30", fim: "16:30", titulo: "tbloco", feito: false, bloco: "Agenda e tarefas" }]);
  assert.deepEqual(de("tprazo"), [{ id: "tprazo", tipo: "prazo", dia: "2026-12-18", titulo: "tprazo", feito: false }]);
  assert.deepEqual(de("feita"), [{ id: "feita", tipo: "dia", dia: "2026-12-15", titulo: "feita", feito: true }]);
  m.r(`PV.itens.get("lemb").minutos = null`);
  assert.equal(eventos(m).find(e => e.id === "lemb").fim, "15:30", "sem minutos, 30");
  assert.deepEqual(eventos(m, "2026-12-16", "2026-12-16").map(e => e.id), ["tdia"], "so o periodo pedido");
});

test("eventosDaAgenda: cada filtro tira o seu tipo; a tarefa posta num bloco e Tarefa do dia, e Blocos da grade so tira o fundo", () => {
  const m = com(CINCO());
  const tipos = f => eventos(m, DOM, SAB, Object.assign({}, TODOS, f)).map(e => e.tipo).sort();
  assert.deepEqual(tipos({}), ["bloco", "dia", "dia", "lembrete", "prazo"]);
  assert.deepEqual(tipos({ lembretes: false }), ["bloco", "dia", "dia", "prazo"]);
  assert.deepEqual(tipos({ dia: false }), ["lembrete", "prazo"], "Tarefas do dia leva junto a tarefa no horario do bloco");
  assert.deepEqual(tipos({ prazos: false }), ["bloco", "dia", "dia", "lembrete"]);
  assert.deepEqual(tipos({ blocos: false }), ["bloco", "dia", "dia", "lembrete", "prazo"], "Blocos da grade nao tira tarefa nenhuma");
  assert.deepEqual(m.r(`eventosDaAgenda([...PV.itens.values()], ${J(DOM)}, ${J(SAB)}).length`), 5, "sem filtros: tudo");
});

test("eventosDaAgenda (revisao 1): a tarefa com estrela no bloco de hoje fica no horario do bloco com Blocos da grade desligado, e sai so com Tarefas do dia", () => {
  const m = com([tarefa("noBloco", { hoje: "2026-12-15", bloco: { dia: "2026-12-15", id: "h1430" } })]);
  const ve = f => eventos(m, DOM, SAB, Object.assign({}, TODOS, f)).map(e => `${e.tipo}@${e.dia} ${e.ini || ""}`.trim());
  assert.deepEqual(ve({}), ["bloco@2026-12-15 14:30"]);
  assert.deepEqual(ve({ blocos: false }), ["bloco@2026-12-15 14:30"], "o filtro do fundo nao some com a tarefa");
  assert.deepEqual(ve({ dia: false }), [], "e uma Tarefa do dia");
});

test("eventosDaAgenda: a estrela de hoje ou do futuro e um dia; a estrela velha nao; com hora no mesmo dia, so o horario aparece", () => {
  const m = com([
    tarefa("estrelaHoje", { hoje: "2026-12-15" }),
    tarefa("estrelaFutura", { hoje: "2026-12-17" }),
    tarefa("estrelaVelha", { hoje: "2026-12-14" }),
    tarefa("diaEHora", { dia: "2026-12-16", quando: "2026-12-16T08:00" }),
    tarefa("diaEOutraHora", { dia: "2026-12-16", quando: "2026-12-18T08:00" }),
  ]);
  const ev = eventos(m), so = id => ev.filter(e => e.id === id).map(e => `${e.tipo}@${e.dia}`);
  assert.deepEqual(so("estrelaHoje"), ["dia@2026-12-15"]);
  assert.deepEqual(so("estrelaFutura"), ["dia@2026-12-17"]);
  assert.deepEqual(so("estrelaVelha"), []);
  assert.deepEqual(so("diaEHora"), ["lembrete@2026-12-16"], "o dia com hora nao se repete em dia inteiro");
  assert.deepEqual(so("diaEOutraHora").sort(), ["dia@2026-12-16", "lembrete@2026-12-18"]);
});

test("eventosDaAgenda: so PV.itens das listas de tarefa; sem lixo, referencia, passo de plano ou origem; a repeticao so com o que ja existe", () => {
  const m = com([
    tarefa("ok", { dia: "2026-12-16" }),
    tarefa("lixo", { dia: "2026-12-16", lista: "lixo" }),
    tarefa("ref", { dia: "2026-12-16", lista: "referencia" }),
    tarefa("dePlano", { dia: "2026-12-16", lista: "passo" }),
    tarefa("origem", { dia: "2026-12-16", lista: "origem" }),
    tarefa("arquivada", { quando: "2026-12-14T09:00", lista: "feito", feitoEm: AGORA - 864e5, plano: "p1" }),
    tarefa("serie", { quando: "2026-12-16T07:00", repetir: { tipo: "dia" } }),
  ]);
  const ev = eventos(m);
  assert.deepEqual(ev.map(e => e.id).sort(), ["arquivada", "ok", "serie"]);
  assert.equal(ev.find(e => e.id === "arquivada").feito, true);
  assert.equal(ev.filter(e => e.id === "serie").length, 1, "a serie nao se desdobra pelos outros dias");
});

/* Ruling 1: a mae com passo aberto nao e um 'dia': o passo da vez entra no lugar dela, com o nome dela em cima; o prazo e
   o lembrete dela continuam, com o id dela. Ruling 2: o passo com data propria aparece como qualquer tarefa. */
test("eventosDaAgenda: a mae com passo aberto da o lugar ao passo da vez; o prazo e o lembrete dela ficam com ela", () => {
  const m = com([
    tarefa("mae", { titulo: "Mudar de casa", dia: "2026-12-16", prazo: "2026-12-18", quando: "2026-12-17T09:00" }),
    tarefa("p2", { titulo: "Embalar", pai: "mae", ordem: 1, dia: "2026-12-19" }),
    tarefa("p1", { titulo: "Pedir caixas", pai: "mae", ordem: 0 }),
    tarefa("p3", { titulo: "Ligar", pai: "mae", ordem: 2, quando: "2026-12-14T11:00", prazo: "2026-12-14" }),
  ]);
  const ev = eventos(m), so = id => ev.filter(e => e.id === id).map(e => `${e.tipo}@${e.dia}`).sort();
  assert.deepEqual(so("mae"), ["lembrete@2026-12-17", "prazo@2026-12-18"], "a mae nao entra como dia");
  const vez = ev.find(e => e.id === "p1");
  assert.deepEqual(vez, { id: "p1", tipo: "dia", dia: "2026-12-16", titulo: "Pedir caixas", feito: false, mae: "Mudar de casa" });
  assert.deepEqual(so("p2"), ["dia@2026-12-19"], "o passo com dia proprio, no dia dele");
  assert.equal(ev.find(e => e.id === "p2").mae, "Mudar de casa");
  assert.deepEqual(so("p3"), ["lembrete@2026-12-14", "prazo@2026-12-14"]);
  // o passo da vez anda: concluido o p1, o p2 representa a mae no dia 16 (e continua no 19, o dele)
  m.r(`PV.itens.get("p1").feitoEm = ${AGORA - 1000}`);
  const ev2 = eventos(m);
  assert.deepEqual(ev2.filter(e => e.id === "p2").map(e => e.dia).sort(), ["2026-12-16", "2026-12-19"]);
  assert.deepEqual(ev2.filter(e => e.id === "p1").map(e => e.dia), [], "o passo feito que nao tem data propria nao aparece");
  // sem passo aberto, a mae volta a ser ela mesma no dia dela
  m.r(`for (const id of ["p2", "p3"]) PV.itens.get(id).feitoEm = ${AGORA - 1000}`);
  assert.deepEqual(eventos(m).filter(e => e.id === "mae").map(e => e.tipo).sort(), ["dia", "lembrete", "prazo"]);
});

test("eventosDaAgenda: a estrela e o bloco da mae tambem passam para o passo da vez, no horario do bloco (e nao repetem em dia inteiro)", () => {
  const m = com([
    tarefa("mae", { titulo: "Mae", hoje: "2026-12-17", dia: "2026-12-17", bloco: { dia: "2026-12-17", id: "h0900" } }),
    tarefa("s1", { titulo: "Passo", pai: "mae", ordem: 0 }),
    tarefa("mae2", { titulo: "Mae 2", hoje: "2026-12-15" }),
    tarefa("s2", { titulo: "Passo 2", pai: "mae2", ordem: 0 }),
  ]);
  const ev = eventos(m), so = id => ev.filter(e => e.id === id).map(e => [e.tipo, e.dia, e.ini || "", e.mae]);
  assert.deepEqual(ev.filter(e => e.id === "mae" || e.id === "mae2"), []);
  assert.deepEqual(so("s1"), [["bloco", "2026-12-17", "09:00", "Mae"]], "o bloco da mae e um horario do passo: nada em dia inteiro");
  assert.deepEqual(so("s2"), [["dia", "2026-12-15", "", "Mae 2"]]);
});

/* Revisao 1 (ruling 1): a hora que e so da mae (o lembrete dela) nao tira o passo da vez do dia dela. */
test("eventosDaAgenda (revisao 1): a mae com dia e lembrete no mesmo dia: o passo da vez fica no dia inteiro e o lembrete dela continua", () => {
  const m = com([
    tarefa("maeHora", { titulo: "Consulta", dia: "2026-12-16", quando: "2026-12-16T09:00" }),
    tarefa("passo", { titulo: "Separar exames", pai: "maeHora", ordem: 0 }),
  ]);
  const ev = eventos(m).map(e => `${e.id}:${e.tipo}@${e.dia}${e.ini ? " " + e.ini : ""}`).sort();
  assert.deepEqual(ev, ["maeHora:lembrete@2026-12-16 09:00", "passo:dia@2026-12-16"]);
  assert.match(agenda(m), /data-id="passo"[^>]*><span class="ag-ev-m">↳ Consulta<\/span>/, "na faixa de cima, com o nome da mae");
});

/* ---------- as faixas: o que se cruza divide a coluna (Review Focus 5) e o que cai fora das 6-24 e preso na borda ---------- */
test("agFaixas: dois as 15h ficam lado a lado (2 faixas); quem nao cruza fica com a coluna inteira", () => {
  const m = com([]);
  const f = m.r(`agFaixas([{ id: "a", ini: "15:00", fim: "15:30" }, { id: "b", ini: "15:00", fim: "16:00" }, { id: "c", ini: "18:00", fim: "18:30" }])`);
  const de = id => f.find(e => e.id === id);
  assert.deepEqual([de("a").faixas, de("b").faixas], [2, 2]);
  assert.notEqual(de("a").faixa, de("b").faixa);
  assert.deepEqual([de("c").faixa, de("c").faixas], [0, 1]);
  assert.equal(de("a").de, 15 * 60);
  assert.ok(de("a").ate - de("a").de >= 55, "a altura minima (44 px) conta para quem cruza com quem");
  // em cadeia: a cruza b, b cruza c, a nao cruza c: tres na mesma conta, c reaproveita a faixa de a
  const g = m.r(`agFaixas([{ id: "a", ini: "09:00", fim: "10:00" }, { id: "b", ini: "09:30", fim: "11:00" }, { id: "c", ini: "10:30", fim: "11:30" }])`);
  assert.deepEqual(g.map(e => [e.id, e.faixa, e.faixas]), [["a", 0, 2], ["b", 1, 2], ["c", 0, 2]]);
});

test("agFaixas: antes das 06:00 fica preso no alto, perto da meia-noite fica preso embaixo; nada some", () => {
  const m = com([]);
  const f = m.r(`agFaixas([{ id: "cedo", ini: "05:00", fim: "05:30" }, { id: "madrugada", ini: "02:00", fim: "02:30" }, { id: "tarde", ini: "23:50", fim: "24:00" }])`);
  const de = id => f.find(e => e.id === id);
  assert.equal(de("cedo").de, 360);
  assert.equal(de("madrugada").de, 360);
  assert.deepEqual([de("cedo").faixas, de("madrugada").faixas], [2, 2], "os dois presos no alto ficam lado a lado");
  assert.equal(de("tarde").ate, 1440);
  assert.ok(de("tarde").de < 23 * 60 + 50 && de("tarde").ate - de("tarde").de >= 55);
  assert.equal(de("cedo").ini, "05:00", "o horario de verdade continua no evento");
});

/* ---------- a tela Semana ---------- */
test("Semana: 7 colunas de domingo a sabado, horas das 6 as 23, faixa 'dia inteiro', a linha do agora so na coluna de hoje", () => {
  const m = com(CINCO());
  const h = agenda(m);
  assert.match(h, /data-acao="seg" data-seg="agenda" aria-pressed="true"/);
  assert.equal((h.match(/class="ag-col[ "]/g) || []).length, 7);
  const dias = [...h.matchAll(/data-col="(\d{4}-\d{2}-\d{2})"/g)].map(x => x[1]);
  assert.deepEqual(dias, ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]);
  const cab = [...h.matchAll(/<div class="ag-cab[^"]*"><small>([^<]+)<\/small><b>(\d+)<\/b>/g)].map(x => x[1] + " " + x[2]);
  assert.deepEqual(cab, ["dom 13", "seg 14", "ter 15", "qua 16", "qui 17", "sex 18", "sáb 19"]);
  assert.match(h, /<div class="ag-cab hoje"><small>ter<\/small><b>15<\/b>/);
  const horas = [...h.matchAll(/<span class="ag-h"[^>]*>(\d+)h<\/span>/g)].map(x => Number(x[1]));
  assert.deepEqual(horas, Array.from({ length: 18 }, (_, k) => k + 6));
  assert.match(h, /class="ag-diainteiro/);
  assert.match(h, />Dia inteiro</);
  assert.equal((h.match(/class="ag-agora"/g) || []).length, 1);
  assert.match(coluna(h, "2026-12-15"), /class="ag-agora" style="top:216px"/, "10h30: (630 - 360) x 0,8 px");
  assert.doesNotMatch(coluna(h, "2026-12-16"), /ag-agora/);
});

test("Semana: os itens sao botoes data-acao='editar' com data-id; lembrete no horario, dia e prazo em cima, a feita apagada", () => {
  const m = com(CINCO());
  const h = agenda(m);
  for (const id of ["lemb", "tdia", "tbloco", "tprazo", "feita"]) assert.match(h, new RegExp(`<button type="button" class="ag-ev [^"]*" data-acao="editar" data-id="${id}"`), id);
  assert.match(coluna(h, "2026-12-15"), /data-id="lemb" style="top:432px;height:44px;left:0%;width:100%"/, "15h: (900 - 360) x 0,8; 40 min vira a altura minima");
  assert.match(coluna(h, "2026-12-17"), /data-id="tbloco" style="top:408px;height:96px;left:0%;width:100%"/, "o bloco das 14h30 as 16h30");
  const cima = trechoDiaInteiro(h);
  assert.match(cima, /class="ag-ev prazo" data-acao="editar" data-id="tprazo"[^>]*>.*vence/);
  assert.match(cima, /class="ag-ev dia" data-acao="editar" data-id="tdia"/);
  assert.match(cima, /class="ag-ev dia feito" data-acao="editar" data-id="feita"/);
  assert.doesNotMatch(h, /data-arrasta|data-deslizar/, "nada se arrasta");
  for (const x of h.matchAll(/class="ag-ev[^"]*"[^>]*style="top:\d+px;height:(\d+)px/g)) assert.ok(Number(x[1]) >= 44, "altura minima 44 px");
  assert.match(h, /aria-label="Lembrete, 15:00 a 15:40: lemb"/);
  assert.match(h, /aria-label="Vence: tprazo"/);
  assert.match(h, /aria-label="Tarefa do dia: feita, concluída"/);
});
const trechoDiaInteiro = h => h.slice(h.indexOf("ag-diainteiro"), h.indexOf('class="ag-horas'));

test("Semana (Review Focus 5): dois lembretes as 15h ficam lado a lado, 50% cada, e a coluna do dia alarga para cada um ter 44 px", () => {
  const m = com([tarefa("a", { quando: "2026-12-16T15:00" }), tarefa("b", { quando: "2026-12-16T15:00", minutos: 60 })]);
  const h = agenda(m), col = coluna(h, "2026-12-16");
  assert.match(col, /data-id="a" style="top:432px;height:44px;left:(0|50)%;width:50%"/, "30 min: a altura minima");
  assert.match(col, /data-id="b" style="top:432px;height:48px;left:(0|50)%;width:50%"/, "60 min: 48 px");
  const lados = [...col.matchAll(/style="top:432px;height:\d+px;left:(\d+)%;width:50%"/g)].map(x => x[1]).sort();
  assert.deepEqual(lados, ["0", "50"], "um em cada metade: nenhum cobre o outro");
  assert.match(h, /grid-template-columns:var\(--ag-calha\)( minmax\(46px, 1fr\)){3} minmax\(92px, 1fr\)( minmax\(46px, 1fr\)){3}/);
});

test("Semana: o lembrete antes das 6h fica no alto com o horario de verdade; o passo da vez leva o nome da mae", () => {
  const m = com([
    tarefa("cedo", { quando: "2026-12-14T05:00" }),
    tarefa("mae", { titulo: "Mudar de casa", dia: "2026-12-16" }),
    tarefa("p1", { titulo: "Pedir caixas", pai: "mae", ordem: 0 }),
  ]);
  const h = agenda(m);
  assert.match(coluna(h, "2026-12-14"), /data-id="cedo" style="top:0px;height:44px[^"]*"[^>]*><span class="ag-ev-h">05:00<\/span>/);
  assert.match(trechoDiaInteiro(h), /data-id="p1"[^>]*><span class="ag-ev-m">↳ Mudar de casa<\/span><span class="ag-ev-t">Pedir caixas<\/span>/);
  assert.doesNotMatch(h, /data-id="mae"/);
});

test("Semana: o fundo dos blocos vem da grade do dia e sai com o filtro Blocos da grade; a tarefa no bloco fica", () => {
  const m = com([tarefa("nb", { hoje: "2026-12-14", dia: "2026-12-14", bloco: { dia: "2026-12-14", id: "h0700" } })]);
  const h = agenda(m), seg = coluna(h, "2026-12-14");
  assert.equal((seg.match(/class="ag-bloco"/g) || []).length, 5, "a grade de fabrica tem 5 blocos na segunda");
  assert.match(seg, /class="ag-bloco" style="top:48px;height:96px"[^>]*><span>Rotina pessoal<\/span>/);
  assert.doesNotMatch(coluna(h, "2026-12-13"), /ag-bloco/, "domingo nao tem grade");
  assert.match(seg, /data-id="nb" style="top:48px;height:96px;left:0%;width:100%"/, "a tarefa no horario do bloco das 7h");
  acao(m, "agenda-filtro", { v: "blocos" });
  const sem = m.r("telaHoje()");
  assert.doesNotMatch(sem, /class="ag-bloco"/);
  assert.match(coluna(sem, "2026-12-14"), /data-id="nb" style="top:48px;height:96px;left:0%;width:100%"/, "sem o fundo, a tarefa continua no horario");
  assert.match(m.r("AJUDA.agenda[1]"), /Blocos da grade \(s[óo] na Semana: o fundo/, "a ajuda diz que Blocos da grade e so o fundo");
});

/* ---------- a tela Mes ---------- */
test("Mes: grade de semanas inteiras (5 ou 6), ate 3 itens por dia e '+N'; os dias de fora do mes ficam apagados", () => {
  const m = com([
    tarefa("a", { quando: "2026-12-15T08:00" }), tarefa("b", { dia: "2026-12-15" }), tarefa("c", { prazo: "2026-12-15" }),
    tarefa("d", { quando: "2026-12-15T09:00" }), tarefa("e", { quando: "2026-12-15T10:00" }),
    tarefa("f", { dia: "2026-12-02" }),
  ]);
  const h = agenda(m, { modo: "mes", inicio: "2026-12-01", filtros: TODOS });
  const dias = [...h.matchAll(/data-acao="agenda-dia" data-dia="(\d{4}-\d{2}-\d{2})"/g)].map(x => x[1]);
  assert.equal(dias.length, 35, "dezembro de 2026: 29/11 a 02/01, cinco semanas");
  assert.equal(dias[0], "2026-11-29");
  assert.equal(dias[34], "2027-01-02");
  const d15 = h.slice(h.indexOf('data-dia="2026-12-15"'), h.indexOf('data-dia="2026-12-16"'));
  assert.equal((d15.match(/class="ag-mi /g) || []).length, 3);
  assert.match(d15, /\+2/);
  assert.match(h, /class="ag-mdia fora"[^>]*data-dia="2026-11-29"|data-dia="2026-11-29"[^>]*class="ag-mdia fora"/);
  assert.match(h, /class="ag-mdia hoje"/);
  assert.match(h, /Dezembro de 2026/);
  // agosto de 2026 comeca num sabado: seis semanas; fevereiro de 2026 caberia em quatro e ganha a quinta
  assert.equal((agenda(m, { modo: "mes", inicio: "2026-08-01", filtros: TODOS }).match(/data-acao="agenda-dia"/g) || []).length, 42);
  assert.equal((agenda(m, { modo: "mes", inicio: "2026-02-01", filtros: TODOS }).match(/data-acao="agenda-dia"/g) || []).length, 35);
});

test("Mes: tocar no dia abre a Semana daquele dia; os filtros valem no mes tambem", () => {
  const m = com([tarefa("c", { prazo: "2026-12-24" })]);
  let h = agenda(m, { modo: "mes", inicio: "2026-12-01", filtros: TODOS });
  assert.match(h, /class="ag-mi prazo[^"]*">vence c</);
  acao(m, "agenda-filtro", { v: "prazos" });
  assert.doesNotMatch(m.r("telaHoje()"), /class="ag-mi prazo|>vence /, "sem as marcas 'vence' (o texto do '?' fala delas, a grade nao)");
  acao(m, "agenda-dia", { dia: "2026-12-24" });
  assert.deepEqual(m.r("[T.agenda.modo, T.agenda.inicio]"), ["semana", "2026-12-20"]);
  h = m.r("telaHoje()");
  assert.match(h, /data-col="2026-12-24"/);
  assert.equal(m.r("T.agenda.filtros.prazos"), false, "o filtro continua desligado");
});

/* ---------- os controles e o estado da sessao ---------- */
test("controles: pilulas Semana/Mes, ‹ Hoje › com aria-label, 4 filtros com aria-pressed e o '?' agenda", () => {
  const m = com([]);
  const h = agenda(m);
  assert.match(h, /data-acao="agenda-modo" data-v="semana" aria-pressed="true">Semana/);
  assert.match(h, /data-acao="agenda-modo" data-v="mes" aria-pressed="false">Mês/);
  assert.match(h, /data-ajuda="agendamodo"/);
  assert.match(h, /data-acao="agenda-passo" data-v="-1" aria-label="Semana anterior"/);
  assert.match(h, /data-acao="agenda-hoje" aria-label="Ir para hoje">Hoje</);
  assert.match(h, /data-acao="agenda-passo" data-v="1" aria-label="Próxima semana"/);
  const filtros = [...h.matchAll(/data-acao="agenda-filtro" data-v="(\w+)" aria-pressed="(true|false)">([^<]+)</g)].map(x => [x[1], x[2], x[3]]);
  assert.deepEqual(filtros, [["lembretes", "true", "Lembretes"], ["dia", "true", "Tarefas do dia"], ["prazos", "true", "Prazos"], ["blocos", "true", "Blocos da grade"]]);
  assert.match(h, /data-ajuda="agenda"/);
  for (const k of ["agenda", "agendamodo", "segmentos"]) assert.ok(m.r(`AJUDA[${J(k)}][1].length > 40`), k);
  for (const f of ["Lembretes", "Tarefas do dia", "Prazos", "Blocos da grade"]) assert.ok(m.r("AJUDA.agenda[1]").includes(f), f);
  assert.match(h, /13 a 19 de dezembro/);
  const mes = agenda(m, { modo: "mes", inicio: "2026-12-01", filtros: TODOS });
  assert.match(mes, /aria-label="Mês anterior"/);
  assert.match(mes, /aria-label="Próximo mês"/);
});

/* Revisao 1b: controle que nao muda nada e controle morto. O Mes nao tem fundo de blocos, entao nao desenha a pilula
   Blocos da grade; o valor dela fica guardado em T.agenda.filtros e volta com a Semana. */
test("controles (revisao 1b): no Mes so 3 filtros, sem Blocos da grade; a Semana tem 4 e o valor guardado volta com ela", () => {
  const m = com([]);
  const pilulasDe = h => [...h.matchAll(/data-acao="agenda-filtro" data-v="(\w+)" aria-pressed="(true|false)"/g)].map(x => `${x[1]}:${x[2]}`);
  assert.deepEqual(pilulasDe(agenda(m)), ["lembretes:true", "dia:true", "prazos:true", "blocos:true"], "Semana: 4");
  acao(m, "agenda-filtro", { v: "blocos" });
  assert.deepEqual(pilulasDe(m.r("telaHoje()")), ["lembretes:true", "dia:true", "prazos:true", "blocos:false"]);
  acao(m, "agenda-modo", { v: "mes" });
  const mes = m.r("telaHoje()");
  assert.match(mes, /class="ag-mes"/);
  assert.deepEqual(pilulasDe(mes), ["lembretes:true", "dia:true", "prazos:true"], "Mes: 3, sem a pilula que nao muda nada");
  assert.doesNotMatch(mes, /Blocos da grade<\/button>/);
  assert.match(mes, /data-ajuda="agenda"/, "o '?' continua");
  assert.equal(m.r("T.agenda.filtros.blocos"), false, "o valor guardado nao muda no Mes");
  acao(m, "agenda-modo", { v: "semana" });
  assert.deepEqual(pilulasDe(m.r("telaHoje()")), ["lembretes:true", "dia:true", "prazos:true", "blocos:false"], "de volta a Semana, como estava");
  assert.match(m.r("AJUDA.agenda[1]"), /Blocos da grade \(s[óo] na Semana/, "a ajuda diz que Blocos da grade e so da Semana");
});

/* ---------- a faixa sem horario recolhe ---------- */
const SETE = () => [
  ...[1, 2, 3, 4, 5, 6, 7].map(n => tarefa("q" + n, { dia: "2026-12-16" })),
  tarefa("r1", { dia: "2026-12-17" }), tarefa("r2", { dia: "2026-12-17" }),
  tarefa("s1", { dia: "2026-12-18" }), tarefa("s2", { dia: "2026-12-18" }), tarefa("s3", { dia: "2026-12-18" }),
];
/* as sete celulas "dia inteiro": de cada class="ag-diainteiro ate a proxima; a ultima vai ate as horas */
const celulas = h => { const t = h.slice(h.indexOf('class="ag-diainteiro'), h.indexOf('class="ag-horas')); return t.split('class="ag-diainteiro').slice(1); };
const qtdEv = c => (c.match(/class="ag-ev[ "]/g) || []).length;
const ids = c => [...c.matchAll(/class="ag-ev[^"]*" data-acao="editar" data-id="([^"]+)"/g)].map(x => x[1]);
const QUA = 3, QUI = 4, SEX = 5;

test("Semana: a faixa sem horario recolhida mostra no maximo 2 por dia; com 3 ou mais, o primeiro e '+N'", () => {
  const m = com(SETE());
  const c = celulas(agenda(m));
  assert.equal(c.length, 7);
  assert.equal(qtdEv(c[QUA]), 1);
  assert.deepEqual(ids(c[QUA]), ["q1"]);
  assert.match(c[QUA], /<button type="button" class="ag-mais-cima" data-acao="agenda-cima" data-v="abrir" aria-expanded="false" aria-label="Mostrar mais 6 itens de quarta, 16">\+6<\/button>/);
  assert.equal(qtdEv(c[QUI]), 2);
  assert.doesNotMatch(c[QUI], /ag-mais-cima/);
  assert.equal(qtdEv(c[SEX]), 1);
  assert.match(c[SEX], /aria-label="Mostrar mais 2 itens de sexta, 18">\+2<\/button>/);
  assert.equal(m.r("agRotuloMais(1, '2026-12-16')"), "Mostrar mais 1 item de quarta, 16");
});

test("Semana: '+N' abre a faixa de todos os dias; '▴' recolhe", () => {
  const m = com(SETE());
  agenda(m);
  acao(m, "agenda-cima", { v: "abrir" });
  let c = celulas(m.r("telaHoje()"));
  assert.deepEqual(ids(c[QUA]), ["q1", "q2", "q3", "q4", "q5", "q6", "q7"]);
  assert.match(c[QUA], /<button type="button" class="ag-mais-cima" data-acao="agenda-cima" data-v="fechar" aria-expanded="true" aria-label="Recolher os itens sem horário">▴<\/button>/);
  assert.deepEqual(ids(c[SEX]), ["s1", "s2", "s3"]);
  assert.match(c[SEX], /data-v="fechar"/);
  assert.equal(qtdEv(c[QUI]), 2);
  assert.doesNotMatch(c[QUI], /ag-mais-cima/);
  acao(m, "agenda-cima", { v: "fechar" });
  c = celulas(m.r("telaHoje()"));
  assert.deepEqual(ids(c[QUA]), ["q1"]);
  assert.match(c[QUA], /data-v="abrir"/);
  acao(m, "agenda-cima", { v: "x" });
  assert.equal(m.r("T.agenda.cimaAberta"), false);
  acao(m, "agenda-cima", { v: "abrir" }); acao(m, "agenda-cima", { v: "x" });
  assert.equal(m.r("T.agenda.cimaAberta"), true, "valor desconhecido nao muda nada");
});

test("Semana: a faixa aberta fica aberta ao andar de semana e ao filtrar; estado estragado volta recolhido", () => {
  const m = com(SETE());
  agenda(m);
  acao(m, "agenda-cima", { v: "abrir" });
  acao(m, "agenda-passo", { v: "1" }); acao(m, "agenda-passo", { v: "-1" });
  acao(m, "agenda-filtro", { v: "prazos" }); acao(m, "agenda-filtro", { v: "prazos" });
  assert.equal(m.r("T.agenda.cimaAberta"), true);
  assert.equal(qtdEv(celulas(m.r("telaHoje()"))[QUA]), 7);
  const h = agenda(m, { modo: "semana", inicio: DOM, filtros: TODOS, cimaAberta: "sim" });
  assert.equal(qtdEv(celulas(h)[QUA]), 1);
  assert.equal(m.r("T.agenda.cimaAberta"), false);
});

test("controles: o tamanho de toque (44 px) esta no estilo de cada controle novo", () => {
  const css = readFileSync(new URL("../src/estilo.css", import.meta.url), "utf8");
  const regra = sel => (new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css) || [])[2] || "";
  for (const sel of [".ag-seta", ".ag-hoje"]) assert.match(regra(sel), /min-width: 44px; min-height: 44px/, sel);
  for (const sel of [".ag-ev", ".ag-mdia", ".ag-mais-cima"]) assert.match(regra(sel), /min-height: 44px/, sel);
  assert.match(regra(".ag-mdia"), /min-width: 44px/);
});

test("estado da sessao: trocar o modo, andar e filtrar so redesenham (nada no banco, nada no historico)", () => {
  const m = com([tarefa("a", { dia: "2026-12-16" })]);
  agenda(m);
  assert.deepEqual(m.r("T.agenda"), { modo: "semana", inicio: DOM, filtros: TODOS, cimaAberta: false });
  const antes = m.r("__desenhou");
  acao(m, "agenda-passo", { v: "1" });
  assert.equal(m.r("T.agenda.inicio"), "2026-12-20");
  acao(m, "agenda-passo", { v: "-1" }); acao(m, "agenda-passo", { v: "-1" });
  assert.equal(m.r("T.agenda.inicio"), "2026-12-06");
  acao(m, "agenda-hoje");
  assert.equal(m.r("T.agenda.inicio"), DOM);
  acao(m, "agenda-modo", { v: "mes" });
  assert.deepEqual(m.r("[T.agenda.modo, T.agenda.inicio]"), ["mes", "2026-12-01"]);
  acao(m, "agenda-passo", { v: "1" });
  assert.equal(m.r("T.agenda.inicio"), "2027-01-01");
  acao(m, "agenda-passo", { v: "-1" }); acao(m, "agenda-passo", { v: "-1" });
  assert.equal(m.r("T.agenda.inicio"), "2026-11-01");
  acao(m, "agenda-modo", { v: "semana" });
  assert.deepEqual(m.r("[T.agenda.modo, T.agenda.inicio]"), ["semana", "2026-11-01"], "do mes de novembro: a semana do dia 1");
  acao(m, "agenda-filtro", { v: "dia" });
  assert.equal(m.r("T.agenda.filtros.dia"), false);
  acao(m, "agenda-filtro", { v: "dia" });
  assert.equal(m.r("T.agenda.filtros.dia"), true);
  acao(m, "agenda-filtro", { v: "nada" });
  assert.deepEqual(m.r("Object.keys(T.agenda.filtros)"), ["lembretes", "dia", "prazos", "blocos"]);
  assert.ok(m.r("__desenhou") >= antes + 10);
  assert.deepEqual(m.r("__gravou"), []);
  assert.deepEqual(m.r("__cfg"), []);
  assert.deepEqual(m.historia(), []);
  m.r(`T.agenda = { modo: "ano", inicio: "ontem" }`);
  m.r("telaHoje()");
  assert.deepEqual(m.r("T.agenda"), { modo: "semana", inicio: DOM, filtros: TODOS, cimaAberta: false }, "estado estragado volta ao de hoje");
});

test("Hoje › Agenda: o quarto segmento; o seg aceita agenda; o titulo do usuario passa por esc()", () => {
  const m = com([tarefa("x", { titulo: RUIM, dia: "2026-12-16" }), tarefa("y", { titulo: RUIM, quando: "2026-12-16T10:00" })]);
  m.r(`T.subs.hoje = "hoje"`);
  const h = m.r("telaHoje()");
  assert.deepEqual([...h.matchAll(/data-acao="seg" data-seg="(\w+)"/g)].map(x => x[1]), ["agora", "hoje", "amanha", "semana", "agenda"]);
  acao(m, "seg", { seg: "agenda" });
  assert.equal(m.r("T.subs.hoje"), "agenda");
  const a = m.r("telaHoje()");
  assert.match(a, /class="ag-semana/);
  assert.ok(!a.includes(RUIM));
  assert.ok(!agenda(m, { modo: "mes", inicio: "2026-12-01", filtros: TODOS }).includes(RUIM));
  assert.match(m.r("AJUDA.segmentos[0]"), /Agenda/);
});
