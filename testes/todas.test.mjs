// Aba Todas em Acoes: as tres listas juntas, com os mesmos filtros e o grupo Lista.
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
  r('T.rota = "acoes"');
  return { r, ctx, html: () => els.folha ? els.folha.innerHTML : "" };
}

const IA = { ia: { estado: "com", agente: "Claude" } };
const CARRO = { contexto: "carro", contextos: ["carro"] };
const mundo = () => carregar([
  { id: "p-carro", lista: "proximas", ...CARRO },
  { id: "p-solta", lista: "proximas" },
  { id: "a-carro", lista: "aguardando", ...CARRO },
  { id: "a-solta", lista: "aguardando" },
  { id: "u-carro", lista: "umdia", ...CARRO },
  { id: "u-solta", lista: "umdia" },
  { id: "feita", lista: "proximas", feitoEm: 5 },
  { id: "lixo", lista: "lixo" },
  { id: "anot", lista: "referencia" },
  { id: "passo", lista: "passo" },
  { id: "entra", lista: "entrada" },
]);
const tem = (h, id) => h.includes(`data-id="${id}"`) || h.includes(`>${id}<`);
const ABERTAS = ["p-carro", "p-solta", "a-carro", "a-solta", "u-carro", "u-solta"];
const F0 = { hora: "", data: "", rota: "", ctx: "", quem: "", lista: "" };
const passa = (m, id, f) => m.r(`passaNosFiltros(PV.itens.get(${JSON.stringify(id)}), ${JSON.stringify(Object.assign({}, F0, f))})`);

test("o app abre em Todas, com a aba primeiro na fileira", () => {
  const m = carregar([]);
  assert.equal(m.r("T.sub"), "todas");
  const h = m.r('T.rota = "acoes"; telaAcoes()');
  const i = h.indexOf('data-sub="todas"');
  assert.ok(i > 0 && i < h.indexOf('data-sub="proximas"'), "Todas e a primeira aba");
  assert.ok(h.includes('data-sub="todas" role') || h.includes('role="tab" data-sub="todas" aria-selected="true"'));
  assert.ok(h.includes(">Todas<"));
  const ordem = ["todas", "proximas", "aguardando", "comia", "agendadas", "umdia", "matriz"].map(s => h.indexOf(`data-sub="${s}"`));
  assert.deepEqual(ordem, ordem.slice().sort((a, b) => a - b));
});

test("o atalho Aguardando do Hoje continua levando para Aguardando", () => {
  const m = mundo();
  assert.ok(m.r("telaHoje()").includes('data-ir="acoes" data-sub="aguardando"'));
  m.r('T.sub = "aguardando"');
  const h = m.r("telaAcoes()");
  assert.ok(tem(h, "a-solta") && !tem(h, "p-solta") && !tem(h, "u-solta"));
});

test("Todas mostra as tres listas em secoes com contagem, na ordem", () => {
  const m = mundo();
  const h = m.r("telaAcoes()");
  const a = h.indexOf("Próximas (2)"), b = h.indexOf("Aguardando (2)"), c = h.indexOf("Um dia (2)");
  assert.ok(a > 0 && b > a && c > b, "tres secoes em ordem");
  for (const id of ABERTAS) assert.ok(tem(h, id), id);
  assert.ok(h.includes('data-ajuda="todas"'));
  assert.ok(!/\d+ de \d+/.test(h) && !h.includes("Nenhuma ação com esses filtros."));
  assert.ok(h.includes('data-acao="filtrar"'));
  assert.ok(!h.includes('data-form="proximas"') && !h.includes('data-form="aguardando"') && !h.includes('data-form="umdia"'), "sem criacao rapida");
});

test("Todas nao mostra concluida, lixo, anotacao, passo nem a entrada", () => {
  const m = mundo();
  const h = m.r("telaAcoes()");
  for (const id of ["feita", "lixo", "anot", "passo", "entra"]) assert.ok(!tem(h, id), id);
  assert.ok(!h.includes("Concluídas hoje"));
});

test("secao vazia some", () => {
  const m = carregar([{ id: "so-aguardo", lista: "aguardando" }]);
  const h = m.r("telaAcoes()");
  assert.ok(h.includes("Aguardando (1)") && !h.includes("Próximas (") && !h.includes("Um dia ("));
});

test("Todas + No carro: as tarefas de carro das tres listas, nenhuma sem lugar", () => {
  const m = mundo();
  m.r('T.ctx = "carro"');
  const h = m.r("telaAcoes()");
  for (const id of ["p-carro", "a-carro", "u-carro"]) assert.ok(tem(h, id), id);
  for (const id of ["p-solta", "a-solta", "u-solta"]) assert.ok(!tem(h, id), id);
  assert.ok(h.includes("Próximas (1)") && h.includes("Aguardando (1)") && h.includes("Um dia (1)"));
  assert.ok(h.includes("3 de 6"), "N de M conta as tres listas");
  assert.ok(h.includes(">Filtrar · 1<"));
});

