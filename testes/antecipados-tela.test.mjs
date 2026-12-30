// O bloco "Avisos antecipados" do Hoje (src/telas-antecipados.js): uma linha por tarefa com o aviso que chegou, Adiar aviso,
// Abrir tarefa e Ja vi. A resposta nunca toca a tarefa (aplicar falso).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
/* uma tarefa dos proximos dias com avisos antes */
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Tarefa " + id, lista: "proximas", plano: null, escala: null, dia: "2026-12-20", avisarAntes: [10, 5, 1] }, mais);
const com = (its, agoraEm = AGORA) => {
  const m = carregar({ agoraEm, itens: its });
  /* o Banco.resposta de mentira, como o de verdade: aplicar falso de fabrica e a linha entra nas respostas */
  m.r(`var __resp = [], __itens = 0;
    Banco.resposta = r => { __resp.push(copia(r)); PV.respostas.set(chaveDoLembrete(r), Object.assign({ aplicar: false }, r)); };
    { const real = Banco.item; Banco.item = it => { __itens++; return real(it); }; }`);
  return m;
};
const tela = m => m.r("telaHoje()");
const bloco = h => { const a = h.indexOf('<section class="aviso faixa avisos-antecipados"'); return a < 0 ? "" : h.slice(a, h.indexOf("</section>", a) + 10); };
const linhas = h => bloco(h).split('<div class="cartao nc-linha">').slice(1);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };

test("bloco aparece logo depois do timer", () => {
  const m = com([tarefa("a")]);
  m.r(`blocoTimer = () => '<i id="TIMER"></i>'`);
  assert.ok(tela(m).includes('<i id="TIMER"></i>\n<section class="aviso faixa avisos-antecipados" data-secao="avisos-antecipados">'));
  const b = bloco(tela(m));
  assert.match(b, /<div class="faixa-cab"><h2>Avisos antecipados<\/h2><button[^>]*data-ajuda="avisosantecipados"/);
  assert.ok(m.r("AJUDA.avisosantecipados"));
});

test("uma linha por tarefa com o aviso mais recente", () => {
  /* dia 14: o de 10 dias (04/12) e o de 5 (09/12) ja chegaram; o de 1 ainda nao */
  const m = com([tarefa("b", { dia: "2026-12-14" }), tarefa("a", { dia: "2026-12-13" })]);
  const l = linhas(tela(m));
  assert.equal(l.length, 2);
  assert.match(l[0], /Tarefa a/);  // a data mais perto primeiro
  assert.match(l[1], /em 4 dias · seg, 14\/12</);
  assert.match(l[1], /data-acao="editar" data-id="b">Tarefa b</);
  for (const [a, rotulo] of [["aa-adiar", "Adiar aviso"], ["aa-abrir", "Abrir tarefa"], ["aa-visto", "Já vi"]])
    assert.match(l[1], new RegExp(`data-acao="${a}" data-id="b">${rotulo}<`), rotulo);
  assert.match(l[1], /class="bt forte" data-acao="aa-visto"/);
});

test("em N dias e amanha", () => {
  const m = com([tarefa("a"), tarefa("b", { dia: "2026-12-11", avisarAntes: [1] })]);
  const l = linhas(tela(m));
  assert.match(l[0], />amanhã · sex, 11\/12</);
  assert.match(l[1], />em 10 dias · dom, 20\/12</);
});

test("sem aviso o bloco some", () => {
  for (const mais of [{ avisarAntes: null }, { dia: "2026-12-30", avisarAntes: [1] }, { feitoEm: AGORA }, { dia: "2026-12-10" }])
    assert.ok(!tela(com([tarefa("a", mais)])).includes("avisos-antecipados"), J(mais));
});

test("ja vi grava visto sem tocar a tarefa", () => {
  const m = com([tarefa("a", { dia: "2026-12-14" })]);
  const antes = m.it("a");
  tela(m);
  acao(m, "aa-visto", { id: "a" });
  assert.deepEqual(m.r("__resp"), [
    { item: "a:av10:2026-12-14", quando: "2026-12-04T09:00", resposta: "visto" },
    { item: "a:av5:2026-12-14", quando: "2026-12-09T09:00", resposta: "visto" },
  ]);
  assert.ok(m.r("__resp").every(r => !r.aplicar));
  assert.equal(m.r("__itens"), 0);
  assert.deepEqual(m.it("a"), antes);
  assert.equal(m.r("__brindes").pop(), "Aviso visto.");
  assert.equal(bloco(tela(m)), "");
});

test("o segundo toque nao vale na linha que subiu", () => {
  const m = com([tarefa("a"), tarefa("b")]);
  tela(m);
  acao(m, "aa-visto", { id: "a" });
  m.r('ACOES["aa-visto"]({ id: "b" })');
  assert.equal(m.r("__resp.length"), 1);
});

