// Filtros em Acoes > Proximas: horario, data, categoria, lugar e quem faz (folha "Filtrar").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const ACOES_DA_TORRE = (() => {
  const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"), a = f.indexOf('  "torre-min"'), b = f.indexOf("  revisao: abrirRevisao");
  return f.slice(a, b);
})();
const FORMS_RAPIDOS = (() => {
  const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"), a = f.indexOf("const novoDaLinha"), b = f.indexOf("  aguardando: f =>");
  return f.slice(a, b);
})();
function carregar(itens = [], planos = []) {
  const elemento = () => ({ innerHTML: "", dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { body: elemento(), createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, document: documento, window: { scrollTo() {} }, navigator: {} });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __gravou = [], __desenhou = 0; var desenhar = () => { __desenhou++; }; var preencherFotos = () => {}; var Nativo = { P: null }; var imgFoto = id => "";
    var blocoAjustesDoCelular = () => ''; var __brindes = []; var brinde = t => { __brindes.push(t); };
    ${FORMS_RAPIDOS.replace(/^const FORMS = \{/m, "var FORMS = {").replace(/^const novoDaLinha/m, "var novoDaLinha")}};
    var ACOES = {${ACOES_DA_TORRE}}; var despachar = (nome, dados = {}) => ACOES[nome](dados); var item = id => PV.itens.get(id); var navegar = () => {}; var iniciarTimer = () => {};
    var Banco = { item: it => __gravou.push(copia(it)), buscarArquivo: () => Promise.resolve() }; PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  planos.forEach(p => r(`PV.planos.set(${JSON.stringify(p.id)}, novoPlano(${JSON.stringify(p)}))`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", criado: k + 1 }, i))}))`));
  r('T.rota = "acoes"; T.sub = "proximas"');
  return { r, html: () => els.folha ? els.folha.innerHTML : "" };
}
const IA = { ia: { estado: "com", agente: "Claude" } };
const F0 = { hora: "", data: "", rota: "", ctx: "", quem: "" };
const passa = (m, id, f) => m.r(`passaNosFiltros(PV.itens.get(${JSON.stringify(id)}), ${JSON.stringify(Object.assign({}, F0, f))})`);
const mundo = () => carregar([
  { id: "hora", quando: "2026-12-11T09:00", rota: "trabalho" },
  { id: "dia", dia: "2026-12-12", rota: "financeiro" },
  { id: "prazo", prazo: "2026-12-20T18:00" },
  { id: "nada" },
  { id: "doplano", plano: "p1" },
  { id: "comia", ...IA, contexto: "pc", contextos: ["pc"] },
], [{ id: "p1", rota: "saude", destino: "Plano" }]);
const FIN = 'PV.cfg = { "rota.financeiro": { nome: "Financeiro", peso: 2, ordem: 5, subs: [] } }';

test("passaNosFiltros: sem filtro passa tudo", () => {
  const m = mundo();
  for (const id of ["hora", "dia", "prazo", "nada", "doplano", "comia"]) assert.equal(passa(m, id, {}), true, id);
});

test("passaNosFiltros: filtros combinados - Com data e Financeiro mostra so as financeiras com data", () => {
  const m = mundo(); m.r(FIN);
  const f = { data: "com", rota: "financeiro" };
  assert.equal(passa(m, "dia", f), true);
  assert.equal(passa(m, "prazo", f), false, "tem data mas nao e financeira");
  assert.equal(passa(m, "nada", f), false);
  m.r('PV.itens.set("fin2", novoItem({ id: "fin2", titulo: "x", lista: "proximas", rota: "financeiro" }))');
  assert.equal(passa(m, "fin2", f), false, "financeira sem data");
  assert.equal(passa(m, "fin2", { rota: "financeiro" }), true);
});

test("passaNosFiltros: Sem categoria nao confunde com a rota herdada do plano", () => {
  const m = mundo(); m.r(FIN);
  assert.equal(passa(m, "doplano", { rota: "sem" }), false, "a rota vem do plano");
  assert.equal(passa(m, "doplano", { rota: "saude" }), true);
  assert.equal(passa(m, "nada", { rota: "sem" }), true);
  assert.equal(passa(m, "hora", { rota: "sem" }), false);
  assert.equal(passa(m, "hora", { rota: "trabalho" }), true);
});

test("passaNosFiltros: Com horario so conta o quando; Com data conta quando, dia e prazo", () => {
  const m = mundo();
  assert.equal(passa(m, "hora", { hora: "com" }), true);
  assert.equal(passa(m, "prazo", { hora: "com" }), false, "prazo com hora nao e horario");
  assert.equal(passa(m, "dia", { hora: "com" }), false);
  assert.equal(passa(m, "nada", { hora: "sem" }), true);
  assert.equal(passa(m, "prazo", { hora: "sem" }), true);
  assert.equal(passa(m, "hora", { hora: "sem" }), false);
  for (const id of ["hora", "dia", "prazo"]) assert.equal(passa(m, id, { data: "com" }), true, id);
  assert.equal(passa(m, "nada", { data: "com" }), false);
  assert.equal(passa(m, "nada", { data: "sem" }), true);
  assert.equal(passa(m, "prazo", { data: "sem" }), false);
});

test("passaNosFiltros: lugar e quem faz", () => {
  const m = mundo();
  assert.equal(passa(m, "comia", { ctx: "pc" }), true);
  assert.equal(passa(m, "comia", { ctx: "casa" }), false);
  assert.equal(passa(m, "nada", { ctx: "pc" }), false, "sem lugar nao entra quando ha lugar escolhido");
  assert.equal(passa(m, "comia", { quem: "ia" }), true);
  assert.equal(passa(m, "nada", { quem: "ia" }), false);
  assert.equal(passa(m, "nada", { quem: "eu" }), true);
  assert.equal(passa(m, "comia", { quem: "eu" }), false);
});

test("passaNosFiltros: rota ou local apagado vale como Todas ou Qualquer", () => {
  const m = mundo();
  m.r('PV.cfg = { "rota.trabalho": null, "local.pc": null }');
  assert.equal(passa(m, "nada", { rota: "trabalho" }), true);
  assert.equal(passa(m, "hora", { rota: "trabalho" }), true);
  assert.equal(passa(m, "nada", { ctx: "pc" }), true);
  assert.equal(passa(m, "comia", { ctx: "pc" }), true);
  // e a tela nao conta nem mostra o filtro apagado
  m.r('T.fRota = "trabalho"; T.ctx = "pc"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes(">Filtrar<") && !h.includes("Filtrar ·") && !h.includes("✕") && !/\d+ de \d+/.test(h));
  for (const id of ["hora", "nada", "comia"]) assert.ok(h.includes(id), id);
});

test("tela: o botao Filtrar, sem filtro, sem contagem nem fileiras soltas", () => {
  const m = mundo();
  const h = m.r("telaAcoes()");
  assert.ok(h.includes('data-acao="filtrar"') && h.includes(">Filtrar<"));
  assert.ok(!h.includes("✕") && !h.includes("Quem faz?") && !h.includes('data-ctx=""'), "as duas fileiras soltas sairam");
  assert.ok(!/\d+ de \d+/.test(h), "sem filtro nao ha N de M");
  assert.ok(!h.includes("Nenhuma ação com esses filtros."));
});

test("tela: com filtros o botao conta, as pilulas tem ✕, e N de M", () => {
  const m = mundo(); m.r(FIN);
  m.r('T.fData = "com"; T.fRota = "financeiro"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes(">Filtrar · 2<"), "contagem no botao");
  assert.ok(h.includes("Com data ✕") && h.includes("Financeiro ✕"));
  assert.ok(h.includes("1 de 6"), "N de M, M = todas as proximas abertas");
  assert.ok(h.includes('data-acao="filtro-tirar" data-g="data"') && h.includes('data-acao="filtro-tirar" data-g="rota"'));
  assert.ok(h.includes(">dia<") && !h.includes(">prazo<") && !h.includes(">nada<"));
});

test("tela: pilulas dos cinco grupos tem o texto da escolha", () => {
  const m = mundo();
  m.r('T.fHora = "sem"; T.fData = "sem"; T.fRota = "sem"; T.ctx = "casa"; T.quem = "eu"');
  const h = m.r("telaAcoes()");
  for (const t of ["Sem horário ✕", "Sem data ✕", "Sem categoria ✕", "Em casa ✕", "Só eu ✕"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes(">Filtrar · 5<"));
});

test("tela: ✕ tira um filtro so", () => {
  const m = mundo();
  m.r('T.fHora = "sem"; T.fData = "sem"; T.quem = "eu"');
  m.r('despachar("filtro-tirar", { g: "data" })');
  assert.deepEqual(m.r("[T.fHora, T.fData, T.quem]"), ["sem", "", "eu"]);
  m.r('despachar("filtro-tirar", { g: "quem" })');
  assert.deepEqual(m.r("[T.fHora, T.fData, T.quem]"), ["sem", "", ""]);
  m.r('T.ctx = "pc"; T.fRota = "saude"; despachar("filtro-tirar", { g: "ctx" }); despachar("filtro-tirar", { g: "rota" })');
  assert.deepEqual(m.r("[T.ctx, T.fRota]"), ["", ""]);
});

test("tela: lista vazia por causa dos filtros diz como voltar", () => {
  const m = mundo();
  m.r('T.fHora = "com"; T.fData = "sem"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes("Nenhuma ação com esses filtros.") && h.includes("Limpar filtros") && h.includes('data-acao="filtro-limpar"'));
  assert.ok(h.includes("0 de 6"));
  assert.ok(!mundo().r("telaAcoes()").includes("Nenhuma ação com esses filtros."));
  const sem = carregar([]);
  sem.r('T.fHora = "com"');
  assert.ok(!sem.r("telaAcoes()").includes("Nenhuma ação com esses filtros."), "sem tarefa nenhuma nao ha o que esconder");
});

test("folha: Filtrar abre com os cinco grupos, as pilulas e os botoes", () => {
  const m = mundo();
  m.r('despachar("filtrar")');
  const h = m.html();
  for (const t of ["Filtrar", "Horário", "Data", "Categoria", "Lugar", "Quem faz", ">Tudo<", ">Com horário<", ">Sem horário<", ">Com data<", ">Sem data<", ">Todas<", ">Sem categoria<", ">Qualquer<", ">Só eu<", ">Com IA<", ">Limpar<", ">Pronto<", ">Trabalho<", ">No PC<"])
    assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-ajuda="filtros"'));
  assert.equal((h.match(/class="trilho lugares"/g) || []).length, 5, "as fileiras quebram linha");
  assert.ok(h.includes('data-acao="filtro-limpar"') && h.includes('data-acao="fechar-folha"'));
});

test("folha: tocar numa pilula filtra a lista atras e marca a escolha", () => {
  const m = mundo();
  m.r('despachar("filtrar")');
  const antes = m.r("__desenhou"), botoes = m.r("botoesMudaramEm");
  m.r('despachar("filtro", { g: "hora", v: "com" })');
  assert.equal(m.r("T.fHora"), "com");
  assert.ok(m.r("__desenhou") > antes, "a tela de tras foi refeita");
  assert.ok(m.html().includes('data-g="hora" data-v="com" aria-pressed="true"'));
  assert.ok(m.html().includes('data-g="hora" data-v="" aria-pressed="false"'));
  m.r('despachar("filtro", { g: "data", v: "sem" }); despachar("filtro", { g: "rota", v: "trabalho" }); despachar("filtro", { g: "ctx", v: "pc" }); despachar("filtro", { g: "quem", v: "ia" })');
  assert.deepEqual(m.r("[T.fHora, T.fData, T.fRota, T.ctx, T.quem]"), ["com", "sem", "trabalho", "pc", "ia"]);
  assert.ok(m.r("botoesMudaramEm") >= botoes);
  m.r('despachar("filtro", { g: "hora", v: "lixo" })');
  assert.equal(m.r("T.fHora"), "", "valor desconhecido volta a Tudo");
});

test("folha: Quem faz mudado aqui aparece na torre e no Hoje", () => {
  const m = carregar([{ id: "sozinha", hoje: "2026-12-10" }, { id: "comia", hoje: "2026-12-10", ...IA }]);
  m.r('despachar("filtrar"); despachar("filtro", { g: "quem", v: "ia" })');
  assert.equal(m.r("T.quem"), "ia");
  const hoje = m.r("telaHoje()");
  assert.ok(hoje.includes("comia") && !hoje.includes(">sozinha<"));
  m.r("abrirTorre()");
  assert.ok(m.html().includes('data-q="ia" aria-pressed="true"') && !m.html().includes("sozinha"));
});

test("folha: Limpar zera os cinco grupos, inclusive lugar e Quem faz; Pronto fecha", () => {
  const m = mundo();
  m.r('despachar("filtrar"); T.fHora = "com"; T.fData = "com"; T.fRota = "trabalho"; T.ctx = "pc"; T.quem = "ia"');
  m.r('despachar("filtro-limpar")');
  assert.deepEqual(m.r("[T.fHora, T.fData, T.fRota, T.ctx, T.quem]"), ["", "", "", "", ""]);
  assert.ok(m.html().includes('data-g="hora" data-v="" aria-pressed="true"'), "a folha continua aberta e redesenhada");
  assert.ok(m.r("folhaAtual") !== null);
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual"), null);
});

test("folha: o Limpar filtros do vazio tambem limpa, sem folha aberta", () => {
  const m = mundo();
  m.r('T.fHora = "com"; T.quem = "eu"; despachar("filtro-limpar")');
  assert.deepEqual(m.r("[T.fHora, T.quem]"), ["", ""]);
});

test("criacao rapida das Proximas: avisa quando a tarefa nova fica escondida pelos filtros", () => {
  const m = mundo();
  m.r('FORMS.proximas({ t: { value: "nova" } })');
  assert.deepEqual(m.r("__brindes"), [], "sem filtro, sem brinde");
  m.r('T.fData = "com"; FORMS.proximas({ t: { value: "outra" } })');
  assert.deepEqual(m.r("__brindes"), ["Criada. Está escondida pelos filtros."]);
  m.r('T.fData = "sem"; FORMS.proximas({ t: { value: "terceira" } })');
  assert.equal(m.r("__brindes").length, 1, "esta passa nos filtros");
  m.r('T.fData = ""; T.quem = "ia"; FORMS.proximas({ t: { value: "quarta" } })');
  assert.equal(m.r("__brindes").length, 2, "tambem vale para Com IA");
  const ctx = carregar([]);
  ctx.r('T.ctx = "carro"; FORMS.proximas({ t: { value: "x" } })');
  assert.deepEqual(ctx.r("__brindes"), [], "grava o lugar filtrado, entao passa");
});

test("Hoje continua com o brinde de antes", () => {
  const m = carregar([]);
  m.r('T.quem = "ia"; FORMS.hoje({ t: { value: "x" } })');
  assert.deepEqual(m.r("__brindes"), ["Criada. Está escondida pelo filtro Com IA."]);
});

test("o ? filtros existe e o texto do usuario passa por esc()", () => {
  const m = carregar([{ id: "a" }]);
  assert.ok(m.r("AJUDA.filtros[0]") === "Filtrar" && m.r("AJUDA.filtros[1]").length > 20);
  m.r('PV.cfg = { "rota.x": { nome: "<img src=x>", peso: 2, ordem: 9, subs: [] }, "local.y": { nome: "<b>L</b>", ordem: 9 } }');
  m.r('despachar("filtrar"); T.fRota = "x"; T.ctx = "y"');
  const folha = m.r("folhaAtual.desenhar()"), tela = m.r("telaAcoes()");
  for (const h of [folha, tela]) assert.ok(!h.includes("<img src=x>") && !h.includes("<b>L</b>"));
  assert.ok(tela.includes("&lt;img src=x&gt; ✕") && tela.includes("&lt;b&gt;L&lt;/b&gt; ✕"));
});
