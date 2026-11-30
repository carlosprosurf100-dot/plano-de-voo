// Testes da ponte com o app Android (src/nativo.js) e do login entregue ao Android (src/nuvem.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval, Date, URLSearchParams, localStorage: guardaDeTeste() });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "nativo.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : v; };
}
function guardaDeTeste() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const AGORA = new Date("2026-11-28T10:00").getTime();

test("so entram lembretes futuros, abertos e de lista ativa", () => {
  const r = carregar();
  const itens = [
    { id: "a", titulo: "boleto", quando: "2026-11-28T15:30", lista: "proximas", feitoEm: null },
    { id: "b", titulo: "passou", quando: "2026-11-28T09:00", lista: "proximas", feitoEm: null },
    { id: "c", titulo: "feito", quando: "2026-11-29T09:00", lista: "proximas", feitoEm: 123 },
    { id: "d", titulo: "lixo", quando: "2026-11-29T09:00", lista: "lixo", feitoEm: null },
    { id: "e", titulo: "sem hora", quando: null, lista: "entrada", feitoEm: null },
  ];
  const plano = r(`planejarLembretes(${JSON.stringify(itens)}, ${AGORA})`);
  assert.deepEqual(plano.map(l => l.id), ["a"]);
  assert.equal(plano[0].quando, new Date("2026-11-28T15:30").getTime());
});

test("data sem hora vale as 9h do dia", () => {
  const r = carregar();
  const plano = r(`planejarLembretes([{ id: "x", titulo: "t", quando: "2026-11-29", lista: "entrada" }], ${AGORA})`);
  assert.equal(plano[0].quando, new Date("2026-11-29T09:00").getTime());
});

test("em ordem de hora e no maximo 200 (o Android limita os alarmes)", () => {
  const r = carregar();
  const itens = Array.from({ length: 250 }, (_, k) => ({ id: "i" + k, titulo: "t", lista: "proximas",
    quando: new Date(AGORA + (250 - k) * 60000).toISOString().slice(0, 16) }));
  const plano = r(`planejarLembretes(${JSON.stringify(itens)}, ${AGORA})`);
  assert.equal(plano.length, 200);
  assert.ok(plano.every((l, k) => k === 0 || plano[k - 1].quando <= l.quando));
});

test("no app, o login e do Android: o banco usa a sessao que ele entrega", async () => {
  const r = carregar();
  const chamadas = [];
  r("var PlanoFalso = { sessao: async () => ({ entrou: true, usuario: 'u9', email: 'c@x.com' }), " +
    "enviarCodigo: async o => __ch.push(['codigo', o.email]), entrar: async o => __ch.push(['entrar', o.codigo]), sair: async () => __ch.push(['sair']) };");
  r("var __ch = []");
  const cliente = { from: () => ({ select() { return this; }, in() { return this; }, limit() { return this; }, order() { return this; }, maybeSingle() { this.um = true; return this; }, then(ok) { return ok({ data: this.um ? null : [], error: null }); } }) };
  r("var __cl = null");
  const ctx = r("this");
  ctx.__cl = cliente;
  r("var B = criarBanco(__cl, { getItem: () => null, setItem() {} }, { sessao: sessaoNativa(PlanoFalso) });");
  await r("B.ligar(() => {})");
  assert.equal(r("PV.email"), "c@x.com");
  assert.equal(r("PV.precisaEntrar"), false);
  await r("B.enviarCodigo('c@x.com')");
  await r("B.sair()");
  assert.deepEqual(r("__ch").map(c => c[0]), ["codigo", "sair"]);
});

test("sem token no celular o pedido falha (nao vai sem login e volta vazio)", async () => {
  const r = carregar();
  r("var S = sessaoNativa({ configurar: async () => {}, token: async () => ({ token: null }) }, { url: 'u', chave: 'k' })");
  await assert.rejects(() => r("S.token()"));
  r("var S2 = sessaoNativa({ token: async () => ({ token: 'abc' }) })");
  assert.equal(await r("S2.token()"), "abc");
});

test("links do widget e dos atalhos viram a tela certa", () => {
  const r = carregar();
  r("var __ab = []; var folhaAtual = null; var TIPOS = [['entrada'],['hoje'],['lembrete'],['timer']];" +
    "abrirCaptura = t => __ab.push('captura:' + t); navegar = x => __ab.push('ir:' + x);");
  r("abrirLinkDoApp('planodevoo://captura?tipo=lembrete'); abrirLinkDoApp('planodevoo://captura?tipo=xyz'); abrirLinkDoApp('planodevoo://hoje'); abrirLinkDoApp('https://malicia.com/hoje')");
  assert.deepEqual(r("__ab"), ["captura:lembrete", "captura:entrada", "ir:hoje"]);
});

