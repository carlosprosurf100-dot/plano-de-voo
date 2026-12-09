// Testes do dia sem hora (campo `dia`): Hoje, Com data, estrela, sapo, torre e arrumacao diaria.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* a pagina com um relogio de mentira: agora e 10/12/2026, 12:00, e da para avancar */
/* as acoes da torre, tiradas do acoes.js (o arquivo inteiro mexe em document e em muita coisa que o teste nao carrega) */
const ACOES_DA_TORRE = (() => {
  const f = readFileSync(new URL("acoes.js", RAIZ), "utf8"), a = f.indexOf('  "torre-min"'), b = f.indexOf("  revisao: abrirRevisao");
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
  vm.runInContext(`var __gravou = [], __brindes = [], __desfazer = null; var desenhar = () => {}; var preencherFotos = () => {}; var Nativo = { P: null };
    var brinde = (t, f) => { __brindes.push(t); __desfazer = f || null; };
    var ACOES = {${ACOES_DA_TORRE}}; var despachar = (nome, dados = {}) => ACOES[nome](dados); var item = id => PV.itens.get(id); var navegar = () => {}; var iniciarTimer = () => {}; var Banco = { item: it => __gravou.push(copia(it)), buscarArquivo: () => Promise.resolve() }; PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", criado: k + 1 }, i))}))`));
  return { r, html: () => els.folha ? els.folha.innerHTML : "" };
}
const amanha = "2026-12-11";
const viraODia = r => r("__agora += 864e5");
const datas = (r, id = "a") => r(`(({ hoje, dia, sapo }) => [hoje, dia, sapo])(PV.itens.get("${id}"))`);

test("na virada do dia, a tarefa entra em Hoje sem mudar nada nela; atrasada, continua e diz de quando e", () => {
  const { r } = carregar([{ id: "a", dia: amanha }]);
  const antes = JSON.stringify(r('PV.itens.get("a")'));
  assert.deepEqual([r("paraHoje()").length, r('ehDeHoje(PV.itens.get("a"))')], [0, false]);
  viraODia(r);
  assert.deepEqual([r("paraHoje()").length, r('ehDeHoje(PV.itens.get("a"))')], [1, true]);
  assert.ok(!r('etiquetas(PV.itens.get("a"))').includes(">de "));
  viraODia(r); viraODia(r);
  assert.equal(r("paraHoje()").length, 1);
  assert.match(r('etiquetas(PV.itens.get("a"))'), />de 11\/12</);
  assert.equal(JSON.stringify(r('PV.itens.get("a")')), antes);
});

test("dia nao entra em Hoje fora das listas de acao (referencia, passo, item guardado)", () => {
  const { r } = carregar(["referencia", "passo", "origem", "lixo"].map(lista => ({ id: lista, lista, dia: "2026-12-10" })));
  assert.equal(r("paraHoje()").length, 0);
  assert.equal(r("[...PV.itens.values()].some(ehDeHoje)"), false);
});

test("Com data: so o dia aparece com a etiqueta; dia e lembrete juntos aparecem uma vez, no primeiro", () => {
  const { r } = carregar([
    { id: "so-dia", dia: "2026-12-20" }, { id: "dia-antes", dia: "2026-12-12", quando: "2026-12-30T10:00" }, { id: "hora-antes", dia: "2026-12-29", quando: "2026-12-15T10:00" },
    { id: "dia-passou", dia: "2026-12-10" }, { id: "feita", dia: "2026-12-20", feitoEm: 5 }, { id: "passo", dia: "2026-12-20", lista: "passo" }, { id: "vencida", quando: "2026-12-01T10:00" }]);
  assert.deepEqual(r("agendados()").map(i => i.id), ["vencida", "dia-antes", "hora-antes", "so-dia"]);
  assert.match(r('etiquetas(PV.itens.get("so-dia"))'), />dia 20\/12</);
  r('PV.itens.get("so-dia").dia = "2026-12-11"');
  assert.match(r('etiquetas(PV.itens.get("so-dia"))'), />amanhã</);
});

test("estrela num dia futuro: traz para hoje e mantem o dia; desmarcar volta para o dia", () => {
  const { r } = carregar([{ id: "a", dia: amanha }]);
  assert.match(r('ficha(PV.itens.get("a"))'), /data-acao="hoje"[^>]*aria-pressed="false"/);
  r('alternarHoje("a")');
  assert.deepEqual(datas(r), ["2026-12-10", amanha, false]);
  assert.match(r('ficha(PV.itens.get("a"))'), /data-acao="hoje"[^>]*aria-pressed="true"/);
  r('alternarHoje("a")');
  assert.deepEqual(datas(r), [null, amanha, false]);
  assert.equal(r("__desfazer"), null);
});

