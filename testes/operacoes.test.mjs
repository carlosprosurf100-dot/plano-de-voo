// As acoes sobre uma tarefa so com os dados (src/operacoes.js): criar, editar, concluir, adiar, lixo e repetir.
// Sem tela: o que as telas e o servidor MCP chamam para gravar. O Banco aqui e o de mentira do apoio-telas.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const HOJE = "2026-12-21", AMANHA = "2026-12-22";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const mundo = (...its) => carregar({ agoraEm: AGORA, itens: its });
const gravados = m => m.r("__gravou");
/* o item como foi gravado por ultimo (o do lixo nao fica em PV.itens) */
const ultimo = (m, id) => gravados(m).filter(g => g[0] === "item" && g[1].id === id).pop()[1];
/* a mae "m" com dois passos abertos e um ja feito */
const comPassos = (maeMais = {}) => mundo(tarefa("m", maeMais), tarefa("p1", { pai: "m", ordem: 0 }), tarefa("p2", { pai: "m", ordem: 1 }));

test("criarTarefa grava com os padroes", () => {
  const m = mundo();
  const it = m.r('criarTarefa({ titulo: "  Pagar a luz\\n " })');
  assert.equal(it.lista, "proximas");
  assert.equal(it.titulo, "Pagar a luz");
  const g = gravados(m).filter(x => x[0] === "item" && x[1].id === it.id);
  assert.equal(g.length, 1, "uma gravacao so");
  assert.equal(m.it(it.id).lista, "proximas");
  assert.throws(() => m.r("criarTarefa({ titulo: '  ' })"), /precisa de um titulo/);
});

test("aplicarCampos recusa campo desconhecido", () => {
  const m = mundo();
  assert.throws(() => m.r("aplicarCampos(novoItem({}), { voar: 1 })"), /campo desconhecido: voar/);
  assert.throws(() => m.r('criarTarefa({ titulo: "x", voar: 1 })'), /campo desconhecido: voar/);
});

test("aplicarCampos normaliza titulo, nota, quem, minutos e lugares", () => {
  const m = mundo(tarefa("a", { titulo: "Antigo" }));
  const it = m.r(`editarTarefa("a", { titulo: " ", nota: "  nota ", quem: " Ana ", minutos: 9999, lugares: ["pc", "pc", "casa"] })`);
  assert.equal(it.titulo, "Antigo", "titulo vazio nao apaga");
  assert.deepEqual([it.nota, it.quem, it.minutos], ["nota", "Ana", 600]);
  assert.deepEqual([it.contextos, it.contexto], [["pc", "casa"], "pc"]);
  assert.equal(m.r(`editarTarefa("a", { minutos: null }).minutos`), null);
});

test("quando apaga o bloco e liga o alarme", () => {
  const m = mundo(tarefa("a", { hoje: HOJE, bloco: { dia: HOJE, id: "b1" } }));
  const it = m.r(`editarTarefa("a", { quando: "2026-12-22T15:00" })`);
  assert.equal(it.bloco, null);
  assert.equal(it.alarme, "lembrete");
  assert.equal(it.quando, "2026-12-22T15:00");
  const m2 = mundo(tarefa("b", { alarme: "insistente" }));
  assert.equal(m2.r(`editarTarefa("b", { quando: "2026-12-22T15:00" }).alarme`), "insistente", "o alarme que ja existe fica");
  assert.throws(() => m2.r(`editarTarefa("b", { quando: "amanha" })`), /quando invalido/);
});

test("dia futuro tira a estrela", () => {
  const m = mundo(tarefa("a", { hoje: HOJE, bloco: { dia: HOJE, id: "b1" } }));
  const it = m.r(`editarTarefa("a", { dia: "2026-12-24" })`);
  assert.equal(it.hoje, null);
  assert.equal(it.dia, "2026-12-24");
  assert.equal(it.bloco, null, "o bloco de hoje vai com a estrela");
});

test("hoje true so poe a estrela: o dia e o bloco ficam como estao", () => {
  const m = mundo(tarefa("a", { dia: "2026-12-20", bloco: { dia: HOJE, id: "b1" } }), tarefa("b", { dia: HOJE }), tarefa("c", { dia: AMANHA }));
  const a = m.r(`editarTarefa("a", { hoje: true })`);
  assert.equal(a.hoje, HOJE);
  assert.equal(a.dia, "2026-12-20", "o dia que ja chegou fica");
  assert.deepEqual(a.bloco, { dia: HOJE, id: "b1" }, "o bloco fica");
  assert.equal(m.r(`editarTarefa("b", { hoje: true }).dia`), HOJE);
  assert.equal(m.r(`editarTarefa("c", { hoje: true }).dia`), AMANHA);
});

