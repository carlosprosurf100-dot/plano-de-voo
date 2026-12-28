// Percepcoes do mes (pedido de 28/12/2026): no fim de cada mes ele anota o que aconteceu e o que aprendeu (Pessoal e
// Empresa); 15 dias antes do mesmo mes no ano seguinte, o Hoje mostra essas anotacoes para ele se preparar. Cada mes
// de cada ano mora numa chave so da configuracao (percepcao.AAAA-MM). Regras em percepcoes.js; tela, folha, faixas e
// toques em telas-percepcoes.js.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const em = (a, m, d, h = 12) => new Date(a, m - 1, d, h, 0).getTime();
const AGORA = em(2026, 12, 10);  // quinta, 10/12/2026, meio-dia
const ANIV = { nome: "Aniversários", peso: 2, ordem: 5, subs: [], acoes: "nodia" };
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
function com({ cfg = {}, itens = [], agoraEm = AGORA, globais = {} } = {}) {
  const m = carregar({ agoraEm, itens: itens.map(i => tarefa(i.id, i)), globais });
  m.r(`PV.cfg = ${J(Object.assign({ "rota.aniv": ANIV }, cfg))}`);
  return m;
}
const nota = (pessoal, empresa = "", mudado = 1) => ({ pessoal, empresa, mudado });

/* ---------- percepcoes.js ---------- */
test("pcLer: so o objeto com algum texto vale; parte que nao e texto vira vazio", () => {
  const m = com({ cfg: {
    "percepcao.2026-12": nota("presentes", "caixa apertado"), "percepcao.2025-12": "x", "percepcao.2024-12": { pessoal: 5, empresa: "vendas" },
    "percepcao.2023-12": { pessoal: " ", empresa: "" },
  } });
  assert.deepEqual(m.r("pcLer(2026, 12)"), nota("presentes", "caixa apertado"));
  assert.equal(m.r("pcLer(2025, 12)"), null);
  assert.deepEqual(m.r("pcLer(2024, 12)"), { pessoal: "", empresa: "vendas", mudado: 0 });
  assert.equal(m.r("pcLer(2023, 12)"), null);
  assert.equal(m.r("pcLer(2022, 12)"), null);
  assert.equal(m.r("pcChave(2026, 3)"), "percepcao.2026-03");
  assert.equal(m.r("pcRotulo(2026, 3)"), "março de 2026");
});

test("pcAnosDoMes: do ano mais novo ao mais velho, so as chaves de mes", () => {
  const m = com({ cfg: {
    "percepcao.2024-12": nota("a"), "percepcao.2026-12": nota("b"), "percepcao.2026-11": nota("c"),
    "percepcao.visto": "2026-12", "percepcao.2026-13": nota("d"), "percepcao.pulado": "2026-12",
  } });
  assert.deepEqual(m.r("pcAnosDoMes(12).map(x => x.ano)"), [2026, 2024]);
  assert.deepEqual(m.r("pcAnosDoMes(12)[0]"), { ano: 2026, pessoal: "b", empresa: "", mudado: 1 });
  assert.deepEqual(m.r("pcAnosDoMes(1)"), []);
});

test("pcValor: apara, corta em 5000 e as duas vazias viram null", () => {
  const m = com();
  assert.deepEqual(m.r(`pcValor("  a ", "", ${AGORA})`), { pessoal: "a", empresa: "", mudado: AGORA });
  assert.equal(m.r('pcValor("", " ", 1)'), null);
  assert.equal(m.r('pcValor("x".repeat(6000), "", 1).pessoal.length'), 5000);
});

test("pcLinhas: linhas com texto, sem o marcador do comeco", () => {
  const m = com();
  assert.deepEqual(m.r(`pcLinhas(${J("- a\n\n• b\n  c \n* d\n")})`), ["a", "b", "c", "d"]);
  assert.deepEqual(m.r("pcLinhas(null)"), []);
});

test("pcPrazo: a vespera da proxima vez que o mes comeca", () => {
  const m = com();
  assert.equal(m.r(`pcPrazo(1, ${AGORA})`), "2026-12-31");
  assert.equal(m.r(`pcPrazo(12, ${AGORA})`), "2027-11-30");
  assert.equal(m.r(`pcPrazo(3, ${AGORA})`), "2027-02-28");
  assert.equal(m.r(`pcPrazo(1, ${em(2027, 1, 1)})`), "2027-12-31");
});

