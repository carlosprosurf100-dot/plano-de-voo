process.env.TZ = "America/Sao_Paulo";
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, utimesSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  pastaDoMcp,
  armazemDaSessao,
  comTrava,
  garantirSessaoFresca,
  aparelhoDoMcp,
} from "../sessao.mjs";
import { lerNuvem, criarClienteDoMcp } from "../cliente.mjs";
import { entrar } from "../entrar.mjs";

const pastaTemp = () => mkdtempSync(join(tmpdir(), "pv-mcp-"));
const agora = () => Math.floor(Date.now() / 1000);
const sessao = (expira, refresh = "r0") =>
  JSON.stringify({ access_token: "a.b.c", refresh_token: refresh, expires_at: expira, user: { email: "ana@exemplo.com" } });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function clienteFalso(pasta, { falha } = {}) {
  const armazem = armazemDaSessao(pasta);
  const c = { chamadas: 0 };
  c.auth = {
    async refreshSession() {
      c.chamadas++;
      await espera(20);
      if (falha) return { data: {}, error: falha };
      armazem.setItem("pv-sessao", sessao(agora() + 3600, "r" + c.chamadas));
      return { data: {}, error: null };
    },
  };
  return c;
}

test("pastaDoMcp usa PV_MCP_PASTA e cria a pasta", () => {
  const base = pastaTemp();
  const alvo = join(base, "x", "y");
  process.env.PV_MCP_PASTA = alvo;
  try {
    assert.equal(pastaDoMcp(), alvo);
    assert.ok(existsSync(alvo));
  } finally {
    delete process.env.PV_MCP_PASTA;
  }
});

test("armazem grava atomico e rele do arquivo", () => {
  const p = pastaTemp();
  const a = armazemDaSessao(p);
  assert.equal(a.getItem("pv-sessao"), null);
  a.setItem("pv-sessao", sessao(agora() + 100));
  assert.ok(existsSync(join(p, "sessao.json")));
  assert.deepEqual(readdirSync(p), ["sessao.json"]);
  writeFileSync(join(p, "sessao.json"), sessao(agora() + 5, "outro"));
  assert.match(a.getItem("pv-sessao"), /outro/);
  a.setItem("outra", "1");
  assert.equal(a.getItem("outra"), "1");
  assert.equal(existsSync(join(p, "outra")), false);
  a.removeItem("pv-sessao");
  assert.equal(existsSync(join(p, "sessao.json")), false);
});

test("sessao.json quebrada vira null e nao e apagada", () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.json"), '{"access_to');
  assert.equal(armazemDaSessao(p).getItem("pv-sessao"), null);
  assert.ok(existsSync(join(p, "sessao.json")));
});

test("duas sessoes ao mesmo tempo renovam uma vez so", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.json"), sessao(agora() + 30));
  const c1 = clienteFalso(p);
  const c2 = clienteFalso(p);
  await Promise.all([garantirSessaoFresca(c1, p), garantirSessaoFresca(c2, p)]);
  assert.equal(c1.chamadas + c2.chamadas, 1);
});

test("sessao longe de vencer nao renova", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.json"), sessao(agora() + 3000));
  const c = clienteFalso(p);
  await garantirSessaoFresca(c, p);
  assert.equal(c.chamadas, 0);
});

test("sem sessao salva pede para entrar", async () => {
  const p = pastaTemp();
  await assert.rejects(garantirSessaoFresca(clienteFalso(p), p), /rode mcp\/entrar\.cmd/);
});

test("trava velha e removida", async () => {
  const p = pastaTemp();
  const lock = join(p, "sessao.lock");
  writeFileSync(lock, "de outro processo");
  const velho = new Date(Date.now() - 60_000);
  utimesSync(lock, velho, velho);
  let rodou = false;
  await comTrava(p, async () => { rodou = true; });
  assert.ok(rodou);
  assert.equal(existsSync(lock), false);
});

