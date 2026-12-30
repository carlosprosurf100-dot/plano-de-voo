// As gravacoes dos pagamentos (src/financeiro-acoes.js): criar, editar, Paguei/Desfazer/Nao foi pago e o Lixo.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";
import * as F from "./apoio-financeiro.mjs";

const novo = (mais = {}) => carregar(Object.assign({ cfg: F.CFG, pagamentos: F.PAGAMENTOS, agoraEm: F.AGORA }, mais));
const J = JSON.stringify;
const criar = (t, campos) => t.r(`novoPagamento(${J(Object.assign({ financeiro: "pessoal", para: "Ana", valor: 1000, data: "2027-01-20" }, campos))})`);
const mudar = (t, id, campos) => t.r(`mudarPagamento(${J(id)}, ${J(campos)})`);
const pg = (t, id) => t.r(`PV.pagamentos.get(${J(id)})`);
const gravou = (t, tipo) => t.r("__gravou").filter(g => g[0] === tipo);
const noLixo = t => t.r("pagamentosNoLixo().map(p => p.id)").sort();
const passar = (t, ms) => t.r(`__agora += ${ms}`);

test("novoPagamento grava o pagamento inteiro", () => {
  const t = novo();
  const { id } = criar(t, { para: "  Ana  ", grupo: "g-ana", categoria: "c-luz", obs: "boleto" });
  assert.deepEqual(pg(t, id), { id, financeiro: "pessoal", para: "Ana", valor: 1000, vencimento: "2027-01-20", ref: "2027-01-20",
    grupo: "g-ana", categoria: "c-luz", obs: "boleto", rep: null, pagoEm: null, lixoEm: null, criado: F.AGORA, mudado: F.AGORA });
  assert.equal(gravou(t, "pagamento").length, 1);
  assert.deepEqual(t.r("__cfg"), [], "o financeiro ja existe: nada no cfg");
});

test("novoPagamento valida", () => {
  const t = novo();
  const erro = campos => criar(t, campos).erro;
  assert.equal(erro({ para: " " }), "Diga para quem é o pagamento.");
  assert.equal(erro({ para: "a".repeat(121) }), "Use até 120 letras em Para.");
  assert.equal(erro({ data: "" }), "Escolha o dia do vencimento.");
  assert.equal(erro({ data: "2027-02-30", rep: { tipo: "mes", antecipa: true } }), "Escolha o dia do vencimento.");
  assert.equal(erro({ valor: -1 }), "Escreva o valor em reais, como 1.234,56.");
  assert.equal(erro({ financeiro: "nada" }), "Esse financeiro não existe.");
  assert.equal(erro({ rep: { tipo: "hora" } }), "Repetição inválida.");
  assert.equal(erro({ obs: "a".repeat(2001) }), "Use até 2000 letras na observação.");
  assert.deepEqual(t.r("__gravou"), []);
});

test("grupo ou categoria que não existe mais vira nenhum, sem erro", () => {
  const t = novo();
  const { id } = criar(t, { grupo: "g-sumiu", categoria: "c-sumiu" });
  assert.equal(pg(t, id).grupo, null);
  assert.equal(pg(t, id).categoria, null);
  t.r('tirarRotulo("pessoal", "grupos", "g-eu"); tirarRotulo("pessoal", "categorias", "c-luz")');
  assert.equal(mudar(t, "p1", { valor: 13000 }), "", "editar um antigo nao falha por causa do grupo tirado");
  assert.deepEqual([pg(t, "p1").valor, pg(t, "p1").grupo, pg(t, "p1").categoria], [13000, null, null]);
});

test("primeiro uso grava o Pessoal", () => {
  const t = carregar({ agoraEm: F.AGORA });
  assert.ok(criar(t, {}).id);
  assert.equal(t.r('__cfg[0]["fin.pessoal"].nome'), "Pessoal");
});

test("data digitada num sábado com antecipar", () => {
  const t = novo();
  const { id } = criar(t, { data: "2027-01-09", rep: { tipo: "mes", antecipa: true } });
  const p = pg(t, id);
  assert.equal(p.vencimento, "2027-01-08");
  assert.equal(p.ref, "2027-01-09");
  assert.deepEqual(p.rep, { tipo: "mes", dia: 9, antecipa: true });
  assert.deepEqual(pg(t, criar(t, { data: "2027-03-05", rep: { tipo: "ano" } }).id).rep, { tipo: "ano", mes: 3, dia: 5 });
  assert.deepEqual(pg(t, criar(t, { rep: { tipo: "semana" } }).id).rep, { tipo: "semana" });
});