test("hoje false usa a regra do alternarHoje: o dia que chegou, o sapo e o bloco de hoje saem", () => {
  const m = mundo(tarefa("c", { hoje: HOJE, sapo: true, dia: HOJE, bloco: { dia: HOJE, id: "b1" } }), tarefa("d", { hoje: HOJE, dia: AMANHA }));
  const c = m.r(`editarTarefa("c", { hoje: false })`);
  assert.deepEqual([c.hoje, c.sapo, c.dia, c.bloco], [null, false, null, null]);
  assert.equal(m.r(`editarTarefa("d", { hoje: false }).dia`), AMANHA, "o dia que ainda nao chegou nunca se perde");
});

test("sapo novo tira o sapo da outra", () => {
  const m = mundo(tarefa("a", { sapo: true, hoje: HOJE }), tarefa("b"), tarefa("feita", { sapo: true, feitoEm: 5 }));
  const b = m.r(`editarTarefa("b", { sapo: true })`);
  assert.equal(b.sapo, true);
  assert.equal(b.hoje, HOJE, "o sapo e de hoje");
  assert.equal(m.it("a").sapo, false);
  assert.equal(m.it("feita").sapo, true, "o sapo de uma concluida nao conta");
  assert.equal(m.r("criarTarefa({ titulo: 'novo', sapo: true }).sapo"), true);
  assert.equal(m.it("b").sapo, false, "criar com sapo tira o do outro tambem");
});

test("aplicarCampos: prazo, plano e escala, lista referencia e lista passo", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "P", escalas: [{ id: "e1", nome: "E1", feita: false }] }],
    itens: [tarefa("a", { hoje: HOJE, dia: "2026-12-30" }), tarefa("b"), tarefa("c")] });
  assert.equal(m.r(`editarTarefa("a", { prazo: "2026-12-30T10:00" }).prazo`), "2026-12-30T10:00");
  assert.equal(m.r(`editarTarefa("a", { prazo: "" }).prazo`), null);
  assert.throws(() => m.r(`editarTarefa("a", { prazo: "logo" })`), /prazo invalido/);
  const b = m.r(`editarTarefa("b", { plano: "p", escala: "e1" })`);
  assert.deepEqual([b.plano, b.escala], ["p", "e1"]);
  assert.equal(m.r(`editarTarefa("b", { escala: "nao-existe" }).escala`), null);
  const a = m.r(`editarTarefa("a", { lista: "referencia" })`);
  assert.deepEqual([a.lista, a.hoje, a.dia, a.sapo], ["referencia", null, null, false]);
  const p = m.r(`editarTarefa("b", { lista: "passo", escala: "e1" })`);
  assert.deepEqual([p.lista, p.hoje, p.dia, p.quando], ["passo", null, null, null]);
  assert.equal(m.r(`editarTarefa("c", { lista: "passo" }).lista`), "proximas", "passo sem plano vira proxima acao");
  assert.throws(() => m.r(`editarTarefa("c", { lista: "feito" })`), /lista invalida/);
});

test("concluirTarefa fecha os passos abertos e a mae", () => {
  const m = comPassos();
  const r = m.r(`concluirTarefa("m", true, ${AGORA})`);
  assert.deepEqual(r.passos.sort(), ["p1", "p2"]);
  assert.equal(r.item.id, "m");
  for (const id of ["m", "p1", "p2"]) assert.equal(m.it(id).feitoEm, AGORA, id);
});

test("concluirTarefa de novo nao muda nada", () => {
  const m = comPassos();
  m.r(`concluirTarefa("m", true, ${AGORA})`);
  const antes = gravados(m).length;
  const r = m.r(`concluirTarefa("m", true, ${AGORA + 1000})`);
  assert.deepEqual(r.passos, []);
  assert.equal(gravados(m).length, antes, "nenhuma gravacao a mais");
  assert.equal(m.it("m").feitoEm, AGORA);
  assert.deepEqual(m.r(`concluirTarefa("p1", true)`).passos, [], "um passo concluido junto com a mae ja esta concluido");
});

test("reabrir pela concluirTarefa reabre a mae", () => {
  const m = comPassos();
  m.r(`concluirTarefa("m", true, ${AGORA})`);
  const r = m.r(`concluirTarefa("m", false)`);
  assert.equal(m.it("m").feitoEm, null);
  assert.deepEqual(r.passos.sort(), ["p1", "p2"], "os concluidos junto com ela voltam");
  // reabrir um passo reabre a mae
  const m2 = comPassos();
  m2.r(`concluirTarefa("m", true, ${AGORA})`);
  m2.r(`concluirTarefa("p1", false)`);
  assert.equal(m2.it("p1").feitoEm, null);
  assert.equal(m2.it("m").feitoEm, null, "mae feita <=> todos os passos feitos");
  assert.equal(m2.it("p2").feitoEm, AGORA);
});

