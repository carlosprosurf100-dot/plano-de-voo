// Testes das telas e folhas dos planos (src/telas-planos.js e a Ficha, em src/folhas.js), sem navegador.
import assert from "node:assert/strict";
import test from "node:test";
import { PLANO, RUIM, carregar, esc } from "./apoio-telas.mjs";

const semTrava = r => r("botoesMudaramEm = 0");

/* ---------- a ficha do passo ---------- */
test("ficha do passo: caixa, etiqueta e Virar tarefa, sem estrela; concluido nao mostra o botao", () => {
  const { r, it } = carregar({ planos: [PLANO], itens: [{ id: "s" }, { id: "t", lista: "proximas" }] });
  const h = r('ficha(PV.itens.get("s"))');
  assert.match(h, /data-acao="concluir"/);
  assert.match(h, />passo</);
  assert.ok(!h.includes("Plano P"), "o passo so aparece dentro do plano: a etiqueta seria repetida");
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

/* ---------- virar plano na Ficha e apagar o plano ---------- */
test("Ficha: Virar plano de voo aparece em todo item aberto, salva antes, e some no que nao pode virar plano", async () => {
  const listas = ["entrada", "proximas", "aguardando", "umdia", "passo"];
  const m = carregar({ planos: [PLANO, { id: "nasceu", origem: "ja" }], itens: [...listas.map(lista => ({ id: lista, lista })), { id: "nota", lista: "referencia" },
    { id: "feita", lista: "proximas", feitoEm: 5 }, { id: "lixo", lista: "lixo" }, { id: "guardado", lista: "origem" }, { id: "ja", lista: "aguardando", plano: "nasceu", escala: null, antes: { lista: "aguardando", plano: null, escala: null } }] });
  for (const id of listas) { m.r(`abrirEdicao("${id}")`); assert.match(m.html(), /data-acao="ficha-virar-plano"/, id); }
  for (const id of ["nota", "feita", "lixo", "guardado", "ja"]) { m.r(`abrirEdicao("${id}")`); assert.ok(!m.html().includes("ficha-virar-plano"), id); }
  assert.match(m.html(), /data-acao="ficha-abrir-plano" data-id="ja" data-plano="nasceu"/);
  m.r('abrirEdicao("umdia")');
  m.preencher(Object.assign({}, CAMPOS, { "e-titulo": "Escrito agora", "e-nota": "nota nova", "e-lista": "umdia", "e-plano": "p", "e-escala": "e1" }));
  semTrava(m.r);
  await m.r('ACOES_PLANOS["ficha-virar-plano"]({ id: "umdia" })');
  assert.deepEqual([m.it("umdia").titulo, m.it("umdia").nota, m.r("folhaAtual.W.p.destino"), m.r("folhaAtual.W.p.origem")], ["Escrito agora", "nota nova", "Escrito agora", "umdia"]);
});

test("apagar plano que decolou: passos no lixo, tarefas intactas, item de origem de volta, planos que chegam intactos", () => {
  for (const ficou of [false, true]) {
    const antes = { lista: ficou ? "aguardando" : "umdia", plano: null, escala: null };
    const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO), { id: "v", chega: [{ plano: "p", escala: "e1" }] }],
      itens: [{ id: "s1" }, { id: "s2", feitoEm: 5, escala: null }, { id: "t", lista: "proximas" }, { id: "f", lista: "feito", feitoEm: 5 }, { id: "o", lista: ficou ? "aguardando" : "origem", escala: null, antes }] });
    const iguais = () => JSON.stringify([m.it("t"), m.it("f"), m.pl("v")]), eram = iguais();
    semTrava(m.r);
    m.r('T.planoAberto = "p"; pedirParaApagarPlano("p")');
    assert.match(m.html(), /2 passos vão para o Lixo/);
    assert.match(m.html(), /1 plano que chega aqui continua/);
    assert.ok(m.pl("p"));
    m.r("confirmarSim()");
    assert.equal(iguais(), eram);
    assert.deepEqual([m.pl("p"), m.it("s1"), m.it("s2"), m.r("T.planoAberto")], [undefined, undefined, undefined, null]);
    assert.deepEqual(m.r('__gravou.filter(g => g[0] === "item" && g[1].lista === "lixo").map(g => g[1].id)').sort(), ["s1", "s2"]);
    assert.deepEqual([m.it("o").lista, m.it("o").plano, "antes" in m.it("o")], [antes.lista, null, false]);
  }
});

/* ---------- a tela do plano ---------- */
const toque = (m, nome, dados = {}) => { semTrava(m.r); return m.r(`ACOES_PLANOS["${nome}"](${JSON.stringify(dados)})`); };
const tela = (m, id) => m.r(`telaPlano(PV.planos.get("${id}"))`);
const emOrdemNaTela = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };

test("a tela mostra tudo na ordem; defeito 7: item sem escala ou de escala apagada aparece", () => {
  const m = carregar({
    planos: [{ id: "pai", destino: "Plano Pai", escalas: [esc("x1", { nome: "Escala do pai" })] }, Object.assign({ chega: [{ plano: "pai", escala: "x1" }], origem: "o" }, PLANO, { tempestades: [], diario: [] }),
      { id: "v1", destino: "Voo na escala", chega: [{ plano: "p", escala: "e2" }] }, { id: "v2", destino: "Voo no destino", estado: "rascunho", chega: [{ plano: "p", escala: null }] }],
    itens: [{ id: "s1", titulo: "Passo da um" }, { id: "solto", titulo: "Sem nenhuma", escala: null }, { id: "apagada", titulo: "De escala apagada", escala: "sumiu" },
      { id: "o", titulo: "Item original", lista: "origem", escala: null, antes: {} }],
  });
  const h = tela(m, "p");
  emOrdemNaTela(h, ["Chega em “Escala do pai”", "De onde veio", "Item original", 'id="mapa"', "Escala e1", "Passo da um", "Escala e2", "Voo na escala", "Antes do destino", "Voo no destino", "Sem escala", "Sem nenhuma", "De escala apagada", "Tempestades", "Diário de bordo"]);
  assert.equal(h.split("Item original").length, 2, "o item de origem aparece uma vez so");
  assert.match(h, /data-form="passo-escala" data-escala="e1"/);
  assert.match(h, /data-acao="outro-plano" data-escala="e2"/);
  assert.match(h, /data-acao="outro-plano" data-escala=""/);
  assert.match(h, /data-acao="voo-desligar" data-id="v1" data-de="p" data-escala="e2"/);
  const limpo = carregar({ planos: [PLANO] });
  for (const t of ["De onde veio", "Sem escala", "Chega em"]) assert.ok(!tela(limpo, "p").includes(t), t);
});

