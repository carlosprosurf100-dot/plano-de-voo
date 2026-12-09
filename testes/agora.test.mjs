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
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js", "agora.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var __desenhos = 0; var desenhar = () => { __desenhos++; }; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t, !!f]); };
    var avisarNoSistema = t => { __ch.push(["sistema", t]); };
    var Nativo = { P: null };
    var __parou = []; var pararNoAparelho = k => { __parou.push(k); };
    var Banco = { item: (it, o) => { __ch.push(["item", copia(it), o || null]); PV.itens.set(it.id, it); }, cfg: p => { __ch.push(["cfg", copia(p)]); PV.cfg = Object.assign({}, PV.cfg, p); } };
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

/* ---------- Quando e Fim de bloco ---------- */
const itens = r => r("__ch.filter(c => c[0] === 'item').map(c => [c[1], c[2]])");
const aberto = (r, mais) => r(`PV.itens.set("a", ${tarefa(mais)}); abrirQuando("a");`);

test("quando: amanha, escolher dia e hora e proximo bloco gravam o certo e calam", () => {
  // com horario: Amanha mantem a hora
  const a = carregar();
  aberto(a.r, { quando: "2026-12-10T16:00" });
  for (const t of ["Amanhã", "Escolher dia e hora", "Adiar", "Próximo bloco"]) assert.ok(a.html().includes(t), t);
  assert.match(a.html(), /quando-proximo/);
  assert.match(a.html(), /data-ajuda="quando"/);
  ACAO(a.r, "quando-amanha");
  let [[it, op]] = itens(a.r);
  assert.equal(it.quando, "2026-12-11T16:00");
  assert.deepEqual(op, { porAdiar: true });
  assert.deepEqual(a.r("__parou"), ["a@2026-12-10T16:00"]);
  assert.match(brindes(a.r).pop(), /^Adiada para /);
  assert.equal(aberta(a.r), false);
  // escolher: campo vazio recusa; preenchido grava
  const b = carregar();
  aberto(b.r, { quando: "2026-12-10T16:00" });
  b.campos["#q-quando"] = { value: "" };
  b.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  assert.equal(brindes(b.r).pop(), "Escolha o dia e a hora.");
  assert.equal(itens(b.r).length, 0);
  assert.equal(aberta(b.r), true);
  b.campos["#q-quando"] = { value: "2026-12-12T08:30" };
  b.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  [[it, op]] = itens(b.r);
  assert.equal(it.quando, "2026-12-12T08:30");
  assert.deepEqual(op, { porAdiar: true });
  assert.deepEqual(b.r("__parou"), ["a@2026-12-10T16:00"]);
  // proximo bloco = o seguinte ao da propria tarefa (16:00 esta no h1430 -> h1630), nunca para tras
  const c = carregar();
  aberto(c.r, { quando: "2026-12-10T16:00" });
  ACAO(c.r, "quando-proximo");
  [[it]] = itens(c.r);
  assert.equal(it.quando, "2026-12-10T16:30");
  assert.deepEqual(c.r("__parou"), ["a@2026-12-10T16:00"]);
  // tarefa das 12:00 ja tocada, agora 12:10: vai para o h1430, nao toca de novo em 5 min
  const c2 = carregar();
  c2.r("__agora = new __Data(2026, 11, 10, 12, 10).getTime()");
  aberto(c2.r, { quando: "2026-12-10T12:00" });
  ACAO(c2.r, "quando-proximo");
  assert.equal(itens(c2.r)[0][0].quando, "2026-12-10T14:30");
  // ultimo bloco do dia: amanha cedo
  const c3 = carregar();
  aberto(c3.r, { quando: "2026-12-10T16:40" });
  ACAO(c3.r, "quando-proximo");
  assert.equal(itens(c3.r)[0][0].quando, "2026-12-11T07:00");
  // sem horario: nada a calar, porAdiar falso; Amanha vai para o dia e solta o bloco
  const d = carregar();
  aberto(d.r, { bloco: { dia: "2026-12-10", id: "h0900" } });
  assert.equal(d.r("fimDeBlocoPendente(agora()).itens.length"), 1);
  ACAO(d.r, "quando-amanha");
  [[it, op]] = itens(d.r);
  assert.deepEqual([it.hoje, it.dia, it.bloco, it.quando], ["2026-12-11", "2026-12-11", null, null]);
  assert.deepEqual(op, { porAdiar: false });
  assert.deepEqual(d.r("__parou"), []);
  assert.equal(d.r("fimDeBlocoPendente(agora())"), null, "ja nao conta no fim do bloco de hoje");
  // sem horario + Escolher dia e hora: vira com horario e tambem solta o bloco
  const e = carregar();
  aberto(e.r, { bloco: { dia: "2026-12-10", id: "h0900" } });
  e.campos["#q-quando"] = { value: "2026-12-14T09:00" };
  e.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  [[it]] = itens(e.r);
  assert.deepEqual([it.quando, it.bloco], ["2026-12-14T09:00", null]);
  assert.equal(e.r("fimDeBlocoPendente(agora())"), null);
  // escreve uma copia fresca do que esta vivo, nao a ficha antiga
  const f = carregar();
  aberto(f.r, { quando: "2026-12-10T16:00" });
  f.r(`PV.itens.get("a").titulo = "Outro titulo"`);
  ACAO(f.r, "quando-amanha");
  assert.equal(itens(f.r)[0][0].titulo, "Outro titulo");
});

