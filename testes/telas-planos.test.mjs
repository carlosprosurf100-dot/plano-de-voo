// Testes das telas e folhas dos planos (src/telas-planos.js e a Ficha, em src/folhas.js), sem navegador.
// Os campos da folha sao um mapa { "#e-titulo": { value, checked } }, como em telas-avisos.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const RUIM = '"><img src=x onerror=1>';
function carregar({ planos = [], itens = [] } = {}) {
  const campos = {}, els = {};
  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "ajuda.js", "voo.js", "telas.js", "telas-planos.js", "folhas.js", "telas-avisos.js"]) {
    if (arq === "voo.js") vm.runInContext("var performance = { now: () => 0 };", ctx);
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  }
  vm.runInContext(`var __gravou = [], __brindes = [], __desfazer = null, __desenhou = 0; var desenhar = () => { __desenhou++; }; var preencherFotos = () => {}; var Nativo = { P: null };
    var brinde = (t, f) => { __brindes.push(t); __desfazer = f || null; };
    var Banco = { item: it => { it.mudado = agora(); __gravou.push(["item", copia(it)]); if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id); },
      criarItem: it => { if (!PV.itens.has(it.id)) Banco.item(it); }, apagarItem: id => { __gravou.push(["apagarItem", id]); PV.itens.delete(id); },
      plano: p => { p.mudado = agora(); __gravou.push(["plano", copia(p)]); PV.planos.set(p.id, p); },
      apagarPlano: id => { __gravou.push(["apagarPlano", id]); PV.planos.delete(id); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  planos.forEach((p, k) => r(`PV.planos.set(${JSON.stringify(p.id)}, novoPlano(${JSON.stringify(Object.assign({ destino: p.id, criado: k + 1 }, p))}))`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "passo", plano: "p", escala: "e1", criado: k + 1 }, i))}))`));
  return { r, campos, html: () => (els.folha ? els.folha.innerHTML : ""), it: id => r(`PV.itens.get(${JSON.stringify(id)})`), pl: id => r(`PV.planos.get(${JSON.stringify(id)})`),
    preencher: valores => { for (const k of Object.keys(campos)) delete campos[k]; for (const [k, v] of Object.entries(valores)) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false }; } };
}
const esc = (id, mais = {}) => Object.assign({ id, nome: "Escala " + id, feita: false }, mais);
const PLANO = { id: "p", destino: "Plano P", escalas: [esc("e1"), esc("e2")] };
const semTrava = r => r("botoesMudaramEm = 0");

/* ---------- a ficha do passo ---------- */
test("ficha do passo: caixa, etiqueta e Virar tarefa, sem estrela; concluido nao mostra o botao", () => {
  const { r, it } = carregar({ planos: [PLANO], itens: [{ id: "s" }, { id: "t", lista: "proximas" }] });
  const h = r('ficha(PV.itens.get("s"))');
  assert.match(h, /data-acao="concluir"/);
  assert.match(h, />passo</);
  assert.match(h, /data-acao="virar-tarefa" data-id="s"/);
  assert.ok(!h.includes('data-acao="hoje"'));
  assert.ok(!r('ficha(PV.itens.get("t"))').includes("virar-tarefa"));
  r('alternarConclusao("s")');
  assert.deepEqual([it("s").lista, !!it("s").feitoEm], ["passo", true]);
  assert.ok(!r('ficha(PV.itens.get("s"))').includes("virar-tarefa"));
});

