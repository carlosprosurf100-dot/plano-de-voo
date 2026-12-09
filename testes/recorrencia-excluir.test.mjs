// Excluir uma acao que se repete (src/folhas.js): Só esta, Esta e as próximas, Todas, e o Desfazer.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = v => JSON.stringify(v);
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026
const S1 = { regra: { tipo: "mes", diaDoMes: 10 }, modelo: { titulo: "Pagar boleto", lista: "proximas" }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null },
  inicio: "2026-11-10", ate: null, geradaAte: "2027-02-10" };
const id = d => "r-s1-" + d.replace(/-/g, "");
/* a serie todo dia 10: 10/11 aberta, 10/12 aberta, 10/01 ja concluida (adiantada), 10/02 aberta */
function comSerie(mudar = {}) {
  const itens = ["2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10"].map(d => Object.assign({ id: id(d), titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null,
    prazo: d, serie: { id: "s1", data: d } }, mudar[d] || {}));
  itens.push({ id: "solta", titulo: "Ligar para o banco", lista: "proximas", plano: null, escala: null });
  const m = carregar({ agoraEm: AGORA, itens });
  m.r(`PV.cfg = { "serie.s1": ${J(S1)} }`);
  return m;
}
const CONCLUIDA = { "2027-01-10": { feitoEm: 1 } };
const lista = (m, d) => m.r(`(acharItem(${J(id(d))}) || __gravou.filter(g => g[0] === "item" && g[1].id === ${J(id(d))}).map(g => g[1]).pop() || {}).lista`);
const listas = m => ["2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10"].map(d => lista(m, d));
function excluir(m, d, v) { m.r(`abrirEdicao(${J(id(d))})`); m.semTrava(); m.r(`ACOES_RECORRENCIA["item-lixo"]({ id: ${J(id(d))} })`); m.semTrava(); if (v) m.r(`ACOES_RECORRENCIA["serie-excluir"]({ id: ${J(id(d))}, v: ${J(v)} })`); }

test("um item sem serie continua indo direto para o lixo, como antes", () => {
  const m = comSerie();
  m.r('abrirEdicao("solta")');
  m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "solta" })');
  assert.equal(m.r('__gravou.filter(g => g[0] === "item").pop()[1].lista'), "lixo");
  assert.deepEqual([m.r("folhaAtual"), m.r("__brindes").pop()], [null, "Foi para o lixo."]);
  m.r("__desfazer()");
  assert.equal(m.it("solta").lista, "proximas");
});

test("o Lixo de uma ocorrencia abre a folha Excluir uma acao que se repete, sem mudar nada; Cancelar volta para a ficha", () => {
  const m = comSerie();
  m.r("__gravou.length = 0");
  excluir(m, "2026-12-10");
  const h = m.html();
  assert.match(h, /<h2>Excluir uma ação que se repete<\/h2>/);
  for (const [v, t] of [["esta", "Só esta"], ["proximas", "Esta e as próximas"], ["todas", "Todas"]])
    assert.match(h, new RegExp(`data-acao="serie-excluir" data-id="r-s1-20261210" data-v="${v}">[\\s\\S]*?<b>${t}</b>`), t);
  assert.match(h, /data-acao="fechar-folha">Cancelar</);
  assert.deepEqual(m.r("__gravou"), []);
  m.r("fecharFolha()");
  assert.deepEqual([listas(m), m.r('PV.cfg["serie.s1"]')], [["proximas", "proximas", "proximas", "proximas"], S1]);
  assert.deepEqual([m.r("folhaAtual && folhaAtual.id"), m.r("!!folhaAtual.E")], ["r-s1-20261210", true], "a ficha da tarefa abre de novo");
});

