// As folhas "Agora" e "Tempo!" e o timer que carrega a tarefa (src/agora.js, src/folhas.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const campos = {};
  const elemento = () => ({ innerHTML: "", textContent: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const els = {};
  const documento = { body: elemento(), activeElement: null, createElement: elemento,
    getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "ajuda.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "agora.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var desenhar = () => {}; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t, !!f]); };
    var avisarNoSistema = t => { __ch.push(["sistema", t]); };
    var Nativo = { P: null };
    var Banco = { item: it => { __ch.push(["item", copia(it)]); PV.itens.set(it.id, it); }, cfg: p => { __ch.push(["cfg", copia(p)]); PV.cfg = Object.assign({}, PV.cfg, p); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r, campos, html: () => els.folha ? els.folha.innerHTML : "", el: id => els[id] };
}
const tarefa = (mais = {}) => JSON.stringify(Object.assign({ id: "a", titulo: "Pagar boleto", nota: "", lista: "proximas", quando: null, feitoEm: null, fotos: [], criado: 1 }, mais));
const passos = [{ id: "s1", texto: "ligar", feito: null }, { id: "s2", texto: "pagar", feito: 5 }];
const cfgs = r => r("__ch.filter(c => c[0] === 'cfg').map(c => c[1])");
const brindes = r => r("__ch.filter(c => c[0] === 'brinde').map(c => c[1])");
const aberta = r => r("folhaAtual !== null");
const ACAO = (r, nome, d = {}) => r(`botoesMudaramEm = 0; ACOES_AGORA[${JSON.stringify(nome)}](${JSON.stringify(d)})`);

test("agora: 2 min liga o timer com o item", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirAgora("a");`);
  const h = html();
  for (const t of ["Em 2 min", "Definir tempo", "Dividir"]) assert.ok(h.includes(t), t);
  assert.match(h, /data-ajuda="agora"/);
  ACAO(r, "agora-2", { id: "a" });
  const t = cfgs(r).pop().timer;
  assert.equal(t.item, "a");
  assert.equal(t.sub, null);
  assert.equal(t.minutos, 2);
  assert.equal(t.titulo, "Pagar boleto");
  assert.equal(t.fim, r("agora()") + 120000);
  assert.equal(aberta(r), false);
  assert.deepEqual(brindes(r).pop(), "Timer de 2 min ligado.");
});

test("iniciarTimer sem item nem passo guarda nulos; quem chamava antes continua igual", () => {
  const { r } = carregar();
  r(`iniciarTimer(25, "foco")`);
  assert.deepEqual(cfgs(r).pop().timer, { fim: r("agora()") + 25 * 60000, minutos: 25, titulo: "foco", item: null, sub: null });
});

test("definir tempo: pilula dos minutos da tarefa vem marcada; 0 e 601 recusados", () => {
  const { r, html, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ minutos: 25 })}); abrirAgora("a");`);
  ACAO(r, "agora-definir");
  const h = html();
  for (const m of [5, 15, 25, 45, 60]) assert.ok(h.includes(`data-v="${m}"`), "pilula " + m);
  assert.match(h, /data-v="25"[^>]*aria-pressed="true"/);
  assert.match(h, /data-v="15"[^>]*aria-pressed="false"/);
  assert.match(h, /id="a-min"[^>]*value="25"/);
  assert.match(h, /Começar/);
  for (const ruim of ["0", "601", "", "abc", "2.5"]) {
    campos["#a-min"] = { value: ruim };
    r(`botoesMudaramEm = 0; FORMS_AGORA["agora-tempo"]()`);
    assert.equal(cfgs(r).length, 0, "recusou " + ruim);
    assert.equal(aberta(r), true);
  }
  assert.match(brindes(r).pop(), /1 e 600/);
  campos["#a-min"] = { value: "600" };
  r(`botoesMudaramEm = 0; FORMS_AGORA["agora-tempo"]()`);
  assert.equal(cfgs(r).pop().timer.minutos, 600);
  assert.equal(aberta(r), false);
});

