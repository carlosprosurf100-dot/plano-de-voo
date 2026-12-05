// Testes do recado de cada gravacao (src/lugar.js): de onde veio (app ou site), de qual aparelho e,
// se ligado, de qual lugar. O recado sai na hora, com o que ja se sabe; a posicao e pedida por fora.
// Rodar: node --test "testes/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const T0 = Date.UTC(2026, 11, 5, 15, 0);
const OPCOES = { enableHighAccuracy: false, maximumAge: 300000, timeout: 20000 };
const SAO_PAULO = { coords: { latitude: -23.550521, longitude: -46.633308, accuracy: 25.4 } };

function guardaFalsa(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}
/* Geolocalizacao de mentira: guarda cada pedido; o teste responde quando quiser. */
function geoFalsa() {
  const pedidos = [];
  return { pedidos, getCurrentPosition(ok, erro, opcoes) { pedidos.push({ ok, erro, opcoes }); } };
}
function carregar({ geo = geoFalsa(), navegador, guarda = guardaFalsa(), janela, semGuarda = false, relogios } = {}) {
  const globais = { console, navigator: navegador === undefined ? { geolocation: geo } : navegador };
  if (relogios) Object.assign(globais, relogios);
  if (navegador === null) delete globais.navigator;
  if (!semGuarda) globais.localStorage = guarda;
  if (janela) globais.window = janela;
  const ctx = vm.createContext(globais);
  for (const arq of ["dados.js", "nativo.js", "lugar.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  ctx.__t = T0;
  vm.runInContext("Date.now = () => __t;", ctx);  // agora() le daqui
  const r = codigo => {
    const v = vm.runInContext(codigo, ctx);
    return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v;
  };
  return { ctx, r, geo, guarda, hora: ms => { ctx.__t = ms; } };
}

test("recado do site: origem site, aparelho de 8 letras que nao muda, sem lugar antes da primeira posicao", () => {
  const { r, guarda } = carregar();
  const rec = r("recadoAgora()");
  assert.equal(rec.origem, "site");
  assert.match(rec.aparelho, /^[0-9a-z]{8}$/);
  assert.equal(rec.lugar, "");
  assert.equal(r("recadoAgora()").aparelho, rec.aparelho);
  assert.equal(guarda.getItem("pv:aparelho"), rec.aparelho);
  // uma vez por instalacao: a pagina aberta de novo usa o mesmo
  assert.equal(carregar({ guarda }).r("recadoAgora()").aparelho, rec.aparelho);
});

test("a posicao de ate 15 min vai no recado; a mais velha nao", () => {
  const { r, geo, guarda, hora } = carregar();
  r("recadoAgora()");
  assert.equal(geo.pedidos.length, 1);
  geo.pedidos[0].ok(SAO_PAULO);
  assert.equal(r("recadoAgora()").lugar, "-23.55052,-46.63331,25");
  assert.deepEqual(r("Lugar.pos"), { lat: -23.550521, lon: -46.633308, precisao: 25.4, em: T0 });
  assert.deepEqual(JSON.parse(guarda.getItem("pv:lugar")), { lat: -23.550521, lon: -46.633308, precisao: 25.4, em: T0 });
  hora(T0 + 15 * 60000);
  assert.equal(r("recadoAgora()").lugar, "-23.55052,-46.63331,25");
  hora(T0 + 15 * 60000 + 1);
  assert.equal(r("recadoAgora()").lugar, "");
  // a pagina aberta de novo usa a posicao guardada, se ainda valer
  const outra = carregar({ guarda });
  outra.hora(T0 + 60000);
  assert.equal(outra.r("recadoAgora()").lugar, "-23.55052,-46.63331,25");
});

test("pedir a posicao nunca espera, no maximo uma por minuto e nunca duas ao mesmo tempo", async () => {
  const { r, geo, hora } = carregar();
  assert.equal(r("typeof recadoAgora().then"), "undefined");  // o recado nao e promessa: sai na hora
  r("recadoAgora(); recadoAgora(); recadoAgora();");
  assert.equal(geo.pedidos.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(geo.pedidos[0].opcoes)), OPCOES);
  geo.pedidos[0].ok(SAO_PAULO);
  hora(T0 + 59999);
  r("recadoAgora()");
  assert.equal(geo.pedidos.length, 1);
  hora(T0 + 60000);
  r("recadoAgora()");
  assert.equal(geo.pedidos.length, 2);
  // o segundo pedido nao respondeu: nem o tempo nem o "forcar" abrem outro
  hora(T0 + 5 * 60000);
  r("recadoAgora()");
  const forcado = r("pedirPosicao(true)");
  assert.equal(geo.pedidos.length, 2);
  geo.pedidos[1].ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } });
  await forcado;
  assert.equal(r("Lugar.pedindo"), false);
  // forcar ignora o minuto, mas so quando nao ha pedido no ar
  const outro = r("pedirPosicao(true)");
  assert.equal(geo.pedidos.length, 3);
  geo.pedidos[2].erro({ code: 3, message: "timeout" });
  await outro;
  assert.equal(r("Lugar.negado"), false);
});

test("lugar desligado no cfg nao manda nem pede", () => {
  const { r, geo } = carregar();
  r('PV.cfg["registro.lugar"] = false; Lugar.pos = { lat: 1, lon: 2, precisao: 3, em: Date.now() };');
  assert.equal(r("lugarLigado()"), false);
  assert.equal(r("recadoAgora()").lugar, "");
  assert.equal(geo.pedidos.length, 0);
  // qualquer outro valor liga
  r('PV.cfg["registro.lugar"] = true');
  assert.equal(r("lugarLigado()"), true);
  assert.equal(r("recadoAgora()").lugar, "1.00000,2.00000,3");
  r('delete PV.cfg["registro.lugar"]');
  assert.equal(r("lugarLigado()"), true);
});