test("estrela quando o dia ja chegou: sai de Hoje de verdade, com Desfazer", () => {
  const { r } = carregar([{ id: "a", dia: "2026-12-09", hoje: "2026-12-09", sapo: true }]);
  r('alternarHoje("a")');
  assert.deepEqual(datas(r), [null, null, false]);
  assert.equal(r('ehDeHoje(PV.itens.get("a"))'), false);
  r("__desfazer()");
  assert.deepEqual(datas(r), ["2026-12-09", "2026-12-09", true]);
  r('alternarHoje("a"); PV.itens.get("a").dia = "2027-01-05"; __desfazer()');  // ele marcou outro dia antes do Desfazer
  assert.deepEqual(datas(r), [null, "2027-01-05", false]);
});

test("sapo traz para hoje, mantem o dia e tira o sapo dos outros", () => {
  const { r } = carregar([{ id: "a", dia: amanha }, { id: "b", sapo: true, hoje: "2026-12-10" }, { id: "c", dia: "2026-12-10" }]);
  r('alternarSapo("a")');
  assert.deepEqual([datas(r, "a"), datas(r, "b")], [["2026-12-10", amanha, true], ["2026-12-10", null, false]]);
  r('alternarSapo("c")');
  assert.deepEqual([datas(r, "c"), datas(r, "a")[2]], [[null, "2026-12-10", true], false]);
  r('alternarSapo("c")');
  assert.equal(datas(r, "c")[2], false);
});

test("torre e Montar o dia contam o dia que ja chegou, e nao o futuro; comecar com timer mantem o dia", () => {
  const { r, html } = carregar([{ id: "futura", dia: amanha, criado: 1 }, { id: "de-hoje", dia: "2026-12-10", criado: 2 }]);
  r("abrirTorre()");
  assert.ok(html().includes('data-acao="torre-ir" data-id="de-hoje"'));
  r("abrirDia135()");
  assert.match(html(), /data-id="de-hoje"[^>]*aria-pressed="true"/);
  assert.match(html(), /data-id="futura"[^>]*aria-pressed="false"/);
  assert.match(html(), /1\/3/);
  r('porEmHoje(PV.itens.get("futura")); porEmHoje(PV.itens.get("de-hoje"))');
  assert.deepEqual([datas(r, "futura"), datas(r, "de-hoje")], [["2026-12-10", amanha, false], [null, "2026-12-10", false]]);
});

test("arrumacao diaria: a concluida de ontem vai para o arquivo sem hoje, dia e sapo; passo concluido fica no plano", () => {
  const ontem = new Date(2026, 11, 9, 10, 0).getTime();
  const { r } = carregar([{ id: "a", feitoEm: ontem, hoje: "2026-12-09", dia: "2026-12-09", sapo: true, plano: "p" }, { id: "s", lista: "passo", feitoEm: ontem, plano: "p" },
    { id: "agora", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() }]);
  r("guardarConcluidas()");
  assert.deepEqual([r('PV.itens.get("a").lista'), ...datas(r)], ["feito", null, null, false]);
  assert.deepEqual([r('PV.itens.get("s").lista'), r('PV.itens.get("agora").lista'), r("__gravou.length")], ["passo", "proximas", 1]);
});

test("torre usa a fila de decolagem: o G de saude com prazo amanha vem antes do M de trabalho", () => {
  const { r, html } = carregar([
    { id: "reuniao", rota: "trabalho", milhas: 250, criado: 1 },
    { id: "exame", rota: "saude", milhas: 500, prazo: "2026-12-11", criado: 2 },
  ]);
  r('PV.cfg["rota.trabalho"] = { nome: "Trabalho", peso: 3, ordem: 1, subs: [] }');
  r("abrirTorre()");
  assert.ok(html().includes('data-acao="torre-ir" data-id="exame"'));
});

test("torre: o que vence hoje (ate na entrada) vem antes do sapo; sem prazo vencendo, o sapo abre a fila", () => {
  const { r, html } = carregar([
    { id: "sapo", sapo: true, milhas: 100, criado: 1 },
    { id: "exame", rota: "saude", milhas: 500, criado: 2 },
    { id: "boleto", lista: "entrada", prazo: "2026-12-10", criado: 3 },
  ]);
  r("abrirTorre()");
  assert.ok(html().includes('data-acao="torre-ir" data-id="boleto"'));
  r('PV.itens.get("boleto").prazo = "2026-12-20"');
  r("abrirTorre()");
  assert.ok(html().includes('data-acao="torre-ir" data-id="sapo"'));
  r('PV.itens.get("sapo").sapo = false');
  r("abrirTorre()");
  assert.ok(html().includes('data-acao="torre-ir" data-id="exame"'));
});

