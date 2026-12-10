// Filtro "Quem faz?" (Tudo, So eu, Com IA): torre, Hoje e Proximas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const ACOES_DA_TORRE = (() => {
  const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"), a = f.indexOf('  "torre-min"'), b = f.indexOf("  revisao: abrirRevisao");
  return f.slice(a, b);
})();
/* a criacao rapida (novoDaLinha e as linhas hoje/proximas do FORMS), tirada do acoes.js */
const FORMS_RAPIDOS = (() => {
  const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"), a = f.indexOf("const novoDaLinha"), b = f.indexOf("  aguardando: f =>");
  return f.slice(a, b);
})();
function carregar(itens = []) {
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
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", criado: k + 1 }, i))}))`));
  return { r, html: () => els.folha ? els.folha.innerHTML : "" };
}
const IA = { ia: { estado: "com", agente: "Claude" } };
const mistura = () => [{ id: "sozinha", hoje: "2026-12-10" }, { id: "comia", hoje: "2026-12-10", ...IA }, { id: "outra", hoje: "2026-12-10" }];

test("filtroQuem: Com IA deixa so as de IA e Só eu so as sem IA", () => {
  const { r } = carregar(mistura());
  const ids = q => r(`filtroQuem([...PV.itens.values()], ${JSON.stringify(q)}).map(i => i.id)`);
  assert.deepEqual(ids("ia"), ["comia"]);
  assert.deepEqual(ids("eu"), ["sozinha", "outra"]);
  assert.deepEqual(ids(""), ["sozinha", "comia", "outra"]);
});

test("a fileira so aparece com tarefa de IA ou com o filtro ligado", () => {
  const sem = carregar([{ id: "a", hoje: "2026-12-10" }]);
  assert.equal(sem.r('fileiraQuem([...PV.itens.values()])'), "");
  assert.equal(sem.r('T.quem = "ia"; fileiraQuem([])').includes('data-q="ia" aria-pressed="true"'), true, "ligado, aparece mesmo sem tarefas");
  const com = carregar(mistura());
  const h = com.r("fileiraQuem([...PV.itens.values()])");
  assert.ok(h.includes("Quem faz?") && h.includes('data-ajuda="quemfaz"') && h.includes(">Tudo<") && h.includes(">Só eu<") && h.includes(">Com IA<"));
  assert.ok(h.includes('data-q="" aria-pressed="true"'));
});

test("Hoje: Com IA esconde as outras, mas o N de M nao muda", () => {
  const { r } = carregar(mistura());
  const tudo = r("telaHoje()");
  assert.ok(tudo.includes("0 de 3") && tudo.includes("sozinha") && tudo.includes("comia"));
  r('T.quem = "ia"');
  const ia = r("telaHoje()");
  assert.ok(ia.includes("0 de 3"), "o contador conta tudo");
  assert.ok(ia.includes("comia") && !ia.includes(">sozinha<") && !ia.includes(">outra<"));
  assert.ok(!ia.includes("Nenhuma tarefa com IA aqui"), "o aviso so vem quando o filtro esconde tudo");
  r('T.quem = "eu"');
  const eu = r("telaHoje()");
  assert.ok(eu.includes(">sozinha<") && !eu.includes(">comia<"));
});

test("Hoje: o vazio por causa do filtro aparece so quando ele esconde tudo", () => {
  const { r } = carregar([{ id: "a", hoje: "2026-12-10" }, { id: "b", hoje: "2026-12-10" }]);
  r('T.quem = "ia"');
  assert.ok(r("telaHoje()").includes("Nenhuma tarefa com IA aqui. Toque em Tudo para ver as outras."));
  r('T.quem = "eu"');
  assert.ok(!r("telaHoje()").includes("Nenhuma tarefa só sua aqui"));
  const so = carregar([{ id: "x", hoje: "2026-12-10", ...IA }]);
  so.r('T.quem = "eu"');
  assert.ok(so.r("telaHoje()").includes("Nenhuma tarefa só sua aqui. Toque em Tudo para ver as outras."));
  const vazio = carregar([]);
  vazio.r('T.quem = "ia"');
  assert.ok(!vazio.r("telaHoje()").includes("Nenhuma tarefa com IA aqui"), "sem tarefa nenhuma nao ha o que esconder");
});

test("Hoje com blocos: o filtro vale em cada bloco e o contador continua inteiro", () => {
  const { r } = carregar([{ id: "sozinha", hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1430" } }, { id: "comia", hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1430" }, ...IA }]);
  r('T.quem = "ia"');
  const h = r("telaHoje()");
  assert.ok(h.includes("0 de 2") && h.includes("comia") && !h.includes(">sozinha<"));
});

test("Proximas: o filtro vale e o aviso de lista vazia vem do filtro", () => {
  const { r } = carregar([{ id: "sozinha" }, { id: "comia", ...IA }]);
  r('T.rota = "acoes"; T.sub = "proximas"; T.quem = "ia"');
  const h = r("telaAcoes()");
  assert.ok(h.includes("comia") && !h.includes(">sozinha<") && h.includes("Com IA ✕") && h.includes("Filtrar · 1"), "o Quem faz vira pilula ligada, nao fileira solta");
  const so = carregar([{ id: "x", ...IA }]);
  so.r('T.rota = "acoes"; T.sub = "proximas"; T.quem = "eu"');
  assert.ok(so.r("telaAcoes()").includes("Nenhuma ação com esses filtros."));
});

