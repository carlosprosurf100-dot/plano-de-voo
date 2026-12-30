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

/* a tarefa "a" repetindo todo dia desde hoje, com a de amanha ja criada */
const comSerie = () => { const m = mundo(tarefa("a", { dia: HOJE, nota: "minha" })); m.r(`repetirTarefa("a", { tipo: "dia" })`); return m; };
const serieDaA = m => m.it("a").serie;

test("mudarRepeticao com null para a repeticao desta em diante", () => {
  const m = comSerie(), { id } = serieDaA(m), [amanha] = m.r(`[...PV.itens.keys()].filter(i => i.startsWith("r-"))`);
  const it = m.r(`mudarRepeticao("a", null)`);
  assert.equal(it.serie, undefined, "vira tarefa comum");
  assert.deepEqual([it.nota, it.dia, it.lista], ["minha", HOJE, "proximas"]);
  assert.equal(ultimo(m, amanha).lista, "lixo", "as abertas depois dela vao para o lixo");
  assert.equal(m.r(`PV.cfg["serie." + ${J(id)}].ate`), HOJE);
  m.r("gerarOcorrencias(agora())");
  assert.equal(m.r(`[...PV.itens.keys()].filter(i => i.startsWith("r-")).length`), 0, "nada nasce de novo");
});

test("mudarRepeticao com outra regra: a velha acaba nesta e a nova comeca nela", () => {
  const m = comSerie(), velha = serieDaA(m).id, [amanha] = m.r(`[...PV.itens.keys()].filter(i => i.startsWith("r-"))`);
  const it = m.r(`mudarRepeticao("a", { tipo: "semana", dias: [1] })`);  // HOJE e segunda
  assert.notEqual(it.serie.id, velha);
  assert.deepEqual(m.r(`PV.cfg["serie." + ${J(it.serie.id)}].regra`), { tipo: "semana", dias: [1] });
  assert.equal(m.r(`PV.cfg["serie." + ${J(velha)}].ate`), HOJE);
  assert.equal(ultimo(m, amanha).lista, "lixo");
  assert.equal(m.it(`r-${it.serie.id}-20261228`).dia, "2026-12-28", "a proxima ja nasce, na outra segunda");
});