/* ---------- virar tarefa ---------- */
test("virar tarefa: cada escolha grava uma vez so, fecha a folha e volta para quem chamou", () => {
  for (const [acao, valores, esperado] of [
    [`ACOES_PLANOS.vt({ modo: "sem" })`, {}, [null, null, undefined]],
    [`ACOES_PLANOS.vt({ modo: "hoje" })`, {}, [null, null, undefined]],
    [`FORMS_PLANOS["vt-data"]()`, { "vt-dia": "2099-01-12", "vt-hora": "" }, ["2099-01-12", null, undefined]],
    [`FORMS_PLANOS["vt-data"]()`, { "vt-dia": "2099-01-12", "vt-hora": "09:00" }, [null, "2099-01-12T09:00", "lembrete"]],
  ]) {
    const { r, it, preencher } = carregar({ planos: [PLANO], itens: [{ id: "s" }] });
    r('var __voltou = 0; abrirVirarTarefa("s", { voltar: () => { __voltou++; } })');
    preencher(valores);
    semTrava(r);
    r(acao);
    const x = it("s");
    assert.deepEqual([x.dia, x.quando, x.alarme], esperado);
    assert.deepEqual([x.lista, !!x.hoje, r("__gravou.length"), r("__voltou"), r("folhaAtual")], ["proximas", acao.includes("hoje"), 1, 1, null]);
  }
});

test("virar tarefa: o tipo de aviso so aparece com hora e vale o que ele escolher, ate 'So nesta tarefa'", () => {
  const { r, it, html, preencher } = carregar({ planos: [PLANO], itens: [{ id: "s" }, { id: "z" }] });
  r('abrirVirarTarefa("s")');
  assert.match(html(), /id="vt-campo-alarme" class="campo-alarme" hidden/);
  preencher({ "vt-hora": "09:00" });
  r('mudouNoAviso({ id: "vt-hora", dataset: {} }, "change")');
  assert.equal(r('document.getElementById("vt-campo-alarme").hidden'), false);
  preencher({ "vt-hora": "", });
  r("acertarCampoTipo()");
  assert.equal(r('document.getElementById("vt-campo-alarme").hidden'), true);
  r('mudouNoAviso({ id: "vt-alarme", value: "urgente", dataset: { avCampo: "vt" } }, "change")');
  preencher({ "vt-dia": "2099-01-12", "vt-hora": "09:00" });
  semTrava(r);
  r('FORMS_PLANOS["vt-data"]()');
  assert.equal(it("s").alarme, "urgente");
  r('abrirVirarTarefa("z"); folhaAtual.VT.alarme = Object.assign(copia(TIPOS_PADRAO.urgente), { nome: "Só nesta tarefa" })');
  semTrava(r);
  r('FORMS_PLANOS["vt-data"]()');
  assert.equal(it("z").alarme.passos.length, 14);
});

test("virar tarefa: data errada avisa, nao grava e mantem a folha", () => {
  const { r, it, preencher } = carregar({ planos: [PLANO], itens: [{ id: "s" }] });
  r('abrirVirarTarefa("s")');
  preencher({ "vt-dia": "2020-01-01", "vt-hora": "" });
  semTrava(r);
  r('FORMS_PLANOS["vt-data"]()');
  assert.deepEqual([r("__brindes"), r("__gravou"), it("s").lista, r("!!folhaAtual")], [["Escolha um dia que ainda não passou."], [], "passo", true]);
});

test("Desfazer devolve o passo sem data, mantem o titulo editado e nao mexe em tarefa que ja mudou", () => {
  const { r, it } = carregar({ planos: [PLANO], itens: [{ id: "s" }, { id: "t" }, { id: "u" }] });
  r('fazerVirarTarefa("s", { modo: "data", dia: "2099-01-12", hora: "09:00", alarme: "urgente" }); PV.itens.get("s").titulo = "editado"; __desfazer()');
  assert.deepEqual([it("s").lista, it("s").quando, it("s").dia, it("s").titulo, it("s").escala, "alarme" in it("s")], ["passo", null, null, "editado", "e1", false]);
  r('fazerVirarTarefa("t", { modo: "sem" }); PV.itens.get("t").feitoEm = 5; __gravou = []; __desfazer()');
  assert.deepEqual([it("t").lista, it("t").feitoEm, r("__gravou"), r("__brindes[__brindes.length - 1]")], ["proximas", 5, [], "Esta tarefa já mudou. Nada foi desfeito."]);
  r('fazerVirarTarefa("u", { modo: "sem" }); PV.itens.get("u").lista = "aguardando"; __gravou = []; __desfazer()');
  assert.deepEqual([it("u").lista, r("__gravou")], ["aguardando", []]);
});