test("torre: a fileira nasce de T.quem, filtra, e mudar grava em T.quem", () => {
  const { r, html } = carregar(mistura());
  r('T.quem = "ia"; abrirTorre()');
  assert.ok(html().includes('data-q="ia" aria-pressed="true"'));
  assert.ok(html().includes("comia") && !html().includes("sozinha"));
  r('despachar("quem", { q: "eu" })');
  assert.equal(r("T.quem"), "eu");
  assert.ok(html().includes("sozinha") && !html().includes(">comia<") && html().includes('data-q="eu" aria-pressed="true"'));
  r('despachar("quem", { q: "" })');
  assert.equal(r("T.quem"), "");
  assert.ok(html().includes("comia") && html().includes("sozinha"));
});

test("torre sem nada: com Com IA a mensagem muda; com Tudo fica igual", () => {
  const { r, html } = carregar([{ id: "a", minutos: 10, contexto: "carro" }, { id: "b", minutos: 10 , ...IA }]);
  r('abrirTorre(); despachar("torre-local", { c: "carro" }); despachar("torre-min", { min: 5 })');
  assert.ok(html().includes("Nada para fazer no carro em 5 min. Tente Qualquer lugar ou mais tempo."));
  const m = carregar([{ id: "a", minutos: 30, contexto: "carro" }, { id: "b", minutos: 10, contexto: "pc", ...IA }]);
  m.r('abrirTorre(); despachar("torre-local", { c: "carro" }); despachar("torre-min", { min: 15 }); despachar("quem", { q: "ia" })');
  assert.ok(m.html().includes("Nada para fazer com IA no carro em 15 min. Tente Tudo, Qualquer lugar ou mais tempo."), m.html());
  m.r('despachar("quem", { q: "eu" })');
  assert.ok(m.html().includes("Nada para fazer sozinho no carro em 15 min. Tente Tudo, Qualquer lugar ou mais tempo."));
  m.r('despachar("quem", { q: "" })');
  assert.ok(m.html().includes("Nada para fazer no carro em 15 min. Tente Qualquer lugar ou mais tempo."));
});

test("o filtro e um so: mudar na torre e fechar deixa o Hoje filtrado", () => {
  const { r } = carregar(mistura());
  r('abrirTorre(); despachar("quem", { q: "ia" }); fecharFolha()');
  const h = r("telaHoje()");
  assert.ok(h.includes("comia") && !h.includes(">sozinha<") && h.includes('data-q="ia" aria-pressed="true"'));
});

test("ajuda do Quem faz? existe e o Onde fala de varios lugares", () => {
  const { r } = carregar();
  assert.ok(r('AJUDA.quemfaz[0]') === "Quem faz?");
  assert.ok(r('AJUDA.contexto[1]').includes("vários lugares"));
});

const linha = t => ({ t: { value: t } });
test("Hoje sem blocos com o filtro: so a mensagem do filtro, sem 'Nada marcado para hoje'", () => {
  const { r } = carregar([{ id: "a", hoje: "2026-12-10" }, { id: "b", hoje: "2026-12-10" }]);
  r('PV.cfg = { "grade.4": [] }');  // um dia sem grade: o Hoje sem blocos
  assert.equal(r("secoesDoHoje(agora())"), null);
  for (const [q, msg] of [["ia", "Nenhuma tarefa com IA aqui"]]) {
    r(`T.quem = "${q}"`);
    const h = r("telaHoje()");
    assert.ok(h.includes(msg), msg);
    assert.ok(!h.includes("Nada marcado para hoje"), "a segunda mensagem seria falsa");
  }
  const so = carregar([{ id: "x", hoje: "2026-12-10", ...IA }]);
  so.r('PV.cfg = { "grade.4": [] }; T.quem = "eu"');
  const h = so.r("telaHoje()");
  assert.ok(h.includes("Nenhuma tarefa só sua aqui") && !h.includes("Nada marcado para hoje"));
  const livre = carregar([]);
  livre.r('PV.cfg = { "grade.4": [] }');
  assert.ok(livre.r("telaHoje()").includes("Nada marcado para hoje"), "sem tarefa nenhuma a mensagem de sempre continua");
});

test("Hoje com blocos: o '?' do primeiro bloco vai para o primeiro que ainda aparece", () => {
  const { r } = carregar([{ id: "sozinha", hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } }, { id: "comia", hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1430" }, ...IA }]);
  r('T.quem = "ia"');
  const h = r("telaHoje()");
  assert.ok(h.includes("comia") && h.includes('data-ajuda="blocohoje"'));
});

test("criacao rapida com Com IA avisa que a tarefa ficou escondida; com Só eu nao avisa", () => {
  const { r } = carregar();
  r('T.quem = "ia"; FORMS.hoje({ t: { value: "nova" } })');
  assert.deepEqual(r("__brindes"), ["Criada. Está escondida pelo filtro Com IA."]);
  r('FORMS.proximas({ t: { value: "outra" } })');
  assert.deepEqual(r("__brindes"), ["Criada. Está escondida pelo filtro Com IA.", "Criada. Está escondida pelos filtros."], "nas Proximas o aviso e o dos filtros");
  const eu = carregar();
  eu.r('T.quem = "eu"; FORMS.hoje({ t: { value: "nova" } }); FORMS.proximas({ t: { value: "outra" } })');
  assert.deepEqual(eu.r("__brindes"), []);
  const tudo = carregar();
  tudo.r('FORMS.hoje({ t: { value: "nova" } })');
  assert.deepEqual(tudo.r("__brindes"), []);
});