test("concluir o ultimo passo aberto conclui a mae", () => {
  const m = comPassos();
  m.r(`concluirTarefa("p1", true, ${AGORA})`);
  assert.equal(m.it("m").feitoEm, null);
  m.r(`concluirTarefa("p2", true, ${AGORA + 5})`);
  assert.equal(m.it("m").feitoEm, AGORA + 5);
});

test("adiarTarefa amanha sem quando marca o dia de amanha e tira a estrela", () => {
  const m = mundo(tarefa("a", { hoje: HOJE, bloco: { dia: HOJE, id: "b1" } }), tarefa("b", { hoje: HOJE, quando: "2026-12-21T16:30" }));
  const a = m.r(`adiarTarefa("a", "amanha", ${AGORA})`);
  assert.deepEqual([a.dia, a.hoje, a.bloco, a.quando], [AMANHA, null, null, null]);
  const b = m.r(`adiarTarefa("b", "amanha", ${AGORA})`);
  assert.deepEqual([b.quando, b.hoje, b.dia], ["2026-12-22T16:30", null, null], "com lembrete, a mesma hora amanha");
});

test("adiarTarefa 60 usa adiarPara", () => {
  const m = mundo(tarefa("a", { quando: "2026-12-21T11:00" }));
  m.r("var __opcoes = []; { const real = Banco.item; Banco.item = (it, o) => { __opcoes.push(o); return real(it, o); }; }");
  const esperado = m.r(`adiarPara("2026-12-21T11:00", 60, ${AGORA})`);
  assert.equal(esperado, "2026-12-21T13:00");
  assert.equal(m.r(`adiarTarefa("a", 60, ${AGORA}).quando`), esperado);
  assert.equal(m.r(`adiarTarefa("a", 10, ${AGORA}).quando`), "2026-12-21T12:10");
  assert.deepEqual(m.r("__opcoes"), [{ porAdiar: true }, { porAdiar: true }], "a data mudou pelo Adiar, nao a mao");
  assert.throws(() => m.r(`adiarTarefa("a", 5, ${AGORA})`), /opcao de adiamento invalida/);
});

test("mandarParaOLixo manda os passos abertos junto", () => {
  const m = comPassos();
  const it = m.r(`mandarParaOLixo("m", ${AGORA})`);
  assert.equal(it.lista, "lixo");
  for (const id of ["p1", "p2"]) assert.deepEqual([ultimo(m, id).lista, ultimo(m, id).lixoCom], ["lixo", "m"], id);
});

test("mandarParaOLixo no ultimo passo aberto conclui a mae", () => {
  const m = mundo(tarefa("m"), tarefa("p1", { pai: "m", ordem: 0, feitoEm: 5 }), tarefa("p2", { pai: "m", ordem: 1 }));
  const r = m.r(`mandarParaOLixoComRastro("p2", ${AGORA})`);
  assert.equal(r.maeConcluida.id, "m");
  assert.equal(m.it("m").feitoEm, AGORA);
  assert.equal(r.antes, "proximas");
});

test("mandarParaOLixo no lixo nao apaga de vez", () => {
  const m = mundo(tarefa("a", { lista: "lixo" }));
  const it = m.r(`mandarParaOLixo("a")`);
  assert.equal(it.lista, "lixo");
  assert.equal(gravados(m).filter(g => g[0] === "apagarItem").length, 0);
  assert.equal(ultimo(m, "a").lista, "lixo", "gravada de novo, ainda no lixo");
});

test("tirarDoLixo volta para proximas e devolve os passos", () => {
  const m = mundo(tarefa("m", { lista: "lixo" }), tarefa("p1", { pai: "m", ordem: 0, lista: "lixo", lixoCom: "m" }), tarefa("p2", { pai: "m", ordem: 1, lista: "lixo" }));
  const it = m.r(`tirarDoLixo("m")`);
  assert.deepEqual([it.lista, it.feitoEm], ["proximas", null]);
  assert.deepEqual([m.it("p1").lista, m.it("p1").lixoCom], ["proximas", null], "o passo que foi junto volta");
  assert.equal(m.it("p2").lista, "lixo", "o passo jogado fora sozinho fica");
  const r = m.r(`tirarDoLixoComPassos("m")`);
  assert.equal(r.doLixo, 0, "ja voltaram");
  // o passo que volta traz a mae concluida de volta, aberta
  const m2 = mundo(tarefa("m", { feitoEm: 9 }), tarefa("p", { pai: "m", ordem: 0, lista: "lixo", feitoEm: null }));
  m2.r(`tirarDoLixo("p")`);
  assert.equal(m2.it("m").feitoEm, null);
});