test("montar o dia mostra os blocos e o aviso de excesso", () => {
  const { r, html } = carregar([
    { id: "a", hoje: "2026-12-10", minutos: 120, criado: 1 },
    { id: "b", hoje: "2026-12-10", minutos: 120, criado: 2 },
  ]);
  r("abrirDia135()");
  const h = html();
  assert.ok(h.includes("07:00–09:00 · Rotina pessoal · 2h"));
  assert.ok(h.includes("12:00–14:30 · Escola e almoço · 2h30"));
  assert.ok(h.includes("Tarefas de hoje: 4h · Livre nos blocos de tarefas: 4h30"));
  assert.ok(!h.includes("Passa do tempo livre"));
  r('PV.itens.set("c", novoItem({ id: "c", titulo: "c", lista: "proximas", hoje: "2026-12-10", minutos: 60, criado: 3 }))');
  r("abrirDia135()");
  assert.ok(html().includes("Tarefas de hoje: 5h · Livre nos blocos de tarefas: 4h30"));
  assert.ok(html().includes('<div class="aviso">Passa do tempo livre'));
});

test("revisao tem equilibrio das rotas com milhas da semana, inclusive do arquivo", async () => {
  const dia = 864e5, agoraMs = new Date(2026, 11, 10, 12, 0).getTime();
  const { r, html } = carregar([
    { id: "t1", lista: "proximas", rota: "trabalho", milhas: 500, feitoEm: agoraMs - 2 * dia },
    { id: "s1", lista: "proximas", rota: "saude", milhas: 100, feitoEm: agoraMs - dia },
    { id: "velho", lista: "proximas", rota: "saude", milhas: 500, feitoEm: agoraMs - 8 * dia },
    { id: "aberto", lista: "proximas", rota: "saude", milhas: 500 },
    { id: "pai", lista: "proximas" },
  ]);
  r(`PV.arquivo = [novoItem({ id: "t2", lista: "feito", rota: "trabalho", milhas: 250, feitoEm: ${agoraMs - 3 * dia} }), PV.itens.get("t1"),
    novoItem({ id: "lx", lista: "lixo", rota: "familia", milhas: 500, feitoEm: ${agoraMs - dia} })]`);
  r('PV.planos.set("f", novoPlano({ id: "f", destino: "Meta", final: true, rota: "saude" }))');
  r('PV.planos.set("g", novoPlano({ id: "g", destino: "Outra meta", final: true, rota: "saude" })); PV.itens.set("m", novoItem({ id: "m", lista: "proximas", plano: "g", escala: null }))');
  r("var __achou = 0; Banco.buscarArquivo = () => { __achou++; return Promise.resolve(); }");
  r("abrirRevisao()");
  await Promise.resolve();
  const h = html();
  assert.equal(r("__achou"), 1, "busca o arquivo ao abrir");
  assert.match(h, /Equilíbrio das rotas/);
  const linha = nome => new RegExp(`<span>${nome}</span><div class="barra" style="width:(\\d+)%"></div><b class="mono">(\\d+)</b>`).exec(h);
  assert.deepEqual([linha("Trabalho").slice(1), linha("Saúde").slice(1), linha("Família").slice(1), linha("Pessoal").slice(1)], [["100", "750"], ["13", "100"], ["0", "0"], ["0", "0"]]);
  assert.match(h, /Destinos finais sem voo andando: 1/);
  assert.match(h, /Congestionamento à frente/);
  assert.match(h, /Nada acumulando nos próximos 14 dias/);
  assert.match(h, /data-acao="congestionamento"/);
});

test("revisao: com prazo que nao cabe, o passo 8 traz o texto do congestionamento", () => {
  const { r, html } = carregar(Array.from({ length: 30 }, (_, k) => ({ id: "x" + k, lista: "proximas", prazo: "2026-12-11", minutos: 120 })));
  r("abrirRevisao()");
  assert.match(html(), /Congestionamento: /);
});

test("montar o dia conta a entrada que vence hoje em Tarefas de hoje, como a torre", () => {
  const { r, html } = carregar([
    { id: "a", hoje: "2026-12-10", minutos: 60, criado: 1 },
    { id: "boleto", titulo: "Pagar o boleto", lista: "entrada", prazo: "2026-12-10", minutos: 30, criado: 2 },
    { id: "ideia", titulo: "Ideia solta", lista: "entrada", minutos: 45, criado: 3 },
    { id: "depois", titulo: "Entrada de depois", lista: "entrada", prazo: "2026-12-20", minutos: 45, criado: 4 },
  ]);
  r("abrirDia135()");
  const h = html();
  assert.ok(h.includes("Tarefas de hoje: 1h30 · Livre nos blocos de tarefas: 4h30"), "60 min de a + 30 min do boleto");
  assert.ok(h.includes("Pagar o boleto"), "o boleto aparece para escolher");
  assert.ok(!h.includes("Ideia solta") && !h.includes("Entrada de depois"), "o resto da entrada fica de fora");
});