test("De onde veio: notas, links, fotos, datas e de quem espera; abre a Ficha; item apagado avisa", () => {
  const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO)],
    itens: [{ id: "o", titulo: "Original", lista: "aguardando", escala: null, nota: "linha um\nver https://exemplo.com/a", fotos: ["foto9"], quem: "Ana", quando: "2099-01-01T10:00", dia: "2099-01-05" }] });
  const h = m.r('blocoDeOndeVeio(PV.planos.get("p"))');
  for (const t of ['data-acao="editar" data-id="o"', "linha um", 'href="https://exemplo.com/a"', "foto9", "de Ana", "01/01/99 10:00", "dia 05/01/99", "Aguardando"]) assert.ok(h.includes(t), t);
  assert.ok(!h.includes('id="f-fotos"'), "esse id e das folhas");
  m.r('PV.itens.delete("o")');
  assert.match(m.r('blocoDeOndeVeio(PV.planos.get("p"))'), /foi apagado ou está no Lixo/);
});

test("estimativa: vazia, futura e passada, sem cor de alerta; placa e cartao falam em estimativa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { data: "2020-03-01", escalas: [esc("e1"), esc("e2", { data: "2099-01-15" }), esc("e3", { data: "2020-01-15" })] })] });
  const h = tela(m, "p");
  assert.match(h, /data-acao="escala-editar" data-id="e1"[^>]*>pôr estimativa/);
  assert.match(h, /estimativa 15\/01\/99</);
  assert.match(h, /<button class="est"[^>]*>estimativa 15\/01\/20, já passou</);
  assert.match(h, /ESTIMATIVA PASSOU/);
  assert.ok(!/TURBUL|PRAZO/.test(h));
});

test("editar a escala: muda so o que ele mudou, e pode tirar a estimativa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { data: "2099-01-15" }), esc("e2")] })] });
  m.r('abrirEscala("p", "e1"); PV.planos.get("p").escalas[0].nome = "Mudou no celular"');
  m.preencher({ "es-nome": "Escala e1", "es-data": "" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual(m.pl("p").escalas[0], { id: "e1", nome: "Mudou no celular", feita: false });
  m.r('abrirEscala("p", "e1")');
  m.preencher({ "es-nome": " Novo nome ", "es-data": "2099-02-01" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual(m.pl("p").escalas[0], { id: "e1", nome: "Novo nome", feita: false, data: "2099-02-01" });
  m.r('abrirEscala("p", "e2"); PV.planos.get("p").escalas.pop()');
  m.preencher({ "es-nome": "X", "es-data": "" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual([m.pl("p").escalas.length, m.r("__brindes").pop()], [1, "Esta escala não existe mais."]);
});

test("Esperando so no trecho da vez; novo passo cria passo, e nao tarefa", () => {
  const voos = [{ id: "v1", destino: "Voo um", chega: [{ plano: "p", escala: "e1" }] }, { id: "v2", destino: "Voo dois", chega: [{ plano: "p", escala: "e2" }] }];
  const m = carregar({ planos: [PLANO, ...voos] });
  assert.match(tela(m, "p"), /Esperando “Voo um”/);
  assert.ok(!tela(m, "p").includes("Esperando “Voo dois”"));
  m.r('PV.planos.get("p").escalas.forEach(e => { e.feita = true; }); PV.planos.get("v2").chega = [{ plano: "p", escala: null }]');
  assert.match(tela(m, "p"), /Esperando “Voo dois”/);
  m.r('T.planoAberto = "p"; FORMS_PLANOS["passo-escala"]({ t: { value: " Ligar " }, dataset: { escala: "e2" } })');
  assert.deepEqual(m.r('acoesDoPlano("p", "e2")').map(i => [i.titulo, i.lista]), [["Ligar", "passo"]]);
});

test("defeito 6: tarefa do plano concluida ontem continua na escala, e o aviao nao volta", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "t", lista: "proximas", feitoEm: Date.now() - 2 * 864e5 }, { id: "s" }] });
  const antes = m.r('progressoDoPlano(PV.planos.get("p"))');
  m.r("guardarConcluidas()");
  assert.deepEqual([m.it("t").lista, m.r('progressoDoPlano(PV.planos.get("p"))')], ["feito", antes]);
  assert.ok(tela(m, "p").includes('data-id="t"'));
});

/* ---------- concluir escala e pousar ---------- */
test("concluir escala: direto quando nada falta; senao, confirma com nomes e numeros e muda so o plano", () => {
  const m = carregar({ planos: [PLANO, { id: "v", destino: "Fornecedor", chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "s" }, { id: "t", lista: "proximas" }] });
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.match(m.html(), /“Fornecedor” ainda não pousou\. 2 passos ou tarefas continuam abertos\./);
  m.r("fecharFolha()");
  assert.deepEqual([m.pl("p").escalas[0].feita, m.r("__gravou")], [false, []]);
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  m.r("confirmarSim()");
  assert.deepEqual([m.pl("p").escalas[0].feita, m.r("__gravou").map(g => g[0] + g[1].id)], [true, ["planop"]]);
  toque(m, "escala-feita", { plano: "p", id: "e2" });
  assert.equal(m.pl("p").escalas[1].feita, true);
});

