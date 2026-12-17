// A parte "Mapa" de Planos (src/telas-mapa.js): a arvore de mapa.js desenhada, com os galhos lembrados no aparelho.
// Aqui `esc` e a fabrica de escalas do apoio (esc("e1") -> { id, nome: "Escala e1", feita: false }), nao o escape de HTML.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIM, carregar, esc } from "./apoio-telas.mjs";

const J = JSON.stringify;
const semTags = h => h.replace(/<[^>]+>/g, "");
const lista = (m, sub) => m.r(`T.planoAberto = null; T.subs.planos = ${J(sub)}; telaPlanos()`);
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const guarda = (inicial = {}) => {
  const mem = new Map(Object.entries(inicial));
  return { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), mem };
};
const linha = (h, chave) => new RegExp(`<div class="mp-linha[^"]*" data-chave="${chave.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>(.*?)</div>`, "s").exec(h);
const ligar = (plano, escala) => ({ chega: [{ plano, escala }] });
const MUNDO = () => ({
  planos: [{ id: "P", destino: "Plano P", rota: "trabalho", escalas: [esc("e1", { feita: true }), esc("e2"), esc("e3")] },
    { id: "Q", destino: "Plano Q", rota: "trabalho", escalas: [esc("e1")] },
    { id: "V", destino: "Voo V", rota: "trabalho", ...ligar("P", "e2") },
    { id: "Z", destino: "Pousou", rota: "saude", estado: "pousou" }],
  itens: [{ id: "t1", titulo: "Tarefa um", lista: "proximas", plano: "P", escala: "e2" }, { id: "s1", titulo: "Passo solto", lista: "passo", plano: "P", escala: "e2" },
    { id: "pa", titulo: "No patio", lista: "proximas", plano: null }],
});

test("Mapa: quinta pilula em Planos; Torre com os totais; rotas abertas e planos fechados por padrao", () => {
  const m = carregar(MUNDO());
  const h = lista(m, "mapa");
  assert.match(h, /data-acao="planos-sub" data-v="mapa" aria-pressed="true">Mapa</);
  assert.match(h, /<header class="mp-torre">/);
  assert.ok(semTags(/<header class="mp-torre">.*?<\/header>/s.exec(h)[0]).includes("TORRE · 3 planos no ar · 1 no pátio"), semTags(h).slice(0, 200));
  assert.match(h, /data-acao="mapa-fechar-tudo"/);
  assert.match(h, /data-ajuda="mapa"/);
  assert.match(h, /data-acao="mapa-galho" data-chave="r:trabalho" aria-expanded="true" aria-label="Fechar Trabalho"/);
  assert.match(h, /data-acao="mapa-galho" data-chave="r:trabalho\/p:P" aria-expanded="false" aria-label="Abrir Plano P"/);
  assert.ok(!h.includes("r:trabalho/p:P/e:e1"), "as escalas de um plano fechado nao se desenham");
  assert.match(semTags(h), /Trabalho · 3 planos no ar/);
  assert.match(semTags(h), /Pátio · 1 tarefa fora de plano/);
  assert.match(semTags(h), /Pousados · 1/);
});

test("Mapa: progresso do plano: bolinhas, aviao na da vez, placar e texto para leitor de tela", () => {
  const m = carregar(MUNDO());
  const h = lista(m, "mapa");
  const rota = /<span class="mp-rota" role="img" aria-label="([^"]*)">(.*?)<\/span><span class="mp-placar mono">([^<]*)<\/span>/s.exec(linha(h, "r:trabalho/p:P")[1]);
  assert.equal(rota[1], "1 de 3 escalas, a próxima é Escala e2");
  assert.equal(rota[3], "1/3");
  const bolas = rota[2].match(/<i class="mp-b[^"]*">/g);
  assert.equal(bolas.length, 3);
  assert.deepEqual(bolas, ['<i class="mp-b feita">', '<i class="mp-b vez">', '<i class="mp-b">']);
  assert.match(rota[2], /<i class="mp-b vez"><svg/);
  assert.match(semTags(linha(h, "r:trabalho/p:Q")[1]), /0\/1/);
  /* sem escalas */
  const n = carregar({ planos: [{ id: "A", destino: "A", rota: "trabalho", ...ligar("B", null) }, { id: "B", destino: "B", rota: "trabalho" }, { id: "C", destino: "C", rota: "trabalho", ...ligar("B", null) }] });
  assert.match(semTags(lista(n, "mapa")), /sem escalas · 2 conexões/);
  const u = carregar({ planos: [{ id: "B", destino: "B", rota: "trabalho" }, { id: "C", destino: "C", rota: "trabalho", ...ligar("B", null) }] });
  assert.match(semTags(lista(u, "mapa")), /sem escalas · 1 conexão/);
  /* tudo feito */
  const f = carregar({ planos: [{ id: "F", destino: "F", rota: "trabalho", escalas: [esc("a", { feita: true }), esc("b", { feita: true })] }] });
  assert.match(lista(f, "mapa"), /aria-label="2 de 2 escalas, todas feitas"/);
});