test("toque duplo: o segundo toque de quem abriu a folha nao escolhe nada, e o de quem escolheu nao repete", () => {
  const { r, it } = carregar({ planos: [PLANO], itens: [{ id: "s" }] });
  r('abrirVirarTarefa("s"); ACOES_PLANOS.vt({ modo: "sem" })');
  assert.deepEqual([it("s").lista, r("__gravou.length")], ["passo", 0]);
  semTrava(r);
  r('ACOES_PLANOS.vt({ modo: "hoje" }); ACOES_PLANOS.vt({ modo: "sem" })');
  assert.deepEqual([!!it("s").hoje, r("__gravou.length")], [true, 1]);
});

test("passo que ja virou tarefa, foi concluido ou sumiu em outro aparelho: avisa e nao grava", () => {
  for (const mudanca of ['PV.itens.get("s").lista = "proximas"; PV.itens.get("s").quando = "2099-01-01T10:00"', 'PV.itens.get("s").feitoEm = 5', 'PV.itens.delete("s")']) {
    const { r } = carregar({ planos: [PLANO], itens: [{ id: "s" }] });
    r(`abrirVirarTarefa("s"); ${mudanca}`);
    const antes = JSON.stringify(r('PV.itens.get("s") || null'));
    semTrava(r);
    r('ACOES_PLANOS.vt({ modo: "sem" })');
    assert.deepEqual([r("__brindes"), r("__gravou"), r("folhaAtual"), JSON.stringify(r('PV.itens.get("s") || null'))], [["Este passo já mudou em outro lugar."], [], null, antes]);
    r('abrirVirarTarefa("s")');
    assert.deepEqual([r("__brindes.length"), r("folhaAtual")], [2, null]);
  }
});

/* ---------- a Ficha ---------- */
const CAMPOS = { "e-titulo": "T", "e-nota": "", "e-ctx": "", "e-min": "", "e-quem": "", "e-quando": "", "e-dia": "" };
async function salvar(mundo, id, valores) {
  mundo.r(`abrirEdicao("${id}")`);
  mundo.preencher(Object.assign({}, CAMPOS, valores));
  await mundo.r(`salvarItem("${id}")`);
}

test("Ficha do passo: sem hoje, sapo, dia e lembrete; mudar a escala tira o 'depois'", async () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "s", depois: true }] });
  m.r('abrirEdicao("s")');
  for (const campo of ["e-hoje", "e-sapo", "e-dia", "e-quando", "e-campo-alarme"]) assert.ok(!m.html().includes(`id="${campo}"`), campo);
  assert.match(m.html(), /data-acao="ficha-virar-tarefa"/);
  assert.match(m.html(), /<option value="passo" selected>Passo do plano/);
  await salvar(m, "s", { "e-lista": "passo", "e-plano": "p", "e-escala": "e1" });
  assert.deepEqual([m.it("s").lista, m.it("s").depois, m.it("s").escala], ["passo", true, "e1"]);
  await salvar(m, "s", { "e-lista": "passo", "e-plano": "p", "e-escala": "e2" });
  assert.deepEqual([m.it("s").lista, m.it("s").depois, m.it("s").escala], ["passo", undefined, "e2"]);
});

test("Ficha do passo: sem plano, vira proxima acao e avisa; mudar a lista tambem tira o 'depois'", async () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "s" }, { id: "t", depois: true }] });
  await salvar(m, "s", { "e-lista": "passo", "e-plano": "", "e-escala": "" });
  assert.deepEqual([m.it("s").lista, m.it("s").plano, m.r("__brindes")], ["proximas", null, ["Sem plano, o passo virou próxima ação."]]);
  await salvar(m, "t", { "e-lista": "aguardando", "e-plano": "p", "e-escala": "e1" });
  assert.deepEqual([m.it("t").lista, m.it("t").depois], ["aguardando", undefined]);
});