test("reabrir a escala nao pergunta e tira o 'depois' dos passos dela", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true }), esc("e2")] })], itens: [{ id: "a", depois: true }, { id: "b", escala: "e2", depois: true }] });
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.deepEqual([m.r("folhaAtual"), m.pl("p").escalas[0].feita, m.it("a").depois, m.it("b").depois], [null, false, undefined, true]);
});

test("pousar: confirma tudo o que falta no plano inteiro; vale sem escalas, e o vazio avisa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true })] }), { id: "v", destino: "Fornecedor", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }] }, { id: "vazio" },
    { id: "com-escala", escalas: [esc("k")] }], itens: [{ id: "s" }, { id: "t", lista: "proximas", escala: null }] });
  assert.ok(tela(m, "p").includes('data-acao="pousar"') && tela(m, "vazio").includes('data-acao="pousar"') && !tela(m, "com-escala").includes('data-acao="pousar"'));
  toque(m, "pousar", { id: "p" });
  assert.match(m.html(), /“Fornecedor” ainda não pousou\. 2 passos ou tarefas continuam abertos\./);
  m.r("confirmarSim()");
  assert.deepEqual([m.pl("p").estado, m.it("s").lista, m.it("t").lista, m.r("__brindes").pop()], ["pousou", "passo", "proximas", "Pouso confirmado. Parabéns pelo voo."]);
  toque(m, "pousar", { id: "vazio" });
  assert.match(m.html(), /Este plano está vazio\./);
  m.r("confirmarSim()");
  assert.equal(m.pl("vazio").estado, "pousou");
  toque(m, "pousar", { id: "com-escala" });
  assert.deepEqual([m.pl("com-escala").estado, m.r("folhaAtual")], ["em_voo", null]);
});

