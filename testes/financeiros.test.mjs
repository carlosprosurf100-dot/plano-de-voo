// Financeiros (src/financeiros.js): os financeiros, grupos e categorias no cfg, a hora dos pagamentos e a chave da IA.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";
import * as F from "./apoio-financeiro.mjs";

const vazio = () => carregar({ agoraEm: F.AGORA });
const cheio = () => carregar({ cfg: F.CFG, pagamentos: F.PAGAMENTOS, agoraEm: F.AGORA });
const FABRICA = { id: "pessoal", nome: "Pessoal", ordem: 1, grupos: [], categorias: [] };

test("sem nada no cfg: o Pessoal de fábrica, sem gravar", () => {
  const t = vazio();
  assert.deepEqual(t.r("financeiros()"), [FABRICA]);
  assert.deepEqual(t.r('financeiro("pessoal")'), FABRICA);
  assert.equal(t.r('financeiro("x")'), null);
  assert.deepEqual(t.r("financeirosNoLixo()"), []);
  assert.deepEqual(t.r("__cfg"), []);
});

test("financeiros: os vivos em ordem; lixo e null ficam de fora, e null conta como existente", () => {
  const t = carregar({ cfg: { "fin.b": { nome: "B", ordem: 2 }, "fin.a": { nome: "A", ordem: 1 }, "fin.l": { nome: "L", ordem: 3, lixoEm: 5 }, "fin.x": null } });
  assert.deepEqual(t.r("financeiros().map(f => f.id)"), ["a", "b"]);
  assert.deepEqual(t.r("financeirosNoLixo().map(f => f.id)"), ["l"]);
  assert.equal(t.r('financeiro("l")'), null);
  const apagado = carregar({ cfg: { "fin.pessoal": null } });
  assert.deepEqual(apagado.r("financeiros()"), [], "a marca de apagado nao traz a fabrica de volta");
  apagado.r('garantirFinanceiro("pessoal")');
  assert.deepEqual(apagado.r("__cfg"), []);
});

test("garantirFinanceiro grava o de fábrica uma vez só", () => {
  const t = vazio();
  t.r('garantirFinanceiro("pessoal"); garantirFinanceiro("pessoal")');
  assert.deepEqual(t.r("__cfg"), [{ "fin.pessoal": { nome: "Pessoal", ordem: 1, grupos: [], categorias: [] } }]);
});

test("criarFinanceiro", () => {
  const t = vazio();
  assert.deepEqual(t.r('criarFinanceiro(" pessoal ")'), { erro: "Já existe um financeiro com esse nome." });
  assert.deepEqual(t.r('criarFinanceiro("  ")'), { erro: "Dê um nome ao financeiro." });
  assert.deepEqual(t.r(`criarFinanceiro(${JSON.stringify("a".repeat(41))})`), { erro: "Use até 40 letras no nome." });
  assert.deepEqual(t.r("__cfg"), []);
  const { id } = t.r('criarFinanceiro(" Empresa ")');
  assert.match(id, /^f/);
  assert.deepEqual(t.r("__cfg"), [{ "fin.pessoal": { nome: "Pessoal", ordem: 1, grupos: [], categorias: [] },
    ["fin." + id]: { nome: "Empresa", ordem: 2, grupos: [], categorias: [] } }], "o Pessoal vai na mesma gravacao e nao some");
  assert.deepEqual(t.r("financeiros().map(f => f.nome)"), ["Pessoal", "Empresa"]);
  assert.ok(t.r(`criarFinanceiro(${JSON.stringify("a".repeat(40))})`).id);
});

test("criarFinanceiro: o nome de um que está no Lixo continua ocupado", () => {
  const t = carregar({ cfg: { "fin.a": { nome: "Sítio", ordem: 4, lixoEm: 9 } } });
  assert.deepEqual(t.r('criarFinanceiro("sitio")'), { erro: "Já existe um financeiro com esse nome." });
  const { id } = t.r('criarFinanceiro("Casa")');
  assert.equal(t.r(`financeiro(${JSON.stringify(id)}).ordem`), 5);
});