test("definir tempo: tocar numa pilula marca so ela e poe o valor no campo; tarefa sem minutos nao marca nenhuma", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ minutos: 7 })}); abrirAgora("a");`);
  ACAO(r, "agora-definir");
  assert.doesNotMatch(html(), /aria-pressed="true"/);
  assert.match(html(), /id="a-min"[^>]*value="7"/);
  ACAO(r, "agora-min", { v: "45" });
  assert.match(html(), /data-v="45"[^>]*aria-pressed="true"/);
  assert.match(html(), /id="a-min"[^>]*value="45"/);
});

test("dividir: fazer este liga o timer com item e sub e o titulo Tarefa › passo", () => {
  const { r, html, campos, el } = carregar();
  r(`PV.itens.set("a", ${tarefa({ subtarefas: passos })}); abrirAgora("a");`);
  ACAO(r, "agora-dividir");
  const h = html();
  assert.match(h, /data-acao="agora-passo"[^>]*data-sub="s1"/);
  assert.doesNotMatch(h, /data-acao="agora-passo"[^>]*data-sub="s2"/);  // passo feito nao tem "Fazer este"
  assert.match(h, /data-acao="sub-marcar"/);
  assert.match(h, /\+ passo/);
  assert.match(h, /Fazer este/);
  // a lista de passos se redesenha dentro desta folha: marcar e adicionar aparecem na hora
  campos["#e-sub-novo"] = { value: "imprimir" };
  r(`botoesMudaramEm = 0; ACOES_SUBTAREFAS["sub-add"]({ id: "a" })`);
  assert.match(el("e-subs").innerHTML, /imprimir/);
  assert.match(el("e-subs").innerHTML, /agora-passo/);
  ACAO(r, "agora-passo", { id: "a", sub: "s1" });
  assert.match(html(), /ligar/);
  assert.match(html(), /id="a-min"/);
  campos["#a-min"] = { value: "15" };
  r(`botoesMudaramEm = 0; FORMS_AGORA["agora-tempo"]()`);
  const t = cfgs(r).pop().timer;
  assert.deepEqual([t.item, t.sub, t.minutos, t.titulo], ["a", "s1", 15, "Pagar boleto › ligar"]);
  assert.equal(aberta(r), false);
});

test("fim do timer com item abre Tempo!; sem item so o brinde", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto", item: "a", sub: null } }; atualizarCronometro();`);
  assert.equal(aberta(r), true);
  assert.match(html(), /Terminou Pagar boleto\?/);
  for (const t of ["Feito", "Mais 5 min", "Ainda não"]) assert.ok(html().includes(t), t);
  assert.match(html(), /data-ajuda="tempo"/);
  assert.equal(cfgs(r).pop().timer, null);
  assert.equal(brindes(r).length, 0);
  // sem item: como sempre
  const b = carregar();
  b.r(`PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "foco", item: null, sub: null } }; atualizarCronometro();`);
  assert.equal(aberta(b.r), false);
  assert.match(brindes(b.r).pop(), /Tempo! “foco”/);
  // item que ja foi concluido: tambem so o brinde
  const c = carregar();
  c.r(`PV.itens.set("a", ${tarefa({ feitoEm: 9 })}); PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "x", item: "a", sub: null } }; atualizarCronometro();`);
  assert.equal(aberta(c.r), false);
  assert.match(brindes(c.r).pop(), /Tempo!/);
  // item que sumiu: so o brinde
  const d = carregar();
  d.r(`PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "x", item: "zzz", sub: null } }; atualizarCronometro();`);
  assert.equal(aberta(d.r), false);
  assert.match(brindes(d.r).pop(), /Tempo!/);
});