test("pousar nao conclui a escala do plano principal: diz qual ficou livre ou o que ela ainda espera", () => {
  const m = carregar({ planos: [PLANO, { id: "a", destino: "A", escalas: [esc("a1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }, { id: "b", destino: "B", escalas: [esc("b1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }] });
  toque(m, "pousar", { id: "a" });
  assert.deepEqual([m.r("__brindes").pop(), m.pl("p").escalas[0].feita], ["Pousou. “Escala e1” ainda espera “B”.", false]);
  toque(m, "pousar", { id: "b" });
  assert.deepEqual([m.r("__brindes").pop(), m.pl("p").escalas[0].feita], ["Pousou. “Escala e1” não espera mais nenhum plano.", false]);
});

test("apagar a escala: os itens vao para Sem escala, e os planos passam a chegar no destino, sem regravar nenhum", () => {
  const m = carregar({ planos: [PLANO, { id: "v", chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "s" }] });
  toque(m, "escala-apagar", { plano: "p", id: "e1" });
  assert.match(m.html(), /Sem escala/);
  m.r("confirmarSim()");
  assert.deepEqual([m.r("__gravou").map(g => g[0] + g[1].id), m.r('acoesDoPlano("p", null)').map(i => i.id), m.r('planosQueChegam("p", null)').map(q => q.id)], [["planop"], ["s"], ["v"]]);
});

/* ---------- chegou a vez ---------- */
test("a folha da vez abre ao concluir a escala anterior, e nunca por mudanca ao vivo", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Passo dois", escala: "e2" }] });
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.match(m.html(), /Chegou a vez de “Escala e2”[\s\S]*Passo dois[\s\S]*Agora não[\s\S]*Virar todas, sem data/);
  m.r("__gravou = []; fecharFolha()");  // o x nao grava nada
  assert.deepEqual([m.r("__gravou"), m.r('!!vezPendente(PV.planos.get("p"))')], [[], true]);
});

test("ao pousar, abre a vez do plano principal; ao decolar, a do plano que esta na tela", () => {
  const m = carregar({ planos: [PLANO, { id: "v", escalas: [esc("v1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "a" }] });
  toque(m, "pousar", { id: "v" });
  assert.match(m.html(), /Chegou a vez de “Escala e1”/);
  const n = carregar({ planos: [{ id: "pai", estado: "rascunho", escalas: [esc("e1")], rasc: { passo: 4 } }, { id: "filho", destino: "Filho", estado: "rascunho", escalas: [esc("f1")], chega: [{ plano: "pai", escala: null }] }],
    itens: [{ id: "a", plano: "filho", escala: "f1" }, { id: "b", plano: "pai", escala: "e1" }] });
  n.r('abrirAssistente({ planoId: "pai" })');
  n.preencher({ "w-primeira": "", "w-hoje": true });
  semTrava(n.r);
  n.r("decolar()");
  assert.match(n.html(), /Plano: pai/);
  assert.match(n.r("blocoDaVez()"), /Filho/);
});

test("virar tarefa dentro da vez volta para ela com um passo a menos; todas, so as que ainda sao passo, com Desfazer", () => {
  const m = carregar({ planos: [PLANO], itens: ["a", "b", "c", "d"].map(id => ({ id })) });
  m.r('abrirVez("p")');
  assert.equal(m.html().split('data-acao="virar-tarefa"').length - 1, 4);
  toque(m, "virar-tarefa", { id: "a" });
  toque(m, "vt", { modo: "sem" });
  assert.equal(m.html().split('data-acao="virar-tarefa"').length - 1, 3);
  m.r('ACOES_PLANOS["vez-todas"]({})');  // segundo toque de um toque duplo
  assert.equal(m.it("b").lista, "passo");
  m.r('Object.assign(PV.itens.get("b"), { lista: "aguardando", quem: "Ana" }); __gravou = []');
  toque(m, "vez-todas");
  assert.deepEqual([m.r("__gravou").map(g => g[1].id), m.it("b").lista, m.it("c").lista, m.r("folhaAtual")], [["c", "d"], "aguardando", "proximas", null]);
  m.r('PV.itens.get("d").feitoEm = 5; __desfazer()');
  assert.deepEqual([m.it("c").lista, m.it("d").lista, m.it("a").lista], ["passo", "proximas", "proximas"]);
});

test("Agora nao adia so os passos abertos daquele trecho; um passo novo volta a chamar, e Escolher mostra todos", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Passo A" }, { id: "feito", feitoEm: 5 }, { id: "outra", escala: "e2" }] });
  assert.match(m.r("blocoDaVez()"), /Escala e1[\s\S]*1 passo pode virar tarefa[\s\S]*data-acao="vez-abrir" data-id="p"[\s\S]*data-acao="vez-depois" data-id="p"/);
  toque(m, "vez-depois", { id: "p" });
  assert.deepEqual([m.it("a").depois, m.it("feito").depois, m.it("outra").depois, m.r("blocoDaVez()")], [true, undefined, undefined, ""]);
  m.r('Banco.item(novoItem({ id: "n", titulo: "Novo", lista: "passo", plano: "p", escala: "e1" }))');
  assert.match(m.r("blocoDaVez()"), /1 passo pode virar tarefa/);
  toque(m, "vez-abrir", { id: "p" });
  assert.ok(m.html().includes("Passo A") && m.html().includes("Novo"));
  toque(m, "vez-depois", { id: "p" });
  assert.deepEqual([m.r("folhaAtual"), m.it("n").depois], [null, true]);
});

test("a folha da vez acompanha outro aparelho: escala concluida ou plano pousado la mostra o que vale agora", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Da um" }, { id: "b", titulo: "Da dois", escala: "e2" }] });
  m.r('abrirVez("p"); PV.planos.get("p").escalas[0].feita = true; atualizarFolhaViva()');
  assert.ok(m.html().includes("Da dois") && !m.html().includes("Da um"));
  m.r('PV.planos.get("p").estado = "pousou"; atualizarFolhaViva()');
  assert.match(m.html(), /Nenhum passo para decidir/);
  m.r("__gravou = []");
  toque(m, "vez-todas");
  assert.deepEqual(m.r("__gravou"), []);
});

test("Hoje: Falta montar para cada rascunho esperado, uma vez; so voos em voo nao mostra nada", () => {
  const m = carregar({ planos: [PLANO, { id: "q", escalas: [esc("q1")] }, { id: "r1", destino: "Rascunho um", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }, { plano: "q", escala: "q1" }] },
    { id: "r2", destino: "Rascunho dois", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }] }, { id: "longe", destino: "De outra escala", estado: "rascunho", chega: [{ plano: "p", escala: "e2" }] }], itens: [{ id: "s" }] });
  const h = m.r("blocoDaVez()");
  assert.equal(h.split("Falta montar").length - 1, 2);
  assert.ok(h.includes("Rascunho um") && h.includes("Rascunho dois") && !h.includes("De outra escala") && !h.includes("virar tarefa"));
  assert.match(h, /data-acao="voo-abrir" data-id="r1"/);
  m.r('PV.planos.get("r1").estado = "em_voo"; PV.planos.get("r2").estado = "em_voo"');
  assert.equal(m.r("blocoDaVez()"), "");
});

/* ---------- revisao, arquivo e circulo ---------- */
test("revisao: conta planos sem andamento e passos parados; a lista deixa virar tarefa e abrir a Ficha, e volta para ela", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true }), esc("e2")] })], itens: [{ id: "a", titulo: "Ficou para tras" }, { id: "b", titulo: "Adiado", escala: "e2", depois: true }] });
  m.r("abrirRevisao()");
  assert.match(m.html(), /1 plano está sem andamento/);
  assert.match(m.html(), /2 passos parados/);
  toque(m, "passos-parados");
  assert.ok(m.html().includes("Plano P") && m.html().includes("Ficou para tras") && m.html().includes("Adiado"));
  toque(m, "virar-tarefa", { id: "a" });
  toque(m, "vt", { modo: "sem" });
  assert.ok(!m.html().includes("Ficou para tras") && m.html().includes("Adiado"));
  m.r('abrirEdicaoDaqui("b"); fecharFolha()');
  assert.match(m.html(), /Passos parados/);
});

test("itens sem plano: so depois de ler o banco, e abrir a tela nao grava nada", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "s", titulo: "Passo perdido", plano: "sumiu" }, { id: "o", titulo: "Guardado perdido", plano: "sumiu", lista: "origem" }, { id: "ok" }] });
  m.r("PV.leuEm = 0; var blocoPrograma = () => ''");
  assert.ok(!m.r("telaArquivo()").includes("Passo perdido"));
  m.r("PV.leuEm = 5");
  const h = m.r("telaArquivo()");
  assert.ok(h.includes("Passos sem plano") && h.includes("Passo perdido") && h.includes("Guardado perdido"));
  assert.deepEqual(m.r("__gravou"), []);
});

test("circulo gravado: a tela abre, avisa e deixa desligar", () => {
  const m = carregar({ planos: [{ id: "a", destino: "A", chega: [{ plano: "b", escala: null }] }, { id: "b", destino: "B", chega: [{ plano: "a", escala: null }] }] });
  const h = tela(m, "a");
  assert.match(h, /Ligação em círculo/);
  assert.match(h, /data-acao="voo-desligar" data-id="a" data-de="b" data-escala=""[^>]*>Desligar de “B”/);
  toque(m, "voo-desligar", { id: "a", de: "b", escala: "" });
  assert.ok(!tela(m, "a").includes("Ligação em círculo") && !tela(m, "b").includes("Ligação em círculo"));
});

