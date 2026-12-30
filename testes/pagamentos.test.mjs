// Testes das regras dos pagamentos (src/pagamentos.js): valor, vencimento, repeticao, totais e alarme.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as F from "./apoio-financeiro.mjs";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "recorrencia.js", "antecipados.js", "pagamentos.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
}
const r = carregar(), J = r;
const j = v => JSON.stringify(v);
const s = b => [b.n, b.total, b.semValor];
const PESSOAL = { id: "pessoal", ...F.CFG["fin.pessoal"] }, EMPRESA = { id: "empresa", ...F.CFG["fin.empresa"] };
const faixas = (fin, filtro, pags = F.PAGAMENTOS) =>
  J(`faixasDoFinanceiro(${j(pags)}, ${j(fin)}, "2027-01-08"${filtro ? ", " + j(filtro) : ""})`);
const resumo = (mes, pags = F.PAGAMENTOS) => J(`resumoDoMes(${j(pags)}, ${j(PESSOAL)}, 2027, ${mes}, "2027-01-08")`);

test("centavosDoTexto", () => {
  for (const [t, c] of [["1.234,56",123456],["1234,56",123456],["1234.56",123456],["1.234",123400],["12.5",1250],["R$ 1.234,56",123456],
    ["1.234.567,89",123456789],["0,99",99],["120",12000],["1.234,5",123450],[1234.5599999999999,123456],
    ["",null],["abc",null],["0",null],["-5",null],["1,234",null],["1,2,3",null],["12,345",null]]) assert.equal(r(`centavosDoTexto(${j(t)})`), c, String(t));
});
test("valorDoCampo: vazio é sem valor, ilegível é erro", () => {
  assert.deepEqual(r('valorDoCampo("")'), { valor: null });
  assert.deepEqual(r('valorDoCampo("   ")'), { valor: null });
  assert.deepEqual(r('valorDoCampo("1.234,56")'), { valor: 123456 });
  for (const t of ["abc", "0", "1,234", "R$"]) assert.deepEqual(r(`valorDoCampo(${j(t)})`), { erro: "Escreva o valor em reais, como 1.234,56." }, t);
});
test("reais e totalFalado", () => {
  assert.equal(r("reais(159990)"), "R$ 1.599,90"); assert.equal(r("reais(5)"), "R$ 0,05"); assert.equal(r("reais(123456789)"), "R$ 1.234.567,89");
  assert.equal(r("totalFalado({n:2,total:45050,semValor:1})"), "R$ 450,50 + 1 sem valor");
  assert.equal(r("totalFalado({n:1,total:0,semValor:1})"), "sem valor");
  assert.equal(r("totalFalado({n:0,total:0,semValor:0})"), "R$ 0,00");
});
test("vencimentoDe e proximaRef: fim de mês, fim de semana, bissexto", () => {
  assert.equal(r(`vencimentoDe("2027-01-09", true)`), "2027-01-08");   // sábado
  assert.equal(r(`vencimentoDe("2027-01-10", true)`), "2027-01-08");   // domingo
  assert.equal(r(`vencimentoDe("2027-01-09", false)`), "2027-01-09");
  assert.equal(r(`vencimentoDe("2027-05-01", true)`), "2027-04-30");   // vira o mês
  assert.equal(r(`vencimentoDe("2028-01-15", true)`), "2028-01-14");
  assert.equal(r(`proximaRef({tipo:"mes",dia:31}, "2027-01-31")`), "2027-02-28");
  assert.equal(r(`proximaRef({tipo:"mes",dia:31}, "2027-02-28")`), "2027-03-31");
  assert.equal(r(`proximaRef({tipo:"mes",dia:15}, "2027-12-15")`), "2028-01-15");  // vira o ano
  assert.equal(r(`proximaRef({tipo:"semana"}, "2027-01-08")`), "2027-01-15");
  const anos = []; let d = "2028-02-29";
  for (let i = 0; i < 4; i++) anos.push(d = r(`proximaRef({tipo:"ano",mes:2,dia:29}, "${d}")`));
  assert.deepEqual(anos, ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
});
test("proximoPagamento", () => {
  const n = J(`proximoPagamento(${j(F.PAGAMENTOS[1])})`);
  assert.deepEqual([n.id, n.serie, n.ref, n.vencimento, n.para, n.valor, n.grupo, n.categoria, n.pagoEm, n.lixoEm],
    ["p2-20270208", "p2", "2027-02-08", "2027-02-08", "Aluguel", 150000, "g-eu", "c-alug", null, null]);
  assert.deepEqual([n.financeiro, n.obs, n.rep], ["pessoal", "", { tipo: "mes", dia: 8, antecipa: true }]);
  const m = J(`proximoPagamento({...${j(F.PAGAMENTOS[1])}, id:"p2-20270208", serie:"p2", ref:"2027-04-08", vencimento:"2027-04-08"})`);
  assert.deepEqual([m.id, m.ref, m.vencimento], ["p2-20270508", "2027-05-08", "2027-05-07"]);   // 08/05/2027 é sábado
  assert.equal(r(`proximoPagamento(${j(F.PAGAMENTOS[0])})`), null);
});
test("erroDoPagamento", () => {
  const erro = (mais, fin = PESSOAL) => r(`erroDoPagamento(${j({ ...F.PAGAMENTOS[0], ...mais })}, ${j(fin)})`);
  assert.equal(erro({ para: "" }), "Diga para quem é o pagamento.");
  assert.equal(erro({ para: "a".repeat(121) }), "Use até 120 letras em Para.");
  assert.equal(erro({ vencimento: "" }), "Escolha o dia do vencimento.");
  assert.equal(erro({ vencimento: "2027-02-30" }), "Escolha o dia do vencimento.");
  for (const valor of [0, -1, 1.5]) assert.equal(erro({ valor }), "Escreva o valor em reais, como 1.234,56.", String(valor));
  assert.equal(erro({}, null), "Esse financeiro não existe.");
  assert.equal(erro({ grupo: "g-x" }), "Esse grupo não existe neste financeiro.");
  assert.equal(erro({ categoria: "c-x" }), "Essa categoria não existe neste financeiro.");
  for (const rep of [{ tipo: "mes", dia: 32 }, { tipo: "x" }, { tipo: "ano", mes: 13, dia: 1 }])
    assert.equal(erro({ rep }), "Repetição inválida.", j(rep));
  assert.equal(erro({ obs: "a".repeat(2001) }), "Use até 2000 letras na observação.");
  assert.equal(erro({ pagoEm: "ontem" }), "Data de pagamento inválida.");
  assert.equal(erro({}), "");
  for (const rep of [{ tipo: "mes", dia: 31, antecipa: true }, { tipo: "semana" }, { tipo: "ano", mes: 2, dia: 29 }])
    assert.equal(erro({ rep }), "", j(rep));
  assert.equal(erro({ valor: null, grupo: null, categoria: null, pagoEm: "2027-01-05" }), "");
});
test("parecemIguais", () => {
  const a = { financeiro: "pessoal", para: "Luz", valor: 12000, vencimento: "2027-01-05" };
  const iguais = (x, y) => r(`parecemIguais(${j(x)}, ${j(y)})`);
  assert.equal(iguais(a, { ...a, para: " luz " }), true);
  assert.equal(iguais({ ...a, para: "Água  da casa" }, { ...a, para: "agua da CASA" }), true);
  assert.equal(iguais(a, { ...a, valor: 12001 }), false);
  assert.equal(iguais(a, { ...a, vencimento: "2027-01-06" }), false);
  assert.equal(iguais(a, { ...a, financeiro: "empresa" }), false);
  assert.equal(iguais({ ...a, valor: null }, { ...a, valor: null }), true);
  assert.equal(iguais({ ...a, valor: null }, a), false);
});
test("faixasDoFinanceiro com a fixture", () => {
  const f = faixas(PESSOAL);
  assert.deepEqual([s(f.atrasados), s(f.hoje), s(f.semana), s(f.adiante)], [[2,17000,0],[2,159990,0],[2,45050,1],[1,8000,0]]);
  assert.deepEqual(f.atrasados.lista.map(x => x.id), ["p8", "p1"]);
  assert.deepEqual(s(faixas(EMPRESA).hoje), [1, 30000, 0]);
  const eu = faixas(PESSOAL, { grupo: "g-eu" });
  assert.deepEqual([s(eu.atrasados), s(eu.hoje)], [[1,12000,0],[1,150000,0]]);
  const sem = faixas(PESSOAL, { categoria: "sem" });
  assert.deepEqual([s(sem.atrasados), s(sem.hoje)], [[1,5000,0],[1,9990,0]]);
});
test("grupo ou categoria removidos contam como Sem grupo e Sem categoria", () => {
  const pags = [{ ...F.PAGAMENTOS[0], grupo: "g-removido", categoria: "c-removida" }];
  assert.equal(faixas(PESSOAL, { grupo: "sem" }, pags).atrasados.n, 1);
  assert.equal(faixas(PESSOAL, { categoria: "sem" }, pags).atrasados.n, 1);
  assert.equal(faixas(PESSOAL, { grupo: "g-removido" }, pags).atrasados.n, 0);
  const jan = resumo(1, pags);
  assert.deepEqual(jan.porGrupo.map(c => [c.id, c.nome, c.aPagar.n]), [["sem", "Sem grupo", 1]]);
  assert.deepEqual(jan.porCategoria.map(c => [c.id, c.nome, c.aPagar.n]), [["sem", "Sem categoria", 1]]);
});
test("resumoDoMes com a fixture", () => {
  const jan = resumo(1);
  assert.deepEqual([s(jan.pago), s(jan.aPagar), s(jan.atrasadosAntes)], [[1,70000,0],[6,225040,1],[1,5000,0]]);
  assert.deepEqual(jan.porCategoria.map(c => [c.nome, c.pago.total, c.aPagar.total, c.aPagar.semValor]),
    [["Energia",0,12000,0],["Aluguel",0,150000,0],["Sem categoria",70000,63040,1]]);
  assert.deepEqual(jan.porGrupo.map(c => [c.nome, c.pago.total, c.aPagar.total]), [["Eu",0,162000],["Ana",0,9990],["Sem grupo",70000,53050]]);
  assert.deepEqual(jan.pagos.map(x => x.id), ["p7"]);
  const fev = resumo(2);
  assert.deepEqual([s(fev.pago), s(fev.aPagar), s(fev.atrasadosAntes), fev.porCategoria.length], [[0,0,0],[0,0,0],[2,17000,0],0]);
});
const lembretes = (respostas = "new Map()", hora = "09:00", pags = F.PAGAMENTOS) =>
  J(`lembretesDePagamentos(${j(pags)}, ${respostas}, new Map(), ${F.AGORA}, "${hora}")`);
test("lembretesDePagamentos às 08:00 do dia 08/01", () => {
  const l = lembretes();
  assert.deepEqual(l.map(x => x.id).sort(), ["pag:e1:2027-01-08","pag:p2:2027-01-08","pag:p3:2027-01-08","pag:p4:2027-01-15","pag:p5:2027-01-12","pag:p6:2027-01-16"]);
  const p2 = l.find(x => x.pagamento === "p2");
  assert.deepEqual([p2.titulo, p2.quandoTexto, p2.vencimento], ["Vence hoje: Aluguel · R$ 1.500,00", "2027-01-08T09:00", "2027-01-08"]);
  assert.deepEqual([p2.quando, p2.alarme, p2.escolhido], [new Date(2027, 0, 8, 9, 0).getTime(), "lembrete", 0]);
  assert.deepEqual(p2.plano, r("TIPOS_PADRAO.lembrete"));
  assert.equal(l.find(x => x.pagamento === "p5").titulo, "Vence hoje: Seguro");
});
test("lembretesDePagamentos: adiado volta, visto não toca", () => {
  const l = lembretes(`new Map(${j([
    ["pag:p1:2027-01-05@2027-01-05T09:00", { resposta: "adiado", ate: "2027-01-08T09:00" }],
    ["pag:p2:2027-01-08@2027-01-08T09:00", { resposta: "feito" }],
  ])})`);
  const p1 = l.find(x => x.pagamento === "p1");
  assert.deepEqual([p1.titulo, p1.quandoTexto], ["Venceu 05/01: Luz · R$ 120,00", "2027-01-08T09:00"]);
  assert.equal(l.find(x => x.pagamento === "p2"), undefined);
});
test("lembretesDePagamentos: a hora escolhida e o corte do título", () => {
  const l = lembretes("new Map()", "07:30");
  assert.deepEqual(l.filter(x => ["p2", "p3", "e1"].includes(x.pagamento)), []);
  assert.equal(l.find(x => x.pagamento === "p5").quandoTexto, "2027-01-12T07:30");
  const longo = lembretes("new Map()", "09:00", [{ ...F.PAGAMENTOS[1], para: "a".repeat(200) }]);
  assert.equal(longo[0].titulo.length, 120);
});
test("idDoPagamento e lerIdDoPagamento", () => {
  assert.equal(r(`idDoPagamento("p2", "2027-01-08")`), "pag:p2:2027-01-08");
  assert.deepEqual(r(`lerIdDoPagamento(idDoPagamento("p2-20270208", "2027-02-08"))`), { pagamento: "p2-20270208", vencimento: "2027-02-08" });
  assert.deepEqual(r(`lerIdDoPagamento("pag:a:b:2027-01-08")`), { pagamento: "a:b", vencimento: "2027-01-08" });
  assert.equal(r(`lerIdDoPagamento("t1:av3:2027-01-08")`), null);
  assert.equal(r(`lerIdDoPagamento("pag:x")`), null);
});
test("centavosDoTexto: milhar começando em zero é recusado", () => {
  for (const [t, c] of [["0.500",null],["0.999",null],["0.500,00",null],["1,234.56",123456],["0,99",99],["0.99",99],["1.234",123400]])
    assert.equal(r(`centavosDoTexto(${j(t)})`), c, t);
});
test("vencimentoDe: sábado que volta para o ano anterior", () => {
  assert.equal(r(`vencimentoDe("2028-01-01", true)`), "2027-12-31");
});