test("Ficha da tarefa do plano: virar passo tira as datas e avisa; sem plano, a opcao nao existe", async () => {
  const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO)], itens: [{ id: "t", lista: "proximas", quando: "2099-01-01T10:00", dia: "2099-01-02", alarme: "urgente" },
    { id: "solta", lista: "proximas", plano: null, escala: null }, { id: "o", lista: "proximas", escala: null }] });
  await salvar(m, "t", { "e-lista": "passo", "e-plano": "p", "e-escala": "e1", "e-quando": "2099-01-01T10:00", "e-dia": "2099-01-02", "e-hoje": true, "e-sapo": true });
  const x = m.it("t");
  assert.deepEqual([x.lista, x.quando, x.dia, x.hoje, x.sapo, "alarme" in x], ["passo", null, null, null, false, false]);
  assert.deepEqual(m.r("__brindes"), ["Voltou a ser passo do plano, sem datas."]);
  for (const id of ["solta", "o"]) { m.r(`abrirEdicao("${id}")`); assert.ok(!m.html().includes('value="passo"'), id); }
});

test("Ficha de um item guardado: mostra Guardado no plano, salvar mantem, e outra lista o devolve com o plano", async () => {
  const antes = { lista: "entrada", plano: null, escala: null };
  const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO)], itens: [{ id: "o", lista: "origem", escala: null, antes }] });
  m.r('abrirEdicao("o")');
  assert.match(m.html(), /<option value="origem" selected>Guardado no plano/);
  assert.match(m.html(), /datas não tocam/);
  assert.ok(!m.html().includes('id="e-plano"'));
  assert.ok(!m.html().includes('data-acao="concluir"'));
  await salvar(m, "o", { "e-titulo": "Novo", "e-lista": "origem" });
  assert.deepEqual([m.it("o").titulo, m.it("o").lista, m.it("o").plano, m.it("o").antes], ["Novo", "origem", "p", antes]);
  await salvar(m, "o", { "e-lista": "proximas" });
  assert.deepEqual([m.it("o").lista, m.it("o").plano, "antes" in m.it("o")], ["proximas", "p", false]);
});

test("defeito 4: escolher plano e escala juntos grava os dois; escala de outro plano vira nenhuma", async () => {
  const m = carregar({ planos: [PLANO, { id: "q", escalas: [esc("q1")] }], itens: [{ id: "t", lista: "proximas", plano: null, escala: null }] });
  await salvar(m, "t", { "e-lista": "proximas", "e-plano": "q", "e-escala": "q1" });
  assert.deepEqual([m.it("t").plano, m.it("t").escala], ["q", "q1"]);
  await salvar(m, "t", { "e-lista": "proximas", "e-plano": "p", "e-escala": "q1" });
  assert.deepEqual([m.it("t").plano, m.it("t").escala], ["p", null]);
});

test("defeito 5: plano pousado, em rascunho ou ainda nao recebido aparece na Ficha, e salvar mantem a ligacao", async () => {
  const m = carregar({ planos: [{ id: "ok", estado: "pousou", escalas: [esc("k1")] }, { id: "rasc", estado: "rascunho", escalas: [esc("r1")] }],
    itens: [{ id: "a", lista: "proximas", plano: "ok", escala: "k1" }, { id: "b", plano: "rasc", escala: "r1" }, { id: "c", plano: "chegando", escala: "x1" }] });
  for (const [id, plano, escala] of [["a", "ok", "k1"], ["b", "rasc", "r1"], ["c", "chegando", "x1"]]) {
    m.r(`abrirEdicao("${id}")`);
    assert.match(m.html(), new RegExp(`<option value="${plano}" selected>`), id);
    await salvar(m, id, { "e-lista": m.it(id).lista, "e-plano": plano, "e-escala": id === "c" ? "" : escala });
    assert.deepEqual([m.it(id).plano, m.it(id).escala], [plano, escala], id);
  }
});