test("nomes com HTML aparecem como texto na tela, nas folhas, em Hoje e nas confirmacoes", () => {
  const m = carregar({ planos: [{ id: "pai", destino: RUIM, escalas: [esc("x", { nome: RUIM })] }, { id: "p", destino: RUIM, porque: RUIM, rumo: RUIM, origem: "o", escalas: [esc("e1", { nome: RUIM }), esc("e2", { nome: RUIM })], chega: [{ plano: "pai", escala: "x" }] },
    { id: "v", destino: RUIM, estado: "rascunho", chega: [{ plano: "p", escala: "e2" }, { plano: "pai", escala: "x" }] }],
  itens: [{ id: "s", titulo: RUIM }, { id: "solto", titulo: RUIM, escala: null }, { id: "o", titulo: RUIM, nota: RUIM, quem: RUIM, lista: "origem", antes: {} }] });
  const ver = (nome, h) => { assert.ok(!h.includes("<img src=x"), nome); assert.ok(h.includes("&lt;img"), nome); };
  ver("tela", tela(m, "p"));
  ver("hoje", m.r("blocoDaVez()"));
  for (const [nome, codigo] of [["vez", 'abrirVez("p")'], ["escala", 'abrirEscala("p", "e1")'], ["outro", 'abrirOutroPlano("p", "e1")'], ["parados", 'PV.itens.get("s").depois = true; abrirPassosParados()'],
    ["apagar", 'pedirParaApagarPlano("p")'], ["concluir", 'concluirEscala("p", "e2")'], ["editar", 'abrirEdicaoDoPlano(PV.planos.get("p"))'],
    ["pousar", 'PV.planos.get("p").escalas.forEach(e => { e.feita = true; }); pousarPlano("p")']]) { m.r(codigo); ver(nome, m.html()); }
});

/* ---------- listas de planos ---------- */
test("Em voo: destinos finais no topo, depois os rascunhos (uma vez so), depois os outros; quem chega vem recuado; todo plano em voo aparece, ate em circulo", () => {
  const m = carregar({ planos: [
    { id: "pai", destino: "Plano Pai", escalas: [esc("e1")] }, { id: "filho", destino: "Plano Filho", chega: [{ plano: "pai", escala: "e1" }] }, { id: "neto", destino: "Plano Neto", chega: [{ plano: "filho", escala: null }] },
    { id: "r", destino: "Meu rascunho", estado: "rascunho", chega: [{ plano: "pai", escala: "e1" }, { plano: "filho", escala: null }] }, { id: "ok", destino: "Ja pousou", estado: "pousou", chega: [{ plano: "pai", escala: "e1" }] },
    { id: "x", destino: "Circulo X", chega: [{ plano: "y", escala: null }] }, { id: "y", destino: "Circulo Y", chega: [{ plano: "x", escala: null }] },
    { id: "f", destino: "Meta final", final: true, rota: "saude" }] });
  m.r('T.planosSub = "voos"; T.planoAberto = null');
  const h = m.r("telaPlanos()");
  emOrdemNaTela(h, ["Destinos finais", "Meta final", "Rascunhos", "Meu rascunho", "Plano Pai"]);
  assert.equal(h.split("Meu rascunho").length, 2);
  assert.match(h, /data-acao="voo-abrir" data-id="r"[^>]*>Continuar/);
  assert.match(h, /data-acao="rascunho-apagar" data-id="r"/);
  emOrdemNaTela(h, ["Plano Pai", "Plano Filho", "Plano Neto"]);
  assert.match(h, /class="recuo" style="--nivel:1">[\s\S]*Plano Filho[\s\S]*class="recuo" style="--nivel:2">[\s\S]*Plano Neto/);
  assert.ok(h.includes("Circulo X") && h.includes("Circulo Y") && !h.includes("Ja pousou"));
  m.r('T.planosSub = "pousados"');
  const p = m.r("telaPlanos()");
  assert.ok(p.includes("Ja pousou") && !p.includes("Meu rascunho") && !p.includes("Plano Pai"));
  const vazioM = carregar();
  assert.match(vazioM.r('T.planosSub = "voos"; telaPlanos()'), /Nenhum voo no ar/);
});

test("apagar rascunho pela lista pede confirmacao; um rascunho aberto na tela mostra a lista", () => {
  const m = carregar({ planos: [{ id: "r", destino: "Meu rascunho", estado: "rascunho" }], itens: [{ id: "s", plano: "r", escala: null }] });
  m.r('T.planoAberto = "r"; T.planosSub = "voos"');
  assert.match(m.r("telaPlanos()"), /Rascunhos/);
  toque(m, "rascunho-apagar", { id: "r" });
  assert.ok(m.pl("r"));
  m.r("confirmarSim()");
  assert.deepEqual([m.pl("r"), m.it("s")], [undefined, undefined]);
});

test("listas e hangar: nomes com HTML aparecem como texto", () => {
  const m = carregar({ planos: [{ id: "a", destino: RUIM, rumo: RUIM, escalas: [esc("e1", { nome: RUIM })] }, { id: "b", destino: RUIM, chega: [{ plano: "a", escala: "e1" }] }, { id: "r", destino: RUIM, estado: "rascunho", chega: [{ plano: "a", escala: "e1" }] }] });
  for (const codigo of ['T.planosSub = "voos"; telaPlanos()', 'T.planosSub = "hangar"; telaPlanos()']) {
    const h = m.r(codigo);
    assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"), codigo);
  }
});