test("pcAvisoPreparar: de 15 dias antes ate a vespera, so com o que mostrar e ate o Ja vi", () => {
  const comJan = { "percepcao.2025-01": nota("ferias") };
  assert.equal(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 16)})`), null);
  assert.deepEqual(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 17, 0)})`), { ano: 2027, mes: 1 });
  assert.deepEqual(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 31, 23)})`), { ano: 2027, mes: 1 });
  assert.equal(com().r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  assert.equal(com({ cfg: Object.assign({ "percepcao.visto": "2027-01" }, comJan) }).r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  assert.equal(com({ cfg: { "percepcao.2027-01": nota("deste ano") } }).r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  const soAniv = com({ itens: [{ id: "ana", titulo: "Aniversário da Ana", rota: "aniv", dia: "2027-01-05" }] });
  assert.deepEqual(soAniv.r(`pcAvisoPreparar(${em(2026, 12, 20)})`), { ano: 2027, mes: 1 });
});

test("pcAvisoBalanco: do ultimo dia do mes ate o dia 5 do seguinte, enquanto o mes nao tem anotacao", () => {
  assert.equal(com().r(`pcAvisoBalanco(${em(2026, 12, 30)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2026, 12, 31, 0)})`), { ano: 2026, mes: 12 });
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2027, 1, 5, 23)})`), { ano: 2026, mes: 12 });
  assert.equal(com().r(`pcAvisoBalanco(${em(2027, 1, 6)})`), null);
  assert.equal(com({ cfg: { "percepcao.2026-12": nota("feito") } }).r(`pcAvisoBalanco(${em(2026, 12, 31)})`), null);
  assert.equal(com({ cfg: { "percepcao.pulado": "2026-12" } }).r(`pcAvisoBalanco(${em(2027, 1, 2)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2028, 2, 29)})`), { ano: 2028, mes: 2 });
  assert.equal(com().r(`pcAvisoBalanco(${em(2028, 2, 28)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2027, 2, 28)})`), { ano: 2027, mes: 2 });
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2026, 11, 30)})`), { ano: 2026, mes: 11 });
});

test("pcAniversarios: abertas da categoria de aniversarios com data no mes, pelo dia", () => {
  const m = com({ cfg: { "rota.outra": { nome: "Outra", peso: 2, ordem: 6, subs: [] } }, itens: [
    { id: "ana", titulo: "Ana", rota: "aniv", dia: "2027-01-05" },
    { id: "bia", titulo: "Bia", rota: "aniv", quando: "2027-01-02T09:00" },
    { id: "feita", rota: "aniv", dia: "2027-01-03", feitoEm: 1, lista: "feito" },
    { id: "anot", rota: "aniv", dia: "2027-01-04", lista: "referencia" },
    { id: "fora", rota: "outra", dia: "2027-01-04" },
    { id: "fev", rota: "aniv", dia: "2027-02-04" },
  ] });
  assert.deepEqual(m.r("pcAniversarios(1).map(i => i.id)"), ["bia", "ana"]);
  assert.deepEqual(m.r("pcAniversarios(3)"), []);
});

/* ---------- o Registro e o ditado ---------- */
test("Registro: as chaves das percepcoes em portugues", () => {
  const m = com();
  const linha = (alvo, depois) => `frasesDaLinha(${J({ tabela: "config", acao: "mudou", alvo, campos: { [alvo]: [null, depois] } })})`;
  assert.deepEqual(m.r(linha("percepcao.2026-12", { pessoal: "a" })), ["Anotou as percepções de dezembro de 2026"]);
  assert.deepEqual(m.r(linha("percepcao.2026-12", null)), ["Apagou as percepções de dezembro de 2026"]);
  assert.deepEqual(m.r(linha("percepcao.visto", "2027-01")), ["Dispensou o aviso para se preparar"]);
  assert.deepEqual(m.r(linha("percepcao.pulado", "2026-12")), ["Pulou o balanço do mês"]);
});

test("Ditar num campo das percepcoes nao mexe no rascunho da captura", () => {
  const m = com();
  m.r(`window.SpeechRecognition = class { start() { globalThis.__rec = this; } stop() {} };
    document.getElementById("pc-pessoal").value = ""; C.texto = "rascunho da entrada"; capDitar("pc-pessoal");
    __rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "presente da Ana" }], { isFinal: true })] });`);
  assert.equal(m.r('document.getElementById("pc-pessoal").value'), "presente da Ana");
  assert.equal(m.r("C.texto"), "rascunho da entrada");
});