test("trava segurada por mais de 10 s nao e roubada", async () => {
  const p = pastaTemp();
  const ordem = [];
  const opcoes = { velhaMs: 300, batidaMs: 50, tentaMs: 20, esperaMs: 3000 };
  const primeira = comTrava(p, async () => { ordem.push("a-entra"); await espera(700); ordem.push("a-sai"); }, opcoes);
  await espera(30);
  const segunda = comTrava(p, async () => { ordem.push("b-entra"); }, opcoes);
  await Promise.all([primeira, segunda]);
  assert.deepEqual(ordem, ["a-entra", "a-sai", "b-entra"]);
});

test("duas chamadas independentes esperam a vez, a de dentro entra direto", async () => {
  const p = pastaTemp();
  const ordem = [];
  const a = comTrava(p, async () => {
    ordem.push("a1");
    await comTrava(p, async () => { ordem.push("a-dentro"); });
    await espera(80);
    ordem.push("a2");
  });
  const b = comTrava(p, async () => { ordem.push("b"); });
  await Promise.all([a, b]);
  assert.deepEqual(ordem, ["a1", "a-dentro", "a2", "b"]);
});

test("trava e solta quando a funcao falha", async () => {
  const p = pastaTemp();
  await assert.rejects(comTrava(p, async () => { throw new Error("boom"); }), /boom/);
  assert.equal(existsSync(join(p, "sessao.lock")), false);
});

test("espera passada de 5 s vira erro claro", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.lock"), "outro");
  await assert.rejects(
    comTrava(p, async () => {}, { esperaMs: 150, tentaMs: 20 }),
    /outra janela/
  );
});

test("refresh recusado vira erro de entrar", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.json"), sessao(agora() + 10));
  const c = clienteFalso(p, { falha: { status: 400, message: "refresh_token_already_used" } });
  await assert.rejects(garantirSessaoFresca(c, p), /o MCP precisa entrar de novo: rode mcp\/entrar\.cmd/);
});

test("rede fora nao pede para entrar de novo", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.json"), sessao(agora() + 10));
  for (const falha of [{ status: 0, message: "fetch failed" }, { status: 503 }, { status: 429 }]) {
    const c = clienteFalso(p, { falha });
    await assert.rejects(garantirSessaoFresca(c, p), /o banco não respondeu agora; tente de novo em instantes/);
  }
  const c = { auth: { async refreshSession() { throw new TypeError("fetch failed"); } } };
  await assert.rejects(garantirSessaoFresca(c, p), /o banco não respondeu agora/);
  assert.ok(existsSync(join(p, "sessao.json")));
});

test("falha de rede devolve a sessao que a biblioteca apagou", async () => {
  const p = pastaTemp();
  const original = sessao(agora() + 10);
  writeFileSync(join(p, "sessao.json"), original);
  const c = { auth: { async refreshSession() { armazemDaSessao(p).removeItem("pv-sessao"); return { error: { status: 500 } }; } } };
  await assert.rejects(garantirSessaoFresca(c, p), /o banco não respondeu/);
  assert.equal(readFileSync(join(p, "sessao.json"), "utf8"), original);
});

test("aparelho fica igual entre aberturas", () => {
  const p = pastaTemp();
  const a = aparelhoDoMcp(p);
  assert.match(a, /^mcp[0-9a-z]{8}$/);
  assert.match(a, /^[0-9a-z]{4,40}$/);
  assert.equal(aparelhoDoMcp(p), a);
});