test("fim do timer com outra folha aberta: nao a derruba; Tempo! abre quando ela fecha", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  r(`PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto", item: "a", sub: null } }; atualizarCronometro();`);
  assert.equal(r("folhaAtual.E !== undefined"), true);  // continua na ficha
  assert.match(brindes(r).pop(), /Tempo! “Pagar boleto”/);
  r("fecharFolha()");
  assert.match(html(), /Terminou Pagar boleto\?/);
  // se a tarefa foi concluida enquanto isso, nao abre nada
  const c = carregar();
  c.r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a"); PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "x", item: "a", sub: null } }; atualizarCronometro();`);
  c.r(`PV.itens.get("a").feitoEm = 7; fecharFolha()`);
  assert.equal(aberta(c.r), false);
});

test("Tempo!: Feito com sub marca o passo; sem sub conclui; Mais 5 min religa", () => {
  // com sub
  const a = carregar();
  a.r(`PV.itens.set("a", ${tarefa({ subtarefas: [{ id: "s1", texto: "ligar", feito: null }, { id: "s2", texto: "pagar", feito: null }] })}); abrirTempo({ item: "a", sub: "s1", titulo: "Pagar boleto › ligar" });`);
  assert.match(a.html(), /Terminou Pagar boleto › ligar\?/);
  a.r(`botoesMudaramEm = 0; ACOES_AGORA["tempo-feito"]()`);
  const it = a.r(`PV.itens.get("a")`);
  assert.equal(it.subtarefas[0].feito != null, true);
  assert.equal(it.subtarefas[1].feito, null);
  assert.equal(it.feitoEm, null);
  assert.equal(aberta(a.r), false);
  // o ultimo passo conclui a tarefa, com Desfazer
  a.r(`abrirTempo({ item: "a", sub: "s2", titulo: "x" }); botoesMudaramEm = 0; ACOES_AGORA["tempo-feito"]()`);
  assert.equal(a.r(`PV.itens.get("a").feitoEm`) != null, true);
  assert.deepEqual(a.r("__ch.filter(c => c[0] === 'brinde').pop().slice(1)"), ["Todos os passos feitos — tarefa concluída", true]);
  // sem sub
  const b = carregar();
  b.r(`PV.itens.set("a", ${tarefa()}); abrirTempo({ item: "a", sub: null, titulo: "Pagar boleto" }); botoesMudaramEm = 0; ACOES_AGORA["tempo-feito"]()`);
  assert.equal(b.r(`PV.itens.get("a").feitoEm`) != null, true);
  assert.equal(aberta(b.r), false);
  // mais 5 min
  const c = carregar();
  c.r(`PV.itens.set("a", ${tarefa()}); abrirTempo({ item: "a", sub: "s1", titulo: "Pagar boleto › ligar" }); botoesMudaramEm = 0; ACOES_AGORA["tempo-mais"]()`);
  const t = cfgs(c.r).pop().timer;
  assert.deepEqual([t.item, t.sub, t.minutos, t.titulo], ["a", "s1", 5, "Pagar boleto › ligar"]);
  assert.equal(t.fim, c.r("agora()") + 300000);
  assert.equal(aberta(c.r), false);
  assert.equal(brindes(c.r).pop(), "Timer de 5 min ligado.");
  // ainda nao
  const d = carregar();
  d.r(`PV.itens.set("a", ${tarefa()}); abrirTempo({ item: "a", sub: null, titulo: "x" }); botoesMudaramEm = 0; ACOES_AGORA["tempo-ainda-nao"]()`);
  assert.equal(aberta(d.r), false);
  assert.equal(cfgs(d.r).length, 0);
  assert.equal(d.r(`PV.itens.get("a").feitoEm`), null);
});

test("o texto da tarefa e escapado nas duas folhas", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ titulo: "<b>x</b>" })}); abrirTempo({ item: "a", sub: null, titulo: "<b>x</b>" });`);
  assert.doesNotMatch(html(), /<b>x<\/b>/);
  r(`fecharFolha(); abrirAgora("a")`);
  assert.doesNotMatch(html(), /<b>x<\/b>/);
});