test("quando: proximo bloco pula os blocos que ja acabaram; sem nenhum, o botao diz Amanha cedo", () => {
  // 15:00, sem horario no h0900: o seguinte (h1200) acabou as 14:30; vai para o h1430 e o aviso nao volta
  const a = carregar();
  a.r("__agora = new __Data(2026, 11, 10, 15, 0).getTime()");
  aberto(a.r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } });
  assert.match(a.html(), /data-acao="quando-proximo">Próximo bloco</);
  ACAO(a.r, "quando-proximo");
  assert.deepEqual(itens(a.r)[0][0].bloco, { dia: "2026-12-10", id: "h1430" });
  assert.equal(a.r("fimDeBlocoPendente(agora())"), null, "o fim do bloco nao volta a avisar");
  // no ultimo bloco do dia: o botao diz Amanha cedo e leva ao primeiro bloco de amanha
  const b = carregar();
  b.r("__agora = new __Data(2026, 11, 10, 16, 40).getTime()");
  aberto(b.r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1630" } });
  assert.match(b.html(), /data-acao="quando-proximo">Amanhã cedo</);
  assert.doesNotMatch(b.html(), />Próximo bloco</);
  ACAO(b.r, "quando-proximo");
  const it = itens(b.r)[0][0];
  assert.deepEqual([it.bloco, it.hoje, it.dia], [{ dia: "2026-12-11", id: "h0700" }, "2026-12-11", "2026-12-11"]);
  // todos os seguintes ja acabaram (16:40, tarefa no h1200 com o h1430 acabado as 16:30): pula para o h1630, que ainda corre
  const c = carregar();
  c.r("__agora = new __Data(2026, 11, 10, 16, 40).getTime()");
  aberto(c.r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } });
  ACAO(c.r, "quando-proximo");
  assert.deepEqual(itens(c.r)[0][0].bloco, { dia: "2026-12-10", id: "h1630" });
  // 17:30, num bloco que acabou e sem outro hoje: tambem Amanha cedo
  const d = carregar();
  d.r("__agora = new __Data(2026, 11, 10, 17, 30).getTime()");
  aberto(d.r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1430" } });
  assert.match(d.html(), /data-acao="quando-proximo">Amanhã cedo</);
});