test("mudarRepeticao recusa regra ruim, lista que nao repete e tarefa que nao se repete, sem gravar", () => {
  const m = comSerie();
  m.r(`editarTarefa("a", { lista: "umdia" })`);
  const antes = gravados(m).length;
  assert.throws(() => m.r(`mudarRepeticao("a", { tipo: "semana", dias: [] })`), /regra de repeticao invalida/);
  assert.throws(() => m.r(`mudarRepeticao("a", { tipo: "mes", diaDoMes: 5 })`), /so tarefa em Proximas/);
  assert.throws(() => m.r(`mudarRepeticao("x", null)`), /nao achei a tarefa x/);
  assert.equal(gravados(m).length, antes);
  m.r(`mudarRepeticao("a", null)`);
  assert.equal(m.it("a").serie, undefined, "parar vale em qualquer lista");
  assert.throws(() => m.r(`mudarRepeticao("a", null)`), /a tarefa nao se repete/);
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

/* ---------- passos ---------- */
test("criarPasso reabre a mae concluida", () => {
  const m = mundo(tarefa("m", { feitoEm: 5 }), tarefa("p1", { pai: "m", ordem: 0, feitoEm: 5 }));
  const p = m.r('criarPasso("m", "  Ligar para Ana ")');
  assert.deepEqual([p.titulo, p.pai, p.ordem], ["Ligar para Ana", "m", 1]);
  assert.equal(m.it("m").feitoEm, null, "um passo aberto reabre a mae");
  assert.throws(() => m.r('criarPasso("m", "  ")'), /precisa de um titulo/);
  assert.throws(() => m.r('criarPasso("nada", "x")'), /nao achei a tarefa nada/);
});

test("ordenarPassos grava a ordem pedida", () => {
  const m = comPassos();
  m.r('criarPasso("m", "p3")');
  const ids = m.r('filhosDe("m").map(f => f.id)');
  const nova = [ids[2], ids[0], ids[1]];
  const r = m.r(`ordenarPassos("m", ${J(nova)})`);
  assert.deepEqual(r.map(i => i.id), nova);
  assert.deepEqual(m.r('filhosDe("m").map(f => f.id)'), nova);
  assert.deepEqual(m.r('filhosDe("m").map(f => f.ordem)'), [0, 1, 2]);
});

test("ordenarPassos recusa lista incompleta", () => {
  const m = comPassos();
  const antes = gravados(m).length;
  assert.throws(() => m.r('ordenarPassos("m", ["p1"])'), /ids dos passos/);
  assert.throws(() => m.r('ordenarPassos("m", ["p1", "p1"])'), /ids dos passos/);
  assert.throws(() => m.r('ordenarPassos("m", ["p1", "p2", "x"])'), /ids dos passos/);
  assert.equal(gravados(m).length, antes, "nada gravado");
});

/* ---------- planos ---------- */
test("criarPlanoCompleto cria plano em voo com escalas e tarefas ligadas", () => {
  const m = mundo();
  const r = m.r(`criarPlanoCompleto({ destino: " Viagem ", porque: "descansar", data: "2027-01-10", escalas: [
    { nome: "Reservar", tarefas: [{ titulo: "Passagem", minutos: 20 }, { titulo: "Hotel" }] },
    { nome: "Malas", data: "2027-01-05" }] })`);
  assert.deepEqual([r.plano.estado, r.plano.final, r.plano.destino, r.plano.porque, r.plano.data], ["em_voo", true, "Viagem", "descansar", "2027-01-10"]);
  assert.equal(r.plano.escalas.length, 2);
  assert.equal(r.plano.escalas[1].data, "2027-01-05");
  assert.equal(r.tarefas.length, 2);
  for (const t of r.tarefas) assert.deepEqual([t.lista, t.plano, t.escala], ["proximas", r.plano.id, r.plano.escalas[0].id]);
  const g = gravados(m);
  assert.equal(g.filter(x => x[0] === "plano").length, 1, "o plano e gravado uma vez, ja em voo");
  assert.ok(g.findIndex(x => x[0] === "plano") < g.findIndex(x => x[0] === "item"), "o plano antes das tarefas");
});

test("criarPlanoCompleto sem destino recusa, e tarefa invalida nao grava nada", () => {
  const m = mundo();
  assert.throws(() => m.r("criarPlanoCompleto({ destino: '  ' })"), /o plano precisa de destino/);
  assert.throws(() => m.r(`criarPlanoCompleto({ destino: "X", escalas: [{ nome: "A", tarefas: [{ titulo: "ok" }, { titulo: "ruim", voar: 1 }] }] })`), /campo desconhecido: voar/);
  assert.throws(() => m.r(`criarPlanoCompleto({ destino: "X", escalas: [{ nome: "A", tarefas: [{ titulo: " " }] }] })`), /precisa de um titulo/);
  assert.equal(gravados(m).length, 0, "nem plano nem tarefa");
});

test("editarPlano acrescenta e renomeia escala", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "P", estado: "em_voo", escalas: [{ id: "e1", nome: "E1", feita: false }] }] });
  const p = m.r(`editarPlano("p", { destino: "Novo", porque: "pq", data: "2027-02-01", novasEscalas: ["E2", " "], renomear: { e1: "Primeira" } })`);
  assert.deepEqual([p.destino, p.porque, p.data], ["Novo", "pq", "2027-02-01"]);
  assert.deepEqual(p.escalas.map(e => e.nome), ["Primeira", "E2"]);
  assert.equal(p.escalas[1].feita, false);
  assert.throws(() => m.r('editarPlano("p", { destino: " " })'), /o plano precisa de destino/);
  assert.throws(() => m.r('editarPlano("nada", {})'), /nao achei o plano nada/);
  assert.throws(() => m.r('editarPlano("p", { renomear: { zz: "x" } })'), /nao achei a escala zz/);
});

test("marcarEscala reabrir limpa o depois dos passos abertos", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "P", estado: "em_voo", escalas: [{ id: "e1", nome: "E1", feita: true }] }],
    itens: [tarefa("a", { lista: "passo", plano: "p", escala: "e1", depois: true }), tarefa("b", { lista: "passo", plano: "p", escala: "e1", depois: true, feitoEm: 3 })] });
  const p = m.r('marcarEscala("p", "e1", false)');
  assert.equal(p.escalas[0].feita, false);
  assert.equal(m.it("a").depois, undefined, "o passo aberto volta a chamar");
  assert.equal(m.it("b").depois, true, "o feito fica como estava");
  assert.equal(m.r('marcarEscala("p", "e1", true).escalas[0].feita'), true);
  assert.throws(() => m.r('marcarEscala("p", "zz", true)'), /nao achei a escala zz/);
});

