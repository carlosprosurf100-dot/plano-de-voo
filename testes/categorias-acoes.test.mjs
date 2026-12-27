// Categorias nas Acoes (pedido de 27/12/2026): cada rota diz se as acoes dela aparecem nas Acoes sempre, so a partir do
// dia ou nunca (rotas.js: modoNasAcoes, dataDoItem, escondidaNasAcoes); a aba Acoes esconde as que a rota manda esconder
// e oferece "Ver <rota>" (telas-acoes.js); a Ordem do Filtrar poe as acoes pelo prazo ou pelo dia, do mais perto para o
// mais longe, e fica guardada no aparelho; a folha da rota no Hangar escolhe o modo e traz as acoes por uma palavra.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const ANIV = { nome: "Aniversários", peso: 2, ordem: 5, subs: [], acoes: "nodia" };
const OCULTA = { nome: "Ocultas", peso: 2, ordem: 6, subs: [], acoes: "nunca" };
const guarda = () => { const g = new Map(); return { g, localStorage: { getItem: k => (g.has(k) ? g.get(k) : null), setItem: (k, v) => { g.set(k, String(v)); }, removeItem: k => { g.delete(k); } } }; };
function com(its = [], { cfg = { "rota.aniv": ANIV, "rota.oculta": OCULTA }, planos = [], globais = {} } = {}) {
  const m = carregar({ agoraEm: AGORA, itens: its.map(i => tarefa(i.id, i)), planos, globais });
  m.r(`PV.cfg = ${J(cfg)}; T.rota = "acoes"`);
  return m;
}
const tela = m => m.r("telaAcoes()");
const sub = (m, s) => m.r(`T.subs.acoes = ${J(s)}`);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const tem = (h, id) => h.includes(`data-id="${id}"`);
const esconde = (m, id, rotaFiltrada = "") => m.r(`escondidaNasAcoes(PV.itens.get(${J(id)}), ${AGORA}, ${J(rotaFiltrada)})`);

/* ---------- rotas.js ---------- */
test("modoNasAcoes: sem escolha e sempre; nodia e nunca vem da rota; valor desconhecido vale sempre", () => {
  const m = com([], { cfg: { "rota.aniv": ANIV, "rota.oculta": OCULTA, "rota.x": { nome: "X", peso: 2, ordem: 7, subs: [], acoes: "talvez" } } });
  assert.equal(m.r('modoNasAcoes("trabalho")'), "sempre");
  assert.equal(m.r('modoNasAcoes("aniv")'), "nodia");
  assert.equal(m.r('modoNasAcoes("oculta")'), "nunca");
  assert.equal(m.r('modoNasAcoes("x")'), "sempre");
  assert.equal(m.r('modoNasAcoes("naoexiste")'), "sempre");
  assert.equal(m.r("modoNasAcoes(null)"), "sempre");
});

test("dataDoItem: a mais perto entre lembrete, fazer no dia e prazo; sem nenhuma e vazio", () => {
  const m = com([
    { id: "a", quando: "2026-12-20T09:00", dia: "2026-12-18", prazo: "2026-12-25" },
    { id: "b", prazo: "2026-12-14T18:00" },
    { id: "c" },
  ]);
  assert.equal(m.r('dataDoItem(PV.itens.get("a"))'), "2026-12-18");
  assert.equal(m.r('dataDoItem(PV.itens.get("b"))'), "2026-12-14T18:00");
  assert.equal(m.r('dataDoItem(PV.itens.get("c"))'), "");
});

test("escondidaNasAcoes: Só a partir do dia esconde a de data futura e mostra a de hoje, a vencida e a sem data", () => {
  const m = com([
    { id: "futura", rota: "aniv", quando: "2027-03-08T09:00", dia: "2027-03-08", prazo: "2027-03-08" },
    { id: "hoje", rota: "aniv", quando: "2026-12-10T09:00" },
    { id: "passou", rota: "aniv", dia: "2026-12-01" },
    { id: "semdata", rota: "aniv" },
    { id: "normal", dia: "2027-01-01" },
  ]);
  assert.equal(esconde(m, "futura"), true);
  assert.equal(esconde(m, "hoje"), false);
  assert.equal(esconde(m, "passou"), false);
  assert.equal(esconde(m, "semdata"), false);
  assert.equal(esconde(m, "normal"), false, "rota sem escolha nao esconde nada");
});

