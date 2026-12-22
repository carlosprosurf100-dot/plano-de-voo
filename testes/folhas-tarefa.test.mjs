// As folhas da tarefa (src/folhas-tarefa.js): Agora, Dividir, Tempo! e o timer, Quando, Fim de bloco, o menu rapido
// e Virar tarefa. A logica vem do agora.js do 3.0; a tela e a da cabine nova.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10", AMANHA = "2026-12-11";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null }, mais);
const comTarefas = (its, agoraEm = AGORA) => carregar({ agoraEm, itens: its });
const gravados = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && (${J(id)} === null || g[1].id === ${J(id)})).map(g => g[1])`);
const ultimo = (m, id) => gravados(m, id).pop();
const timer = m => m.r("__cfg.filter(c => 'timer' in c).map(c => c.timer)").pop();
const aberta = m => m.r("folhaAtual !== null");
/* um passo da tarefa `pai` (passos.js): uma tarefa em Proximas com pai e ordem */
const passo = (id, pai, ordem, mais = {}) => tarefa(id, Object.assign({ titulo: id, pai, ordem }, mais));
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
/* o que o Banco.item recebeu como opcao (o porAdiar) e o que o aparelho calou */
const espiarBanco = m => m.r(`var __op = []; { const real = Banco.item; Banco.item = (it, o) => { __op.push(o || null); return real(it); }; }
  var __parou = []; pararNoAparelho = k => { __parou.push(k); };`);

/* ---------- Agora ---------- */
test("Agora: Em 2 min, Definir tempo e Dividir; 2 min liga o timer com a tarefa e fecha", () => {
  const m = comTarefas([tarefa("a")]);
  m.r('abrirAgora("a")');
  const h = m.html();
  for (const t of ["Em 2 min", "Definir tempo", "Dividir"]) assert.ok(h.includes(t), t);
  assert.match(h, /data-ajuda="agora"/);
  acao(m, "agora-2", { id: "a" });
  assert.deepEqual(timer(m), { fim: AGORA + 120000, minutos: 2, titulo: "Pagar boleto", item: "a", sub: null });
  assert.equal(aberta(m), false);
  assert.equal(m.r("__brindes").pop(), "Timer de 2 min ligado.");
});

test("Definir tempo: a pilula dos minutos da tarefa vem marcada; so de 1 a 600", () => {
  const m = comTarefas([tarefa("a", { minutos: 25 })]);
  m.r('abrirAgora("a")');
  acao(m, "agora-definir");
  const h = m.html();
  for (const v of [5, 15, 25, 45, 60]) assert.match(h, new RegExp(`data-acao="agora-min" data-v="${v}" aria-pressed="${v === 25}"`), String(v));
  assert.match(h, /id="a-min"[^>]*value="25"/);
  for (const ruim of ["0", "601", "", "abc", "2.5"]) {
    m.preencher({ "a-min": ruim });
    m.semTrava(); m.r('FORMS["agora-tempo"]()');
    assert.equal(timer(m), undefined, "recusou " + ruim);
  }
  assert.match(m.r("__brindes").pop(), /1 e 600/);
  m.preencher({ "a-min": "600" });
  m.semTrava(); m.r('FORMS["agora-tempo"]()');
  assert.equal(timer(m).minutos, 600);
  assert.equal(aberta(m), false);
});

test("Dividir: digitar + Enter cria o proximo passo (uma tarefa); Fazer este abre a Agora do passo, e o timer leva Mãe › passo", () => {
  const m = comTarefas([tarefa("a"), passo("ligar", "a", 0), passo("pagar", "a", 1, { feitoEm: 5 })]);
  m.r('abrirAgora("a")');
  acao(m, "agora-dividir", { id: "a" });
  const h = m.html();
  assert.match(h, /<h2>Dividir<\/h2>/);
  assert.match(h, /data-acao="agora-passo" data-id="ligar">Fazer este</);
  assert.doesNotMatch(h, /data-acao="agora-passo" data-id="pagar"/, "passo feito nao tem Fazer este");
  assert.match(h, /class="corpo" data-acao="editar" data-id="ligar"/, "o titulo abre a ficha do passo");
  assert.doesNotMatch(h, /passos-ordem/, "o Dividir nao muda a ordem");
  assert.match(h, /data-form="passo-novo"/);
  m.preencher({ "e-sub-novo": "imprimir" });
  m.r('var __foco = 0; document.querySelector("#folha #e-sub-novo").focus = () => { __foco++; }');
  m.r('FORMS["passo-novo"]({})');
  assert.deepEqual(m.r('filhosDe("a").map(i => [i.titulo, i.ordem, i.lista])'), [["ligar", 0, "proximas"], ["pagar", 1, "proximas"], ["imprimir", 2, "proximas"]]);
  assert.deepEqual([m.campos["#e-sub-novo"].value, m.r("__foco")], ["", 1], "o foco volta ao campo");
  assert.match(m.el("e-passos").innerHTML, /imprimir/, "a lista acompanha sem refazer a folha");
  acao(m, "agora-passo", { id: "ligar" });
  assert.deepEqual([m.r("folhaAtual.id"), m.r("folhaAtual.A.vista"), m.r("pilhaDeFolhas.length")], ["ligar", "tempo", 1], "o Dividir e a Agora da mae saem");
  assert.match(m.html(), /<p class="sub de-mae">↳ Pagar boleto<\/p><p class="pergunta">ligar<\/p>/);
  m.preencher({ "a-min": "15" });
  m.semTrava(); m.r('FORMS["agora-tempo"]()');
  const t = timer(m);
  assert.deepEqual([t.item, t.sub, t.minutos, t.titulo], ["ligar", null, 15, "Pagar boleto › ligar"]);
  assert.equal(aberta(m), false);
});

test("Agora de um passo: sem Dividir (a vez dele e a da mae), com o ↳; Em 2 min leva Mãe › passo no timer", () => {
  const m = comTarefas([tarefa("a"), passo("ligar", "a", 0)]);
  m.r('abrirAgora("ligar")');
  const h = m.html();
  assert.doesNotMatch(h, /agora-dividir/);
  assert.match(h, /data-acao="agora-2"/);
  acao(m, "agora-2", { id: "ligar" });
  assert.deepEqual(timer(m), { fim: AGORA + 120000, minutos: 2, titulo: "Pagar boleto › ligar", item: "ligar", sub: null });
  m.r('abrirAgora("a")');
  assert.match(m.html(), /data-acao="agora-dividir"/, "a mae continua com Dividir");
});

/* ---------- o timer e o Tempo! ---------- */
test("iniciarTimer guarda nulos sem tarefa; o fim com tarefa aberta abre Tempo!; sem tarefa, so o brinde", () => {
  let m = comTarefas([]);
  m.r('iniciarTimer(25, "foco")');
  assert.deepEqual(timer(m), { fim: AGORA + 25 * 60000, minutos: 25, titulo: "foco", item: null, sub: null });
  assert.match(m.r("blocoTimer()"), /data-acao="timer-parar"/);
  m.r('ACOES["timer-parar"]({})');
  assert.equal(m.r("PV.cfg.timer"), null);
  assert.equal(m.r("blocoTimer()"), "");
  m = comTarefas([tarefa("a")]);
  m.r('PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto", item: "a", sub: null } }; atualizarCronometro()');
  assert.match(m.html(), /Terminou Pagar boleto\?/);
  for (const t of ["Feito", "Mais 5 min", "Ainda não"]) assert.ok(m.html().includes(t), t);
  assert.equal(m.r("PV.cfg.timer"), null);
  m = comTarefas([]);
  m.r('PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "foco", item: null, sub: null } }; atualizarCronometro()');
  assert.equal(aberta(m), false);
  assert.match(m.r("__brindes").pop(), /Tempo! “foco”/);
});

test("o fim do timer com outra folha aberta nao a derruba: Tempo! abre quando ela fecha", () => {
  const m = comTarefas([tarefa("a")]);
  m.r('abrirEdicao("a"); PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto", item: "a", sub: null } }; atualizarCronometro()');
  assert.equal(m.r("!!folhaAtual.E"), true);
  assert.match(m.r("__brindes").pop(), /Tempo! “Pagar boleto”/);
  m.r("fecharFolha()");
  assert.match(m.html(), /Terminou Pagar boleto\?/);
  m.r('fecharFolha(); tempoPendente = { item: "a", sub: null, titulo: "velho" }; iniciarTimer(25, "novo", "a", null)');
  assert.equal(m.r("tempoPendente"), null, "um timer novo apaga o Terminou? que esperava");
});

test("o Tempo! que esperou uma folha abre tambem quando ela fecha pelo voltar do Android", async () => {
  const m = comTarefas([tarefa("a")]);
  m.r('abrirEdicao("a"); PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto", item: "a", sub: null } }; atualizarCronometro()');
  await m.esperar();
  m.voltar();
  assert.match(m.html(), /Terminou Pagar boleto\?/);
  assert.equal(m.r("tempoPendente"), null);
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }], "o Tempo! ganha a sua entrada: o proximo voltar o fecha");
  m.voltar();
  assert.equal(aberta(m), false);
});

test("Tempo!: Feito no passo conclui o passo; no ultimo, a mae junto, com um brinde so; sem passo conclui; Mais 5 min religa", () => {
  const m = comTarefas([tarefa("a"), passo("ligar", "a", 0), passo("pagar", "a", 1), tarefa("b", { hoje: HOJE })]);
  m.r('abrirTempo({ item: "ligar", sub: null, titulo: "Pagar boleto › ligar" })');
  assert.match(m.html(), /Terminou Pagar boleto › ligar\?/);
  acao(m, "tempo-feito");
  assert.deepEqual([m.it("ligar").feitoEm, m.it("a").feitoEm, aberta(m)], [AGORA, null, false]);
  m.r('abrirTempo({ item: "pagar", sub: null, titulo: "x" })');
  m.r("__brindes.length = 0");
  acao(m, "tempo-feito");
  assert.deepEqual([m.it("pagar").feitoEm, m.it("a").feitoEm], [AGORA, AGORA], "o ultimo passo conclui a mae");
  assert.deepEqual(m.r("__brindes"), ["Feito · +50 milhas"]);
  m.r('abrirTempo({ item: "b", sub: null, titulo: "Pagar boleto" })');
  acao(m, "tempo-feito");
  assert.equal(m.it("b").feitoEm, AGORA);
  const n = comTarefas([tarefa("c")]);
  n.r('abrirTempo({ item: "c", sub: null, titulo: "c › x" })');
  acao(n, "tempo-mais");
  assert.deepEqual(timer(n), { fim: AGORA + 300000, minutos: 5, titulo: "c › x", item: "c", sub: null });
  n.r('abrirTempo({ item: "c", sub: null, titulo: "c" }); PV.itens.get("c").feitoEm = 7');
  n.r("__cfg.length = 0");
  acao(n, "tempo-mais");
  assert.deepEqual([n.r("__cfg"), aberta(n)], [[], false], "ja concluida: nao religa");
});

test("Tempo! de um timer do 4.2 que levava um passo antigo (sub): vale o passo convertido, ou a tarefa", () => {
  const m = comTarefas([tarefa("a"), passo("p-a-s1", "a", 0), tarefa("v")]);
  m.r('abrirTempo({ item: "a", sub: "s1", titulo: "Pagar boleto › ligar" })');
  assert.equal(m.r("folhaAtual.T0.item"), "p-a-s1");
  acao(m, "tempo-mais");
  assert.deepEqual([timer(m).item, timer(m).sub], ["p-a-s1", null]);
  m.r('abrirTempo({ item: "v", sub: "s9", titulo: "v › x" })');  // o passo antigo nao foi convertido: a tarefa
  acao(m, "tempo-feito");
  assert.equal(m.it("v").feitoEm, AGORA);
  // o fim do timer na pagina: abre o Tempo! do passo convertido
  m.r('PV.cfg = { timer: { fim: agora() - 1, minutos: 5, titulo: "Pagar boleto › ligar", item: "a", sub: "s1" } }; atualizarCronometro()');
  assert.deepEqual([m.r("folhaAtual.T0.item"), m.html().includes("Terminou Pagar boleto › ligar?")], ["p-a-s1", true]);
  assert.match(m.r("blocoTimer() || 'sem timer'"), /sem timer/);
  m.r('iniciarTimer(25, "foco", "a", "s1")');
  assert.doesNotMatch(m.r("blocoTimer()"), /Ver passo|timer-passo/, "o passo tem a ficha dele: a faixa so tem Parar");
});

/* ---------- Quando ---------- */
test("Quando: Amanha, Proximo bloco (so quando ha um bloco depois do da tarefa) e Escolher dia e hora", () => {
  const m = comTarefas([tarefa("a", { hoje: HOJE, bloco: { dia: HOJE, id: "h0900" } }), tarefa("b"), tarefa("c", { hoje: HOJE, bloco: { dia: HOJE, id: "h1630" } })]);
  m.r('abrirQuando("a")');
  let h = m.html();
  for (const t of [">Amanhã<", 'data-acao="quando-proximo">Próximo bloco<', ">Escolher dia e hora<"]) assert.ok(h.includes(t), t);
  assert.match(h, /data-ajuda="quando"/);
  m.r('fecharFolha(); abrirQuando("b")');
  h = m.html();
  assert.ok(h.includes("Amanhã") && h.includes("Escolher dia e hora"));
  assert.doesNotMatch(h, /data-acao="quando-proximo"/, "sem bloco");
  const n = comTarefas([tarefa("c", { hoje: HOJE, bloco: { dia: HOJE, id: "h1630" } })], new Date(2026, 11, 10, 16, 40).getTime());
  n.r('abrirQuando("c")');
  assert.doesNotMatch(n.html(), />Próximo bloco</, "no ultimo bloco do dia nao ha proximo");
  assert.match(n.html(), /data-acao="quando-proximo">Amanhã cedo</);
});

test("Quando: Amanha leva a hora para o dia seguinte, cala o aparelho e conta como adiada; escolher grava dia e hora", () => {
  const m = comTarefas([tarefa("a", { quando: "2026-12-10T16:00", hoje: HOJE })]);
  espiarBanco(m);
  m.r('abrirQuando("a")');
  acao(m, "quando-amanha");
  const g = ultimo(m, "a");
  assert.deepEqual([g.quando, g.hoje], ["2026-12-11T16:00", AMANHA]);
  assert.deepEqual(m.r("__op").pop(), { porAdiar: true });
  assert.deepEqual(m.r("__parou"), ["a@2026-12-10T16:00"]);
  assert.match(m.r("__brindes").pop(), /^Adiada para /);
  assert.equal(aberta(m), false);
  const n = comTarefas([tarefa("b", { bloco: { dia: HOJE, id: "h1430" } })]);
  n.r('abrirQuando("b")');
  n.preencher({ "q-quando": "" });
  n.semTrava(); n.r('FORMS["quando-escolher"]()');
  assert.equal(n.r("__brindes").pop(), "Escolha o dia e a hora.");
  n.preencher({ "q-quando": "2026-12-12T08:00" });
  n.semTrava(); n.r('FORMS["quando-escolher"]()');
  const b = ultimo(n, "b");
  assert.deepEqual([b.quando, b.bloco, b.alarme], ["2026-12-12T08:00", null, "lembrete"]);
});

/* ---------- Fim de bloco ---------- */
test("Fim de bloco lista as abertas do bloco; cada uma sai ao ser movida; a ultima fecha com Pista livre", () => {
  const its = ["a", "b"].map(id => tarefa(id, { titulo: "Tarefa " + id, bloco: { dia: HOJE, id: "h0900" } }));
  its.push(tarefa("c", { titulo: "Tarefa c", bloco: { dia: HOJE, id: "h1430" } }), tarefa("d", { titulo: "Tarefa d", bloco: { dia: HOJE, id: "h0900" }, feitoEm: 5 }));
  const m = comTarefas(its);
  m.r(`abrirFimDeBloco(${J(HOJE)}, "h0900")`);
  let h = m.html();
  assert.match(h, /<h2>Fim de bloco<\/h2>/);
  assert.match(h, /Rotina e agenda do trabalho · 09:00–12:00/);
  assert.deepEqual([...h.matchAll(/data-acao="fim-mover" data-id="([a-z])" data-para="proximo"/g)].map(x => x[1]).sort(), ["a", "b"]);
  for (const t of ["Próximo bloco", "Dia e hora", "Qualquer hora"]) assert.ok(h.includes(t), t);
  assert.match(h, /data-acao="editar" data-id="a"/);
  acao(m, "fim-dh", { id: "a" });
  assert.match(m.html(), /data-form="fim-marcar" data-id="a"/);
  acao(m, "fim-mover", { id: "a", para: "qualquer" });
  assert.equal(ultimo(m, "a").bloco, null);
  assert.equal(aberta(m), true);
  acao(m, "fim-mover", { id: "b", para: "proximo" });
  assert.deepEqual(ultimo(m, "b").bloco, { dia: HOJE, id: "h1200" });
  assert.equal(aberta(m), false);
  assert.equal(m.r("__brindes").pop(), "Pista livre.");
  const n = comTarefas([]);
  n.r(`abrirFimDeBloco(${J(HOJE)}, "h0900")`);
  assert.deepEqual([aberta(n), n.r("__brindes").pop()], [false, "Pista livre."]);
});

test("Fim de bloco: Dia e hora marca ali mesmo e toca insistente; Passar todas leva todas para o proximo bloco", () => {
  const m = comTarefas(["a", "b"].map(id => tarefa(id, { hoje: HOJE, bloco: { dia: HOJE, id: "h0900" } })));
  m.r(`abrirFimDeBloco(${J(HOJE)}, "h0900")`);
  acao(m, "fim-dh", { id: "a" });
  const form = (dia, hora) => `({ dataset: { id: "a" }, querySelector: s => (s.includes("dia") ? { value: ${J(dia)} } : { value: ${J(hora)} }) })`;
  m.semTrava(); m.r(`FORMS["fim-marcar"](${form(HOJE, "11:00")})`);
  assert.equal(m.r("__brindes").pop(), "Esse horário já passou.");
  m.semTrava(); m.r(`FORMS["fim-marcar"](${form(AMANHA, "15:30")})`);
  const a = ultimo(m, "a");
  assert.deepEqual([a.quando, a.bloco, a.hoje, a.alarme], ["2026-12-11T15:30", null, AMANHA, "lembrete"]);
  const n = comTarefas(["x", "y"].map(id => tarefa(id, { bloco: { dia: HOJE, id: "h0900" } })));
  acao(n, "bloco-passar", { dia: HOJE, id: "h0900" });
  for (const id of ["x", "y"]) assert.deepEqual(ultimo(n, id).bloco, { dia: HOJE, id: "h1200" });
  assert.match(n.r("__brindes").pop(), /^2 tarefas passadas para /);
});

/* ---------- menu rapido ---------- */
test("menu rapido: Hoje · Amanha · Agendar · Adiar · Lixo; Amanha grava o dia de amanha e tira a estrela", () => {
  const m = comTarefas([tarefa("a", { hoje: HOJE, titulo: "Ligar para o banco" })]);
  m.r('ACOES["menu-rapido"]({ id: "a" })');
  const h = m.html();
  for (const [v, t] of [["hoje", "Hoje"], ["amanha", "Amanhã"], ["agendar", "Agendar"], ["adiar", "Adiar"], ["lixo", "Lixo"]])
    assert.match(h, new RegExp(`data-acao="rapido-${v}" data-id="a"[\\s\\S]*?<b>${t}</b>`), t);
  assert.match(h, /Ligar para o banco/);
  assert.match(h, /data-ajuda="menurapido"/);
  acao(m, "rapido-amanha", { id: "a" });
  const g = ultimo(m, "a");
  assert.deepEqual([g.dia, g.hoje], [AMANHA, null]);
  assert.equal(aberta(m), false);
  assert.match(m.r("__brindes").pop(), /amanhã/i);
  m.r("__desfazer()");
  assert.deepEqual([m.it("a").dia, m.it("a").hoje], [null, HOJE]);
});

test("menu rapido: Hoje poe a estrela; Lixo com Desfazer; Adiar abre Quando; Agendar so com dia marca o dia", () => {
  const m = comTarefas([tarefa("a"), tarefa("b"), tarefa("c"), tarefa("d")]);
  m.r('ACOES["menu-rapido"]({ id: "a" })'); acao(m, "rapido-hoje", { id: "a" });
  assert.equal(ultimo(m, "a").hoje, HOJE);
  m.r('ACOES["menu-rapido"]({ id: "b" })'); acao(m, "rapido-lixo", { id: "b" });
  assert.equal(ultimo(m, "b").lista, "lixo");
  m.r("__desfazer()");
  assert.equal(m.it("b").lista, "proximas");
  m.r('ACOES["menu-rapido"]({ id: "c" })'); acao(m, "rapido-adiar", { id: "c" });
  assert.equal(m.r("!!folhaAtual.Q && folhaAtual.id"), "c");
  m.r("fecharTodasAsFolhas()");
  m.r('ACOES["menu-rapido"]({ id: "d" })'); acao(m, "rapido-agendar", { id: "d" });
  assert.match(m.html(), /id="r-dia"/);
  m.preencher({ "r-dia": "2026-12-14", "r-hora": "" });
  m.semTrava(); m.r('FORMS["rapido-data"]()');
  assert.deepEqual([ultimo(m, "d").dia, ultimo(m, "d").quando], ["2026-12-14", null]);
});

/* ---------- Virar tarefa ---------- */
test("Virar tarefa: o passo vai para Proximas acoes, com Desfazer; com dia e hora vira lembrete", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", escalas: [{ id: "e1", nome: "E1", feita: false }] }], itens: [{ id: "s", titulo: "Pedir amostras" }, { id: "t", titulo: "Testar o tecido" }] });
  acao(m, "virar-tarefa", { id: "s" });
  assert.match(m.html(), /<h2>Virar tarefa<\/h2>/);
  assert.match(m.html(), /Pedir amostras/);
  acao(m, "vt", { modo: "sem" });
  assert.deepEqual([ultimo(m, "s").lista, ultimo(m, "s").plano], ["proximas", "p"]);
  assert.equal(m.r("__brindes").pop(), "Virou tarefa, sem data.");
  m.r("__desfazer()");
  assert.equal(m.it("s").lista, "passo");
  acao(m, "virar-tarefa", { id: "t" });
  m.preencher({ "vt-dia": "2026-12-12", "vt-hora": "09:00", "vt-alarme": "urgente" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  const t = ultimo(m, "t");
  assert.deepEqual([t.lista, t.quando, t.alarme], ["proximas", "2026-12-12T09:00", "urgente"]);
});

test("o texto da tarefa e escapado em todas as folhas da tarefa", () => {
  const m = comTarefas([tarefa("a", { titulo: RUIM, bloco: { dia: HOJE, id: "h0900" } }), passo("f", "a", 0, { titulo: RUIM })]);
  for (const abrir of ['abrirAgora("a")', 'abrirAgora("f")', 'abrirQuando("a")', `abrirTempo({ item: "a", sub: null, titulo: ${J(RUIM)} })`, 'abrirMenuRapido("a")', 'abrirDividir("a")', `abrirFimDeBloco(${J(HOJE)}, "h0900")`]) {
    m.r("fecharTodasAsFolhas(); " + abrir);
    const h = m.html();
    assert.ok(h.length > 0 && !h.includes("<img src=x"), abrir);
    assert.ok(h.includes("&quot;&gt;&lt;img src=x"), abrir);
    assert.ok(!/\p{Extended_Pictographic}/u.test(h), abrir + " sem emoji");
    for (const [, k] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}]) && AJUDA[${J(k)}][1].length > 40`), "o ? " + k);
  }
});