test("aparelho que negou: sem lugar e Lugar.negado", async () => {
  const { r, geo, hora } = carregar();
  r("recadoAgora()");
  geo.pedidos[0].erro({ code: 1, message: "User denied Geolocation" });
  assert.equal(r("Lugar.negado"), true);
  assert.equal(r("Lugar.pedindo"), false);
  assert.equal(r("recadoAgora()").lugar, "");
  // liberou depois nas configuracoes: a proxima posicao apaga a marca
  hora(T0 + 60000);
  r("recadoAgora()");
  geo.pedidos[1].ok(SAO_PAULO);
  assert.equal(r("Lugar.negado"), false);
  assert.equal(r("recadoAgora()").lugar, "-23.55052,-46.63331,25");
});

test("sem geolocalizacao ou com erro, o recado sai mesmo assim", async () => {
  const semNavegador = carregar({ navegador: null });
  assert.equal(semNavegador.r("typeof navigator"), "undefined");
  assert.equal(semNavegador.r("recadoAgora()").lugar, "");
  await semNavegador.r("pedirPosicao(true)");

  const quebrada = carregar({ geo: { getCurrentPosition() { throw new Error("bloqueado"); } } });
  const rec = quebrada.r("recadoAgora()");
  assert.equal(rec.lugar, "");
  assert.match(rec.aparelho, /^[0-9a-z]{8}$/);
  assert.equal(quebrada.r("Lugar.pedindo"), false);
  await quebrada.r("pedirPosicao(true)");

  // sem localStorage (ou com ele bloqueado): o aparelho vale so nesta pagina, e o recado sai
  const semGuarda = carregar({ semGuarda: true });
  assert.match(semGuarda.r("recadoAgora()").aparelho, /^[0-9a-z]{8}$/);
  const bloqueada = carregar({ guarda: { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("SecurityError"); } } });
  const recB = bloqueada.r("recadoAgora()");
  assert.match(recB.aparelho, /^[0-9a-z]{8}$/);
  bloqueada.geo.pedidos[0].ok(SAO_PAULO);
  assert.equal(bloqueada.r("recadoAgora()").lugar, "-23.55052,-46.63331,25");
});

test("no app a origem e app e o aparelho vem do Android", () => {
  const janela = { Capacitor: { isNativePlatform: () => true, Plugins: { Plano: {} } } };
  const { r, guarda } = carregar({ janela });
  r('guardarAparelho("k3v9x0pq")');
  const rec = r("recadoAgora()");
  assert.deepEqual({ origem: rec.origem, aparelho: rec.aparelho }, { origem: "app", aparelho: "k3v9x0pq" });
  assert.equal(guarda.getItem("pv:aparelho"), "k3v9x0pq");
  for (const ruim of ['"<x>"', '"ABCDEFGH"', '"abc"', '"a".repeat(41)', "null", "42"]) r(`guardarAparelho(${ruim})`);
  assert.equal(r("recadoAgora()").aparelho, "k3v9x0pq");
  // fora do app nativo (Capacitor no navegador), e site
  assert.equal(carregar({ janela: { Capacitor: { isNativePlatform: () => false, Plugins: { Plano: {} } } } }).r("origemDaPagina()"), "site");
});

test("a sessao do app entrega o aparelho do Android a pagina", async () => {
  const janela = { Capacitor: { isNativePlatform: () => true, Plugins: { Plano: {} } } };
  const { r } = carregar({ janela });
  r("var S = sessaoNativa({ sessao: async () => ({ entrou: true, usuario: 'u1', email: 'c@x.com', aparelho: 'k3v9x0pq' }) })");
  assert.deepEqual(JSON.parse(JSON.stringify(await r("S.obter()"))), { usuario: "u1", email: "c@x.com" });
  assert.equal(r("idDoAparelho()"), "k3v9x0pq");
  // app 1.6 (sem aparelho) ou aparelho estranho: a sessao vale do mesmo jeito e a pagina usa o id dela
  const antigo = carregar({ janela });
  antigo.r("var S = sessaoNativa({ sessao: async () => ({ entrou: true, usuario: 'u1', aparelho: '<x>' }) })");
  assert.equal((await antigo.r("S.obter()")).usuario, "u1");
  assert.match(antigo.r("idDoAparelho()"), /^[0-9a-z]{8}$/);
});

test("pedido que nunca responde (aviso de permissao esquecido) solta a trava depois de um minuto", async () => {
  const timers = [];
  const relogios = { setTimeout: (fn, ms) => { timers.push({ fn, ms, vivo: true }); return timers.length; }, clearTimeout: n => { if (timers[n - 1]) timers[n - 1].vivo = false; } };
  const { r, geo, hora } = carregar({ relogios });
  const pedido = r("pedirPosicao(true)");
  assert.equal(geo.pedidos.length, 1);
  assert.deepEqual(timers.map(t => t.ms), [60000]);
  hora(T0 + 60000);
  timers[0].fn();
  await pedido;
  assert.equal(r("Lugar.pedindo"), false);
  r("recadoAgora()");
  assert.equal(geo.pedidos.length, 2);
  // a resposta que chega a tempo desliga o vigia; a atrasada ainda vale como posicao
  geo.pedidos[1].ok(SAO_PAULO);
  assert.equal(timers[1].vivo, false);
  geo.pedidos[0].ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } });
  assert.equal(r("recadoAgora()").lugar, "1.00000,2.00000,3");
});