test("Ficha velha: so grava o que ele mudou nela; nao desfaz a lista, as datas, o plano nem a escala de outro aparelho", async () => {
  const m = carregar({ planos: [PLANO, { id: "q", escalas: [esc("q1")] }], itens: [{ id: "s" }, { id: "t", lista: "proximas", dia: "2099-01-02", hoje: "2020-01-01" }, { id: "g", lista: "origem", escala: null, antes: { lista: "umdia", plano: null, escala: null } }] });
  // aberta como passo; no celular virou lembrete e mudou de escala
  m.r('abrirEdicao("s"); Object.assign(PV.itens.get("s"), { lista: "proximas", quando: "2099-01-01T10:00", hoje: "2020-01-01", sapo: true, alarme: "urgente", escala: "e2" })');
  m.preencher(Object.assign({}, CAMPOS, { "e-titulo": "So o titulo", "e-lista": "passo", "e-plano": "p", "e-escala": "e1" }));
  await m.r('salvarItem("s")');
  let x = m.it("s");
  assert.deepEqual([x.titulo, x.lista, x.quando, x.hoje, x.sapo, x.alarme, x.plano, x.escala], ["So o titulo", "proximas", "2099-01-01T10:00", "2020-01-01", true, "urgente", "p", "e2"]);
  assert.deepEqual(m.r("__brindes"), []);
  // aberta como tarefa; no celular voltou a ser passo de outro plano
  m.r('abrirEdicao("t"); voltarAPasso(PV.itens.get("t")); Object.assign(PV.itens.get("t"), { plano: "q", escala: "q1", depois: true })');
  m.preencher(Object.assign({}, CAMPOS, { "e-lista": "proximas", "e-plano": "p", "e-escala": "e1", "e-dia": "2099-01-02", "e-hoje": true }));
  await m.r('salvarItem("t")');
  x = m.it("t");
  assert.deepEqual([x.lista, x.dia, x.hoje, x.plano, x.escala, x.depois], ["passo", null, null, "q", "q1", true]);
  // aberta como guardado; no celular foi devolvido para uma lista
  m.r('abrirEdicao("g"); PV.itens.get("g").lista = "umdia"; delete PV.itens.get("g").antes; PV.itens.get("g").plano = null');
  m.preencher(Object.assign({}, CAMPOS, { "e-lista": "origem" }));
  await m.r('salvarItem("g")');
  assert.deepEqual([m.it("g").lista, m.it("g").plano], ["umdia", null]);
});

test("item que virou plano e ficou na lista guarda o 'antes' ao ser editado", async () => {
  const antes = { lista: "aguardando", plano: null, escala: null };
  const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO)], itens: [{ id: "o", lista: "aguardando", escala: null, antes }] });
  await salvar(m, "o", { "e-lista": "proximas", "e-plano": "p", "e-escala": "" });
  assert.deepEqual([m.it("o").lista, m.it("o").antes], ["proximas", antes]);
});

test("Virar tarefa na Ficha salva antes o que ele escreveu", async () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "s" }] });
  m.r('abrirEdicao("s")');
  m.preencher(Object.assign({}, CAMPOS, { "e-titulo": "Escrito agora", "e-lista": "passo", "e-plano": "p", "e-escala": "e1" }));
  await m.r('ACOES_PLANOS["ficha-virar-tarefa"]({ id: "s" })');
  assert.deepEqual([m.it("s").titulo, m.r("folhaAtual.VT.id")], ["Escrito agora", "s"]);
});

test("nomes com HTML aparecem como texto na ficha, na Ficha, em Virar tarefa e nas opcoes", () => {
  const { r, html } = carregar({ planos: [{ id: "p", destino: RUIM, escalas: [esc("e1", { nome: RUIM })] }], itens: [{ id: "s", titulo: RUIM }] });
  for (const h of [r('ficha(PV.itens.get("s"))'), (r('abrirEdicao("s")'), html()), (r('abrirVirarTarefa("s")'), html())]) {
    assert.ok(!h.includes("<img src=x"), h.slice(0, 200));
    assert.ok(h.includes("&lt;img"));
  }
});