test("mudarPagamento: mesmas regras; guarda o que não é da ficha", () => {
  const t = novo();
  assert.equal(mudar(t, "p7", { para: "" }), "Diga para quem é o pagamento.");
  assert.equal(mudar(t, "nada", { para: "x" }), "Esse pagamento não existe.");
  assert.deepEqual(t.r("__gravou"), []);
  assert.equal(mudar(t, "p7", { para: "Curso", data: "2027-01-09", rep: { tipo: "mes", antecipa: true } }), "");
  const p = pg(t, "p7");
  assert.deepEqual([p.para, p.ref, p.vencimento, p.pagoEm, p.criado, p.valor], ["Curso", "2027-01-09", "2027-01-08", "2027-01-03", 1, 70000]);
});

test("editar sem trocar a data não perde o dia 31 da série", () => {
  const t = novo({ pagamentos: [{ ...F.PAGAMENTOS[0], id: "s", ref: "2027-02-28", vencimento: "2027-02-28", rep: { tipo: "mes", dia: 31, antecipa: false } }] });
  assert.equal(mudar(t, "s", { valor: 5, data: "2027-02-28", rep: { tipo: "mes", antecipa: false } }), "");
  assert.equal(pg(t, "s").rep.dia, 31);
});

test("marcarPago cria o próximo", () => {
  const t = novo();
  assert.deepEqual(t.r('marcarPago("p2")'), { proximo: "p2-20270208", criou: true });
  assert.equal(pg(t, "p2").pagoEm, "2027-01-08");
  assert.deepEqual(pg(t, "p2").marcas, { pago: F.AGORA });
  const [[, prox]] = gravou(t, "criarPagamento");
  assert.deepEqual(prox, { id: "p2-20270208", serie: "p2", financeiro: "pessoal", para: "Aluguel", valor: 150000, vencimento: "2027-02-08",
    ref: "2027-02-08", grupo: "g-eu", categoria: "c-alug", obs: "", rep: { tipo: "mes", dia: 8, antecipa: true }, pagoEm: null, lixoEm: null,
    criado: F.AGORA, mudado: F.AGORA });
  assert.deepEqual(t.r('marcarPago("p3", "2027-01-07")'), { proximo: null, criou: false });
  assert.equal(pg(t, "p3").pagoEm, "2027-01-07");
});

test("o próximo não leva grupo nem categoria que saíram", () => {
  const t = novo();
  t.r('tirarRotulo("pessoal", "grupos", "g-eu"); tirarRotulo("pessoal", "categorias", "c-alug")');
  t.r('marcarPago("p2")');
  assert.deepEqual([pg(t, "p2-20270208").grupo, pg(t, "p2-20270208").categoria], [null, null]);
});

test("marcarPago duas vezes: um pago, um próximo", () => {
  const t = novo();
  t.r('marcarPago("p2")');
  assert.deepEqual(t.r('marcarPago("p2")'), { erro: "Esse pagamento já está pago." });
  assert.equal(gravou(t, "criarPagamento").length, 1);
  assert.equal(gravou(t, "pagamento").length, 1);
});

test("marcarPago no futuro recusa", () => {
  const t = novo();
  assert.deepEqual(t.r('marcarPago("p2", "2027-01-09")'), { erro: "O dia do pagamento não pode ser depois de hoje." });
  assert.deepEqual(t.r('marcarPago("nada")'), { erro: "Esse pagamento não existe." });
  assert.deepEqual(t.r("__gravou"), []);
});