test("os exemplos da previa mostram uma convergencia, um rascunho, passos e um dia sem hora, sem ligacoes quebradas", () => {
  const m = carregar();
  m.r("var ex = EXEMPLOS(); PV.planos = new Map(ex.planos.map(p => [p.id, p])); PV.itens = new Map(ex.itens.map(i => [i.id, i]))");
  assert.deepEqual(m.r("[ex.planos.some(p => p.estado === 'rascunho'), ex.planos.some(p => p.estado === 'em_voo' && ondeChega(p).some(o => o.escala)), ex.itens.some(i => i.lista === 'passo'), ex.itens.some(i => i.dia)]"), [true, true, true, true]);
  assert.deepEqual(m.r("[itensSemPlano().length, ex.planos.some(emCirculo), ex.itens.concat(ex.planos).every(x => x.exemplo)]"), [0, false, true]);
});

/* ---------- mudar a ordem no plano ---------- */
test("mudar ordem: o botão liga setas no lugar da estrela; a primeira não sobe e a última não desce", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", lista: "proximas" }, { id: "b" }, { id: "c" }, { id: "solta1", escala: null }] });
  let h = tela(m, "p");
  assert.match(h, /data-acao="mudar-ordem"/);
  assert.ok(!h.includes('data-acao="ordem-mover"'));
  m.r('T.ordenar = "p"');
  h = tela(m, "p");
  assert.match(h, /data-acao="ordem-mover" data-id="a" data-dir="-1"[^>]*disabled/);
  assert.ok(!/data-acao="ordem-mover" data-id="a" data-dir="1"[^>]*disabled/.test(h));
  assert.match(h, /data-acao="ordem-mover" data-id="c" data-dir="1"[^>]*disabled/);
  assert.match(h, /data-acao="ordem-mover" data-id="solta1" data-dir="-1"[^>]*disabled/);
  assert.ok(!h.includes('data-acao="hoje" data-id="a"'), "no modo de ordem, a estrela sai para caber as setas");
  assert.ok(!h.includes('data-acao="virar-tarefa"'));
  assert.equal(m.r('AJUDA.mudarordem[1].length > 20'), true);
});

test("mudar ordem: o botão só aparece quando alguma lista tem duas ou mais coisas", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b", escala: "e2" }] });
  assert.ok(!tela(m, "p").includes('data-acao="mudar-ordem"'));
});

test("mover: grava só o item que mudou, entre os vizinhos novos; na ponta, não grava nada", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  toque(m, "ordem-mover", { id: "c", dir: "-1" });
  assert.equal(m.r("__gravou.length"), 1);
  assert.deepEqual([m.r("__gravou[0][1].id"), m.r("__gravou[0][1].ordem")], ["c", 1.5]);
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["a", "c", "b"]);
  toque(m, "ordem-mover", { id: "a", dir: "-1" });
  assert.equal(m.r("__gravou.length"), 1);
  m.r("botoesMudaramEm = Date.now()");
  m.r('ACOES_PLANOS["ordem-mover"]({ id: "c", dir: "-1" })');  // segundo toque de um toque duplo
  assert.equal(m.r("__gravou.length"), 1);
});

test("mudar ordem: cada linha se arrasta e cada lista é uma zona de soltar só dela; fora do modo, nada se arrasta", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "solta1", escala: null }, { id: "solta2", escala: null }] });
  assert.ok(!tela(m, "p").includes("data-arrasta"));
  m.r('T.ordenar = "p"');
  const h = tela(m, "p");
  assert.match(h, /<div class="fichas" data-solta="ordem:p:e1"><div class="ordenar" data-arrasta="a">/);
  assert.match(h, /<div class="fichas" data-solta="ordem:p:"><div class="ordenar" data-arrasta="solta1">/);
  assert.match(h, /data-acao="ordem-mover" data-id="b" data-dir="-1"/, "as setas continuam");
});

test("soltar na ordem: grava só o item movido, entre os vizinhos novos; outra lista ou o mesmo lugar não grava", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "solta1", escala: null }] });
  m.r('var __antes = PV.itens.get("c"); soltarNaOrdem("ordem:p:e1", "c", "a")');
  assert.equal(m.r("__gravou.length"), 1);
  assert.deepEqual([m.r("__gravou[0][1].id"), m.r("__gravou[0][1].ordem")], ["c", 0]);
  assert.equal(m.r('PV.itens.get("c") === __antes'), false, "grava numa cópia");
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["c", "a", "b"]);
  m.r('soltarNaOrdem("ordem:p:e1", "a", null)');
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["c", "b", "a"]);
  m.r('soltarNaOrdem("ordem:p:e1", "c", "b")');  // c ja esta logo antes de b
  m.r('soltarNaOrdem("ordem:p:", "a", "solta1")');  // outra lista: a escala nao muda por aqui
  m.r('soltarNaOrdem("ordem:p:e1", "zz", null)');
  assert.equal(m.r("__gravou.length"), 2);
  assert.equal(m.it("a").escala, "e1");
});

test("mudar ordem: liga e desliga, e fechar o plano desliga", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }] });
  m.r('T.planoAberto = "p"');
  toque(m, "mudar-ordem");
  assert.equal(m.r("T.ordenar"), "p");
  toque(m, "mudar-ordem");
  assert.equal(m.r("T.ordenar"), null);
  toque(m, "mudar-ordem");
  m.r("abrirPlano('p')");
  assert.equal(m.r("T.ordenar"), null);
});

test("destino final nunca chega em outro plano", () => {
  const { r } = carregar({ planos: [PLANO, { id: "f", destino: "Meta", final: true }, { id: "n", destino: "Normal" }] });
  assert.ok(!r('planosParaLigar("p", null)').some(q => q.id === "f"));
  assert.ok(r('planosParaLigar("p", null)').some(q => q.id === "n"));
  assert.equal(r('ligarPlano("f", "p", null)'), false);
  assert.equal(r("__brindes").pop(), "Um destino final não chega em outro plano.");
  assert.deepEqual(r("__gravou"), []);
});