test("Cancelar volta para a ficha, que continua voltando para onde veio; escolher fecha e volta para onde veio", () => {
  const m = comSerie();
  m.r('var __voltou = 0; abrirEdicao("r-s1-20261210"); folhaAtual.aoFechar = () => { __voltou++; }');
  m.semTrava(); m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "r-s1-20261210" })');
  m.r("fecharFolha()");  // Cancelar
  assert.deepEqual([m.r("folhaAtual.id"), m.r("__voltou")], ["r-s1-20261210", 0]);
  m.r("fecharFolha()");  // fecha a ficha
  assert.deepEqual([m.r("folhaAtual"), m.r("__voltou")], [null, 1]);
  m.r('abrirEdicao("r-s1-20261210"); folhaAtual.aoFechar = () => { __voltou++; }');
  m.semTrava(); m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "r-s1-20261210" })');
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-excluir"]({ id: "r-s1-20261210", v: "esta" })');
  assert.deepEqual([m.r("folhaAtual"), m.r("__voltou")], [null, 2], "nao reabre a ficha do que foi para o lixo");
});

test("Só esta: so ela vai para o lixo e a serie continua; Desfazer devolve", () => {
  const m = comSerie();
  excluir(m, "2026-12-10", "esta");
  assert.deepEqual(listas(m), ["proximas", "lixo", "proximas", "proximas"]);
  assert.deepEqual(m.r('PV.cfg["serie.s1"]'), S1);
  assert.deepEqual([m.r("folhaAtual"), m.r("__brindes").pop()], [null, "Foi para o lixo."]);
  m.r("__desfazer()");
  assert.deepEqual(listas(m), ["proximas", "proximas", "proximas", "proximas"]);
});

test("Esta e as próximas: esta e as abertas depois dela vao para o lixo, a concluida fica, e a serie acaba no dia anterior", () => {
  const m = comSerie(CONCLUIDA);
  excluir(m, "2026-12-10", "proximas");
  assert.deepEqual(listas(m), ["proximas", "lixo", "proximas", "lixo"]);
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2026-12-09");
  assert.equal(m.r(`gerarOcorrencias(${new Date(2027, 5, 1, 12).getTime()})`), 0, "nada mais nasce");
  m.r("__desfazer()");
  assert.deepEqual([listas(m), m.r('PV.cfg["serie.s1"]')], [["proximas", "proximas", "proximas", "proximas"], S1]);
});

test("a ocorrencia adiada: Esta e as próximas usa o dia planejado (serie.data), nao a data do adiamento", () => {
  const m = comSerie({ "2026-12-10": { prazo: "2027-01-15", dia: "2027-01-15" } });  // a de dezembro foi adiada para depois da de janeiro
  excluir(m, "2026-12-10", "proximas");
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2026-12-09");
  // a de janeiro (10/01) vem depois do dia planejado (10/12), mesmo antes da data do adiamento (15/01): vai junto
  assert.deepEqual(listas(m), ["proximas", "lixo", "lixo", "lixo"]);
});

test("Todas: as abertas vao para o lixo, as concluidas ficam e a serie e apagada; Desfazer devolve tudo, a serie inclusive", () => {
  const m = comSerie(CONCLUIDA);
  m.r('PV.cfg["serie.s1"].geradaAte = "2026-11-10"; PV.cfg["gerada.s1"] = "2027-02-10"; S1velha = copia(PV.cfg["serie.s1"])');
  excluir(m, "2026-12-10", "todas");
  assert.deepEqual(listas(m), ["lixo", "lixo", "proximas", "lixo"]);
  assert.equal(m.r('acharItem("r-s1-20270110").feitoEm'), 1);
  assert.deepEqual([m.r('PV.cfg["serie.s1"]'), m.r('PV.cfg["gerada.s1"]')], [null, null], "a serie e o avanco dela");
  assert.equal(m.r('etiquetas(acharItem("r-s1-20270110"))').includes("↻"), false);
  m.r("__desfazer()");
  assert.deepEqual(listas(m), ["proximas", "proximas", "proximas", "proximas"]);
  assert.deepEqual([m.r('PV.cfg["serie.s1"]'), m.r('PV.cfg["gerada.s1"]')], [m.r("S1velha"), "2027-02-10"]);
  assert.equal(m.r(`gerarOcorrencias(${AGORA})`), 0, "o geradaAte voltou junto: nada nasce de novo");
});

