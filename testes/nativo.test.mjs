// Testes da ponte com o app Android (src/nativo.js) e do login entregue ao Android (src/nuvem.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, Date, URLSearchParams });
  for (const arq of ["dados.js", "nativo.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : v; };
}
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
  const cliente = { from: () => ({ select() { return this; }, in() { return this; }, limit() { return this; }, maybeSingle() { this.um = true; return this; }, then(ok) { return ok({ data: this.um ? null : [], error: null }); } }) };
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