test("porNoPlano valida a escala", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "P", escalas: [{ id: "e1", nome: "E1", feita: false }] }, { id: "q", destino: "Q", escalas: [{ id: "e9", nome: "E9", feita: false }] }],
    itens: [tarefa("a"), tarefa("o", { lista: "origem" })] });
  const a = m.r('porNoPlano("a", "p", "e1")');
  assert.deepEqual([a.plano, a.escala], ["p", "e1"]);
  assert.equal(m.r('porNoPlano("a", "p", "e9")').escala, null, "escala de outro plano vira null");
  assert.equal(m.r('porNoPlano("a", "q")').plano, "q");
  assert.throws(() => m.r('porNoPlano("a", "nada")'), /nao achei o plano nada/);
  assert.throws(() => m.r('porNoPlano("o", "p")'), /nao aceita plano/);
});

/* ---------- Com IA ---------- */
test("mudarIa percorre marcar, mandei, pronto e ajustes", () => {
  const m = mundo(tarefa("a", { titulo: "Escrever", nota: "detalhe" }));
  const a = m.r('mudarIa("a", "marcar", { pedido: "faca isso" })');
  assert.deepEqual([a.ia.estado, a.ia.pedido, a.lista], ["mandar", "faca isso", "proximas"]);
  assert.throws(() => m.r('mudarIa("a", "marcar")'), /mudanca de estado invalida: marcar/);
  assert.throws(() => m.r('mudarIa("a", "pronto")'), /mudanca de estado invalida: pronto/);
  const b = m.r('mudarIa("a", "mandei", { agente: "Claude", link: "https://exemplo.com/c" })');
  assert.deepEqual([b.ia.estado, b.lista, b.quem], ["com", "aguardando", "Claude"]);
  assert.equal(m.r('mudarIa("a", "pronto").ia.estado'), "revisar");
  const c = m.r('mudarIa("a", "ajustes", { texto: "mais curto" })');
  assert.deepEqual([c.ia.estado, c.ia.ajustes.length], ["com", 1]);
  assert.throws(() => m.r('mudarIa("a", "ajustes", { texto: " " })'), /mudanca de estado invalida: ajustes/);
  const d = m.r('mudarIa("a", "tirar")');
  assert.deepEqual([d.ia, d.lista, d.quem], [null, "proximas", ""]);
  assert.throws(() => m.r('mudarIa("a", "tirar")'), /mudanca de estado invalida: tirar/);
  assert.throws(() => m.r('mudarIa("a", "voar")'), /mudanca de estado invalida: voar/);
});

/* marcar so recusa a tarefa que ja esta com IA: a ficha marca uma concluida ou fora de Proximas como sempre marcou (a
   ferramenta do MCP e que recusa esses casos, do lado dela) */
test("mudarIa marcar vale para concluida e para qualquer lista; so recusa a que ja esta com IA", () => {
  const m = mundo(tarefa("a", { feitoEm: AGORA - 1000 }), tarefa("b", { lista: "umdia" }));
  assert.equal(m.r('mudarIa("a", "marcar").ia.estado'), "mandar");
  assert.deepEqual([m.r('mudarIa("b", "marcar").ia.estado'), m.it("b").lista], ["mandar", "proximas"]);
  assert.throws(() => m.r('mudarIa("b", "marcar")'), /mudanca de estado invalida: marcar/);
});

test("mudarIa aprovar conclui a tarefa e os passos", () => {
  const m = mundo(tarefa("m", { ia: { estado: "revisar", agente: "Claude", ajustes: [], desde: 1 } }), tarefa("p1", { pai: "m", ordem: 0 }), tarefa("p2", { pai: "m", ordem: 1 }));
  const it = m.r('mudarIa("m", "aprovar")');
  assert.ok(it.feitoEm, "concluida");
  assert.equal(it.ia.aprovadoEm, it.feitoEm);
  assert.ok(m.it("p1").feitoEm && m.it("p2").feitoEm, "os passos abertos foram junto");
  assert.equal(gravados(m).filter(g => g[0] === "item" && g[1].id === "m").length, 1, "a mae e gravada uma vez so");
});