test("escondidaNasAcoes: Nunca esconde sempre, tambem pela rota herdada do plano; filtrar pela rota mostra", () => {
  const m = com([
    { id: "o1", rota: "oculta", dia: "2026-12-01" },
    { id: "o2", plano: "p1" },
    { id: "a1", rota: "aniv", dia: "2027-05-01" },
  ], { planos: [{ id: "p1", rota: "oculta", destino: "Plano" }] });
  assert.equal(esconde(m, "o1"), true);
  assert.equal(esconde(m, "o2"), true, "herdou do plano");
  assert.equal(esconde(m, "o1", "oculta"), false, "filtrando pela propria rota, aparece");
  assert.equal(esconde(m, "a1", "aniv"), false);
  assert.equal(esconde(m, "a1", "trabalho"), true, "filtro de outra rota nao muda nada");
});

/* ---------- a aba Acoes ---------- */
const mundo = (mais = {}) => com([
  { id: "niver", titulo: "Aniversário da Bela", rota: "aniv", quando: "2027-02-10T09:00", dia: "2027-02-10" },
  { id: "niverhoje", titulo: "Aniversário do Caio", rota: "aniv", quando: "2026-12-10T09:00" },
  { id: "segredo", rota: "oculta" },
  { id: "comum" },
], mais);

test("Todas e Proximas: escondem as que a rota manda e oferecem Ver <rota> com a contagem", () => {
  for (const s of ["todas", "proximas"]) {
    const m = mundo(); sub(m, s);
    const h = tela(m);
    assert.ok(!tem(h, "niver") && !tem(h, "segredo"), s);
    assert.ok(tem(h, "niverhoje") && tem(h, "comum"), s);
    assert.ok(h.includes('data-acao="filtro" data-g="rota" data-v="aniv"') && h.includes("Ver Aniversários (1)"), s);
    assert.ok(h.includes("Ver Ocultas (1)"), s);
  }
});

test("Ver <rota> liga o filtro da rota e mostra todas as dela, ate as de data futura", () => {
  const m = mundo(); sub(m, "todas");
  acao(m, "filtro", { g: "rota", v: "aniv" });
  const h = tela(m);
  assert.ok(tem(h, "niver") && tem(h, "niverhoje"));
  assert.ok(!tem(h, "comum") && !tem(h, "segredo"));
  assert.ok(!h.includes("Ver Aniversários"), "ja esta vendo");
});

test("Vencidos e Matriz tambem respeitam a rota escondida", () => {
  const m = com([
    { id: "vsegredo", rota: "oculta", prazo: "2026-12-01" },
    { id: "vcomum", prazo: "2026-12-01" },
    { id: "mfutura", rota: "aniv", dia: "2027-01-20" },
  ]);
  sub(m, "vencidos");
  let h = tela(m);
  assert.ok(tem(h, "vcomum") && !tem(h, "vsegredo"));
  assert.equal(m.r("acVencidas().length"), 1, "o numero da pilula Vencidos tambem");
  sub(m, "matriz");
  h = tela(m);
  assert.ok(tem(h, "vcomum") && !tem(h, "vsegredo") && !tem(h, "mfutura"));
});

test("Aguardando esconde a de rota escondida", () => {
  const m = com([{ id: "ag1", lista: "aguardando", rota: "oculta" }, { id: "ag2", lista: "aguardando" }]);
  sub(m, "aguardando");
  const h = tela(m);
  assert.ok(tem(h, "ag2") && !tem(h, "ag1"));
});