test("lerNuvem acha url e chave no config do app", () => {
  const n = lerNuvem();
  assert.match(n.url, /^https:\/\//);
  assert.ok(n.chave.length > 20);
});

test("biblioteca real: duas janelas renovam uma vez so e levam o User-Agent", async () => {
  const p = pastaTemp();
  const pedidos = [];
  const servidor = http.createServer((req, res) => {
    let corpo = "";
    req.on("data", (d) => (corpo += d));
    req.on("end", () => {
      pedidos.push({ url: req.url, ua: req.headers["user-agent"], origem: req.headers["x-pv-origem"], corpo });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({
        access_token: "novo.acesso.token", refresh_token: "r-novo", expires_in: 3600, token_type: "bearer",
        user: { id: "u1", email: "ana@exemplo.com", aud: "authenticated" },
      }));
    });
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  try {
    const nuvem = { url: `http://127.0.0.1:${servidor.address().port}`, chave: "chave-falsa" };
    writeFileSync(join(p, "sessao.json"), sessao(agora() + 30, "r-velho"));
    const c1 = criarClienteDoMcp(p, { nuvem });
    const c2 = criarClienteDoMcp(p, { nuvem });
    await Promise.all([garantirSessaoFresca(c1, p), garantirSessaoFresca(c2, p)]);
    await Promise.all([c1.auth.initialize(), c2.auth.initialize()]); // a partida do cliente tambem usa a trava
    const renovacoes = pedidos.filter((q) => q.url.includes("grant_type=refresh_token"));
    assert.equal(renovacoes.length, 1);
    assert.equal(renovacoes[0].ua, "PlanoDeVoo-MCP/1.0");
    assert.equal(renovacoes[0].origem, "ia-mcp");
    assert.match(renovacoes[0].corpo, /r-velho/);
    assert.match(readFileSync(join(p, "sessao.json"), "utf8"), /r-novo/);
    assert.equal(existsSync(join(p, "sessao.lock")), false);
  } finally {
    servidor.close();
    servidor.closeAllConnections?.();
  }
});

// entrar.mjs: fluxo com cliente falso
function fluxo({ otpErro, verErro, grava = true } = {}) {
  const p = pastaTemp();
  const saida = [];
  const respostas = ["  ana@exemplo.com ", "123 456"];
  const chamadas = {};
  const cliente = { auth: {
    async signInWithOtp(a) { chamadas.otp = a; return { error: otpErro ?? null }; },
    async verifyOtp(a) {
      chamadas.ver = a;
      if (!verErro && grava) armazemDaSessao(p).setItem("pv-sessao", sessao(agora() + 3600));
      return { error: verErro ?? null };
    },
  } };
  return { p, saida, chamadas, args: { perguntar: async () => respostas.shift(), escrever: (t) => saida.push(t), cliente, pasta: p } };
}

test("entrar: caminho feliz", async () => {
  const f = fluxo();
  assert.equal(await entrar(f.args), 0);
  assert.deepEqual(f.chamadas.otp, { email: "ana@exemplo.com", options: { shouldCreateUser: false } });
  assert.deepEqual(f.chamadas.ver, { email: "ana@exemplo.com", token: "123456", type: "email" });
  assert.match(f.saida.join("\n"), /Pronto: o MCP do Plano de Voo entrou como ana@exemplo\.com\./);
  assert.doesNotMatch(f.saida.join("\n"), /a\.b\.c/);
});

test("entrar: codigo errado sai com 1", async () => {
  const f = fluxo({ verErro: { message: "Token has expired or is invalid" } });
  assert.equal(await entrar(f.args), 1);
  assert.doesNotMatch(f.saida.join("\n"), /Pronto/);
});

test("entrar: codigo fora de 6 a 10 numeros nem chega ao banco", async () => {
  const f = fluxo();
  f.args.perguntar = (() => { const r = ["ana@exemplo.com", "12ab"]; return async () => r.shift(); })();
  assert.equal(await entrar(f.args), 1);
  assert.equal(f.chamadas.ver, undefined);
});

test("entrar: falha ao pedir o codigo sai com 1", async () => {
  const f = fluxo({ otpErro: { message: "x" } });
  assert.equal(await entrar(f.args), 1);
  assert.equal(f.chamadas.ver, undefined);
});

test("entrar: sessao nao gravada nao diz Pronto", async () => {
  const f = fluxo({ grava: false });
  assert.equal(await entrar(f.args), 1);
  assert.doesNotMatch(f.saida.join("\n"), /Pronto/);
});