test("a estrela segue a tarefa que vai para outro dia", () => {
  const dias = (r, k = 0) => { const it = itens(r)[k][0]; return [it.quando, it.hoje || null, it.bloco || null]; };
  // Amanha, com horario e a estrela de hoje
  const a = carregar();
  aberto(a.r, { quando: "2026-12-10T16:00", hoje: "2026-12-10" });
  ACAO(a.r, "quando-amanha");
  assert.deepEqual(dias(a.r), ["2026-12-11T16:00", "2026-12-11", null]);
  // Escolher dia e hora para outro dia
  const b = carregar();
  aberto(b.r, { quando: "2026-12-10T16:00", hoje: "2026-12-10" });
  b.campos["#q-quando"] = { value: "2026-12-14T09:00" };
  b.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  assert.deepEqual(dias(b.r), ["2026-12-14T09:00", "2026-12-14", null]);
  // sem horario, num bloco, com estrela: vira com horario, solta o bloco e leva a estrela
  const c = carregar();
  aberto(c.r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } });
  c.campos["#q-quando"] = { value: "2026-12-14T09:00" };
  c.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  assert.deepEqual(dias(c.r), ["2026-12-14T09:00", "2026-12-14", null]);
  // hoje mesmo, mais tarde: a estrela fica
  const d = carregar();
  aberto(d.r, { quando: "2026-12-10T16:00", hoje: "2026-12-10" });
  d.campos["#q-quando"] = { value: "2026-12-10T18:00" };
  d.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  assert.deepEqual(dias(d.r), ["2026-12-10T18:00", "2026-12-10", null]);
  // sem estrela nao ganha estrela
  const e = carregar();
  aberto(e.r, { quando: "2026-12-10T16:00" });
  ACAO(e.r, "quando-amanha");
  assert.deepEqual(dias(e.r), ["2026-12-11T16:00", null, null]);
  // Amanha cedo no Fim de bloco, 17:30: a tarefa com horario e estrela vai inteira para amanha
  const f = carregar();
  f.r(`__agora = new __Data(2026, 11, 10, 17, 30).getTime(); PV.itens.set("a", ${tarefa({ quando: "2026-12-10T16:45", hoje: "2026-12-10" })}); abrirFimDeBloco("2026-12-10", "h1630")`);
  assert.ok(f.html().includes("Amanhã cedo"));
  ACAO(f.r, "fim-mover", { id: "a", para: "proximo" });
  assert.deepEqual(dias(f.r), ["2026-12-11T07:00", "2026-12-11", null]);
});

test("quando sem bloco nao mostra proximo bloco", () => {
  const a = carregar();
  aberto(a.r);
  assert.doesNotMatch(a.html(), /quando-proximo/);
  for (const t of ["Amanhã", "Escolher dia e hora"]) assert.ok(a.html().includes(t), t);
  // fora de toda bloco (timed 20:00): tambem nao
  const b = carregar();
  aberto(b.r, { quando: "2026-12-10T20:00" });
  assert.doesNotMatch(b.html(), /quando-proximo/);
});