/* ---------- a Ordem ---------- */
const ordem = () => {
  const { g, localStorage } = guarda();
  const m = com([
    { id: "semdata", criado: 50 },
    { id: "prazolonge", prazo: "2027-01-30", dia: "2026-12-11", criado: 40 },
    { id: "prazoperto", prazo: "2026-12-12T18:00", criado: 30 },
    { id: "lembrete", quando: "2026-12-15T09:00", criado: 20 },
    { id: "diaperto", dia: "2026-12-13", prazo: "2027-03-01", criado: 10 },
  ], { globais: { localStorage } });
  return { m, g };
};
const posicoes = (h, ids) => ids.map(id => h.indexOf(`data-id="${id}"`));
const emOrdem = (h, ids) => { const p = posicoes(h, ids); assert.ok(p.every(x => x >= 0), "todas na tela: " + ids); assert.deepEqual([...p].sort((a, b) => a - b), p, "ordem: " + ids.join(" < ")); };

test("Ordem Prazo: do prazo mais perto para o mais longe; sem prazo no fim, na ordem de sempre", () => {
  for (const s of ["proximas", "todas"]) {
    const { m } = ordem(); sub(m, s);
    acao(m, "acoes-ordem", { v: "prazo" });
    emOrdem(tela(m), ["prazoperto", "prazolonge", "diaperto", "semdata", "lembrete"]);
  }
});

test("Ordem Fazer no dia: pelo dia (ou o dia do lembrete), do mais perto para o mais longe; sem dia no fim", () => {
  const { m } = ordem(); sub(m, "proximas");
  acao(m, "acoes-ordem", { v: "dia" });
  emOrdem(tela(m), ["prazolonge", "diaperto", "lembrete", "semdata", "prazoperto"]);
});

test("Ordem: fica guardada no aparelho, aparece como pilula e o ✕ volta ao padrao", () => {
  const { m, g } = ordem(); sub(m, "proximas");
  acao(m, "acoes-ordem", { v: "prazo" });
  assert.equal(g.get("pv.ordemAcoes"), "prazo");
  let h = tela(m);
  assert.ok(h.includes('data-acao="acoes-ordem" data-v=""') && h.includes("Prazo mais perto"));
  acao(m, "acoes-ordem", { v: "" });
  assert.equal(g.get("pv.ordemAcoes"), "");
  h = tela(m);
  assert.ok(!h.includes('data-acao="acoes-ordem" data-v=""'));
  acao(m, "acoes-ordem", { v: "bobagem" });
  assert.equal(m.r("T.ordemAcoes"), "", "valor desconhecido volta ao padrao");
});

test("Ordem: a pagina aberta de novo le a ordem guardada", () => {
  const { g, localStorage } = guarda();
  g.set("pv.ordemAcoes", "dia");
  const m = com([], { globais: { localStorage } });
  assert.equal(m.r("ordemDasAcoes()"), "dia");
  g.set("pv.ordemAcoes", "lixo");
  assert.equal(com([], { globais: { localStorage } }).r("ordemDasAcoes()"), "");
});

test("Filtrar: a folha tem a Ordem e o atalho Editar categorias", () => {
  const { m } = ordem(); sub(m, "proximas");
  m.r("acDesenharFiltros()");
  const h = m.r("acDesenharFiltros()");
  assert.ok(h.includes('data-acao="acoes-ordem" data-v="prazo"') && h.includes('data-acao="acoes-ordem" data-v="dia"'));
  assert.ok(h.includes('data-ir="planos" data-sub="hangar"'));
});

/* ---------- a folha da rota no Hangar ---------- */
const hangar = (its = []) => { const m = com(its); m.r('T.rota = "planos"; T.subs.planos = "hangar"'); return m; };
const sim = m => { m.semTrava(); m.r('ACOES["confirmar-ok"]({})'); };