test("Mapa: tocar no galho abre e fecha e fica lembrado no aparelho", () => {
  const ls = guarda();
  const m = carregar({ ...MUNDO(), globais: { localStorage: ls } });
  assert.ok(!lista(m, "mapa").includes("r:trabalho/p:P/e:e2"));
  toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
  const h = m.r("telaMapa()");
  assert.match(h, /data-chave="r:trabalho\/p:P" aria-expanded="true"/);
  assert.match(h, /mp-linha mp-escala" data-chave="r:trabalho\/p:P\/e:e2"/);
  assert.match(h, /<span class="etq ver">feita<\/span>/);
  assert.deepEqual(JSON.parse(ls.mem.get("pv:mapa")), { "r:trabalho/p:P": true });
  toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
  assert.ok(!m.r("telaMapa()").includes("r:trabalho/p:P/e:e2"));
  toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
  /* outra pagina, o mesmo aparelho */
  const outra = carregar({ ...MUNDO(), globais: { localStorage: ls } });
  assert.match(lista(outra, "mapa"), /data-chave="r:trabalho\/p:P" aria-expanded="true"/);
  /* dentro de uma escala aberta: o rotulo das conexoes, as tarefas e o passo do plano */
  toque(outra, "mapa-galho", { chave: "r:trabalho/p:P/e:e2" });
  const e = outra.r("telaMapa()");
  assert.match(e, /<p class="mp-rotulo" style="--nivel:3">Conexões que chegam aqui<\/p>/);
  assert.ok(e.indexOf("mp-rotulo") < e.indexOf('data-chave="r:trabalho/p:P/e:e2/p:V"'));
  assert.match(linha(e, "r:trabalho/p:P/e:e2/i:s1")[0], /class="mp-linha mp-item mp-passo-plano"/);
  assert.match(linha(e, "r:trabalho/p:P/e:e2/i:s1")[0], /passo do plano/);
  assert.ok(e.indexOf("e2/i:t1") < e.indexOf("e2/i:s1"), "o passo do plano vem depois das tarefas");
  assert.equal((e.match(/mp-rotulo/g) || []).length, 1);
});

test("Mapa: lixo ou nada no armazenamento nao quebra (padrao)", () => {
  for (const ruim of ["{x", "7", "null", "[1]", '"a"']) {
    const ls = guarda({ "pv:mapa": ruim });
    const m = carregar({ ...MUNDO(), globais: { localStorage: ls } });
    assert.match(lista(m, "mapa"), /data-chave="r:trabalho" aria-expanded="true"/, ruim);
    toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
    assert.match(m.r("telaMapa()"), /data-chave="r:trabalho\/p:P" aria-expanded="true"/, ruim);
  }
  const quebrado = { getItem() { throw new Error("sem acesso"); }, setItem() { throw new Error("sem acesso"); } };
  const m = carregar({ ...MUNDO(), globais: { localStorage: quebrado } });
  assert.match(lista(m, "mapa"), /data-chave="r:trabalho" aria-expanded="true"/);
  toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
  assert.match(m.r("telaMapa()"), /data-chave="r:trabalho\/p:P" aria-expanded="true"/);
  toque(m, "mapa-galho", { chave: "r:trabalho" });  // a rota estava aberta por padrao: fecha
  assert.match(m.r("telaMapa()"), /data-chave="r:trabalho" aria-expanded="false"/);
  /* sem localStorage nenhum */
  const s = carregar(MUNDO());
  assert.match(lista(s, "mapa"), /data-chave="r:trabalho" aria-expanded="true"/);
});

test("Mapa: guarda so as 400 escolhas mais recentes", () => {
  const ls = guarda();
  const m = carregar({ globais: { localStorage: ls } });
  m.r('for (let k = 0; k < 450; k++) mpLembrar("c" + k, k % 2 === 0)');
  const guardado = JSON.parse(ls.mem.get("pv:mapa")), chaves = Object.keys(guardado);
  assert.equal(chaves.length, 400);
  assert.equal(chaves[0], "c50"); assert.equal(chaves[399], "c449");
  m.r('mpLembrar("c60", true)');
  assert.equal(Object.keys(JSON.parse(ls.mem.get("pv:mapa"))).pop(), "c60");
});

test("Mapa: seta abre plano, ficha e lista; tarefa sem passos abre pela linha", () => {
  const m = carregar({ ...MUNDO(), itens: [...MUNDO().itens, { id: "u1", titulo: "Um dia", lista: "umdia", plano: null }, { id: "n1", titulo: "Nota", lista: "referencia", plano: null }, { id: "c1", titulo: "Caixa", lista: "entrada", plano: null }, { id: "a1", titulo: "Espera", lista: "aguardando", plano: null }] });
  for (const c of ["pousados", "patio", "patio/l:proximas", "patio/l:umdia", "patio/l:referencia", "patio/l:entrada", "patio/l:aguardando", "r:trabalho/p:P", "r:trabalho/p:P/e:e2"]) m.r(`mpLembrar(${J(c)}, true)`);
  const h = m.r("telaMapa()");
  assert.match(h, /<button type="button" class="mp-abrir" data-acao="mapa-abrir" data-tipo="plano" data-id="P" aria-label="Abrir Plano P">›<\/button>/);
  assert.match(h, /<button type="button" class="mp-galho mp-folha" data-acao="mapa-abrir" data-tipo="item" data-id="t1">/);
  assert.match(h, /<button type="button" class="mp-galho mp-folha" data-acao="mapa-abrir" data-tipo="plano" data-id="Z">/);  // pousado: folha
  assert.match(h, /data-acao="mapa-abrir" data-tipo="lista" data-id="proximas" aria-label="Abrir Próximas ações"/);
  toque(m, "mapa-abrir", { tipo: "plano", id: "P" });
  assert.equal(m.r("T.planoAberto"), "P");
  m.r("T.planoAberto = null");
  toque(m, "mapa-abrir", { tipo: "item", id: "t1" });
  assert.equal(m.r("folhaAtual.id"), "t1");
  m.r("fecharTodasAsFolhas()");
  toque(m, "mapa-abrir", { tipo: "lista", id: "proximas" });
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.acoes")], ["acoes", "proximas"]);
  toque(m, "mapa-abrir", { tipo: "lista", id: "umdia" });
  assert.equal(m.r("T.subs.acoes"), "umdia");
  toque(m, "mapa-abrir", { tipo: "lista", id: "referencia" });
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.memoria")], ["memoria", "anotacoes"]);
  toque(m, "mapa-abrir", { tipo: "lista", id: "entrada" });
  assert.equal(m.r("T.rota"), "entrada");
});

test("Mapa: o Plano apagado nao tem seta de abrir", () => {
  const m = carregar({ planos: [], itens: [{ id: "x", titulo: "Orfa", lista: "proximas", plano: "sumiu" }] });
  m.r("PV.leuEm = Date.now()"); m.r('mpLembrar("patio", true)');
  const h = m.r("telaMapa()");
  assert.match(h, /data-chave="patio\/l:apagado"/);
  assert.ok(!/data-tipo="lista" data-id="apagado"/.test(h));
});

test("Mapa: filtro e Fechar tudo", () => {
  const m = carregar(MUNDO());
  assert.equal(lista(m, "mapa").includes('data-chave="r:saude"'), true);
  toque(m, "mapa-filtro", { v: "saude" });
  const h = m.r("telaMapa()");
  assert.match(h, /data-acao="mapa-filtro" data-v="saude" aria-pressed="true"/);
  assert.ok(h.includes('data-chave="r:saude"') && !h.includes('data-chave="r:trabalho"'));
  toque(m, "mapa-filtro", { v: "inexistente" });
  assert.equal(m.r("MP.filtro"), "");
  assert.match(m.r("telaMapa()"), /data-acao="mapa-filtro" data-v="" aria-pressed="true">Tudo</);
  toque(m, "mapa-galho", { chave: "r:trabalho/p:P" });
  toque(m, "mapa-fechar-tudo");
  const f = m.r("telaMapa()");
  assert.match(f, /data-chave="r:trabalho" aria-expanded="false"/);
  assert.ok(!f.includes("r:trabalho/p:P"));
  assert.match(m.r("mpAberto('r:trabalho/p:P')") + "", /false/);
});

test("Mapa: nada no ar", () => {
  const m = carregar({});
  const h = lista(m, "mapa");
  assert.match(h, /<div class="vazio"><b>Nada no ar<\/b><p>Quando houver planos no ar ou tarefas abertas, elas aparecem aqui\.<\/p>/);
  assert.match(h, /data-acao="mapa-fechar-tudo"/);
});

test("Mapa: titulos e ids com HTML saem escapados no texto, no aria-label, no data-chave e no data-id", () => {
  const ID = 'x"><img src=x onerror=1>', IDE = "x&quot;&gt;&lt;img src=x onerror=1&gt;";
  const m = carregar({
    planos: [{ id: ID, destino: "Plano " + RUIM, rota: "trabalho", escalas: [esc("e1", { nome: "Escala " + RUIM })] }],
    itens: [{ id: "t1" + ID, titulo: "Tarefa " + RUIM, lista: "proximas", plano: ID, escala: "e1" }, { id: "t2", titulo: "Solta " + RUIM, lista: "proximas", plano: null }],
  });
  m.r("rotas = () => [{ id: 'trabalho', nome: " + J("Rota " + RUIM) + " }]");
  m.r('for (const c of mapaChaves(mapaArvore(""))) mpLembrar(c, true)');
  const h = m.r("telaMapa()");
  assert.ok(!h.includes("<img src=x"), "HTML solto na tela");
  assert.ok(h.includes("&lt;img src=x"));
  assert.match(linha(h, "r:trabalho")[0], /Rota &quot;&gt;&lt;img src=x onerror=1&gt;/, "o nome da rota chegou escapado");
  assert.match(h, /Escala 1 · Escala &quot;&gt;&lt;img/, "a escala chegou escapada");
  assert.ok(h.includes(`data-chave="r:trabalho/p:${IDE}"`), "data-chave escapado");
  assert.ok(h.includes(`data-id="${IDE}"`), "data-id escapado");
  assert.ok(h.includes(`aria-label="Abrir Plano &quot;&gt;&lt;img`), "aria-label escapado");
  assert.ok(h.includes(`/i:t1${IDE}"`), "id da tarefa escapado");
});

test("Mapa: acender a linha do alvo depois do desenho, uma vez so", () => {
  const m = carregar(MUNDO());
  m.r(`var __classes = [], __rolou = [], __esperas = [];
    document.querySelectorAll = () => [{ dataset: { chave: "outra" }, classList: { add() {}, remove() {} } },
      { dataset: { chave: "r:trabalho/p:P" }, scrollIntoView: o => __rolou.push(o), classList: { add: c => __classes.push("+" + c), remove: c => __classes.push("-" + c) } }];
    requestAnimationFrame = fn => fn();
    var __st = setTimeout; setTimeout = (fn, ms) => { __esperas.push(ms); return 0; };
    MP.alvo = "r:trabalho/p:P"; telaMapa();`);
  assert.equal(m.r("MP.alvo"), null);
  assert.deepEqual(m.r("__rolou"), [{ block: "center", behavior: "smooth" }]);
  assert.deepEqual(m.r("__classes"), ["+mp-acesa"]);
  assert.deepEqual(m.r("__esperas"), [2000]);
  m.r("telaMapa()");
  assert.deepEqual(m.r("__rolou.length"), 1);
});

/* ---------- 4.5: da tarefa e do plano ao galho ---------- */
const MUNDO_FICHA = (extra = {}) => ({
  planos: [{ id: "F", destino: "Final F", rota: "trabalho", final: true, escalas: [] },
    { id: "P", destino: "Plano P", rota: "trabalho", ...ligar("F", null), escalas: [esc("e1"), esc("e2")] }],
  itens: [{ id: "t", titulo: "Tarefa mae", lista: "proximas", plano: "P", escala: "e2" },
    { id: "t1", titulo: "Passo um", lista: "proximas", plano: null, escala: null, pai: "t" },
    { id: "t2", titulo: "Passo dois", lista: "proximas", plano: null, escala: null, pai: "t" }, ...(extra.itens || [])],
});
const caminhoDe = h => (/<nav class="mp-caminho".*?<\/nav>/s.exec(h) || [""])[0];

test("ficha: caminho rota > planos de cima > plano > Escala N > mae > esta tarefa; cada pedaco abre o que nomeia", async () => {
  const m = carregar(MUNDO_FICHA());
  m.r('abrirEdicao("t1")');
  const nav = caminhoDe(m.html());
  assert.match(nav, /aria-label="Caminho desta tarefa"/);
  const txt = semTags(nav).replace(/\s+/g, " ");
  const pos = ["Trabalho", "Final F", "Plano P", "Escala 2", "Tarefa mae", "esta tarefa"].map(s => txt.indexOf(s));
  assert.ok(pos.every(k => k >= 0) && pos.every((k, i) => !i || k > pos[i - 1]), txt);
  assert.match(nav, /<span aria-hidden="true">›<\/span>/);
  assert.match(nav, /data-acao="ficha-caminho" data-id="t1" data-v="rota" data-rota="trabalho"/);
  assert.match(nav, /data-v="plano" data-plano="F"/);
  assert.match(nav, /data-v="escala" data-plano="P" data-escala="e2"/);
  assert.match(nav, /data-v="mae"/);
  assert.match(nav, /<span aria-current="page">esta tarefa<\/span>/);
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-caminho"]({ id: "t1", v: "rota", rota: "trabalho" })');
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.planos"), m.r("MP.filtro"), m.r("folhaAtual")], ["planos", "mapa", "trabalho", null]);
  m.r('abrirEdicao("t1")');
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-caminho"]({ id: "t1", v: "plano", plano: "P" })');
  assert.deepEqual([m.r("T.planoAberto"), m.r("folhaAtual")], ["P", null]);
  m.r('abrirEdicao("t1")');
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-caminho"]({ id: "t1", v: "mae" })');
  assert.equal(m.r("folhaAtual.id"), "t");
});

test("ficha: o caminho da escala abre o plano e rola ate a escala depois do desenho", async () => {
  const m = carregar(MUNDO_FICHA());
  m.r(`var __rolou = []; document.getElementById = (f => id => { const el = f(id); if (id === "escala-e2") el.scrollIntoView = o => __rolou.push(o); return el; })(document.getElementById);
    requestAnimationFrame = fn => fn();`);
  m.r('abrirEdicao("t")');
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-caminho"]({ id: "t", v: "escala", plano: "P", escala: "e2" })');
  assert.equal(m.r("T.planoAberto"), "P");
  assert.deepEqual(m.r("__rolou"), [{ behavior: "smooth", block: "center" }]);
});

test("ficha: sem plano, sem caminho; a lista de Ligacoes tem o Ver no mapa sempre e o processo uma vez so", () => {
  const m = carregar({ itens: [{ id: "x", titulo: "Solta", lista: "proximas", plano: null }] });
  m.r('abrirEdicao("x")');
  assert.ok(!m.html().includes("mp-caminho"));
  assert.match(m.html(), /<ul class="mp-ligacoes">.*data-acao="ficha-ver-no-mapa" data-id="x"/s);
  const m2 = carregar({ ...MUNDO_FICHA(), processos: [{ id: "ab", titulo: "Conta PJ" }] });
  m2.r('PV.itens.get("t").processo = "ab"');
  m2.r('abrirEdicao("t")');
  const h = m2.html();
  assert.equal(h.split('data-acao="ficha-abrir-processo"').length - 1, 1);
  assert.match(h, /data-acao="ficha-abrir-processo" data-id="t" aria-label="Abrir o processo Conta PJ"/);
  assert.ok(h.indexOf("ficha-abrir-processo") < h.indexOf("ficha-ver-no-mapa"), "o Ver no mapa fecha a lista");
  assert.ok(h.indexOf('class="mp-ligacoes"') < h.indexOf('id="e-plano"'), "a lista vem antes do campo do plano");
});

test("ficha: Ligacoes lista plano com bolinhas, Escala N de M, mae, passos abertos e processo; passo abre a propria ficha", async () => {
  const m = carregar(MUNDO_FICHA());
  m.r('abrirEdicao("t")');
  const ul = /<ul class="mp-ligacoes">.*?<\/ul>/s.exec(m.html())[0];
  assert.match(ul, /data-acao="ficha-caminho" data-id="t" data-v="plano" data-plano="P"/);
  assert.match(ul, /class="mp-rota"/);
  assert.match(semTags(ul), /Escala 2 de 2 · Escala e2/);
  assert.match(semTags(ul), /Passos · 2 abertos/);
  assert.match(ul, /data-acao="ficha-abrir-ligado" data-id="t" data-alvo="t1"/);
  assert.match(ul, /data-acao="ficha-abrir-ligado" data-id="t" data-alvo="t2"/);
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-abrir-ligado"]({ id: "t", alvo: "t1" })');
  assert.equal(m.r("folhaAtual.id"), "t1");
  assert.match(m.html(), /data-acao="ficha-abrir-mae" data-id="t1"/);
  const ul2 = /<ul class="mp-ligacoes">.*?<\/ul>/s.exec(m.html())[0];
  assert.match(ul2, /data-acao="ficha-abrir-mae" data-id="t1"/);
  assert.match(m.html(), /<details class="dobra" id="fx-ligacoes-t1" open>/, "a secao Ligacoes abre quando ha mae ou passos");
});

test("Ver no mapa: abre Planos > Mapa com o galho aberto e acende a linha; filtro volta para Tudo", async () => {
  const m = carregar(MUNDO_FICHA());
  m.r('MP.filtro = "saude"; abrirEdicao("t")');
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-ver-no-mapa"]({ id: "t" })');
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.planos"), m.r("MP.filtro"), m.r("folhaAtual"), m.r("T.planoAberto")], ["planos", "mapa", "", null, null]);
  const alvo = m.r("MP.alvo");
  assert.ok(alvo.endsWith("/i:t"), alvo);
  const cs = alvo.split("/");
  for (let k = 1; k < cs.length; k++) assert.equal(m.r(`mpAberto(${J(cs.slice(0, k).join("/"))})`), true, cs.slice(0, k).join("/"));
  assert.ok(m.r("telaMapa()").includes(`data-chave="${alvo}"`));
});

test("Ver no mapa: concluida, no lixo ou de rascunho -> aviso 'Isto não está no mapa' e nada muda; de plano pousado -> a linha do plano em Pousados", () => {
  const m = carregar({ planos: [{ id: "Z", destino: "Pousou", rota: "saude", estado: "pousou", escalas: [esc("e1")] }],
    itens: [{ id: "c", titulo: "Feita", lista: "feito", plano: null, feitoEm: 5 }, { id: "l", titulo: "Lixo", lista: "lixo", plano: null },
      { id: "z", titulo: "No pousado", lista: "proximas", plano: "Z", escala: "e1" }] });
  m.r('T.rota = "hoje"; T.subs.planos = "planos"');
  for (const id of ["c", "l"]) {
    assert.equal(m.r(`verNoMapa({ tipo: "item", id: ${J(id)} })`), false);
  }
  assert.deepEqual(m.r("__brindes"), ["Isto não está no mapa", "Isto não está no mapa"]);
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.planos"), m.r("MP.alvo")], ["hoje", "planos", null]);
  assert.equal(m.r('verNoMapa({ tipo: "item", id: "z" })'), true);
  assert.match(m.r("MP.alvo"), /\/p:Z$/);
  assert.equal(m.r('verNoMapa({ tipo: "plano", id: "nao-existe" })'), false);
});

test("tela do plano: botao Ver no mapa no cabecalho leva ao plano no Mapa", () => {
  const m = carregar(MUNDO_FICHA());
  m.r('abrirPlano("P")');
  const h = m.r("telaPlano(PV.planos.get('P'))");
  assert.match(h, /<span class="av-botoes"><button type="button" class="bt" data-acao="plano-ver-no-mapa">.*?Ver no mapa<\/button><button type="button" class="bt" data-acao="editar-plano">/s);
  m.semTrava();
  m.r('ACOES["plano-ver-no-mapa"]({})');
  assert.deepEqual([m.r("T.subs.planos"), m.r("T.planoAberto")], ["mapa", null]);
  assert.match(m.r("MP.alvo"), /\/p:P$/);
});

test("caminho e ligacoes escapam titulos com HTML", () => {
  const m = carregar({
    planos: [{ id: "F", destino: "Final " + RUIM, rota: "trabalho", final: true, escalas: [] },
      { id: "P", destino: "Plano " + RUIM, rota: "trabalho", ...ligar("F", null), escalas: [esc("e1", { nome: "Escala " + RUIM })] }],
    itens: [{ id: "t", titulo: "Mae " + RUIM, lista: "proximas", plano: "P", escala: "e1" },
      { id: "t1", titulo: "Passo " + RUIM, lista: "proximas", plano: null, escala: null, pai: "t" }],
  });
  m.r("rotas = () => [{ id: 'trabalho', nome: " + J("Rota " + RUIM) + " }]");
  for (const id of ["t", "t1"]) {
    m.r(`abrirEdicao(${J(id)})`);
    const h = m.html();
    assert.ok(!h.includes("<img src=x"), id);
    assert.ok(h.includes("&lt;img src=x"), id);
  }
});

test("ficha: anotacao tem o Ver no mapa uma vez so, no fim da Pasta, e cai na linha dela no Patio", async () => {
  const m = carregar({ itens: [{ id: "a", titulo: "Anotacao", lista: "referencia", plano: null }] });
  m.r('abrirEdicao("a")');
  const h = m.html();
  assert.equal(h.split('data-acao="ficha-ver-no-mapa"').length - 1, 1);
  assert.ok(!h.includes("mp-ligacoes"), "a secao Ligacoes continua fora da anotacao");
  assert.match(h, /id="fx-onde-a"[^>]*>.*data-acao="ficha-ver-no-mapa" data-id="a">.*Ver no mapa<\/button><\/div><\/div><\/details>/s);
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-ver-no-mapa"]({ id: "a" })');
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.planos"), m.r("folhaAtual")], ["planos", "mapa", null]);
  assert.match(m.r("MP.alvo"), /patio\/l:referencia\/i:a$/);
});

test("Ver no mapa e caminho: se o salvar falha, nada navega", async () => {
  const m = carregar(MUNDO_FICHA());
  m.r('T.rota = "hoje"; T.subs.planos = "planos"; abrirEdicao("t")');
  const antes = () => J([m.r("folhaAtual && folhaAtual.id"), m.r("T.rota"), m.r("T.subs.planos"), m.r("T.planoAberto"), m.r("MP.alvo")]);
  const foto = antes();
  m.r("salvarItem = async () => false");
  for (const [nome, d] of [["ficha-ver-no-mapa", { id: "t" }], ["ficha-caminho", { id: "t", v: "plano", plano: "P" }], ["ficha-caminho", { id: "t", v: "rota", rota: "trabalho" }]]) {
    m.semTrava();
    await m.r(`ACOES[${J(nome)}](${J(d)})`);
    assert.equal(antes(), foto, nome + " " + d.v);
  }
});