/* ---------- Torre: onde voce esta e a fila ---------- */
const ids = h => [...h.matchAll(/data-acao="torre-ir" data-id="([^"]+)"/g)].map(m => m[1]);
const fila = h => [...h.matchAll(/data-acao="torre-fila" data-id="([^"]+)"/g)].map(m => m[1]);

test("torre mostra as duas fileiras, a missao e a fila de 5; Ver mais traz mais 5", () => {
  const itens = Array.from({ length: 12 }, (_, k) => ({ id: "t" + k, milhas: 100, criado: 100 - k }));
  const { r, html } = carregar(itens);
  r("abrirTorre()");
  const h = html();
  for (const t of ["Onde você está?", "Qualquer lugar", "Quanto tempo você tem?", "Sua missão agora", "Na fila", "Começar com timer"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes("No carro"));
  assert.ok(!h.includes("torre-outra") && !h.includes(">Outra<"));
  assert.equal(ids(h).length, 1);
  assert.equal(fila(h).length, 5);
  assert.ok(h.includes(">Ver mais<"));
  r('despachar("torre-mais")');
  assert.equal(fila(html()).length, 10);
  r('despachar("torre-mais")');
  assert.equal(fila(html()).length, 11);
  assert.ok(!html().includes("torre-mais"));
});

test("torre com local: some o de outro local, ficam o do local e o sem local; atrasado vem antes do sapo", () => {
  const { r, html } = carregar([
    { id: "pc", contexto: "pc", prazo: "2026-12-01" },
    { id: "carro", contexto: "carro", milhas: 100 },
    { id: "livre", milhas: 100 },
    { id: "sapo", sapo: true, contexto: "carro" },
    { id: "atrasada", contexto: "carro", prazo: "2026-12-08" },
  ]);
  r("abrirTorre()");
  r('despachar("torre-local", { c: "carro" })');
  const todos = [...ids(html()), ...fila(html())];
  assert.deepEqual(todos.slice(0, 2), ["atrasada", "sapo"]);
  assert.ok(todos.includes("carro") && todos.includes("livre") && !todos.includes("pc"));
  assert.match(html(), /data-acao="torre-local" data-c="carro" aria-pressed="true"/);
  r('despachar("torre-local", { c: "" })');
  assert.ok([...ids(html()), ...fila(html())].includes("pc"));
});

test("torre: tocar numa da fila a poe como missao e o timer usa essa tarefa; trocar local ou tempo volta a primeira", () => {
  const { r, html } = carregar([{ id: "a", prazo: "2026-12-10" }, { id: "b", milhas: 100 }, { id: "c", milhas: 100, criado: 9 }]);
  r("abrirTorre()");
  assert.deepEqual(ids(html()), ["a"]);
  r('despachar("torre-fila", { id: "c" })');
  assert.deepEqual(ids(html()), ["c"]);
  assert.ok(!fila(html()).includes("c") && fila(html()).includes("a"));
  r('despachar("torre-ir", { id: "c" })');
  assert.equal(r('PV.itens.get("c").lista'), "proximas");
  assert.ok(r("__gravou.length") >= 1);
  r("abrirTorre()");
  r('despachar("torre-fila", { id: "b" })');
  r('despachar("torre-min", { min: "30" })');
  assert.deepEqual(ids(html()), ["a"]);
  r('despachar("torre-fila", { id: "b" })');
  r('despachar("torre-local", { c: "pc" })');
  assert.deepEqual(ids(html()), ["a"]);
});

test("torre: mensagem de vazio diz o que tirar; sem filtro nao cita local nem tempo; mantem a triagem", () => {
  const { r, html } = carregar([{ id: "a", contexto: "pc", milhas: 100 }]);
  r("abrirTorre()");
  r('PV.itens.get("a").minutos = 45');
  r('despachar("torre-min", { min: "15" })');
  r('despachar("torre-local", { c: "carro" })');
  assert.ok(html().includes("Nada para fazer no carro em 15 min. Tente Qualquer lugar ou mais tempo."));
  r('despachar("torre-min", { min: "0" })');
  r('PV.itens.get("a").lista = "feito"');
  r('despachar("torre-local", { c: "" })');
  assert.ok(html().includes("Nada para fazer.") && !html().includes("Nada para fazer No carro") && !html().includes("Tente") && html().includes("triagem"));
});