test("folha da rota: mostra Nas Ações com a escolha atual e grava a nova", () => {
  const m = hangar();
  m.r('abrirRota("aniv")');
  const h = m.html();
  assert.ok(h.includes('id="hr-acoes"') && h.includes('value="nodia" selected'));
  m.preencher({ "hr-nome": "Aniversários", "hr-peso": "2", "hr-acoes": "nunca" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.equal(m.r('PV.cfg["rota.aniv"].acoes'), "nunca");
  m.r('abrirRota("trabalho")');
  assert.ok(m.html().includes('value="sempre" selected'));
  m.preencher({ "hr-nome": "Trabalho", "hr-peso": "2", "hr-acoes": "nodia" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.equal(m.r('PV.cfg["rota.trabalho"].acoes'), "nodia");
});

test("folha da rota: Trazer põe na rota as ações abertas com a palavra no título, depois de confirmar", () => {
  const m = hangar([
    { id: "t1", titulo: "Aniversário da Bela", rota: "trabalho", sub: "x" },
    { id: "t2", titulo: "aniversario do caio", lista: "aguardando" },
    { id: "t3", titulo: "Niver do Kael" },
    { id: "t4", titulo: "Aniversário velho", feitoEm: 5 },
    { id: "t5", titulo: "Anotação de aniversário", lista: "referencia" },
    { id: "t6", titulo: "Aniversário já na rota", rota: "aniv" },
    { id: "t7", titulo: "Aniversário no lixo", lista: "lixo" },
  ]);
  m.r('abrirRota("aniv")');
  m.preencher({ "hr-nome": "Aniversários", "hr-peso": "2", "hr-acoes": "nodia", "hr-trazer": "ANIVERSÁRIO" });
  acao(m, "hangar-trazer", { id: "aniv" });
  assert.equal(m.it("t1").rota, "trabalho", "so depois de confirmar");
  assert.match(m.html(), /Pôr 2 ações abertas com “ANIVERSÁRIO” na rota “Aniversários”\? 1 estava em outra rota\./);
  sim(m);
  assert.equal(m.it("t1").rota, "aniv"); assert.equal(m.it("t1").sub, "");
  assert.equal(m.it("t2").rota, "aniv");
  assert.notEqual(m.it("t3").rota, "aniv", "niver nao tem a palavra");
  assert.notEqual(m.it("t4").rota, "aniv", "concluida fica");
  assert.notEqual(m.it("t5").rota, "aniv", "anotacao fica");
  assert.notEqual(m.it("t7").rota, "aniv", "lixo fica");
  assert.ok(m.r("__brindes").some(b => /2 ações/.test(b)));
});

test("folha da rota: Trazer sem palavra ou sem nenhuma acao avisa e nao grava", () => {
  const m = hangar([{ id: "t1", titulo: "Comprar pão" }]);
  m.r('abrirRota("aniv")');
  m.preencher({ "hr-nome": "Aniversários", "hr-peso": "2", "hr-trazer": "  " });
  m.r("__gravou.length = 0");
  acao(m, "hangar-trazer", { id: "aniv" });
  m.preencher({ "hr-nome": "Aniversários", "hr-peso": "2", "hr-trazer": "festa" });
  acao(m, "hangar-trazer", { id: "aniv" });
  assert.equal(m.r("__gravou.length"), 0);
  const b = m.r("__brindes");
  assert.ok(b.some(t => /Escreva uma palavra/.test(t)) && b.some(t => /Nenhuma ação aberta/.test(t)));
});

test("criar subcategoria pela ficha ou pelo Hangar nao apaga o Nas Ações da rota", () => {
  const m = com([{ id: "a", rota: "aniv" }]);
  m.r('abrirEdicao("a")');
  m.semTrava(); m.r('ACOES["ficha-rota"]({ v: "aniv" }); ACOES["ficha-sub"]({ v: "__nova" })');
  m.preencher({ "e-sub-nome": "Família" });
  m.semTrava(); m.r('ACOES["ficha-sub-nova"]({})');
  assert.equal(m.r('PV.cfg["rota.aniv"].subs[0].nome'), "Família");
  assert.equal(m.r('modoNasAcoes("aniv")'), "nodia", "pela ficha");
  m.r("fecharTodasAsFolhas()");
  m.r('T.rota = "planos"; T.subs.planos = "hangar"; abrirRota("oculta")');
  m.preencher({ "hr-nova-sub": "Amigos" });
  acao(m, "hangar-sub-nova", { id: "oculta" });
  assert.equal(m.r('modoNasAcoes("oculta")'), "nunca", "pelo Hangar");
  assert.equal(m.r("rotaGravavel(rotaPorId(\"aniv\"), { nome: \"X\" })").acoes, "nodia", "a peca que as tres usam");
  assert.equal(m.r("rotaGravavel(rotaPorId(\"trabalho\"), {})").acoes, undefined, "rota sem escolha nao ganha o campo");
});
