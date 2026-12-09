// Triagem em dois passos: a escolha (passo 1) e o essencial de cada escolha (passo 2), com "Mais detalhes" (src/folhas.js).
// O relogio fica em quinta, 10/12/2026, 12:00: a grade de fabrica tem 5 blocos e os dois primeiros ja acabaram.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const campos = {};
  const elemento = () => ({ innerHTML: "", textContent: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { body: elemento(), activeElement: null, createElement: elemento,
    getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "anotacoes.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var desenhar = () => {}; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t]); };
    var Nativo = { P: null };
    var Banco = { item: it => { __ch.push(["item", copia(it)]); PV.itens.set(it.id, it); }, cfg: p => { __ch.push(["cfg", copia(p)]); PV.cfg = Object.assign({}, PV.cfg, p); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  const m = { r, campos, html: () => (els.folha ? els.folha.innerHTML : ""), el: id => els[id] };
  /* o que esta escrito na folha aberta agora */
  m.escrever = valores => { for (const k of Object.keys(campos)) delete campos[k]; for (const [k, v] of Object.entries(Object.assign({ "t-titulo": "Pagar boleto" }, valores))) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false }; };
  m.semTrava = () => r("botoesMudaramEm = 0");
  /* toca num botao da triagem como a pagina faz (data-acao="tri") */
  m.tri = async o => { m.semTrava(); return r(`triar(${JSON.stringify(o)})`); };
  m.item = (id = "a", mais = {}) => r(`PV.itens.set("${id}", ${JSON.stringify(Object.assign({ id, titulo: "Pagar boleto " + id, nota: "", lista: "entrada", quando: null, feitoEm: null, fotos: [], criado: 1 }, mais))})`);
  m.ver = (id = "a") => r(`PV.itens.get("${id}")`);
  m.abrir = (id = "a", mais) => { m.item(id, mais); r(`abrirTriagem("${id}")`); m.escrever({ "t-titulo": "Pagar boleto " + id }); };
  return m;
}
const ESC = ["Faço em 2 minutos", "É comigo, e é para hoje", "É comigo, importante, sem data certa", "É comigo, sem pressa", "Depende de outra pessoa", "Um agente de IA pode fazer", "Tem dia e hora", "É um desejo com vários passos"];
const botoes = h => ({ voltar: h.includes('data-o="voltar"') && h.includes(">Voltar<"), confirmar: h.includes(">Confirmar<"), mais: h.includes('data-o="mais"') && h.includes(">Mais detalhes<") });
const gravados = m => m.r("__ch.filter(c => c[0] === 'item').length");

/* ---------- passo 1: so a escolha ---------- */
test("passo 1: as escolhas e nada de Onde, Rota, Milhas nem Prazo", () => {
  const m = carregar(); m.abrir();
  const h = m.html();
  assert.match(h, /Isto pede uma ação\?/);
  for (const t of ESC) assert.ok(h.includes(t), t);
  for (const t of ["Não pede ação", "Um dia, talvez", ">Anotação<", "Jogar fora", "Pular"]) assert.ok(h.includes(t), t);
  for (const x of ["Onde:", "tri-ctx", "dest-rota", "dest-milhas", "id=\"t-prazo\"", "t-prazo-hora", "Milhas", "Rota", 'data-o="mais"']) assert.ok(!h.includes(x), x);
  assert.ok(h.includes("t-titulo") && h.includes("falta"), "o topo continua");
});

/* ---------- passo 2: o essencial de cada escolha ---------- */
test("passo 2, Para hoje: bloco (so os que nao acabaram), Sapo do dia e Onde", async () => {
  const m = carregar(); m.abrir();
  await m.tri("hoje");
  const h = m.html();
  assert.equal(m.r("folhaAtual.Tr.passo"), "hoje");
  assert.ok(h.includes("Bloco de hoje") && h.includes("Qualquer hora") && h.includes("Sapo do dia") && h.includes("Onde"));
  for (const id of ["h1200", "h1430", "h1630"]) assert.ok(h.includes(`data-acao="tri-bloco" data-v="${id}"`), id);
  for (const id of ["h0700", "h0900"]) assert.ok(!h.includes(`data-v="${id}"`), id + " ja acabou");
  assert.ok(h.includes('data-acao="tri-ctx"') && h.includes('data-ajuda="bloco"') && h.includes('data-ajuda="sapo"'));
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
  for (const x of ["dest-rota", "dest-milhas", "t-prazo"]) assert.ok(!h.includes(x), x);
});

test("passo 2, Para hoje: dia sem grade, ou com todos os blocos ja passados, esconde o bloco e fica Sapo e Onde", async () => {
  const m = carregar(); m.abrir();
  m.r(`PV.cfg = { "grade.4": [] }`);
  await m.tri("hoje");
  let h = m.html();
  assert.ok(!h.includes("Bloco de hoje") && !h.includes("Qualquer hora") && h.includes("Sapo do dia") && h.includes("tri-ctx"));
  m.r(`PV.cfg = {}; __agora = new __Data(2026, 11, 10, 18, 0).getTime(); redesenharFolha()`);
  h = m.html();
  assert.ok(!h.includes("Bloco de hoje") && h.includes("Sapo do dia"));
});

test("passo 2, Sem pressa: Onde, Rota, Milhas e Prazo", async () => {
  const m = carregar(); m.abrir();
  await m.tri("proximas");
  const h = m.html();
  assert.equal(m.r("folhaAtual.Tr.passo"), "proximas");
  assert.ok(h.includes('data-acao="tri-ctx"') && h.includes('data-acao="dest-rota" data-p="t"') && h.includes('data-acao="dest-milhas" data-p="t"') && h.includes('id="t-prazo"') && h.includes('id="t-prazo-hora"'));
  assert.ok(!h.includes("Bloco de hoje") && !h.includes("Sapo do dia"));
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
});

test("passo 2, Depende de outra pessoa: Esperando de quem?", async () => {
  const m = carregar(); m.abrir();
  await m.tri("aguardando");
  const h = m.html();
  assert.ok(h.includes("Esperando de quem?") && h.includes('id="t-quem"'));
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
});

test("passo 2, Tem dia e hora: Dia e Hora separados, tipo de aviso, dica da grade e Google Agenda", async () => {
  const m = carregar(); m.abrir();
  m.r("Cap.mcp = {}");
  await m.tri("agendar");
  const h = m.html();
  assert.match(h, /type="date" id="t-dia"/);
  assert.match(h, /type="time" id="t-hora"/);
  assert.match(h, /rotulo">Dia /); assert.match(h, /rotulo">Hora</);
  assert.ok(h.includes('id="t-grade"') && h.includes('id="t-alarme"') && h.includes('id="t-agenda"'));
  assert.ok(!h.includes('id="t-quando"'));
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
  m.r("Cap.mcp = null"); m.r("redesenharFolha()");
  assert.ok(!m.html().includes("t-agenda"));
});

test("passo 2, Anotacao: Pasta com rota e subcategoria, sem milhas nem prazo", async () => {
  const m = carregar(); m.abrir();
  await m.tri("referencia");
  const h = m.html();
  assert.ok(h.includes("Pasta") && h.includes("Sem pasta") && h.includes('data-ajuda="ondeguardar"') && h.includes('data-acao="dest-rota" data-p="t"'));
  assert.ok(!h.includes("dest-milhas") && !h.includes("t-prazo") && !h.includes("tri-ctx"));
  m.r(`ACOES_DESTINO["dest-rota"]({ p: "t", v: "saude" })`);
  assert.ok(m.el("t-destino").innerHTML.includes('id="t-sub"') && !m.el("t-destino").innerHTML.includes("Milhas"), "escolher a rota redesenha so a pasta");
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
});

test("Plano de voo, Um dia, talvez e Jogar fora nao tem passo 2", async () => {
  const m = carregar(); m.abrir();
  await m.tri("umdia");
  assert.deepEqual([m.ver().lista, m.r("folhaAtual.Tr.passo")], ["umdia", "raiz"]);
  m.abrir("b");
  await m.tri("lixo");
  assert.equal(m.ver("b").lista, "lixo");
});

test("Faco em 2 minutos continua como hoje", async () => {
  const m = carregar(); m.abrir();
  await m.tri("dois");
  assert.equal(m.r("folhaAtual.Tr.passo"), "dois");
  assert.ok(m.html().includes("O relógio está contando") && m.html().includes("Não deu"));
  assert.equal(m.r("PV.cfg.timer.minutos"), 2);
  await m.tri("feito-ja");
  const it = m.ver();
  assert.deepEqual([it.lista, it.feitoEm > 0, m.r("PV.cfg.timer")], ["proximas", true, null]);
  m.abrir("b"); await m.tri("dois"); await m.tri("nao-deu");
  assert.deepEqual([m.ver("b").lista, m.ver("b").feitoEm], ["proximas", null]);
});

test("Voltar leva ao passo 1 e esquece as escolhas do passo 2", async () => {
  const m = carregar(); m.abrir();
  await m.tri("hoje");
  m.r(`ACOES_TRIAGEM["tri-bloco"]({ v: "h1430" }); ACOES_TRIAGEM["tri-sapo"]({}); folhaAtual.Tr.ctxs = ["carro"]`);
  await m.tri("voltar");
  assert.deepEqual(m.r("(({ passo, bloco, sapo, ctxs }) => [passo, bloco, sapo, ctxs])(folhaAtual.Tr)"), ["raiz", "", false, []]);
  assert.equal(gravados(m), 0, "Voltar nao grava");
  assert.ok(m.html().includes("Isto pede uma ação?"));
});

/* ---------- Confirmar grava o que o desenho diz ---------- */
test("Confirmar em Para hoje: lista, hoje, bloco {dia, id}, sapo e onde", async () => {
  const m = carregar(); m.abrir();
  m.abrir("o", { sapo: true, hoje: "2026-12-10" });  // outro sapo: so um por vez
  m.r(`abrirTriagem("a")`); m.escrever({});
  await m.tri("hoje");
  m.r(`ACOES_TRIAGEM["tri-bloco"]({ v: "h1430" }); ACOES_TRIAGEM["tri-sapo"]({}); folhaAtual.Tr.ctxs = ["carro"]`);
  await m.tri("hoje-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.hoje, it.bloco, it.sapo, it.contexto], ["proximas", "2026-12-10", { dia: "2026-12-10", id: "h1430" }, true, "carro"]);
  assert.equal(m.ver("o").sapo, false);
  assert.equal(m.r("folhaAtual.Tr.feitos"), 1);
});

test("Confirmar em Para hoje sem escolher nada: so lista e hoje", async () => {
  const m = carregar(); m.abrir();
  await m.tri("hoje"); await m.tri("hoje-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.hoje, !!it.bloco, !!it.sapo, it.contexto], ["proximas", "2026-12-10", false, false, undefined]);
  assert.equal(m.ver().milhas, undefined);
});

test("Confirmar em Sem pressa: lista e os campos que sairam do passo 1", async () => {
  const m = carregar(); m.abrir();
  m.r(`PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "s1", nome: "Exames" }] } }`);
  await m.tri("proximas");
  m.r(`ACOES_DESTINO["dest-rota"]({ p: "t", v: "saude" }); ACOES_DESTINO["dest-milhas"]({ p: "t", v: "500" }); folhaAtual.Tr.sub = "s1"; folhaAtual.Tr.ctxs = ["rua"]`);
  m.escrever({ "t-prazo": "2026-12-20", "t-prazo-hora": "09:30" });
  await m.tri("proximas-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.rota, it.sub, it.milhas, it.prazo, it.contexto, it.hoje], ["proximas", "saude", "s1", 500, "2026-12-20T09:30", "rua", undefined]);
});

test("Confirmar em Depende de outra pessoa: Aguardando com o nome", async () => {
  const m = carregar(); m.abrir();
  await m.tri("aguardando");
  m.escrever({ "t-quem": "  Ana " });
  await m.tri("aguardando-ok");
  assert.deepEqual([m.ver().lista, m.ver().quem], ["aguardando", "Ana"]);
});

test("Confirmar em Tem dia e hora: quando, tipo de aviso e Google Agenda", async () => {
  const m = carregar(); m.abrir();
  await m.tri("agendar");
  m.r(`folhaAtual.Tr.alarme = "urgente"`);
  m.escrever({ "t-dia": "2026-12-12", "t-hora": "09:30" });
  await m.tri("agendar-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.quando, it.alarme], ["proximas", "2026-12-12T09:30", "urgente"]);
  m.abrir("b");
  m.r("Cap.mcp = {}; criarNaAgenda = async () => 'https://agenda/b'");
  await m.tri("agendar");
  m.escrever({ "t-dia": "2026-12-13", "t-hora": "08:00", "t-agenda": true });
  await m.tri("agendar-ok");
  assert.deepEqual([m.ver("b").quando, m.ver("b").agenda], ["2026-12-13T08:00", "https://agenda/b"]);
});

test("Tem dia e hora com dia ou hora vazios nao grava", async () => {
  const m = carregar(); m.abrir();
  await m.tri("agendar");
  for (const campos of [{}, { "t-dia": "2026-12-12" }, { "t-hora": "09:30" }, { "t-dia": "2026-12-12", "t-hora": "" }]) {
    m.escrever(campos);
    await m.tri("agendar-ok");
    assert.equal(m.r(`__ch.filter(c => c[0] === "brinde").pop()[1]`), "Escolha o dia e a hora.");
  }
  assert.equal(gravados(m), 0);
  assert.deepEqual([m.ver().lista, m.ver().quando, m.r("folhaAtual.Tr.passo")], ["entrada", null, "agendar"]);
});

test("Confirmar em Anotacao com pasta: grava a rota e a subcategoria e limpa as datas", async () => {
  const m = carregar();
  m.abrir("a", { prazo: "2026-12-09", hoje: "2026-12-10", dia: "2026-12-11", sapo: true, bloco: { dia: "2026-12-10", id: "h1200" }, milhas: 250 });
  m.r(`PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "s1", nome: "Exames" }] } }`);
  await m.tri("referencia");
  m.r(`ACOES_DESTINO["dest-rota"]({ p: "t", v: "saude" }); folhaAtual.Tr.sub = "s1"`);
  await m.tri("referencia-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.rota, it.sub, it.prazo, it.hoje, it.dia, it.quando, !!it.sapo, it.bloco], ["referencia", "saude", "s1", null, null, null, null, false, null]);
});

test("Anotacao sem escolher pasta fica em Sem pasta", async () => {
  const m = carregar(); m.abrir();
  await m.tri("referencia"); await m.tri("referencia-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.rota, it.sub], ["referencia", undefined, undefined]);
  assert.equal(m.r(`nomeDaPasta(PV.itens.get("a").rota, PV.itens.get("a").sub)`), "Sem pasta");
});

test("o titulo editado na triagem e guardado, e toque duplo nao grava duas vezes", async () => {
  const m = carregar();
  m.item("b", { criado: 2 }); m.item("a", { criado: 1 });
  m.r(`abrirTriagem("a")`); m.escrever({});
  await m.tri("hoje");
  m.escrever({ "t-titulo": "Editado" });
  await m.tri("hoje-ok");
  assert.equal(m.ver().titulo, "Editado");
  assert.equal(m.r("folhaAtual.Tr.atual"), "b");
  const n = gravados(m);
  /* o segundo toque do mesmo dedo cai no proximo item, onde os botoes acabaram de mudar de lugar */
  await m.r(`triar("lixo")`);
  await m.r(`triar("umdia")`);
  await m.r(`triar("hoje")`);
  await m.r(`triar("hoje-ok")`);
  assert.equal(gravados(m), n);
  assert.equal(m.ver("b").lista, "entrada");
});

/* ---------- nada vaza para o proximo item ---------- */
test("as escolhas do item anterior nao vazam para o proximo", async () => {
  const m = carregar();
  m.item("b", { criado: 2 }); m.item("a", { criado: 1 });
  m.r(`abrirTriagem("a")`); m.escrever({});
  await m.tri("hoje");
  m.r(`ACOES_TRIAGEM["tri-bloco"]({ v: "h1430" }); ACOES_TRIAGEM["tri-sapo"]({}); folhaAtual.Tr.ctxs = ["carro"]`);
  await m.tri("hoje-ok");
  assert.equal(m.r("folhaAtual.Tr.atual"), "b");
  assert.deepEqual(m.r("(({ passo, bloco, sapo, ctxs, rota, sub, milhas, prazo }) => [passo, bloco, sapo, ctxs, rota, sub, milhas, prazo])(folhaAtual.Tr)"), ["raiz", "", false, [], "", "", null, ""]);
  m.escrever({});
  await m.tri("hoje"); await m.tri("hoje-ok");
  const b = m.ver("b");
  assert.deepEqual([b.lista, b.hoje, !!b.bloco, !!b.sapo, b.contexto], ["proximas", "2026-12-10", false, false, undefined]);
  // Pular tambem zera
  m.item("c"); m.item("d", { criado: 2 }); m.r(`abrirTriagem("c")`); m.escrever({});
  await m.tri("proximas");
  m.r(`ACOES_DESTINO["dest-milhas"]({ p: "t", v: "100" })`);
  await m.tri("voltar"); await m.tri("pular");
  assert.deepEqual(m.r("(({ passo, milhas }) => [passo, milhas])(folhaAtual.Tr)"), ["raiz", null]);
  assert.equal(m.ver("c").milhas, undefined);
});

/* ---------- Mais detalhes ---------- */
test("Mais detalhes grava a escolha, abre a ficha e, ao fechar, volta para a triagem no proximo item", async () => {
  const m = carregar();
  m.item("b", { criado: 2 }); m.item("a", { criado: 1 });
  m.r(`abrirTriagem("a")`); m.escrever({});
  await m.tri("hoje");
  m.r(`ACOES_TRIAGEM["tri-bloco"]({ v: "h1200" }); ACOES_TRIAGEM["tri-sapo"]({})`);
  m.escrever({ "t-titulo": "Titulo novo" });
  await m.tri("mais");
  const it = m.ver();
  assert.deepEqual([it.lista, it.hoje, it.bloco, it.sapo, it.titulo], ["proximas", "2026-12-10", { dia: "2026-12-10", id: "h1200" }, true, "Titulo novo"], "gravou antes de abrir a ficha");
  assert.equal(m.r("abertos('entrada').some(i => i.id === 'a')"), false, "saiu da Caixa de entrada");
  assert.equal(m.r("folhaAtual.E && folhaAtual.id"), "a", "a ficha completa abriu");
  assert.ok(m.html().includes('id="e-titulo"') && m.html().includes("Bloco de hoje"));
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual && folhaAtual.Tr && folhaAtual.Tr.atual"), "b", "a triagem volta no proximo item");
  assert.equal(m.r("folhaAtual.Tr.passo"), "raiz");
  assert.ok(m.html().includes("Isto pede uma ação?"));
});

test("Mais detalhes com a Caixa de entrada vazia: ao fechar a ficha, Pista livre", async () => {
  const m = carregar(); m.abrir();
  await m.tri("proximas");
  await m.tri("mais");
  assert.ok(m.r("!!folhaAtual.E"));
  m.r("fecharFolha()");
  assert.ok(m.html().includes("Pista livre"));
  assert.ok(m.html().includes("Você decidiu 1 item"), "a contagem da triagem continua");
});

test("Mais detalhes vale para Sem pressa, Depende de outra pessoa, Tem dia e hora e Anotacao", async () => {
  const m = carregar();
  m.abrir("p");
  await m.tri("proximas"); m.r(`ACOES_DESTINO["dest-milhas"]({ p: "t", v: "250" })`);
  await m.tri("mais");
  assert.deepEqual([m.ver("p").lista, m.ver("p").milhas, m.r("folhaAtual.E.milhas")], ["proximas", 250, 250]);
  m.r("fecharFolha()");
  m.abrir("q");
  await m.tri("aguardando"); m.escrever({ "t-quem": "Bia" });
  await m.tri("mais");
  assert.deepEqual([m.ver("q").lista, m.ver("q").quem], ["aguardando", "Bia"]);
  m.r("fecharFolha()");
  m.abrir("r");
  await m.tri("agendar"); m.escrever({ "t-dia": "2026-12-15", "t-hora": "10:00" });
  await m.tri("mais");
  assert.deepEqual([m.ver("r").lista, m.ver("r").quando], ["proximas", "2026-12-15T10:00"]);
  m.r("fecharFolha()");
  m.abrir("s");
  await m.tri("referencia"); m.r(`ACOES_DESTINO["dest-rota"]({ p: "t", v: "saude" })`);
  await m.tri("mais");
  assert.deepEqual([m.ver("s").lista, m.ver("s").rota], ["referencia", "saude"]);
});

test("Mais detalhes em Tem dia e hora: dia sem hora grava so o dia; nunca um quando so com o dia", async () => {
  const m = carregar(); m.abrir();
  await m.tri("agendar"); m.escrever({ "t-dia": "2026-12-15", "t-hora": "" });
  await m.tri("mais");
  const it = m.ver();
  assert.deepEqual([it.lista, it.dia, it.quando], ["proximas", "2026-12-15", null]);
});

/* ---------- a dica da grade e o ouvinte ---------- */
test("dica da grade na triagem le o dia e a hora e usa o contexto escolhido", async () => {
  const m = carregar(); m.abrir();
  await m.tri("agendar");
  m.escrever({ "t-dia": "2026-12-10", "t-hora": "13:00" });
  m.r("atualizarAvisoDaGrade()");
  assert.match(m.el("t-grade").textContent, /^13:00 cai em Escola e almoço/);
  m.r(`folhaAtual.Tr.ctxs = ["carro"]`);
  m.r("atualizarAvisoDaGrade()");
  assert.equal(m.el("t-grade").textContent, "");
  m.r(`folhaAtual.Tr.ctxs = []`);
  m.escrever({ "t-dia": "2026-12-10", "t-hora": "" });
  m.r("atualizarAvisoDaGrade()");
  assert.deepEqual([m.el("t-grade").textContent, m.el("t-grade").hidden], ["", true], "sem hora, sem dica");
  assert.match(readFileSync(new URL("acoes.js", RAIZ), "utf8"), /\^\(e-quando\|t-dia\|t-hora\)\$/);
});

/* ---------- textos de ajuda ---------- */
test("os controles novos tem ?", async () => {
  const m = carregar(); m.abrir();
  assert.ok(m.r("Array.isArray(AJUDA.maisdetalhes) && AJUDA.maisdetalhes[1].length > 20"));
  for (const o of ["hoje", "proximas", "aguardando", "agendar", "referencia"]) {
    await m.tri(o);
    assert.ok(m.html().includes('data-ajuda="maisdetalhes"'), o);
    await m.tri("voltar");
  }
  await m.tri("hoje");
  assert.ok(m.html().includes('data-ajuda="contexto"'));
  await m.tri("agendar");
  assert.ok(m.html().includes('data-ajuda="lembrete"') || m.html().includes('data-ajuda="dia"'));
});

/* ---------- revisao geral: item decidido em outro aparelho e Confirmar enquanto grava ---------- */
test("item decidido em outro aparelho com a folha aberta: nada e gravado e nada vaza para o proximo", async () => {
  const m = carregar(); m.item("b"); m.abrir("a");
  await m.tri("hoje");
  m.r(`folhaAtual.Tr.bloco = "h1430"; folhaAtual.Tr.sapo = true; folhaAtual.Tr.ctxs = ["pc"]`);
  m.r(`PV.itens.get("a").lista = "lixo"`);  // outro aparelho jogou fora
  const antes = gravados(m);
  await m.tri("hoje-ok");
  assert.equal(gravados(m), antes, "nao grava no item que ja saiu da entrada");
  assert.equal(m.r("__ch.filter(c => c[0] === 'brinde').pop()[1]"), "Este item já foi decidido em outro aparelho.");
  assert.deepEqual(m.r("[folhaAtual.Tr.passo, folhaAtual.Tr.bloco, folhaAtual.Tr.sapo, folhaAtual.Tr.ctxs]"), ["raiz", "", false, []]);
  assert.equal(m.r("folhaAtual.Tr.atual"), "b", "segue para o proximo, no passo 1");
  // apagado de vez em outro aparelho: o mesmo
  const n = carregar(); n.abrir("a"); await n.tri("aguardando"); n.r(`PV.itens.delete("a")`);
  await n.tri("aguardando-ok");
  assert.equal(gravados(n), 0);
  assert.equal(n.r("folhaAtual.Tr.passo"), "raiz");
});

test("enquanto grava (Google Agenda demorando), outro toque nao grava de novo", async () => {
  const m = carregar(); m.abrir("a");
  await m.tri("proximas");
  m.r("folhaAtual.Tr.gravando = true");
  await m.tri("proximas-ok");
  assert.equal(gravados(m), 0);
  m.r("folhaAtual.Tr.gravando = false");
  await m.tri("proximas-ok");
  assert.equal(gravados(m), 1);
  assert.equal(m.r("folhaAtual.Tr.gravando"), false);
});

/* ---------- importante, sem data certa ---------- */
test("importante: a escolha aparece com a sub-linha e o passo 2 traz Fazer ate (hoje + 3 dias), Milhas 500 e Onde", async () => {
  const m = carregar(); m.abrir();
  assert.ok(m.html().includes("Fazer o quanto antes"));
  await m.tri("importante");
  const h = m.html();
  assert.equal(m.r("folhaAtual.Tr.passo"), "importante");
  assert.ok(h.includes("Fazer até") && h.includes('id="t-prazo"') && h.includes('value="2026-12-13"') && h.includes('data-ajuda="importante"'));
  assert.ok(h.includes('data-acao="dest-milhas" data-p="t" data-v="500" aria-pressed="true"') && h.includes('data-acao="tri-ctx"'));
  assert.ok(!h.includes("dest-rota") && !h.includes("t-prazo-hora"));
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
});

test("importante: Confirmar grava proximas, 500 milhas, o prazo e o contexto; sem hoje", async () => {
  const m = carregar(); m.abrir();
  await m.tri("importante");
  m.r(`folhaAtual.Tr.ctxs = ["rua"]`);
  m.escrever({ "t-prazo": "2026-12-13" });
  await m.tri("importante-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.milhas, it.prazo, it.contexto, it.hoje], ["proximas", 500, "2026-12-13", "rua", undefined]);
  assert.equal(m.r("folhaAtual.Tr.passo"), "raiz");
});

test("importante: a data pode mudar, e as milhas tambem", async () => {
  const m = carregar(); m.abrir();
  await m.tri("importante");
  m.r(`ACOES_DESTINO["dest-milhas"]({ p: "t", v: "250" })`);
  m.escrever({ "t-prazo": "2026-12-20" });
  await m.tri("importante-ok");
  assert.deepEqual([m.ver().milhas, m.ver().prazo], [250, "2026-12-20"]);
});

test("importante: data vazia nao grava e avisa; desmarcar as milhas ainda grava 500", async () => {
  const m = carregar(); m.abrir();
  await m.tri("importante");
  m.escrever({ "t-prazo": "" });
  await m.tri("importante-ok");
  assert.equal(m.ver().lista, "entrada");
  assert.equal(gravados(m), 0);
  assert.ok(m.r("__ch.some(c => c[0] === 'brinde' && c[1].includes('data'))"));
  assert.equal(m.r("folhaAtual.Tr.passo"), "importante");
  m.r(`ACOES_DESTINO["dest-milhas"]({ p: "t", v: "500" })`);  // desmarca
  m.escrever({ "t-prazo": "2026-12-14" });
  await m.tri("importante-ok");
  assert.deepEqual([m.ver().lista, m.ver().milhas], ["proximas", 500]);
});

test("importante: Mais detalhes guarda e abre a Ficha; Voltar nao grava", async () => {
  const m = carregar(); m.abrir("a");
  await m.tri("importante");
  m.escrever({ "t-prazo": "2026-12-15" });
  await m.tri("mais");
  assert.deepEqual([m.ver().lista, m.ver().prazo, m.ver().milhas], ["proximas", "2026-12-15", 500]);
  const n = carregar(); n.abrir("b");
  await n.tri("importante"); await n.tri("voltar");
  assert.equal(n.ver("b").lista, "entrada"); assert.equal(gravados(n), 0);
});

test("importante: o prazo de um item nao vaza para o proximo", async () => {
  const m = carregar(); m.abrir("a"); m.item("b");
  await m.tri("importante");
  m.escrever({ "t-prazo": "2026-12-20" });
  await m.tri("importante-ok");
  await m.tri("importante");
  assert.ok(m.html().includes('value="2026-12-13"'));
});

/* ---------- um agente de IA pode fazer ---------- */
test("agente de IA: a escolha tem a sub-linha e o passo 2 traz Agente, O pedido, Prazo e Ja mandei", async () => {
  const m = carregar(); m.abrir("a", { nota: "com detalhes" });
  assert.ok(m.html().includes("Você manda e acompanha"));
  m.r(`PV.itens.set("z", { id: "z", titulo: "x", lista: "proximas", ia: { estado: "com", agente: "Claude" }, mudado: 5 })`);
  await m.tri("ia");
  const h = m.html();
  assert.equal(m.r("folhaAtual.Tr.passo"), "ia");
  for (const t of ['id="t-agente"', 'id="t-pedido"', 'id="t-prazo"', 'id="t-mandei"', "Já mandei", "Pagar boleto a" + String.fromCharCode(10, 10) + "com detalhes", 'data-acao="tri-agente" data-v="Claude"', 'data-ajuda="ia"']) assert.ok(h.includes(t), t);
  assert.deepEqual(Object.values(botoes(h)), [true, true, true]);
});

test("agente de IA: Confirmar sem Ja mandei vai para Para mandar, com o prazo e o pedido escrito", async () => {
  const m = carregar(); m.abrir();
  await m.tri("ia");
  m.escrever({ "t-agente": "Claude", "t-pedido": "Faça o resumo", "t-prazo": "2026-12-20", "t-mandei": false });
  await m.tri("ia-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.prazo, it.ia.estado, it.ia.agente, it.ia.pedido, it.ia.ajustes], ["proximas", "2026-12-20", "mandar", "Claude", "Faça o resumo", []]);
  assert.equal(m.r("folhaAtual.Tr.passo"), "raiz");
});

test("agente de IA: Ja mandei vai direto para Com o agente, com quem = agente; sem agente nao grava", async () => {
  const m = carregar(); m.abrir();
  await m.tri("ia");
  m.escrever({ "t-agente": "", "t-pedido": "x", "t-prazo": "", "t-mandei": true });
  await m.tri("ia-ok");
  assert.equal(m.ver().lista, "entrada"); assert.equal(gravados(m), 0);
  assert.ok(m.r("__ch.some(c => c[0] === 'brinde' && c[1].includes('agente'))"));
  m.escrever({ "t-agente": "ChatGPT", "t-pedido": "", "t-prazo": "", "t-mandei": true });
  await m.tri("ia-ok");
  const it = m.ver();
  assert.deepEqual([it.lista, it.quem, it.ia.estado, it.ia.pedido, it.prazo], ["aguardando", "ChatGPT", "com", "Pagar boleto", undefined]);
});

test("agente de IA: Voltar nao grava; Mais detalhes guarda e abre a Ficha", async () => {
  const n = carregar(); n.abrir("b");
  await n.tri("ia"); await n.tri("voltar");
  assert.equal(n.ver("b").lista, "entrada"); assert.equal(gravados(n), 0);
  const m = carregar(); m.abrir();
  await m.tri("ia"); m.escrever({ "t-agente": "Claude", "t-pedido": "p", "t-mandei": false });
  await m.tri("mais");
  assert.deepEqual([m.ver().lista, m.ver().ia.estado], ["proximas", "mandar"]);
});

test("importante: tocar de novo na milha escolhida nao a desliga, e o que grava e o que a tela mostra", async () => {
  const m = carregar(); m.abrir();
  await m.tri("importante");
  m.r(`ACOES_DESTINO["dest-milhas"]({ p: "t", v: "500" })`);
  assert.equal(m.r("folhaAtual.Tr.milhas"), 500);
});
test("agente de IA: o pedido que ficou igual ao padrao acompanha o titulo editado", async () => {
  const m = carregar(); m.abrir("a", { nota: "detalhe" });
  m.escrever({ "t-titulo": "Pagar boleto a" });
  await m.tri("ia");
  m.escrever({ "t-titulo": "Titulo novo", "t-agente": "Claude", "t-pedido": "Pagar boleto a\n\ndetalhe", "t-mandei": false });
  await m.tri("ia-ok");
  assert.equal(m.ver().ia.pedido, "Titulo novo\n\ndetalhe");
  const n = carregar(); n.abrir("a", { nota: "detalhe" });
  await n.tri("ia");
  n.escrever({ "t-titulo": "Titulo novo", "t-agente": "Claude", "t-pedido": "Meu pedido", "t-mandei": false });
  await n.tri("ia-ok");
  assert.equal(n.ver().ia.pedido, "Meu pedido");
});