test("mudarIa mandei sem agente recusa", () => {
  const m = mundo(tarefa("a", { ia: { estado: "mandar", agente: "", link: "", pedido: "x", ajustes: [], desde: 1 } }));
  assert.throws(() => m.r('mudarIa("a", "mandei", { agente: " " })'), /mudanca de estado invalida: mandei/);
  assert.equal(m.it("a").ia.estado, "mandar");
  assert.equal(gravados(m).length, 0);
});

/* ---------- avisos antes da tarefa ---------- */
test("aplicarCampos grava avisarAntes normalizado", () => {
  const m = mundo(tarefa("a", { dia: "2027-01-28" }));
  assert.deepEqual(m.r(`editarTarefa("a", { avisarAntes: [1, 10, 5] }).avisarAntes`), [10, 5, 1]);
  /* a data pode vir na mesma chamada, e o prazo tambem serve */
  assert.deepEqual(m.r(`criarTarefa({ titulo: "x", prazo: "2027-01-28", avisarAntes: [5] }).avisarAntes`), [5]);
});

test("aplicarCampos recusa avisarAntes invalido", () => {
  const m = mundo(tarefa("a", { dia: "2027-01-28" }));
  for (const ruim of ["[0]", "[366]", "[1.5]", "5"]) assert.throws(() => m.r(`editarTarefa("a", { avisarAntes: ${ruim} })`), /Use de 1 a 365 dias\./, ruim);
  assert.throws(() => m.r(`editarTarefa("a", { avisarAntes: [1, 2, 3, 4, 5, 6] })`), /No máximo 5 avisos por tarefa\./);
  assert.equal(gravados(m).length, 0);
});

test("[] tira os avisos", () => {
  const m = mundo(tarefa("a", { dia: "2027-01-28", avisarAntes: [5] }));
  assert.equal(m.r(`editarTarefa("a", { avisarAntes: [] }).avisarAntes`), null);
  assert.equal(m.r(`editarTarefa("a", { avisarAntes: null }).avisarAntes`), null);
});

test("sem data recusa avisar", () => {
  const m = mundo(tarefa("a"), tarefa("p", { dia: "2027-01-28", plano: "x" }));
  assert.throws(() => m.r(`editarTarefa("a", { avisarAntes: [10] })`), /Ponha uma data antes de avisar\./);
  assert.throws(() => m.r(`editarTarefa("p", { lista: "referencia", avisarAntes: [10] })`), /Ponha uma data antes de avisar\./);
  assert.equal(gravados(m).length, 0);
  assert.equal(m.r(`editarTarefa("a", { avisarAntes: [], titulo: "b" }).titulo`), "b", "tirar sem data nao e erro");
});

test("tirar a data tira os avisos", () => {
  const m = mundo(tarefa("a", { quando: "2027-01-28T09:00", avisarAntes: [5] }), tarefa("b", { quando: "2027-01-28T09:00", prazo: "2027-01-30", avisarAntes: [5] }));
  assert.equal(m.r(`editarTarefa("a", { quando: null }).avisarAntes`), null);
  assert.deepEqual(m.r(`editarTarefa("b", { quando: null }).avisarAntes`), [5], "sobrou o prazo");
  assert.equal("avisarAntes" in m.r(`criarTarefa({ titulo: "sem aviso" })`), false, "quem nao tinha nao ganha o campo");
});

test("anotacao e passo perdem os avisos", () => {
  const m = mundo(tarefa("a", { dia: "2027-01-28", avisarAntes: [5] }), tarefa("b", { dia: "2027-01-28", avisarAntes: [5] }));
  assert.equal(m.r(`editarTarefa("a", { lista: "referencia" }).avisarAntes`), null);
  assert.equal(m.r(`(() => { const it = PV.itens.get("b"); voltarAPasso(it); return it.avisarAntes; })()`), null);
});

test("editar outro campo mantem os avisos", () => {
  const m = mundo(tarefa("a", { dia: "2027-01-28", avisarAntes: [5] }));
  assert.deepEqual(m.r(`editarTarefa("a", { titulo: "b" }).avisarAntes`), [5]);
});