test("uma ocorrencia concluida tambem pergunta: Só esta a manda para o lixo, Todas nunca tira as concluidas", () => {
  let m = comSerie(CONCLUIDA);
  excluir(m, "2027-01-10");
  assert.match(m.html(), /Excluir uma ação que se repete/);
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-excluir"]({ id: "r-s1-20270110", v: "esta" })');
  assert.deepEqual(listas(m), ["proximas", "proximas", "lixo", "proximas"]);
  assert.deepEqual(m.r('PV.cfg["serie.s1"]'), S1);
  m = comSerie(CONCLUIDA);
  excluir(m, "2027-01-10", "todas");
  assert.deepEqual(listas(m), ["lixo", "lixo", "proximas", "lixo"]);
  assert.equal(m.r('PV.cfg["serie.s1"]'), null);
  m = comSerie(CONCLUIDA);
  excluir(m, "2027-01-10", "proximas");
  assert.deepEqual(listas(m), ["proximas", "proximas", "lixo", "lixo"]);
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2027-01-09");
});

test("o segundo toque de um toque duplo nao escolhe na folha que acabou de abrir", () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")'); m.semTrava();
  m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "r-s1-20261210" })');
  m.r('ACOES_RECORRENCIA["serie-excluir"]({ id: "r-s1-20261210", v: "todas" })');  // sem semTrava: o mesmo dedo
  assert.deepEqual(listas(m), ["proximas", "proximas", "proximas", "proximas"]);
  assert.match(m.html(), /Excluir uma ação que se repete/);
});

test("o item da lixeira continua sendo apagado de vez, mesmo sendo de uma serie", () => {
  const m = comSerie({ "2026-12-10": { lista: "lixo" } });
  m.r('PV.arquivo = [acharItem("r-s1-20261210") || {}]');
  m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "r-s1-20261210" })');
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarItem").map(g => g[1])'), ["r-s1-20261210"]);
  assert.equal(m.r("__brindes").pop(), "Apagado de vez.");
});

test("acoes.js entrega o Lixo da ficha e as escolhas da folha para folhas.js", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8");
  assert.match(fonte, /\.\.\.ACOES_RECORRENCIA,/);
  assert.doesNotMatch(fonte, /"item-lixo"\(d\)/, "o Lixo da ficha mora em ACOES_RECORRENCIA, que os testes carregam");
});

test("a anotacao que veio de uma ocorrencia vai direto para o lixo, como qualquer item", () => {
  const m = comSerie();
  m.r('paraAnotacao(PV.itens.get("r-s1-20261210")); abrirEdicao("r-s1-20261210")'); m.semTrava();
  m.r('ACOES_RECORRENCIA["item-lixo"]({ id: "r-s1-20261210" })');
  assert.equal(m.r("folhaAtual"), null);
  assert.deepEqual([listas(m)[1], m.r('PV.cfg["serie.s1"]')], ["lixo", S1]);
});

test("a de 10/11 adiada para 20/12: Esta e as proximas na de 10/12 mantem a de novembro (o dia planejado de cada uma)", async () => {
  const adiada = { "2026-11-10": { prazo: "2026-12-20", dia: "2026-12-20" } };
  let m = comSerie(adiada);
  excluir(m, "2026-12-10", "proximas");
  assert.deepEqual(listas(m), ["proximas", "lixo", "lixo", "lixo"]);
  // e editar: Esta e as proximas na de 10/12 nao muda a de novembro
  m = comSerie(adiada);
  m.r('abrirEdicao("r-s1-20261210")');
  m.preencher({ "e-titulo": "Pagar a luz", "e-nota": "", "e-lista": "proximas", "e-prazo": "2026-12-10", "e-prazo-hora": "", "e-dia": "", "e-quando": "", "e-plano": "", "e-escala": "", "e-min": "", "e-quem": "" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261110").titulo, m.it("r-s1-20270210").titulo], ["Pagar boleto", "Pagar a luz"]);
});