test("o icone Caixa de entrada abre a lista e fecha a folha que estiver aberta", () => {
  const r = carregar();
  r("var __ab = []; var folhaAtual = {}; fecharFolha = () => { __ab.push('fechou'); folhaAtual = null; }; navegar = x => __ab.push('ir:' + x);");
  r("abrirLinkDoApp('planodevoo://entrada')");
  assert.deepEqual(r("__ab"), ["fechou", "ir:entrada"]);
});

test("item que chegou pelo Compartilhar aparece na tela aberta (so com a conta pronta)", () => {
  const r = carregar();
  r("var __n = 0; Banco.voltouRede = () => { __n++; }; PV.pronto = false; aoChegarCompartilhado();");
  assert.equal(r("__n"), 0);
  r("PV.pronto = true; aoChegarCompartilhado();");
  assert.equal(r("__n"), 1);
});

test("links do titulo e da nota viram botoes: so https, sem repetir e sem a pontuacao do fim", () => {
  const r = carregar();
  assert.deepEqual(r("linksDoItem({ titulo: 'Olha https://a.com/x?y=1.', nota: '(https://b.com/z), https://a.com/x?y=1 http://c.com javascript:alert(1)' })"),
    ["https://a.com/x?y=1", "https://b.com/z"]);
  assert.deepEqual(r("linksDoItem({ titulo: 'nada' })"), []);
  const html = r("blocoLinks({ titulo: 'https://a.com/?q=\\'&x=1', nota: '' })");
  assert.ok(html.includes('rel="noopener"') && html.includes("&amp;x=1") && !html.includes("'&x"));
  assert.equal(r("blocoLinks({ titulo: 'nada' })"), "");
});

function comPluginFalso(r) {
  r("var __ag = []; paraHoje = () => []; desenhar = () => {}; var Cap = { fotos: null }; Banco.idsPendentes = () => ['x1'];" +
    "Nativo.P = { agendar: async o => __ag.push(o), timer: async () => {}, estado: async () => ({}) }; PV.pronto = true; PV.cfg = {};" +
    `PV.itens = new Map([['x1', { id: 'x1', titulo: 'boleto', lista: 'proximas', quando: '2099-01-01T10:00' }]]);`);
}

test("ao sair do app, avisa o Android na hora (sem esperar os 2 s) e diz o que esta na fila", () => {
  const r = carregar();
  comPluginFalso(r);
  aoMudarVisibilidadeNoApp(r, "hidden");
  const ag = r("__ag");
  assert.equal(ag.length, 1);
  assert.deepEqual(ag[0].pendentes, ["x1"]);
  assert.deepEqual(ag[0].lembretes.map(l => l.id), ["x1"]);
});

test("ao voltar ao app, reafirma o plano mesmo sem mudanca", () => {
  const r = carregar();
  comPluginFalso(r);
  aoMudarVisibilidadeNoApp(r, "hidden");
  aoMudarVisibilidadeNoApp(r, "visible");
  aoMudarVisibilidadeNoApp(r, "hidden");
  assert.equal(r("__ag").length, 2);
});
function aoMudarVisibilidadeNoApp(r, estado) { r(`aoMudarVisibilidade(${JSON.stringify(estado)})`); }

function comFotoPendente(r, upload) {
  r("localStorage.setItem('pv:fotos-pendentes', JSON.stringify([{ item: 'x1', caminho: '/cache/compartilhados/a.png' }]));" +
    "var __salvos = []; Banco.item = it => __salvos.push(it); lerArquivoDoCelular = async c => ({ caminho: c });" +
    "PV.itens = new Map([['x1', { id: 'x1', titulo: 'print', lista: 'entrada', fotos: [] }]]); PV.pronto = true;");
  r("var Cap = { fotos: { upload: " + upload + " } }");
}

test("print compartilhado sem internet sobe quando a rede volta e entra no item", async () => {
  const r = carregar();
  comFotoPendente(r, "async b => ({ id: 'u1/f.png' })");
  await r("subirFotosPendentes()");
  assert.deepEqual(r("PV.itens.get('x1').fotos"), ["u1/f.png"]);
  assert.equal(r("__salvos.length"), 1);
  assert.equal(r("localStorage.getItem('pv:fotos-pendentes')"), "[]");
});

test("ainda sem internet, o print continua esperando", async () => {
  const r = carregar();
  comFotoPendente(r, "async () => { throw new Error('sem rede'); }");
  await r("subirFotosPendentes()");
  assert.equal(JSON.parse(r("localStorage.getItem('pv:fotos-pendentes')")).length, 1);
  assert.equal(r("__salvos.length"), 0);
});

test("item apagado antes de a foto subir: a pendencia some", async () => {
  const r = carregar();
  comFotoPendente(r, "async b => ({ id: 'u1/f.png' })");
  r("PV.itens = new Map()");
  await r("subirFotosPendentes()");
  assert.equal(r("localStorage.getItem('pv:fotos-pendentes')"), "[]");
});