test("voo criado dentro de um plano herda a rota, e o rumo so se o pai tem", () => {
  const { r } = carregar({ planos: [{ id: "a", destino: "A", rota: "saude", rumo: "Crescer" }, { id: "b", destino: "B", rota: "familia" }] });
  assert.deepEqual([r('criarVoo("a", null, "X").rota'), r('criarVoo("a", null, "X").rumo')], ["saude", "Crescer"]);
  assert.deepEqual([r('criarVoo("b", null, "Y").rota'), r('criarVoo("b", null, "Y").rumo')], ["familia", ""]);
});

/* ---------- destino final e placa (Task 12) ---------- */
test("em voo: destinos finais no topo agrupados por rota", () => {
  const { r } = carregar({ planos: [
    { id: "n", destino: "Plano comum", criado: 1 },
    { id: "f1", destino: "Meta saude", final: true, rota: "saude", criado: 2 },
    { id: "f2", destino: "Meta trabalho", final: true, rota: "trabalho", criado: 3 },
    { id: "f3", destino: "Meta solta", final: true, criado: 4 },
    { id: "f4", destino: "Meta rota apagada", final: true, rota: "rota-sumiu", criado: 5 },
    { id: "v", destino: "Voo da saude", chega: [{ plano: "f1", escala: null }], criado: 6 },
  ] });
  r('T.planosSub = "voos"');
  const h = r("listaEmVoo()");
  const pos = t => h.indexOf(t);
  assert.ok([pos("Meta trabalho"), pos("Meta saude"), pos("Meta solta"), pos("Plano comum")].every(x => x >= 0));
  assert.ok(pos("Meta trabalho") < pos("Meta saude") && pos("Meta saude") < pos("Meta solta") && pos("Meta solta") < pos("Plano comum"), "rotas na ordem, sem rota, depois os planos comuns");
  assert.ok(pos(">Trabalho<") < pos("Meta trabalho") && pos(">Saúde<") < pos("Meta saude") && pos(">Sem rota<") < pos("Meta solta"));
  assert.ok(pos("Meta rota apagada") > pos(">Sem rota<") && pos("Meta rota apagada") < pos("Plano comum"), "rota apagada vale como sem rota");
  assert.ok(pos("Voo da saude") > pos("Meta saude") && pos("Voo da saude") < pos("Meta solta"), "o voo que chega aparece recuado, logo abaixo");
  assert.match(r("telaPlanos()"), /data-acao="novo-destino-final"/);
});

test("placa mostra milhas voadas", () => {
  const { r } = carregar({ planos: [{ id: "p", destino: "P", escalas: [esc("e1")] }],
    itens: [{ id: "a", lista: "proximas", escala: "e1", milhas: 500, feitoEm: 5 }, { id: "b", lista: "proximas", escala: "e1", feitoEm: 6 }, { id: "c", lista: "proximas", escala: "e1" }] });
  assert.match(r('telaPlano(PV.planos.get("p"))'), /% DO CAMINHO · 750 MILHAS VOADAS/);
  const v = carregar({ planos: [{ id: "p", destino: "P", escalas: [esc("e1")] }], itens: [{ id: "c", lista: "proximas", escala: "e1" }] });
  assert.ok(!v.r('telaPlano(PV.planos.get("p"))').includes("MILHAS VOADAS"));
});

/* ---------- editar o plano: a rota (revisao final, item 1) ---------- */
const campoDoPlano = (destino, mais = {}) => Object.assign({ "p-destino": destino, "p-porque": "", "p-data": "" }, mais);
const tocarRota = (m, v) => { m.semTrava(); m.r(`ACOES_DESTINO["plano-rota"]({ v: ${JSON.stringify(v)} })`); };

test("editar plano: rota em pilulas no lugar do rumo; trocar a rota de um destino final muda o grupo em Em voo e no Hangar", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta grande", final: true, rota: "saude" }] });
  m.r('T.planoAberto = "f"; abrirEdicaoDoPlano(PV.planos.get("f"))');
  const h = m.html();
  assert.ok(!h.includes('id="p-rumo"') && !h.includes('data-ajuda="rumo"'), "o campo de rumo saiu da tela");
  assert.match(h, /data-acao="plano-rota" data-v="" aria-pressed="false">Sem rota/);
  assert.match(h, /data-acao="plano-rota" data-v="saude" aria-pressed="true">Saúde/);
  assert.match(h, /data-ajuda="rota"/);
  m.preencher(campoDoPlano("Meta grande editada"));
  tocarRota(m, "trabalho");
  assert.match(m.html(), /value="Meta grande editada"/, "o que ele digitou continua na folha");
  assert.match(m.html(), /data-v="trabalho" aria-pressed="true"/);
  m.preencher(campoDoPlano("Meta grande editada"));
  m.r("salvarEdicaoDoPlano()");
  assert.deepEqual([m.pl("f").rota, m.pl("f").destino, m.r("folhaAtual")], ["trabalho", "Meta grande editada", null]);
  m.r('T.planoAberto = null; T.planosSub = "voos"');
  const voos = m.r("listaEmVoo()");
  assert.ok(voos.indexOf(">Trabalho<") >= 0 && voos.indexOf(">Trabalho<") < voos.indexOf("Meta grande editada") && !voos.includes(">Saúde<"));
  const hg = m.r("telaHangar()"), k = hg.indexOf("Meta grande editada");
  assert.ok(k > hg.indexOf(">Trabalho<") && k < hg.indexOf(">Família<"), "no Hangar, dentro de Trabalho");
});