test("tirarDoLixo tambem tira do arquivo", () => {
  const m = mundo();
  m.r(`PV.arquivo = [{ id: "z", titulo: "z", lista: "feito", feitoEm: 4, criado: 1, mudado: 1 }]`);
  const it = m.r(`tirarDoLixo("z")`);
  assert.equal(it.lista, "proximas");
  assert.deepEqual(m.r("PV.arquivo"), []);
});

test("repetirTarefa cria a serie e a proxima ocorrencia", () => {
  const m = mundo(tarefa("a"));
  const it = m.r(`repetirTarefa("a", { tipo: "dia" })`);
  assert.ok(it.serie && it.serie.id && it.serie.data, "o item guarda a serie");
  const serie = m.r(`PV.cfg["serie." + ${J(it.serie.id)}]`);
  assert.deepEqual(serie.regra, { tipo: "dia" });
  const datas = m.r(`ocorrenciasAGerar(PV.cfg["serie." + ${J(it.serie.id)}], ${J(HOJE)})`);
  assert.ok(datas.length >= 1, "a regra gera ao menos uma");
  const ids = m.r(`[...PV.itens.keys()].filter(i => i.startsWith("r-"))`).sort();
  assert.deepEqual(ids, datas.map(d => `r-${it.serie.id}-${d.replaceAll("-", "")}`).sort());
  assert.equal(m.it(ids[0]).serie.id, it.serie.id);
});

test("repetirTarefa recusa regra ruim, lista que nao repete e tarefa que ja repete", () => {
  const m = mundo(tarefa("a"), tarefa("b", { lista: "umdia" }));
  assert.throws(() => m.r(`repetirTarefa("a", { tipo: "semana", dias: [] })`), /regra de repeticao invalida/);
  assert.throws(() => m.r(`repetirTarefa("b", { tipo: "dia" })`), /so tarefa em Proximas/);
  m.r(`repetirTarefa("a", { tipo: "mes", diaDoMes: 5 })`);
  assert.throws(() => m.r(`repetirTarefa("a", { tipo: "dia" })`), /ja se repete/);
});

test("id desconhecido", () => {
  const m = mundo();
  for (const chamada of ['editarTarefa("x", {})', 'concluirTarefa("x", true)', 'adiarTarefa("x", "amanha")', 'mandarParaOLixo("x")',
    'tirarDoLixo("x")', 'repetirTarefa("x", { tipo: "dia" })']) assert.throws(() => m.r(chamada), /nao achei a tarefa x/, chamada);
});

test("editar so a nota nao apaga o depois de quem nao tem plano nem escala", () => {
  const m = mundo({ id: "a", titulo: "a", lista: "proximas", depois: "e2" });
  m.r('{ const x = PV.itens.get("a"); delete x.plano; delete x.escala; }');  // como um item velho do banco: sem as chaves
  const it = m.r(`editarTarefa("a", { nota: "oi" })`);
  assert.equal(it.depois, "e2");
  assert.equal(it.nota, "oi");
});

test("plano e escala em origem e referencia: erro claro, nada gravado", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "P", escalas: [{ id: "e1", nome: "E1", feita: false }] }],
    itens: [tarefa("o", { lista: "origem" }), tarefa("r", { lista: "referencia" })] });
  const antes = gravados(m).length;
  for (const id of ["o", "r"]) {
    assert.throws(() => m.r(`editarTarefa(${J(id)}, { plano: "p" })`), /nao aceita plano nem escala/, id);
    assert.throws(() => m.r(`editarTarefa(${J(id)}, { escala: "e1" })`), /nao aceita plano nem escala/, id);
  }
  assert.equal(gravados(m).length, antes);
  assert.equal(m.r(`editarTarefa("o", { nota: "ok" }).nota`), "ok", "o resto da edicao segue valendo");
});

test("quando e prazo: a data tem de existir no calendario e a hora no relogio", () => {
  const m = mundo(tarefa("a"));
  for (const q of ["2026-13-99T25:99", "2026-02-30T10:00", "2026-12-21T24:00", "2026-12-21T10:60"]) {
    assert.throws(() => m.r(`editarTarefa("a", { quando: ${J(q)} })`), /quando invalido/, q);
    assert.throws(() => m.r(`editarTarefa("a", { prazo: ${J(q)} })`), /prazo invalido/, q);
  }
  assert.throws(() => m.r(`editarTarefa("a", { dia: "2026-02-30" })`), /dia invalido/);
  assert.throws(() => m.r(`editarTarefa("a", { prazo: "2026-02-30" })`), /prazo invalido/);
  assert.equal(m.r(`editarTarefa("a", { quando: "2028-02-29T23:59" }).quando`), "2028-02-29T23:59", "29/02 de ano bissexto existe");
  assert.equal(m.r(`editarTarefa("a", { prazo: "2026-12-31" }).prazo`), "2026-12-31");
});