test("fim de bloco: passar todas; uma a uma; fecha quando acaba", () => {
  const tres = r => r(`for (const id of ["a", "b", "c"]) PV.itens.set(id, ${tarefa({ bloco: { dia: "2026-12-10", id: "h0900" } })}); for (const id of ["a", "b", "c"]) PV.itens.get(id).id = id;`);
  // passar todas
  const a = carregar(); tres(a.r);
  a.r(`botoesMudaramEm = 0; ACOES_AGORA["bloco-passar"]({ dia: "2026-12-10", id: "h0900" })`);
  const gravados = itens(a.r);
  assert.equal(gravados.length, 3);
  for (const [it] of gravados) assert.deepEqual([it.bloco, it.hoje], [{ dia: "2026-12-10", id: "h1200" }, "2026-12-10"]);
  assert.equal(a.r("fimDeBlocoPendente(agora())"), null);
  assert.equal(a.r("__desenhos"), 1, "a tela Hoje se redesenha depois de passar");
  // uma a uma
  const b = carregar(); tres(b.r);
  b.r(`botoesMudaramEm = 0; ACOES_AGORA["bloco-ver"]({ dia: "2026-12-10", id: "h0900" })`);
  for (const t of ["Próximo bloco", "Dia e hora", "Qualquer hora"]) assert.ok(b.html().includes(t), t);
  assert.match(b.html(), /data-ajuda="fimdebloco"/);
  assert.equal((b.html().match(/data-acao="fim-mover" data-id="[abc]" data-para="proximo"/g) || []).length, 3);
  ACAO(b.r, "fim-mover", { id: "a", para: "proximo" });
  assert.equal((b.html().match(/data-para="proximo"/g) || []).length, 2, "a saiu da lista");
  ACAO(b.r, "fim-mover", { id: "b", para: "qualquer" });
  assert.deepEqual(itens(b.r)[1][0].bloco, null);
  assert.equal(aberta(b.r), true);
  ACAO(b.r, "fim-mover", { id: "c", para: "amanha" });
  assert.equal(aberta(b.r), false);
  assert.equal(brindes(b.r).pop(), "Pista livre.");
  assert.deepEqual(itens(b.r)[2][0].bloco, { dia: "2026-12-11", id: "h0700" });
  // sem proximo bloco hoje, o botao diz Amanha cedo
  const c = carregar(); tres(c.r);
  c.r(`__agora = new __Data(2026, 11, 10, 17, 30).getTime(); botoesMudaramEm = 0; ACOES_AGORA["bloco-ver"]({ dia: "2026-12-10", id: "h0900" })`);
  assert.ok(c.html().includes("Amanhã cedo"));
  assert.doesNotMatch(c.html(), />Próximo bloco</);
  // Dia e hora abre o formulario na propria linha (sem outra folha); o nome abre a ficha e volta para a lista
  const d = carregar(); tres(d.r);
  d.r(`botoesMudaramEm = 0; ACOES_AGORA["bloco-ver"]({ dia: "2026-12-10", id: "h0900" })`);
  assert.doesNotMatch(d.html(), /fim-quando/);
  assert.match(d.html(), /data-acao="editar" data-id="a"/);
  ACAO(d.r, "fim-dh", { id: "b" });
  assert.equal((d.html().match(/data-form="fim-marcar" data-id="b"/g) || []).length, 1);
  assert.match(d.html(), /name="dia" value="2026-12-10"/);
  ACAO(d.r, "fim-dh", { id: "b" });
  assert.doesNotMatch(d.html(), /fim-marcar/);
  d.r(`abrirEdicaoDaqui("a")`);
  assert.equal(d.r("!!(folhaAtual && folhaAtual.E)"), true);
  d.r(`fecharFolha()`);
  assert.equal(d.r("!!(folhaAtual && folhaAtual.F)"), true, "fechar a ficha volta para a lista do fim de bloco");
  assert.equal((d.html().match(/data-para="proximo"/g) || []).length, 3);
  // texto da tarefa escapado
  const e = carregar();
  e.r(`PV.itens.set("a", ${tarefa({ titulo: "<b>x</b>", bloco: { dia: "2026-12-10", id: "h0900" } })}); abrirFimDeBloco("2026-12-10", "h0900")`);
  assert.doesNotMatch(e.html(), /<b>x<\/b>/);
  // sem nada aberto no bloco: so o brinde
  const f = carregar();
  f.r(`abrirFimDeBloco("2026-12-10", "h0900")`);
  assert.equal(aberta(f.r), false);
  assert.equal(brindes(f.r).pop(), "Pista livre.");
});

test("tempo-mais nao religa o timer de tarefa que ja foi concluida ou sumiu", () => {
  const a = carregar();
  a.r(`PV.itens.set("a", ${tarefa()}); abrirTempo({ item: "a", sub: null, titulo: "x" }); PV.itens.get("a").feitoEm = 7; botoesMudaramEm = 0; ACOES_AGORA["tempo-mais"]()`);
  assert.equal(cfgs(a.r).length, 0);
  assert.equal(aberta(a.r), false);
  const b = carregar();
  b.r(`PV.itens.set("a", ${tarefa()}); abrirTempo({ item: "a", sub: null, titulo: "x" }); PV.itens.delete("a"); botoesMudaramEm = 0; ACOES_AGORA["tempo-mais"]()`);
  assert.equal(cfgs(b.r).length, 0);
});