test("desfazer apaga só o que criou", () => {
  const semeado = novo({ pagamentos: [...F.PAGAMENTOS, { ...F.PAGAMENTOS[1], id: "p2-20270208", serie: "p2", ref: "2027-02-08", vencimento: "2027-02-08" }] });
  const a = semeado.r('marcarPago("p2")');
  assert.equal(a.criou, false);
  semeado.r(`desfazerPago("p2", ${J(a)})`);
  assert.equal(pg(semeado, "p2").pagoEm, null);
  assert.deepEqual(gravou(semeado, "apagarPagamento"), []);

  const t = novo();
  const b = t.r('marcarPago("p2")');
  passar(t, 1000);
  t.r(`desfazerPago("p2", ${J(b)})`);
  assert.equal(pg(t, "p2").pagoEm, null);
  assert.deepEqual(pg(t, "p2").marcas, { pago: F.AGORA + 1000 });
  assert.deepEqual(gravou(t, "apagarPagamento"), [["apagarPagamento", "p2-20270208"]]);
});

test("não foi pago mantém o próximo", () => {
  const t = novo();
  t.r('marcarPago("p2")');
  passar(t, 2000);
  t.r('naoFoiPago("p2")');
  assert.equal(pg(t, "p2").pagoEm, null);
  assert.deepEqual(pg(t, "p2").marcas, { pago: F.AGORA + 2000 });
  assert.ok(pg(t, "p2-20270208"));
  assert.deepEqual(gravou(t, "apagarPagamento"), []);
});

test("lixo de um pagamento: vai, volta e some de vez", () => {
  const t = novo();
  t.r('pagamentoParaOLixo("p3")');
  assert.equal(pg(t, "p3").lixoEm, F.AGORA);
  assert.deepEqual(noLixo(t), ["p3", "p9"]);
  t.r('tirarPagamentoDoLixo("p3")');
  assert.equal(pg(t, "p3").lixoEm, null);
  t.r('apagarPagamentoDeVez("p9")');
  assert.equal(pg(t, "p9"), undefined);
  assert.deepEqual(noLixo(t), []);
});

test("financeiro para o lixo leva os pagamentos e volta com eles", () => {
  const t = novo();
  t.r('pagamentoParaOLixo("p3")');
  passar(t, 1000);
  assert.equal(t.r('financeiroParaOLixo("pessoal")'), 7);
  assert.deepEqual(t.r("financeiros().map(f => f.id)"), ["empresa"]);
  assert.equal(t.r('financeirosNoLixo()[0].lixoEm'), F.AGORA + 1000);
  assert.equal(pg(t, "p1").lixoEm, F.AGORA + 1000);
  assert.equal(pg(t, "p3").lixoEm, F.AGORA, "o que ja estava no lixo fica com a data dele");
  assert.equal(pg(t, "e1").lixoEm, null);
  t.r('tirarFinanceiroDoLixo("pessoal")');
  assert.deepEqual(t.r("financeiros().map(f => f.id)"), ["pessoal", "empresa"]);
  assert.equal(t.r('"lixoEm" in PV.cfg["fin.pessoal"]'), false);
  assert.equal(t.r('financeiro("pessoal").grupos.length'), 2);
  assert.deepEqual(noLixo(t), ["p3", "p9"]);
});

test("apagar o financeiro de vez apaga os pagamentos", () => {
  const t = novo();
  t.r('financeiroParaOLixo("pessoal")');
  assert.equal(t.r('apagarFinanceiroDeVez("pessoal")'), 9);
  assert.equal(t.r('PV.cfg["fin.pessoal"]'), null);
  assert.deepEqual(t.r("[...PV.pagamentos.keys()]"), ["e1"]);
  assert.deepEqual(t.r("financeirosNoLixo()"), []);
  assert.deepEqual(t.r("financeiros().map(f => f.id)"), ["empresa"]);
});

test("nada vai para itens", () => {
  const t = novo();
  const antes = t.r("PV.itens.size");
  const { id } = criar(t, {});
  mudar(t, id, { valor: 2 });
  const r = t.r('marcarPago("p2")');
  t.r(`desfazerPago("p2", ${J(r)}); marcarPago("p3"); naoFoiPago("p3")`);
  t.r('pagamentoParaOLixo("p4"); tirarPagamentoDoLixo("p4"); apagarPagamentoDeVez("p4")');
  t.r('financeiroParaOLixo("pessoal"); tirarFinanceiroDoLixo("pessoal"); apagarFinanceiroDeVez("empresa")');
  assert.deepEqual(gravou(t, "item"), []);
  assert.equal(t.r("PV.itens.size"), antes);
});