test("passaNosFiltros: f.lista filtra pela lista do item; vazio nao filtra", () => {
  const m = mundo();
  for (const id of ABERTAS) assert.equal(passa(m, id, {}), true, id);
  assert.equal(passa(m, "a-solta", { lista: "aguardando" }), true);
  assert.equal(passa(m, "p-solta", { lista: "aguardando" }), false);
  assert.equal(passa(m, "u-solta", { lista: "umdia" }), true);
  assert.equal(passa(m, "u-solta", { lista: "proximas" }), false);
  assert.equal(passa(m, "a-carro", { lista: "aguardando", ctx: "carro" }), true);
  assert.equal(passa(m, "a-solta", { lista: "aguardando", ctx: "carro" }), false);
});

test("Lista: so aparece e so filtra em Todas", () => {
  const m = mundo();
  m.r('despachar("filtro", { g: "lista", v: "aguardando" })');
  assert.equal(m.r("T.fLista"), "aguardando");
  const h = m.r("telaAcoes()");
  assert.ok(tem(h, "a-solta") && tem(h, "a-carro") && !tem(h, "p-solta") && !tem(h, "u-solta"));
  assert.ok(h.includes("Aguardando ✕") && h.includes(">Filtrar · 1<") && h.includes("2 de 6"));
  assert.ok(h.includes('data-acao="filtro-tirar" data-g="lista"'));
  assert.ok(!h.includes("Próximas (") && !h.includes("Um dia ("), "secao vazia some");
  // indo para Proximas, o filtro de Lista nao esconde nada e nao conta
  m.r('T.sub = "proximas"');
  const p = m.r("telaAcoes()");
  assert.ok(tem(p, "p-solta") && tem(p, "p-carro"));
  assert.ok(!p.includes("✕") && !/\d+ de \d+/.test(p) && p.includes(">Filtrar<"));
  m.r('despachar("filtrar")');
  assert.ok(!m.html().includes('data-g="lista"'), "a folha das Proximas nao tem o grupo Lista");
  // e na volta a Todas, continua ligado
  m.r('T.sub = "todas"');
  assert.ok(!tem(m.r("telaAcoes()"), "p-solta"));
});

test("a folha em Todas ganha o grupo Lista, no topo", () => {
  const m = mundo();
  m.r('despachar("filtrar")');
  const h = m.html();
  assert.ok(h.includes('data-g="lista"'));
  for (const t of ["Lista", ">Todas<", ">Próximas<", ">Aguardando<", ">Um dia<"]) assert.ok(h.includes(t), t);
  assert.ok(h.indexOf('data-g="lista"') < h.indexOf('data-g="hora"'), "Lista vem antes de Horario");
  assert.ok(h.includes('data-g="lista" data-v="" aria-pressed="true"'));
  m.r('despachar("filtro", { g: "lista", v: "umdia" })');
  assert.ok(m.html().includes('data-g="lista" data-v="umdia" aria-pressed="true"'));
  m.r('despachar("filtro", { g: "lista", v: "lixo" })');
  assert.equal(m.r("T.fLista"), "", "valor desconhecido volta a Todas");
});

test("Limpar e o ✕ tratam a Lista", () => {
  const m = mundo();
  m.r('T.fLista = "umdia"; T.ctx = "carro"; despachar("filtro-tirar", { g: "lista" })');
  assert.deepEqual(m.r("[T.fLista, T.ctx]"), ["", "carro"]);
  m.r('T.fLista = "umdia"; despachar("filtro-limpar")');
  assert.deepEqual(m.r("[T.fLista, T.ctx, T.quem]"), ["", "", ""]);
});

test("N de M conta as tres listas e o vazio dos filtros aparece no caso certo", () => {
  const m = mundo();
  m.r('T.fHora = "com"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes("0 de 6") && h.includes("Nenhuma ação com esses filtros.") && h.includes("Limpar filtros") && h.includes('data-acao="filtro-limpar"'));
  assert.ok(!h.includes("Faça a triagem"));
  assert.ok(!h.includes("Próximas (") && !h.includes("Aguardando ("));
});

test("sem nenhuma acao: o vazio geral, mesmo com filtro", () => {
  const m = carregar([{ id: "entra", lista: "entrada" }, { id: "feita", lista: "proximas", feitoEm: 5 }]);
  let h = m.r("telaAcoes()");
  assert.ok(h.includes("Nada por aqui") && h.includes("Faça a triagem da caixa de entrada ou crie uma ação pelo +."));
  m.r('T.fHora = "com"');
  h = m.r("telaAcoes()");
  assert.ok(h.includes("Faça a triagem da caixa de entrada ou crie uma ação pelo +.") && !h.includes("Nenhuma ação com esses filtros."));
});

test("Quem faz tambem vale em Todas", () => {
  const m = carregar([{ id: "x-ia", lista: "aguardando", ...IA }, { id: "x-eu", lista: "umdia" }]);
  m.r('T.quem = "ia"');
  const h = m.r("telaAcoes()");
  assert.ok(tem(h, "x-ia") && !tem(h, "x-eu") && h.includes("1 de 2"));
});

test("AJUDA.todas existe e o texto do usuario passa por esc()", () => {
  const m = carregar([{ id: "a" }]);
  assert.ok(m.r("AJUDA.todas[0]").length > 2 && m.r("AJUDA.todas[1]").length > 20);
  m.r('PV.itens.set("xss", novoItem({ id: "xss", titulo: "<img src=x>", lista: "umdia", criado: 99 }))');
  const h = m.r("telaAcoes()");
  assert.ok(!h.includes("<img src=x>") && h.includes("&lt;img src=x&gt;"));
});