test("ligar um timer novo apaga o Terminou? que esperava uma folha", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); tempoPendente = { item: "a", sub: null, titulo: "velho" }; iniciarTimer(25, "novo", "a", null);`);
  assert.equal(r("tempoPendente"), null);
  r("fecharFolha()");
  assert.equal(aberta(r), false);
});

/* ---------- Fim de bloco resolvido no proprio aviso (anotacao do Carlos, 07/12/2026) ---------- */
const formFim = (id, dia, hora) => `({ dataset: { id: ${JSON.stringify(id)} }, querySelector: s => (s.includes("dia") ? { value: ${JSON.stringify(dia)} } : { value: ${JSON.stringify(hora)} }) })`;
const MARCAR = (r, id, dia, hora) => r(`botoesMudaramEm = 0; FORMS_AGORA["fim-marcar"](${formFim(id, dia, hora)})`);
const noBloco = (mais = {}) => tarefa(Object.assign({ bloco: { dia: "2026-12-10", id: "h0900" } }, mais));

test("fim de bloco no aviso: Dia e hora marca ali mesmo e toca insistente", () => {
  const a = carregar();
  a.r(`PV.itens.set("a", ${noBloco({ hoje: "2026-12-10" })}); linhaFimAberta = "a"`);
  // sem hora, ou com horario que ja passou: nao grava nada
  assert.equal(MARCAR(a.r, "a", "2026-12-10", ""), "folha");
  assert.equal(brindes(a.r).pop(), "Escolha o dia e a hora.");
  MARCAR(a.r, "a", "2026-12-10", "11:00");
  assert.equal(brindes(a.r).pop(), "Esse horário já passou.");
  assert.equal(itens(a.r).length, 0);
  assert.equal(a.r("linhaFimAberta"), "a", "o formulario continua aberto para corrigir");
  // no aviso da Hoje (sem folha): grava a hora, solta o bloco, leva a estrela, toca insistente e redesenha
  const antes = a.r("__desenhos");
  MARCAR(a.r, "a", "2026-12-11", "15:30");
  const [[it]] = itens(a.r);
  assert.deepEqual([it.quando, it.bloco, it.hoje, it.alarme], ["2026-12-11T15:30", null, "2026-12-11", "lembrete"]);
  assert.ok(a.r("__desenhos") > antes);
  assert.match(brindes(a.r).pop(), /^Adiada para /);
  assert.equal(a.r("linhaFimAberta"), null);
  // quem ja tinha tipo de aviso fica com ele
  const b = carregar();
  b.r(`PV.itens.set("a", ${noBloco({ quando: "2026-12-10T10:00", alarme: "um" })})`);
  MARCAR(b.r, "a", "2026-12-10", "18:00");
  assert.deepEqual(itens(b.r).map(([x]) => [x.quando, x.alarme]), [["2026-12-10T18:00", "um"]]);
  // a tarefa sumiu (concluida em outro aparelho): nada gravado, nada quebra
  const c = carregar();
  c.r(`linhaFimAberta = "zz"`);
  MARCAR(c.r, "zz", "2026-12-11", "15:30");
  assert.equal(itens(c.r).length, 0);
  assert.equal(c.r("linhaFimAberta"), null);
});

test("fim de bloco na folha: Dia e hora segue para a proxima e fecha com Pista livre", () => {
  const d = carregar();
  d.r(`for (const id of ["a", "b"]) { PV.itens.set(id, ${noBloco()}); PV.itens.get(id).id = id; } abrirFimDeBloco("2026-12-10", "h0900")`);
  ACAO(d.r, "fim-dh", { id: "a" });
  MARCAR(d.r, "a", "2026-12-11", "15:30");
  assert.equal(aberta(d.r), true);
  assert.doesNotMatch(d.html(), /data-id="a"/);
  assert.doesNotMatch(d.html(), /fim-marcar/, "a linha aberta fecha depois de marcar");
  ACAO(d.r, "fim-dh", { id: "b" });
  MARCAR(d.r, "b", "2026-12-11", "16:00");
  assert.equal(aberta(d.r), false);
  assert.equal(brindes(d.r).pop(), "Pista livre.");
});

test("fim de bloco no aviso: Proximo bloco e Qualquer hora funcionam sem a folha", () => {
  const e = carregar();
  e.r(`PV.itens.set("a", ${noBloco()})`);
  const antes = e.r("__desenhos");
  ACAO(e.r, "fim-mover", { id: "a", para: "qualquer" });
  assert.equal(itens(e.r).length, 1);
  assert.equal(itens(e.r)[0][0].bloco, null);
  assert.ok(e.r("__desenhos") > antes);
  assert.match(brindes(e.r).pop(), /^Adiada para /);
  // tarefa que sumiu: so redesenha
  const n = itens(e.r).length;
  ACAO(e.r, "fim-mover", { id: "zz", para: "proximo" });
  assert.equal(itens(e.r).length, n);
});

test("quando: escolher dia e hora numa tarefa sem tipo de aviso a deixa insistente", () => {
  const a = carregar();
  aberto(a.r, { bloco: { dia: "2026-12-10", id: "h1430" } });
  a.campos["#q-quando"] = { value: "2026-12-12T08:00" };
  a.r(`botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  assert.deepEqual(itens(a.r).map(([x]) => [x.quando, x.bloco, x.alarme]), [["2026-12-12T08:00", null, "lembrete"]]);
});