test("editar plano: Sem rota grava vazio, sobrevive ao completarRota, e o rumo fica guardado sem ser gravado", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta", final: true, rumo: "Saúde" }] });
  m.r("Banco.plano = p => { completarRota(p); p.mudado = agora(); PV.planos.set(p.id, p); __gravou.push(['plano', copia(p)]); }");
  m.r('T.planoAberto = "f"; abrirEdicaoDoPlano(PV.planos.get("f"))');
  assert.match(m.html(), /data-v="saude" aria-pressed="true"/, "o rumo que casa com uma rota ja aparece escolhido");
  assert.ok(!m.html().includes("Rumo antigo"));
  m.preencher(campoDoPlano("Meta"));
  m.r("salvarEdicaoDoPlano()");
  assert.equal(m.r("__gravou.length"), 0, "nada mudou, nada grava");
  m.r('abrirEdicaoDoPlano(PV.planos.get("f"))');
  tocarRota(m, "");
  m.preencher(campoDoPlano("Meta"));
  m.r("salvarEdicaoDoPlano()");
  const g = m.r("__gravou").pop()[1];
  assert.deepEqual([g.rota, g.rumo, m.pl("f").rota, m.r('rotaDoPlano(PV.planos.get("f"))')], ["", "Saúde", "", null]);
  m.r('abrirEdicaoDoPlano(PV.planos.get("f"))');
  assert.match(m.html(), /data-v="" aria-pressed="true">Sem rota/);
  m.r('T.planosSub = "voos"; T.planoAberto = null');
  assert.ok(m.r("listaEmVoo()").indexOf(">Sem rota<") < m.r("listaEmVoo()").indexOf("Meta"));
});

test("editar plano: a dica do rumo antigo so sem rota; salvar grava so o que mudou na folha e nunca o rumo", () => {
  const m = carregar({ planos: [{ id: "p", destino: "Plano", rumo: "Crescer", porque: "antes" }] });
  m.r('T.planoAberto = "p"; abrirEdicaoDoPlano(PV.planos.get("p"))');
  assert.match(m.html(), /Rumo antigo: “Crescer”/);
  assert.match(m.html(), /data-v="" aria-pressed="true">Sem rota/);
  m.preencher(campoDoPlano("Plano", { "p-porque": "antes" }));
  tocarRota(m, "familia");
  assert.ok(!m.html().includes("Rumo antigo"), "com rota escolhida a dica some");
  m.r('PV.planos.get("p").porque = "mudou em outro aparelho"');
  m.preencher(campoDoPlano("Plano", { "p-porque": "antes" }));
  m.r("salvarEdicaoDoPlano()");
  assert.deepEqual([m.pl("p").rota, m.pl("p").porque, m.pl("p").rumo], ["familia", "mudou em outro aparelho", "Crescer"]);
  const comRota = carregar({ planos: [{ id: "q", destino: "Q", rota: "saude", rumo: "Crescer" }] });
  comRota.r('abrirEdicaoDoPlano(PV.planos.get("q"))');
  assert.ok(!comRota.html().includes("Rumo antigo"), "plano que ja tem rota nao mostra a dica");
});

test("cartao do plano nao mostra mais o rumo, e nenhum ? fala do mapa de rumos", () => {
  const m = carregar({ planos: [{ id: "p", destino: "Plano", rumo: "Crescer a empresa" }] });
  assert.ok(!m.r('cartaoPlano(PV.planos.get("p"))').includes("Crescer a empresa"));
  assert.equal(m.r('Object.values(AJUDA).some(([, t]) => /mapa/.test(t) && /rumo/i.test(t))'), false);
});

test("voo filho leva a rota do pai, ate o Sem rota escolhido, e o rumo antigo nao o leva para outra rota", () => {
  const { r } = carregar({ planos: [{ id: "a", destino: "A", rota: "familia", rumo: "Saúde" }, { id: "b", destino: "B", rota: "", rumo: "Saúde" }] });
  assert.deepEqual([r('criarVoo("a", null, "X").rota'), r('criarVoo("b", null, "Y").rota')], ["familia", ""]);
  assert.deepEqual([r('rotaDoPlano(criarVoo("a", null, "X"))'), r('rotaDoPlano(criarVoo("b", null, "Y"))')], ["familia", null]);
  for (const [pai, esperada] of [["a", "familia"], ["b", ""]]) {
    const m = carregar({ planos: [{ id: pai, destino: "Pai", rota: esperada, rumo: "Saúde", escalas: [esc("e1")] }], itens: [{ id: "i", lista: "proximas", plano: pai, escala: "e1" }] });
    m.r('botoesMudaramEm = 0; virarPlano("i")');
    assert.deepEqual([m.r("folhaAtual.W.p.chega"), m.r("folhaAtual.W.p.rota"), m.r("folhaAtual.W.p.rumo")], [[{ plano: pai, escala: "e1" }], esperada, "Saúde"], pai);
  }
});

test("destino final: o convite para pousar so aparece quando algum voo chega nele e todos ja pousaram", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta", final: true }] });
  const convida = () => { const h = tela(m, "f"); return h.includes('data-acao="pousar"') || h.includes("Dá para pousar"); };
  assert.equal(convida(), false, "recem-criado, sem nenhum voo");
  m.r('PV.planos.set("v", novoPlano({ id: "v", destino: "Voo", chega: [{ plano: "f", escala: null }], criado: 2 }))');
  assert.equal(convida(), false, "o voo ainda esta no ar");
  m.r('PV.planos.set("r", novoPlano({ id: "r", destino: "Rasc", estado: "rascunho", chega: [{ plano: "f", escala: null }], criado: 3 })); PV.planos.get("v").estado = "pousou"');
  assert.equal(convida(), false, "um rascunho chegando ainda segura o pouso");
  m.r('PV.planos.delete("r")');
  assert.match(tela(m, "f"), /Nenhuma escala por concluir\. Dá para pousar quando quiser\.<\/span><button class="bt forte" data-acao="pousar" data-id="f"/);
  const comum = carregar({ planos: [{ id: "c", destino: "Comum" }] });
  assert.match(tela(comum, "c"), /data-acao="pousar" data-id="c"/, "plano comum sem escalas continua como antes");
});