/* ---------- Virar tarefa de um item de lista ---------- */
const FILMES = { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "Quero ver" }], criada: 1 } };
const doFilme = (id, mais = {}) => Object.assign({ id, titulo: "Ver " + id, lista: "colecao", colecao: "f", coluna: "a", ordemLista: 1, plano: null, escala: null }, mais);
function comFilmes(its) {
  const m = carregar({ agoraEm: AGORA, itens: its });
  m.r(`PV.cfg = ${J(FILMES)}`);
  return m;
}
test("virar tarefa de um item de lista: Sem data, Hoje, dia com e sem hora, o prazo sozinho; continua na lista e o Desfazer volta a só item", () => {
  const m = comFilmes(["a", "b", "c", "d", "e"].map(id => doFilme(id)));
  m.r('abrirVirarTarefa("a")');
  assert.match(m.html(), /<h2>Virar tarefa<\/h2>/);
  assert.match(m.html(), /data-ajuda="virartarefalista"/);
  assert.match(m.html(), /id="vt-prazo"/, "o prazo, opcional, só no item de lista");
  assert.match(m.html(), /id="vt-prazo-hora"/);
  m.preencher({ "vt-prazo": "", "vt-prazo-hora": "" });
  acao(m, "vt", { modo: "sem" });
  const a = ultimo(m, "a");
  assert.deepEqual([a.lista, a.colecao, a.hoje, a.dia, a.quando, a.prazo], ["proximas", "f", null, null, null, null]);
  assert.equal(m.r("__brindes").pop(), "Virou tarefa, sem data. Continua em Filmes.");
  assert.equal(aberta(m), false);
  m.r("__desfazer()");
  assert.deepEqual([m.it("a").lista, m.it("a").colecao], ["colecao", "f"], "o Desfazer volta a só item");

  m.r('abrirVirarTarefa("b")');
  m.preencher({ "vt-prazo": "", "vt-prazo-hora": "" });
  acao(m, "vt", { modo: "hoje" });
  assert.deepEqual([ultimo(m, "b").lista, ultimo(m, "b").hoje], ["proximas", HOJE]);
  assert.equal(m.r("__brindes").pop(), "Virou tarefa e entrou em Hoje. Continua em Filmes.");

  m.r('abrirVirarTarefa("c")');
  m.preencher({ "vt-dia": "2026-12-14", "vt-hora": "", "vt-prazo": "", "vt-prazo-hora": "" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  assert.deepEqual([ultimo(m, "c").dia, ultimo(m, "c").quando, ultimo(m, "c").alarme], ["2026-12-14", null, undefined]);

  m.r('abrirVirarTarefa("d")');
  m.preencher({ "vt-dia": "2026-12-12", "vt-hora": "09:00", "vt-alarme": "urgente", "vt-prazo": "", "vt-prazo-hora": "" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  assert.deepEqual([ultimo(m, "d").quando, ultimo(m, "d").alarme, ultimo(m, "d").colecao], ["2026-12-12T09:00", "urgente", "f"]);
  assert.match(m.r("__brindes").pop(), /^Virou lembrete: toca .+ Continua em Filmes\.$/);

  m.r('abrirVirarTarefa("e")');
  m.preencher({ "vt-prazo": "2026-12-20", "vt-prazo-hora": "18:00" });
  acao(m, "vt", { modo: "sem" });
  assert.deepEqual([ultimo(m, "e").lista, ultimo(m, "e").prazo, ultimo(m, "e").dia], ["proximas", "2026-12-20T18:00", null], "o prazo sozinho, sem data");
});

test("virar tarefa de um item de lista: dia que já passou ou dia em branco deixa a folha aberta com a mensagem; o passo não ganha prazo", () => {
  const m = comFilmes([doFilme("a")]);
  m.r('abrirVirarTarefa("a")');
  m.preencher({ "vt-dia": "2026-12-01", "vt-hora": "", "vt-prazo": "", "vt-prazo-hora": "" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  assert.equal(m.r("__brindes").pop(), "Escolha um dia que ainda não passou.");
  assert.equal(aberta(m), true, "a folha fica");
  assert.equal(m.it("a").lista, "colecao");
  m.preencher({ "vt-dia": "", "vt-hora": "", "vt-prazo": "", "vt-prazo-hora": "" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  assert.equal(m.r("__brindes").pop(), "Escolha o dia.");
  assert.equal(aberta(m), true);
  m.preencher({ "vt-prazo": "2026-13-45", "vt-prazo-hora": "" });
  acao(m, "vt", { modo: "sem" });
  assert.match(m.r("__brindes").pop(), /^O prazo é uma data/);
  assert.equal(aberta(m), true);
  assert.equal(m.it("a").lista, "colecao");

  const p = carregar({ agoraEm: AGORA, planos: [{ id: "p", escalas: [{ id: "e1", nome: "E1", feita: false }] }], itens: [{ id: "s", titulo: "Pedir amostras" }] });
  p.r('abrirVirarTarefa("s")');
  assert.doesNotMatch(p.html(), /vt-prazo/, "a folha do passo é a de hoje, sem prazo");
  assert.match(p.html(), /data-ajuda="virartarefa"/);
});