test("fim de bloco: o que foi digitado no Dia e hora sobrevive ao redesenho; tarefa concluida nao e remarcada", () => {
  const a = carregar();
  a.r(`for (const id of ["a", "b"]) { PV.itens.set(id, ${noBloco()}); PV.itens.get(id).id = id; } abrirFimDeBloco("2026-12-10", "h0900")`);
  ACAO(a.r, "fim-dh", { id: "a" });
  const campo = (id, name, value) => `guardarLinhaFim({ name: "${name}", value: "${value}", closest: () => ({ dataset: { id: "${id}" } }) })`;
  a.r(campo("a", "dia", "2026-12-12") + "; " + campo("a", "hora", "08:15") + "; " + campo("b", "hora", "23:59"));
  a.r("redesenharFolha()");
  assert.match(a.html(), /name="dia" value="2026-12-12"/);
  assert.match(a.html(), /name="hora" value="08:15"/);
  assert.doesNotMatch(a.html(), /23:59/, "so guarda o da linha aberta");
  ACAO(a.r, "fim-dh", { id: "b" });
  assert.match(a.html(), /name="dia" value="2026-12-10"/, "outra linha comeca limpa");
  assert.doesNotMatch(a.html(), /08:15/);
  // concluida em outro aparelho antes do toque: nem Marcar nem Qualquer hora gravam
  const b = carregar();
  b.r(`PV.itens.set("a", ${noBloco({ feitoEm: 5 })})`);
  MARCAR(b.r, "a", "2026-12-11", "15:30");
  ACAO(b.r, "fim-mover", { id: "a", para: "qualquer" });
  assert.equal(itens(b.r).length, 0);
  // ja tinha hora mas nenhum tipo de aviso (avisava uma vez): passa a insistir, como em toda troca de hora
  const c = carregar();
  c.r(`PV.itens.set("a", ${noBloco({ quando: "2026-12-10T10:00" })})`);
  MARCAR(c.r, "a", "2026-12-10", "18:00");
  assert.deepEqual(itens(c.r).map(([x]) => [x.quando, x.alarme]), [["2026-12-10T18:00", "lembrete"]]);
});
