// As regras de conexao (src/conexao.js): o link #conectar=, a conexao guardada no aparelho e a escolha na partida.
// Tudo com ref e chaves de mentira, montadas aqui.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { carregar } from "./apoio-telas.mjs";

const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const REF = "abcdefghijklmnopqrst", OUTRO = "tsrqponmlkjihgfedcba";
const jwt = p => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(p)}.assinatura`;
const ANON = jwt({ iss: "supabase", ref: REF, role: "anon" });
const ANON_OUTRO = jwt({ iss: "supabase", ref: OUTRO, role: "anon" });
const SERVICO = jwt({ iss: "supabase", ref: REF, role: "service_role" });
const SITE = "https://carlosprosurf100-dot.github.io/plano-de-voo/";
/* o mesmo texto esta em test_conexao_py.py: os dois lados tem que gerar o mesmo link */
const LINK_ESPERADO = SITE + "#conectar=eyJ1IjoiYWJjZGVmZ2hpamtsbW5vcHFyc3QiLCJrIjoiZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5LmV5SnBjM01pT2lKemRYQmhZbUZ6WlNJc0luSmxaaUk2SW1GaVkyUmxabWRvYVdwcmJHMXViM0J4Y25OMElpd2ljbTlzWlNJNkltRnViMjRpZlEuYXNzaW5hdHVyYSIsIm4iOiJBbmEgVGVzdGUifQ";

const m = carregar({});
const { r } = m;
const sobre = (nome, ...args) => r(`${nome}(${args.map(a => JSON.stringify(a)).join(", ")})`);
const linkDe = (u, k, n) => SITE + "#conectar=" + b64({ u, k, n });

/* um localStorage de mentira */
function guardaDe(inicial = {}) {
  const mapa = new Map(Object.entries(inicial));
  return { getItem: k => (mapa.has(k) ? mapa.get(k) : null), setItem: (k, v) => mapa.set(k, String(v)), removeItem: k => mapa.delete(k),
    get length() { return mapa.size; }, key: i => [...mapa.keys()][i] ?? null, chaves: () => [...mapa.keys()].sort() };
}
const historicoDe = () => { const chamadas = []; return { state: null, replaceState: (...a) => chamadas.push(a), chamadas }; };
const P = { url: "https://" + OUTRO + ".supabase.co", chave: ANON_OUTRO };
/* roda conexaoNaPartida dentro da pagina, com a guarda, o endereco e o historico do teste */
function partida({ guarda = guardaDe(), hash = "", hist = historicoDe() } = {}) {
  const pag = carregar({ globais: { __g: guarda, __h: hist, __e: { hash, pathname: "/plano-de-voo/", search: "" } } });
  const res = pag.r(`conexaoNaPartida(${JSON.stringify(P)}, __g, __e, __h)`);
  return { res, guarda, hist, Conexao: pag.r("Conexao") };
}

test("ida e volta", () => {
  const link = sobre("linkDeConexao", { ref: REF, chave: ANON, nome: "Ana Teste" });
  assert.deepEqual(sobre("conexaoDoLink", link), { ref: REF, url: "https://abcdefghijklmnopqrst.supabase.co", chave: ANON, nome: "Ana Teste" });
});

test("o link tem a forma combinada", () => {
  const link = sobre("linkDeConexao", { ref: REF, chave: ANON, nome: "Ana Teste" });
  assert.ok(link.startsWith(SITE + "#conectar="));
  assert.equal(link, LINK_ESPERADO);
  assert.equal(Buffer.from(link.split("#conectar=")[1], "base64url").toString("utf8"), `{"u":"${REF}","k":"${ANON}","n":"Ana Teste"}`);
});

test("recusa chave que nao e anon", () => {
  const ruins = [linkDe(REF, SERVICO, "Ana"), linkDe(REF, ANON_OUTRO, "Ana"), linkDe("ABC", ANON, "Ana"), linkDe(REF, ANON, ""),
    linkDe(REF, ANON, "x".repeat(41)), linkDe(REF, ANON, "Ana\nMaria"), LINK_ESPERADO.slice(0, LINK_ESPERADO.length - 80), "", "https://exemplo.com"];
  for (const t of ruins) assert.equal(sobre("conexaoDoLink", t), null, t);
});

test("tolera texto em volta", () => {
  const esperado = { ref: REF, url: "https://abcdefghijklmnopqrst.supabase.co", chave: ANON, nome: "Ana Teste" };
  assert.deepEqual(sobre("conexaoDoLink", "  " + LINK_ESPERADO + " \nVeja o passo a passo"), esperado);
  assert.deepEqual(sobre("conexaoDoLink", LINK_ESPERADO.split("#conectar=")[1]), esperado);
});

test("guardada corrompida vira nula", () => {
  const lida = guarda => carregar({ globais: { __g: guarda } }).r("conexaoGuardada(__g)");
  const com = o => guardaDe({ "pv:banco": JSON.stringify(o) });
  const boa = { ref: REF, url: "https://" + REF + ".supabase.co", chave: ANON, nome: "Ana" };
  assert.equal(lida(guardaDe({ "pv:banco": "{" })), null);
  assert.equal(lida(guardaDe()), null);
  assert.equal(lida(com({ ...boa, chave: SERVICO })), null);
  assert.deepEqual(lida(com(boa)), boa);
});

test("limpar so o que e do banco", () => {
  const guarda = guardaDe({ "pv:banco": "{}", "pv:fila": "[]", "pv:cache": "{}", "pv:fotos-pendentes": "[]", "pv:aparelho": "a", "pv:lugar": "l",
    "pv:mapa": "m", "pv:ajustes-dispensado": "1", "pv-sessao": "s", "pv-sessao-code-verifier": "c", outra: "o" });
  carregar({ globais: { __g: guarda } }).r("limparAparelho(__g)");
  assert.deepEqual(guarda.chaves(), ["outra", "pv:ajustes-dispensado", "pv:aparelho", "pv:lugar", "pv:mapa"]);
});

test("aparelhoLimpo: fila cheia ou sessao guardada sujam", () => {
  assert.equal(carregar({ globais: { __g: guardaDe() } }).r("aparelhoLimpo(__g)"), true);
  assert.equal(carregar({ globais: { __g: guardaDe({ "pv:fila": "[]" }) } }).r("aparelhoLimpo(__g)"), true);
  assert.equal(carregar({ globais: { __g: guardaDe({ "pv:fila": "[{}]" }) } }).r("aparelhoLimpo(__g)"), false);
  assert.equal(carregar({ globais: { __g: guardaDe({ "pv-sessao-x": "s" }) } }).r("aparelhoLimpo(__g)"), false);
});

test("partida sem nada usa o padrao", () => {
  const { res, Conexao } = partida();
  assert.equal(res.url, P.url);
  assert.equal(res.padrao, true);
  assert.equal(res.nome, "");
  assert.equal(Conexao.atual.url, P.url);
});

test("link num aparelho limpo troca e limpa o endereco", () => {
  const { res, guarda, hist, Conexao } = partida({ hash: "#conectar=" + LINK_ESPERADO.split("#conectar=")[1] });
  assert.equal(res.ref, REF);
  assert.equal(res.padrao, false);
  assert.equal(JSON.parse(guarda.getItem("pv:banco")).ref, REF);
  assert.equal(hist.chamadas.length, 1);
  assert.equal(hist.chamadas[0][2], "/plano-de-voo/");
  assert.equal(Conexao.pedido, null);
});

test("link num aparelho com fila nao troca", () => {
  const { res, guarda, Conexao } = partida({ guarda: guardaDe({ "pv:fila": "[{}]" }), hash: "#conectar=" + LINK_ESPERADO.split("#conectar=")[1] });
  assert.equal(res.url, P.url);
  assert.equal(res.padrao, true);
  assert.equal(Conexao.pedido.ref, REF);
  assert.equal(guarda.getItem("pv:banco"), null);
});

test("link invalido avisa e nao troca", () => {
  const { res, Conexao, hist } = partida({ hash: "#conectar=lixo" });
  assert.equal(Conexao.linkInvalido, true);
  assert.equal(res.url, P.url);
  assert.equal(hist.chamadas.length, 1);
});

test("link do mesmo banco nao pede nada", () => {
  const guardada = { ref: REF, url: "https://" + REF + ".supabase.co", chave: ANON, nome: "Ana Teste" };
  const { res, Conexao } = partida({ guarda: guardaDe({ "pv:banco": JSON.stringify(guardada), "pv:fila": "[{}]" }), hash: "#conectar=" + LINK_ESPERADO.split("#conectar=")[1] });
  assert.equal(Conexao.pedido, null);
  assert.equal(res.ref, REF);
  assert.equal(res.padrao, false);
});

test("link do banco padrao num aparelho com fila nao pede nada", () => {
  const link = "#conectar=" + b64({ u: OUTRO, k: ANON_OUTRO, n: "Carlos" });
  const { res, Conexao } = partida({ guarda: guardaDe({ "pv:fila": "[{}]" }), hash: link });
  assert.equal(Conexao.pedido, null);
  assert.equal(res.url, P.url);
});

test("a guardada vence o padrao", () => {
  const guardada = { ref: REF, url: "https://" + REF + ".supabase.co", chave: ANON, nome: "Ana Teste" };
  const { res } = partida({ guarda: guardaDe({ "pv:banco": JSON.stringify(guardada) }) });
  assert.deepEqual(res, { ...guardada, padrao: false });
});

test("manifesto sem backup e versao 5.8", () => {
  const ler = c => readFileSync(new URL("../" + c, import.meta.url), "utf8");
  assert.match(ler("app/android/app/src/main/AndroidManifest.xml"), /android:allowBackup="false"/);
  const gradle = ler("app/android/app/build.gradle");
  assert.match(gradle, /versionCode 44\b/);
  assert.match(gradle, /versionName "5\.8"/);
  assert.match(ler("src/ajustes.js"), /VERSAO = "5\.8"/);
});

/* ---- banco pausado ---- */
const PAUSADO_CORPO = "Project paused. Please unpause the project before proceeding.";
test("bancoPausado: 540 ou 5xx com paused; o resto nao", () => {
  assert.equal(sobre("bancoPausado", 540, PAUSADO_CORPO), true);
  assert.equal(sobre("bancoPausado", 503, "project is PAUSED"), true);
  for (const [s, c] of [[200, "{}"], [401, ""], [404, ""], [0, ""], [500, "erro"]]) assert.equal(sobre("bancoPausado", s, c), false, `${s}`);
});

function comRede(roteiro) {
  const chamadas = [];
  const fetch = async (url, op = {}) => {
    chamadas.push([url, op]);
    const x = roteiro(url, op);
    if (x === "cai") throw new TypeError("Failed to fetch");
    return { status: x.status, ok: x.status >= 200 && x.status < 300, text: async () => x.corpo || "" };
  };
  return { chamadas, m: carregar({ globais: { fetch } }) };
}
const URL_P = "https://" + REF + ".supabase.co";

test("conferirPausa: saude responde 540 -> pausado; responde 200 -> nao", async () => {
  const a = comRede(() => ({ status: 540, corpo: PAUSADO_CORPO }));
  assert.equal(await a.m.r(`conferirPausa(${JSON.stringify(URL_P)}, "k")`), true);
  assert.equal(a.chamadas[0][0], URL_P + "/auth/v1/health");
  assert.equal(a.chamadas[0][1].headers.apikey, "k");
  const b = comRede(() => ({ status: 200, corpo: "{}" }));
  assert.equal(await b.m.r(`conferirPausa(${JSON.stringify(URL_P)}, "k")`), false);
});

test("conferirPausa: banco nao responde mas o site responde -> pausado; sem internet -> nao", async () => {
  const a = comRede(u => (u.endsWith("/auth/v1/health") ? "cai" : { status: 200 }));
  assert.equal(await a.m.r(`conferirPausa(${JSON.stringify(URL_P)}, "k")`), true);
  assert.equal(a.chamadas[1][0], SITE + "icone.png");
  assert.equal(a.chamadas[1][1].method, "HEAD");
  const b = comRede(() => "cai");
  assert.equal(await b.m.r(`conferirPausa(${JSON.stringify(URL_P)}, "k")`), false);
  const c = comRede(u => (u.endsWith("/auth/v1/health") ? "cai" : { status: 404 }));
  assert.equal(await c.m.r(`conferirPausa(${JSON.stringify(URL_P)}, "k")`), false);
});

test("as filas por conta contam: aparelho não está limpo, o aviso soma todas e a troca de banco as tira", () => {
  const guarda = guardaDe({ "pv:fila": "[]", "pv:fila:u1": "[{}]", "pv:fila:u2": "[{},{}]", "pv:aparelho": "a" });
  const m = carregar({ globais: { __g: guarda } });
  assert.equal(m.r("aparelhoLimpo(__g)"), false);
  assert.equal(m.r("conexaoFilaTamanho(__g)"), 3);
  m.r("limparAparelho(__g)");
  assert.deepEqual([guarda.getItem("pv:fila"), guarda.getItem("pv:fila:u1"), guarda.getItem("pv:fila:u2"), guarda.getItem("pv:aparelho")], [null, null, null, "a"]);
});