test("renomearFinanceiro", () => {
  const t = cheio();
  assert.equal(t.r('renomearFinanceiro("empresa", "PESSOAL")'), "Já existe um financeiro com esse nome.");
  assert.equal(t.r('renomearFinanceiro("empresa", "")'), "Dê um nome ao financeiro.");
  assert.equal(t.r('renomearFinanceiro("nada", "X")'), "Esse financeiro não existe.");
  assert.equal(t.r('renomearFinanceiro("empresa", "empresa")'), "", "o proprio nome com outra caixa vale");
  assert.equal(t.r('renomearFinanceiro("pessoal", "Casa")'), "");
  assert.equal(t.r('financeiro("pessoal").nome'), "Casa");
  assert.equal(t.r('financeiro("pessoal").grupos.length'), 2);
});

test("grupos e categorias: criar, renomear, tirar; pagamento do grupo tirado mostra “Sem grupo”", () => {
  const t = cheio();
  assert.deepEqual(t.r('criarRotulo("pessoal", "grupos", " ana ")'), { erro: "Já existe um grupo com esse nome." });
  assert.deepEqual(t.r('criarRotulo("pessoal", "grupos", "")'), { erro: "Dê um nome ao grupo." });
  assert.deepEqual(t.r('criarRotulo("pessoal", "categorias", "")'), { erro: "Dê um nome à categoria." });
  assert.deepEqual(t.r('criarRotulo("pessoal", "categorias", "energia")'), { erro: "Já existe uma categoria com esse nome." });
  assert.deepEqual(t.r(`criarRotulo("pessoal", "grupos", ${JSON.stringify("a".repeat(41))})`), { erro: "Use até 40 letras no nome." });
  assert.deepEqual(t.r("__cfg"), []);
  const g = t.r('criarRotulo("pessoal", "grupos", "Bia")').id, c = t.r('criarRotulo("pessoal", "categorias", "Mercado")').id;
  assert.match(g, /^g/);
  assert.match(c, /^c/);
  assert.equal(t.r('renomearRotulo("pessoal", "grupos", "g-ana", "eu")'), "Já existe um grupo com esse nome.");
  assert.equal(t.r('renomearRotulo("pessoal", "categorias", "c-luz", "Luz e gás")'), "");
  assert.equal(t.r('nomeDoRotulo(financeiro("pessoal"), "categorias", "c-luz")'), "Luz e gás");
  assert.equal(t.r('nomeDoRotulo(financeiro("pessoal"), "grupos", "g-eu")'), "Eu");
  t.r('tirarRotulo("pessoal", "grupos", "g-eu")');
  assert.deepEqual(t.r('financeiro("pessoal").grupos.map(x => x.nome)'), ["Ana", "Bia"]);
  assert.equal(t.r('nomeDoRotulo(financeiro("pessoal"), "grupos", PV.pagamentos.get("p1").grupo)'), "Sem grupo");
  assert.equal(t.r('nomeDoRotulo(financeiro("pessoal"), "grupos", null)'), "Sem grupo");
  assert.equal(t.r('nomeDoRotulo(financeiro("pessoal"), "categorias", "c-sumiu")'), "Sem categoria");
  assert.deepEqual(t.r("__gravou"), [], "os pagamentos nao sao regravados");
});

test("primeiro grupo sem nada no cfg grava o Pessoal", () => {
  const t = vazio();
  t.r('criarRotulo("pessoal", "grupos", "Eu")');
  assert.equal(t.r('PV.cfg["fin.pessoal"].grupos[0].nome'), "Eu");
  assert.equal(t.r('PV.cfg["fin.pessoal"].nome'), "Pessoal");
});

test("hora: padrão 09:00; 08:30 grava; 25:00 recusa", () => {
  const t = vazio();
  assert.equal(t.r("horaDosPagamentos()"), "09:00");
  assert.equal(t.r('mudarHoraDosPagamentos("25:00")'), "Escolha uma hora.");
  assert.equal(t.r('mudarHoraDosPagamentos("")'), "Escolha uma hora.");
  assert.deepEqual(t.r("__cfg"), []);
  assert.equal(t.r('mudarHoraDosPagamentos("08:30")'), "");
  assert.deepEqual(t.r("__cfg"), [{ financeiroHora: "08:30" }]);
  assert.equal(t.r("horaDosPagamentos()"), "08:30");
});

test("IA: ligada por padrão; desligar grava true; ligar grava null", () => {
  const t = vazio();
  assert.equal(t.r("iaDesligada()"), false);
  t.r("desligarIa(true)");
  assert.equal(t.r("iaDesligada()"), true);
  t.r("desligarIa(false)");
  assert.equal(t.r("iaDesligada()"), false);
  assert.deepEqual(t.r("__cfg"), [{ "ia.desligada": true }, { "ia.desligada": null }]);
});