test("adiar grava adiado com ate", () => {
  const m = com([tarefa("a")]);
  tela(m);
  acao(m, "aa-adiar", { id: "a" });
  const h = m.html();
  assert.match(h, /<h2>Adiar aviso<\/h2>/);
  assert.match(h, /data-acao="aa-adiar-ok" data-o="amanha">Amanhã</);
  assert.match(h, /<input type="date" id="aa-dia" min="2026-12-11" max="2026-12-14" value="">/);
  assert.match(h, /data-acao="aa-adiar-ok">Adiar</);
  acao(m, "aa-adiar-ok", { o: "amanha" });
  assert.deepEqual(m.r("__resp"), [{ item: "a:av10:2026-12-20", quando: "2026-12-10T09:00", resposta: "adiado", ate: "2026-12-11T09:00" }]);
  assert.equal(m.r("__brindes").pop(), "Aviso adiado para sex, 11/12 às 09:00.");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__itens"), 0);
  assert.equal(bloco(tela(m)), "");

  /* o outro dia, escolhido no campo */
  const d = com([tarefa("a")]);
  acao(d, "aa-adiar", { id: "a" });
  for (const [dia, texto] of [["", "Escolha o dia."], ["2026-12-20", "Escolha um dia antes da tarefa."], ["2026-12-15", "Escolha um dia antes do próximo aviso."]]) {
    d.preencher({ "aa-dia": dia });
    acao(d, "aa-adiar-ok");
    assert.equal(d.r("__brindes").pop(), texto);
  }
  assert.equal(d.r("__resp.length"), 0);
  d.preencher({ "aa-dia": "2026-12-14" });
  acao(d, "aa-adiar-ok");
  assert.equal(d.r("__resp[0].ate"), "2026-12-14T09:00");
  assert.equal(d.r("__brindes").pop(), "Aviso adiado para seg, 14/12 às 09:00.");
});

test("abrirAdiarAviso diz se abriu a folha", () => {
  const m = com([tarefa("a"), tarefa("sem", { avisarAntes: null }), tarefa("um", { dia: "2026-12-11", avisarAntes: [1] })]);
  for (const id of ["nada", "sem", "um"]) assert.equal(m.r(`abrirAdiarAviso(${J(id)})`), false, id);
  assert.equal(m.html(), "");
  assert.equal(m.r('abrirAdiarAviso("a")'), true);
  assert.match(m.html(), /Tarefa a/);
});

test("adiar um aviso que ja mudou em outro lugar nao grava", () => {
  const m = com([tarefa("a")]);
  acao(m, "aa-adiar", { id: "a" });
  m.r('PV.itens.get("a").feitoEm = Date.now()');
  acao(m, "aa-adiar-ok", { o: "amanha" });
  assert.equal(m.r("__resp.length"), 0);
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").pop(), "Este aviso já mudou.");
});

test("adiar some no aviso de 1 dia", () => {
  const b = bloco(tela(com([tarefa("a", { dia: "2026-12-11", avisarAntes: [1] })])));
  assert.ok(b.includes("aa-visto") && b.includes("aa-abrir"));
  assert.ok(!b.includes("aa-adiar"));
});

test("abrir tarefa abre a ficha", () => {
  const m = com([tarefa("a")]);
  acao(m, "aa-abrir", { id: "a" });
  assert.equal(m.r("folhaAtual && folhaAtual.id"), "a");
  assert.match(m.html(), /id="e-titulo"/);
});

test("o aviso nao aparece em listas nem contagens", () => {
  const its = avisarAntes => [tarefa("a", { avisarAntes }), tarefa("h", { dia: "2026-12-10", avisarAntes })];
  const sem = com(its(null)), tem = com(its([10, 5, 1]));
  assert.ok(bloco(tela(tem)));
  assert.equal(tela(tem).replace(bloco(tela(tem)) + "\n", ""), tela(sem));
  assert.deepEqual(tem.r("paraHoje().map(i => i.id)"), sem.r("paraHoje().map(i => i.id)"));
  const proximas = m => m.r('T.rota = "acoes"; T.subs.acoes = "proximas"; TELAS.acoes()');
  assert.equal(proximas(tem), proximas(sem));
});

test("texto passa por esc", () => {
  const m = com([tarefa("a", { titulo: RUIM })]);
  assert.ok(bloco(tela(m)) && !bloco(tela(m)).includes("<img"));
  acao(m, "aa-adiar", { id: "a" });
  assert.ok(!m.html().includes("<img"));
});

test("data-secao estavel", () => {
  for (const n of [1, 2]) assert.match(tela(com([tarefa("a"), tarefa("b")].slice(0, n))), /data-secao="avisos-antecipados"/);
});

test("a marca dos horarios muda quando um aviso chega, e leva o proximo que vem", () => {
  const m = com([tarefa("a", { dia: "2026-12-15", avisarAntes: [5] })], new Date(2026, 11, 10, 8, 59).getTime());
  const antes = m.r("marcaDosHorarios()");
  assert.match(antes, /2026-12-10T09:00/);
  m.r(`__agora = ${new Date(2026, 11, 10, 9, 0).getTime()}`);
  const depois = m.r("marcaDosHorarios()");
  assert.notEqual(depois, antes);
  assert.match(depois, /a:av5:2026-12-15@2026-12-10T09:00/);
});

test("adiar para no dia antes do proximo aviso", () => {
  const m = com([tarefa("a", { avisarAntes: [10, 5] })]);
  acao(m, "aa-adiar", { id: "a" });
  assert.match(m.html(), /id="aa-dia" min="2026-12-11" max="2026-12-14"/);  // o de 5 dias chega em 15/12
  for (const dia of ["2026-12-15", "2026-12-18"]) {
    m.preencher({ "aa-dia": dia });
    acao(m, "aa-adiar-ok");
    assert.equal(m.r("__brindes").pop(), "Escolha um dia antes do próximo aviso.");
  }
  assert.equal(m.r("__resp.length"), 0);
  /* o proximo aviso chega amanha: nao sobra dia, o botao some */
  const v = com([tarefa("b", { dia: "2026-12-16", avisarAntes: [10, 5] })]);
  assert.ok(!bloco(tela(v)).includes("aa-adiar"));
  assert.equal(v.r('abrirAdiarAviso("b")'), false);
});
