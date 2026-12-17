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
