// Testes da ordem do Hoje e do sinal do horario (anotacao do Carlos, 04/12/2026).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* a pagina com um relogio de mentira: agora e 10/12/2026, 12:00 */
function carregar(itens = []) {
  const elemento = () => ({ innerHTML: "", dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { body: elemento(), createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()), querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, document: documento });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var desenhar = () => {}; var preencherFotos = () => {}; var Nativo = { P: null }; var imgFoto = id => "";
    var blocoAjustesDoCelular = () => ''; var brinde = () => {}; var Banco = { item: () => {} }; PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", hoje: "2026-12-10", criado: k + 1 }, i))}))`));
  return r;
}
const ids = r => r("paraHoje().map(i => i.id)");
const as = (r, hh, mm, ss = 0) => r(`__agora = new Date(2026, 11, 10, ${hh}, ${mm}, ${ss}).getTime()`);
const faixa = (r, q) => r(`faixaDoHorario(${JSON.stringify(q)}, Date.now())`);

test("Hoje: primeiro as sem horário (sapo no topo), depois as com horário na ordem do relógio, feitas no fim", () => {
  const r = carregar([
    { id: "solta1" },
    { id: "as15", quando: "2026-12-10T15:00" },
    { id: "feita", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
    { id: "as09", quando: "2026-12-10T09:00" },
    { id: "sapo", sapo: true },
    { id: "solta2" },
    { id: "ontem", hoje: null, quando: "2026-12-09T18:00" },
    { id: "sapoComHora", sapo: true, quando: "2026-12-10T13:00" },
  ]);
  assert.deepEqual(ids(r), ["sapo", "solta1", "solta2", "ontem", "as09", "sapoComHora", "as15", "feita"]);
});

test("sinal do horário: neutro, âmbar, laranja e vermelho, com as fronteiras de 60 e 15 min", () => {
  const r = carregar();
  assert.deepEqual(faixa(r, "2026-12-10T14:00"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10T13:01"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10T13:00"), { classe: "hora-breve", texto: "em 60 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:30"), { classe: "hora-breve", texto: "em 30 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:16"), { classe: "hora-breve", texto: "em 16 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:15"), { classe: "hora-perto", texto: "em 15 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:01"), { classe: "hora-perto", texto: "em 1 min" });
  assert.deepEqual(faixa(r, "2026-12-10T12:00"), { classe: "hora-atrasada", texto: "agora" });
  assert.deepEqual(faixa(r, "2026-12-10T11:40"), { classe: "hora-atrasada", texto: "há 20 min" });
  assert.deepEqual(faixa(r, "2026-12-10T09:00"), { classe: "hora-atrasada", texto: "há 3 h" });
  assert.deepEqual(faixa(r, "2026-12-08T09:00"), { classe: "hora-atrasada", texto: "" });
  assert.deepEqual(faixa(r, "2026-12-10"), { classe: "", texto: "" });
  assert.deepEqual(faixa(r, ""), { classe: "", texto: "" });
  as(r, 12, 0, 30);
  assert.deepEqual(faixa(r, "2026-12-10T12:01"), { classe: "hora-perto", texto: "em 1 min" });
});

test("a etiqueta da hora leva o sinal só enquanto a tarefa está aberta", () => {
  const r = carregar([{ id: "a", quando: "2026-12-10T12:30" }, { id: "b", quando: "2026-12-10T12:30", feitoEm: 1 }]);
  const a = r('etiquetas(PV.itens.get("a"))'), b = r('etiquetas(PV.itens.get("b"))');
  assert.match(a, /class="etq ceu hora-breve">hoje 12:30 · em 30 min</);
  assert.match(b, /class="etq ceu">hoje 12:30</);
});

test("a marca dos horários muda só quando algum sinal muda", () => {
  const r = carregar([{ id: "a", quando: "2026-12-10T13:00" }, { id: "solta" }]);
  as(r, 12, 20);
  const m1 = r("marcaDosHorarios()");
  as(r, 12, 20, 30);
  assert.equal(r("marcaDosHorarios()"), m1);
  as(r, 12, 44);
  const m2 = r("marcaDosHorarios()");
  assert.notEqual(m2, m1);
  as(r, 12, 46);
  const m3 = r("marcaDosHorarios()");
  assert.notEqual(m3, m2);
  assert.match(m3, /hora-perto/);
});

test("Hoje: Vence hoje no topo, depois sapo, soltas pelos pontos e com hora pelo relogio", () => {
  const r = carregar([
    { id: "prazoOntem", hoje: null, prazo: "2026-12-09" },
    { id: "solta" },
    { id: "soltaG", milhas: 500 },
    { id: "sapo", sapo: true },
    { id: "as15", quando: "2026-12-10T15:00" },
    { id: "feita", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
  ]);
  assert.deepEqual(ids(r), ["prazoOntem", "sapo", "soltaG", "solta", "as15", "feita"]);
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["prazoOntem"]);
});

test("prazo puxa para hoje sem acender a estrela, e a estrela continua pondo em hoje", () => {
  const r = carregar([{ id: "a", hoje: null, prazo: "2026-12-10" }]);
  assert.equal(r('ehDeHoje(PV.itens.get("a"))'), true);
  assert.match(r('ficha(PV.itens.get("a"))'), /data-acao="hoje"[^>]*aria-pressed="false"/);
  r('alternarHoje("a")');
  assert.equal(r('PV.itens.get("a").hoje'), "2026-12-10");
  assert.equal(r('PV.itens.get("a").prazo'), "2026-12-10");
});

test("etiqueta do prazo: venceu, vence hoje, prazo futuro e 500 milhas", () => {
  const r = carregar([
    { id: "v", prazo: "2026-12-09" }, { id: "v2", prazo: "2026-12-08" }, { id: "h", prazo: "2026-12-10" }, { id: "hp", prazo: "2026-12-10T09:00" },
    { id: "hf", prazo: "2026-12-10T15:00" }, { id: "f", prazo: "2026-12-11" }, { id: "g", milhas: 500, prazo: "2026-12-20" },
    { id: "feito", prazo: "2026-12-09", feitoEm: 5 },
  ]);
  const e = id => r(`etiquetas(PV.itens.get("${id}"))`);
  assert.match(e("v"), />venceu ontem</);
  assert.match(e("v2"), />venceu 08\/12</);
  assert.match(e("h"), />vence hoje</);
  assert.match(e("hp"), />venceu hoje</);
  assert.match(e("hf"), />vence hoje</);
  assert.match(e("f"), />prazo amanhã</);
  assert.match(e("g"), />500 milhas</);
  assert.ok(!e("feito").includes("venceu"));
});

test("passo nunca tem prazo", () => {
  const r = carregar([{ id: "a", prazo: "2026-12-11" }]);
  r('voltarAPasso(PV.itens.get("a"))');
  assert.equal(r('PV.itens.get("a").lista'), "passo");
  assert.ok(!r('PV.itens.get("a").prazo'));
});

test("prazo so, concluido hoje, continua em Hoje no grupo das feitas, no fim", () => {
  const r = carregar([
    { id: "aberta", hoje: null, prazo: "2026-12-10" },
    { id: "feitaPrazo", hoje: null, prazo: "2026-12-10", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
    { id: "feitaOntem", hoje: null, prazo: "2026-12-10", feitoEm: new Date(2026, 11, 9, 9, 0).getTime() },
  ]);
  assert.deepEqual(ids(r), ["aberta", "feitaPrazo"]);
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["aberta"]);
});

test("faixa de congestionamento aparece e some sozinha", () => {
  const quatro = ["a", "b", "c", "d"].map((id, k) => ({ id, hoje: null, minutos: 90, prazo: "2026-12-11", criado: k + 1 }));
  const r = carregar(quatro);
  r("var blocoAjustesDoCelular = () => ''");
  const texto = "Congestionamento: 6h de tarefas com prazo até amanhã, e você tem 4h livres até lá";
  const html = r("telaHoje()");
  assert.ok(html.includes(texto));
  /* o "?" fica dentro da mesma caixa, ao lado do botao que abre a folha (no celular ele caia fora da caixa) */
  assert.ok(html.includes(`<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${texto}</button><button type="button" class="ajuda" data-ajuda="congestionamento"`));
  assert.ok(html.indexOf("congest") > html.indexOf("</header>") && html.indexOf("congest") < html.indexOf('class="torre"'));
  r('PV.itens.get("a").feitoEm = Date.now(); PV.itens.get("b").feitoEm = Date.now()');
  assert.ok(!r("telaHoje()").includes("congest"));
});

test("Um dia nao e puxado pelo prazo: fica fora de Hoje e de Vence hoje, e o prazo continua guardado", () => {
  const r = carregar([
    { id: "umdiaVenceu", lista: "umdia", hoje: null, prazo: "2026-12-09" },
    { id: "umdiaHoje", lista: "umdia", hoje: null, prazo: "2026-12-10T09:00" },
    { id: "umdiaEstrela", lista: "umdia", prazo: "2026-12-09" },
    { id: "proxVenceu", hoje: null, prazo: "2026-12-09" },
  ]);
  assert.deepEqual(ids(r), ["proxVenceu", "umdiaEstrela"], "a estrela continua valendo no Um dia; o prazo, nao");
  assert.deepEqual(r("grupoVenceHoje(paraHoje()).map(i => i.id)"), ["proxVenceu"]);
  assert.deepEqual(["umdiaVenceu", "umdiaHoje"].map(id => r(`[ehDeHoje(PV.itens.get("${id}")), venceHoje(PV.itens.get("${id}"), Date.now())]`)), [[false, false], [false, false]]);
  assert.deepEqual([r('PV.itens.get("umdiaVenceu").prazo'), r('PV.itens.get("umdiaHoje").prazo')], ["2026-12-09", "2026-12-10T09:00"]);
});

/* ---------- Hoje em blocos (pacote 3) ---------- */
const itensBlocos = () => [
  { id: "vence", hoje: null, prazo: "2026-12-10" },
  { id: "solta" },
  { id: "as13", quando: "2026-12-10T13:00" },
  { id: "noBloco", bloco: { dia: "2026-12-10", id: "h1430" } },
  { id: "as18", quando: "2026-12-10T18:00" },
  { id: "ontem", hoje: null, quando: "2026-12-09T18:00" },
  { id: "feita", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() },
];
const secoes = r => r("(() => { const s = secoesDoHoje(Date.now()); return s && { vence: s.vence.map(i => i.id), qualquer: s.qualquer.map(i => i.id), feitas: s.feitas.map(i => i.id), blocos: s.blocos.map(b => ({ id: b.bloco.id, estado: b.estado, itens: b.itens.map(i => i.id) })) }; })()");

test("hoje em blocos: vence, qualquer hora, blocos na ordem da grade, feitas no fim", () => {
  const r = carregar(itensBlocos());
  const s = secoes(r);
  assert.deepEqual(s.vence, ["vence"]);
  assert.deepEqual(s.qualquer, ["solta", "ontem", "as18"], "sem hora primeiro; depois por hora: o atrasado de ontem antes das 18:00");
  assert.deepEqual(s.blocos.map(b => b.id), ["h0700", "h0900", "h1200", "h1430", "h1630"]);
  assert.deepEqual(s.blocos.map(b => b.itens), [[], [], ["as13"], ["noBloco"], []]);
  assert.deepEqual(s.blocos.map(b => b.estado), ["passou", "passou", "agora", "depois", "depois"]);
  assert.deepEqual(s.feitas, ["feita"]);
  const html = r("telaHoje()"), pos = k => html.indexOf(`data-secao="${k}"`);
  const ordem = ["vence", "qualquer", "h0700", "h0900", "h1200", "h1430", "h1630", "feitas"].map(pos);
  assert.ok(ordem.every(p => p > 0) && ordem.every((p, k) => !k || p > ordem[k - 1]), "secoes na ordem: " + ordem);
  assert.ok(html.includes("12:00–14:30 · Escola e almoço"));
});

test("cada aberta aparece uma vez so", () => {
  const r = carregar([...itensBlocos(), { id: "vence2", hoje: null, prazo: "2026-12-10", quando: "2026-12-10T10:00" }, { id: "noBloco2", bloco: { dia: "2026-12-10", id: "h0900" } }]);
  const s = secoes(r), todos = [...s.vence, ...s.qualquer, ...s.blocos.flatMap(b => b.itens)];
  assert.equal(new Set(todos).size, todos.length);
  assert.deepEqual([...todos].sort(), r("paraHoje().filter(i => !i.feitoEm).map(i => i.id)").sort());
  assert.ok(r("telaHoje()").includes('<span class="etq">Rotina e agenda do trabalho</span>'), "o Vence hoje que tem bloco leva o nome do bloco");
});

test("bloco em andamento e marcado agora, os passados esmaecidos, vazios recolhidos", () => {
  const r = carregar([...itensBlocos(), { id: "manha", bloco: { dia: "2026-12-10", id: "h0900" } }]);
  const html = r("telaHoje()");
  assert.equal((html.match(/class="marca-agora"/g) || []).length, 1);
  assert.ok(/data-secao="h1200"[^>]*>[\s\S]*?marca-agora/.test(html), "a marca esta no bloco das 12:00");
  assert.ok(html.includes('class="secao bloco-hoje passou" data-secao="h0900"'), "passado com tarefa: esmaecido, mas lista a tarefa");
  assert.ok(html.includes('class="bloco-vazio passou" data-secao="h0700"'), "bloco vazio vira uma linha fina");
  assert.ok(html.includes('class="bloco-vazio depois" data-secao="h1630"') && !/data-secao="h1630"[^>]*><header/.test(html));
});

test("dia sem grade fica como antes", () => {
  const r = carregar([{ id: "a", hoje: "2026-12-12" }, { id: "b", hoje: "2026-12-12", quando: "2026-12-12T15:00" }]);
  r("__agora = new Date(2026, 11, 12, 12, 0).getTime()");
  assert.equal(r("secoesDoHoje(Date.now())"), null);
  const html = r("telaHoje()");
  assert.ok(html.includes("<h2>Para hoje</h2>") && !html.includes("data-secao") && !html.includes("Qualquer hora"));
});

test("faixa de fim de bloco", () => {
  const r = carregar([{ id: "t", bloco: { dia: "2026-12-10", id: "h0900" } }]);
  const html = r("telaHoje()");
  assert.ok(html.includes("Rotina e agenda do trabalho terminou com 1 tarefa aberta"));
  // a tarefa aparece no aviso (anotacao do Carlos, 07/12/2026): o nome abre a ficha e os tres caminhos ficam ali
  assert.ok(html.includes('data-acao="editar" data-id="t"'));
  assert.ok(html.includes('data-acao="fim-mover" data-id="t" data-para="proximo"') && html.includes(">Próximo bloco<"));
  assert.ok(html.includes('data-acao="fim-dh" data-id="t"') && html.includes('data-acao="fim-mover" data-id="t" data-para="qualquer"'));
  // com uma so, nada de Passar nem Ver todas; o formulario so abre no Dia e hora
  assert.ok(!html.includes("bloco-passar") && !html.includes("bloco-ver") && !html.includes('data-form="fim-marcar"'));
  assert.ok(html.includes('<div class="aviso fim-bloco">') && html.indexOf("fim-bloco") > html.indexOf("</header>") && html.indexOf("fim-bloco") < html.indexOf('class="torre"'));
  r('PV.itens.get("t").feitoEm = Date.now()');
  assert.ok(!r("telaHoje()").includes("fim-bloco"));
  const mais = ids => ids.map((id, k) => `PV.itens.set("${id}", novoItem({ id: "${id}", titulo: "${id}", lista: "proximas", criado: ${k + 2}, bloco: { dia: "2026-12-10", id: "h0900" } }));`).join(" ");
  r(mais(["u", "v"]));
  const dois = r("telaHoje()");
  assert.ok(dois.includes("terminou com 2 tarefas abertas"));
  assert.ok(dois.includes('data-acao="bloco-passar" data-dia="2026-12-10" data-id="h0900"') && dois.includes("Passar as 2 para Escola e almoço"));
  assert.ok(!dois.includes("bloco-ver"));
  // mais de tres: mostra tres e Ver todas
  r(mais(["w", "x"]));
  const quatro = r("telaHoje()");
  assert.equal((quatro.match(/data-acao="fim-dh"/g) || []).length, 3);
  assert.ok(quatro.includes('data-acao="bloco-ver" data-dia="2026-12-10" data-id="h0900"') && quatro.includes("Ver todas as 4"));
  // Dia e hora aberto: o formulario na propria linha, com o dia de hoje, e so nela
  r('linhaFimAberta = "u"');
  const form = r("telaHoje()");
  assert.ok(form.includes('data-form="fim-marcar" data-id="u"') && form.includes('name="dia" value="2026-12-10"') && form.includes('name="hora"') && form.includes(">Marcar<"));
  assert.equal((form.match(/data-form="fim-marcar"/g) || []).length, 1);
  assert.ok(form.includes('data-acao="fim-dh" data-id="u" aria-expanded="true"'));
  // o nome da tarefa e escapado
  r('PV.itens.get("u").titulo = "<b>x</b>"');
  assert.ok(!r("telaHoje()").includes("<b>x</b>"));
});

test("a marca dos horarios muda quando o relogio cruza o limite de um bloco", () => {
  const r = carregar([{ id: "t", bloco: { dia: "2026-12-10", id: "h0900" } }]);
  as(r, 11, 59);
  const antes = r("marcaDosHorarios()");
  as(r, 11, 59, 30);
  assert.equal(r("marcaDosHorarios()"), antes, "dentro do mesmo minuto nada muda");
  as(r, 12, 0);
  const depois = r("marcaDosHorarios()");
  assert.notEqual(depois, antes, "as 12:00 o bloco acaba (estado e faixa mudam)");
  as(r, 14, 30);
  assert.notEqual(r("marcaDosHorarios()"), depois, "as 14:30 o bloco das 12:00 acaba");
});

test("Rotina: ‹nome› aparece so quando vale uma rotina com periodo", () => {
  const r = carregar([{ id: "a", quando: "2026-12-10T13:30" }]);
  assert.ok(!r("telaHoje()").includes("Rotina:"), "sem rotina: a Normal nao ganha linha");
  const praia = [{ inicio: "13:00", fim: "15:00", nome: "Praia", tipo: "tarefas", contextos: [] }];
  r(`PV.cfg = { "rotina.f": { nome: "Férias <b>", de: "2026-12-08", ate: "2026-12-31", dias: { "4": ${JSON.stringify(praia)} } } }`);
  const html = r("telaHoje()");
  assert.ok(html.includes('<p class="rotina-hoje">Rotina: Férias &lt;b&gt;</p>'), "a linha, com o nome escapado");
  assert.ok(html.includes("13:00–15:00 · Praia"), "os blocos sao os da rotina");
  assert.ok(html.indexOf("Rotina:") > html.indexOf('class="torre"') && html.indexOf("Rotina:") < html.indexOf('data-secao="qualquer"'), "logo acima dos blocos");
  assert.equal(html.split("Rotina:").length, 2, "uma linha so");
  r(`PV.cfg = { "rotina.f": { nome: "Férias", de: "2026-12-08", ate: "2026-12-31", dias: { "5": ${JSON.stringify(praia)} } } }`);
  const semBlocos = r("telaHoje()");
  assert.ok(semBlocos.includes("Rotina: Férias") && !semBlocos.includes("data-secao") && semBlocos.includes("<h2>Para hoje</h2>"), "dia sem blocos na rotina: sem grade, mas a linha diz qual rotina vale");
  r(`PV.cfg = { "rotina.f": { nome: "Férias", de: "2026-12-01", ate: "2026-12-09", dias: { "4": ${JSON.stringify(praia)} } } }`);
  const fora = r("telaHoje()");
  assert.ok(!fora.includes("Rotina:") && fora.includes("Escola e almoço"), "fora do periodo: a Normal, sem linha");
});

/* 09/12/2026: o lembrete adiado para amanha nao tirava a tarefa do Hoje, porque o dia marcado (de hoje) ficava. */
test("Hoje: tarefa planejada para amanha (lembrete, dia ou estrela) sai do Hoje; a estrela de hoje e o prazo de hoje mandam", () => {
  const r = carregar([
    { id: "adiada", hoje: "2026-12-11", dia: "2026-12-10", quando: "2026-12-11T21:00" },
    { id: "lembreteAmanha", hoje: "2026-12-09", quando: "2026-12-11T09:00" },
    { id: "diaAmanha", hoje: "2026-12-08", dia: "2026-12-11" },
    { id: "estrelaAmanha", hoje: "2026-12-11" },
    { id: "estrelaDeHoje", hoje: "2026-12-10", quando: "2026-12-11T09:00" },
    { id: "venceHoje", hoje: "2026-12-11", quando: "2026-12-11T09:00", prazo: "2026-12-10" },
    { id: "comum" },
  ]);
  assert.deepEqual(ids(r).sort(), ["comum", "estrelaDeHoje", "venceHoje"]);
  assert.equal(r('marcadaParaHoje(PV.itens.get("adiada"))'), false);
  assert.equal(r('marcadaParaHoje(PV.itens.get("estrelaDeHoje"))'), true);
});
