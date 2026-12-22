process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, utimesSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  pastaDoMcp, comTrava, lerSessao, gravarSessao, chamarAuth, garantirSessaoFresca, aparelhoDoMcp,
} from "../sessao.mjs";
import { lerNuvem, criarClienteDoMcp } from "../cliente.mjs";
import { entrar } from "../entrar.mjs";

const temporarias = [];
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-mcp-")); temporarias.push(p); return p; };
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });

const agora = () => Math.floor(Date.now() / 1000);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const sessaoTxt = (expira, acesso = "acesso-velho", refresh = "refresh-velho") =>
  JSON.stringify({ access_token: acesso, refresh_token: refresh, expires_at: expira, user: { email: "ana@exemplo.com" } });
const arquivoDa = (p) => join(p, "sessao.json");
const ERRO_ENTRAR = /o MCP precisa entrar de novo: rode mcp\\entrar\.cmd/;
const ERRO_BANCO = /o banco não respondeu agora; tente de novo em instantes/;

// Servidor local que faz o papel do banco.
async function subirBanco() {
  const estado = {
    pedidos: [], renovacoes: 0,
    token: { status: 200, atraso: 0 },
    verify: { status: 200, corpo: undefined },
    otp: { status: 200 },
  };
  const servidor = http.createServer((req, res) => {
    let corpo = "";
    req.on("data", (d) => (corpo += d));
    req.on("end", async () => {
      const pedido = { url: req.url, metodo: req.method, h: req.headers, corpo };
      estado.pedidos.push(pedido);
      const json = (status, obj) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith("/auth/v1/token")) {
        estado.renovacoes++;
        const n = estado.renovacoes;
        await espera(estado.token.atraso);
        if (estado.token.status !== 200) return json(estado.token.status, { msg: "recusado" });
        if (estado.token.corpo) return json(200, estado.token.corpo);
        return json(200, { access_token: `acesso-${n}`, refresh_token: `refresh-${n}`, expires_in: 3600, token_type: "bearer", user: { id: "u1", email: "ana@exemplo.com" } });
      }
      if (req.url.startsWith("/auth/v1/otp")) return json(estado.otp.status, estado.otp.corpo ?? {});
      if (req.url.startsWith("/auth/v1/verify")) {
        return json(estado.verify.status, estado.verify.corpo ?? { access_token: "acesso-do-login", refresh_token: "refresh-do-login", expires_in: 3600, token_type: "bearer", user: { id: "u1", email: "ana@exemplo.com" } });
      }
      if (req.url.startsWith("/rest/v1/itens")) return json(200, []);
      return json(404, {});
    });
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const nuvem = { url: `http://127.0.0.1:${servidor.address().port}`, chave: "chave-falsa" };
  const fechar = () => { servidor.close(); servidor.closeAllConnections?.(); };
  return { estado, nuvem, fechar };
}

async function comBanco(fn) {
  const b = await subirBanco();
  try { return await fn(b); } finally { b.fechar(); }
}

test("pastaDoMcp usa PV_MCP_PASTA e cria a pasta", () => {
  const alvo = join(pastaTemp(), "x", "y");
  process.env.PV_MCP_PASTA = alvo;
  try {
    assert.equal(pastaDoMcp(), alvo);
    assert.ok(existsSync(alvo));
  } finally { delete process.env.PV_MCP_PASTA; }
});

// ---------- lerSessao / gravarSessao
test("grava atomico, rele e preenche expires_at", () => {
  const p = pastaTemp();
  assert.equal(lerSessao(p), null);
  gravarSessao(p, { access_token: "a1", refresh_token: "r1", expires_in: 100 });
  assert.deepEqual(readdirSync(p), ["sessao.json"]);
  const s = lerSessao(p);
  assert.equal(s.access_token, "a1");
  assert.ok(Math.abs(s.expires_at - (agora() + 100)) <= 2);
  gravarSessao(p, { access_token: "a2", refresh_token: "r2", expires_at: 5 });
  assert.equal(lerSessao(p).expires_at, 5);
  assert.deepEqual(readdirSync(p), ["sessao.json"]);
});

test("sessao.json quebrada, null ou sem tokens vira null e nao e apagada", () => {
  const p = pastaTemp();
  for (const conteudo of ['{"access_to', "null", "[]", '{"access_token":"a"}', '"texto"']) {
    writeFileSync(arquivoDa(p), conteudo);
    assert.equal(lerSessao(p), null, conteudo);
    assert.equal(readFileSync(arquivoDa(p), "utf8"), conteudo);
  }
});

test("arquivo ocupado nao e sessao ausente", () => {
  const p = pastaTemp();
  writeFileSync(arquivoDa(p), sessaoTxt(agora() + 100));
  const ocupado = () => { const e = new Error("busy"); e.code = "EBUSY"; throw e; };
  assert.throws(() => lerSessao(p, { ler: ocupado, esperaMs: 200 }), ERRO_BANCO);
  let vezes = 0;
  const logo = (f, c) => { if (++vezes < 3) return ocupado(); return readFileSync(f, c); };
  assert.equal(lerSessao(p, { ler: logo, esperaMs: 1000 }).access_token, "acesso-velho");
});

// ---------- trava
test("trava velha e tomada", async () => {
  const p = pastaTemp();
  const lock = join(p, "sessao.lock");
  writeFileSync(lock, "de outro processo");
  const velho = new Date(Date.now() - 60_000);
  utimesSync(lock, velho, velho);
  let rodou = false;
  await comTrava(p, async () => { rodou = true; });
  assert.ok(rodou);
  assert.deepEqual(readdirSync(p), []);
});

test("trava viva e esperada", async () => {
  const p = pastaTemp();
  const lock = join(p, "sessao.lock");
  writeFileSync(lock, "vivo");
  setTimeout(() => rmSync(lock), 200);
  const ini = Date.now();
  await comTrava(p, async () => {});
  assert.ok(Date.now() - ini >= 150);
});

test("espera demais vira erro de outra janela", async () => {
  const p = pastaTemp();
  writeFileSync(join(p, "sessao.lock"), "vivo");
  await assert.rejects(comTrava(p, async () => {}, { esperaMs: 150, tentaMs: 20 }), /outra janela/);
  assert.equal(readFileSync(join(p, "sessao.lock"), "utf8"), "vivo");
});

test("trava e solta quando a funcao falha e so se for a propria", async () => {
  const p = pastaTemp();
  await assert.rejects(comTrava(p, async () => { throw new Error("boom"); }), /boom/);
  assert.equal(existsSync(join(p, "sessao.lock")), false);
  await comTrava(p, async () => { writeFileSync(join(p, "sessao.lock"), "de outro"); });
  assert.equal(readFileSync(join(p, "sessao.lock"), "utf8"), "de outro");
});

test("duas chamadas independentes esperam a vez", async () => {
  const p = pastaTemp();
  const ordem = [];
  const a = comTrava(p, async () => { ordem.push("a1"); await espera(100); ordem.push("a2"); });
  await espera(10);
  const b = comTrava(p, async () => { ordem.push("b"); });
  await Promise.all([a, b]);
  assert.deepEqual(ordem, ["a1", "a2", "b"]);
});

// ---------- chamarAuth
test("chamarAuth leva apikey e User-Agent e devolve status e corpo", () => comBanco(async ({ nuvem, estado }) => {
  const r = await chamarAuth(nuvem, "otp", { email: "ana@exemplo.com" });
  assert.equal(r.status, 200);
  assert.equal(estado.pedidos[0].h.apikey, "chave-falsa");
  assert.equal(estado.pedidos[0].h["user-agent"], "PlanoDeVoo-MCP/1.0");
}));

test("chamarAuth sem rede lanca erro sem vazar o corpo", async () => {
  const nuvem = { url: `http://127.0.0.1:${await portaFechada()}`, chave: "k" };
  await assert.rejects(chamarAuth(nuvem, "token", { refresh_token: "refresh-secreto" }), (e) => ERRO_BANCO.test(e.message) && !/secreto/.test(e.message));
});

async function portaFechada() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

// ---------- garantirSessaoFresca
test("longe de vencer: nenhum pedido e nenhuma trava", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  writeFileSync(arquivoDa(p), sessaoTxt(agora() + 3000));
  const s = await garantirSessaoFresca(p, nuvem);
  assert.equal(s.access_token, "acesso-velho");
  assert.equal(estado.pedidos.length, 0);
  assert.equal(existsSync(join(p, "sessao.lock")), false);
}));

test("sem sessao salva pede para entrar", async () => {
  await assert.rejects(garantirSessaoFresca(pastaTemp(), { url: "http://127.0.0.1:1", chave: "k" }), ERRO_ENTRAR);
});

for (const [nome, expira] of [["vencendo em 30 s", 30], ["ja vencida", -100]]) {
  test(`duas em paralelo, sessao ${nome}: uma renovacao so`, () => comBanco(async ({ nuvem, estado }) => {
    const p = pastaTemp();
    estado.token.atraso = 80;
    writeFileSync(arquivoDa(p), sessaoTxt(agora() + expira));
    const [a, b] = await Promise.all([garantirSessaoFresca(p, nuvem), garantirSessaoFresca(p, nuvem)]);
    assert.equal(estado.renovacoes, 1);
    assert.equal(a.access_token, "acesso-1");
    assert.equal(b.access_token, "acesso-1");
    assert.match(estado.pedidos[0].corpo, /refresh-velho/);
    assert.equal(lerSessao(p).refresh_token, "refresh-1");
    assert.equal(existsSync(join(p, "sessao.lock")), false);
  }));
}

test("dois processos node em paralelo renovam uma vez so", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  estado.token.atraso = 300;
  writeFileSync(arquivoDa(p), sessaoTxt(agora() + 20));
  const sessaoUrl = new URL("../sessao.mjs", import.meta.url).href;
  const codigo = `const { garantirSessaoFresca } = await import(${JSON.stringify(sessaoUrl)});
    const s = await garantirSessaoFresca(process.env.PASTA, { url: process.env.URL_BANCO, chave: "k" });
    console.log(s.access_token);`;
  const rodar = () => new Promise((ok, falha) => {
    const f = spawn(process.execPath, ["--input-type=module", "-e", codigo], { env: { ...process.env, PASTA: p, URL_BANCO: nuvem.url } });
    let saida = "", erro = "";
    f.stdout.on("data", (d) => (saida += d));
    f.stderr.on("data", (d) => (erro += d));
    f.on("close", (c) => (c === 0 ? ok(saida.trim()) : falha(new Error(erro))));
  });
  const [a, b] = await Promise.all([rodar(), rodar()]);
  assert.equal(estado.renovacoes, 1);
  assert.equal(a, "acesso-1");
  assert.equal(b, "acesso-1");
}));

test("400 pede para entrar de novo e o arquivo fica", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const original = sessaoTxt(agora() + 10);
  writeFileSync(arquivoDa(p), original);
  for (const status of [400, 401, 403]) {
    estado.token.status = status;
    await assert.rejects(garantirSessaoFresca(p, nuvem), (e) => ERRO_ENTRAR.test(e.message) && !/refresh-velho/.test(e.message));
    assert.equal(readFileSync(arquivoDa(p), "utf8"), original);
  }
}));

test("429, 500 e conexao recusada dizem que o banco nao respondeu e o arquivo fica", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const original = sessaoTxt(agora() + 10);
  writeFileSync(arquivoDa(p), original);
  for (const status of [429, 500, 503]) {
    estado.token.status = status;
    await assert.rejects(garantirSessaoFresca(p, nuvem), ERRO_BANCO);
    assert.equal(readFileSync(arquivoDa(p), "utf8"), original);
  }
  const fora = { url: `http://127.0.0.1:${await portaFechada()}`, chave: "k" };
  await assert.rejects(garantirSessaoFresca(p, fora), ERRO_BANCO);
  assert.equal(readFileSync(arquivoDa(p), "utf8"), original);
  assert.equal(existsSync(join(p, "sessao.lock")), false);
}));

test("200 sem os dois tokens nao grava nada", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const original = sessaoTxt(agora() + 10);
  writeFileSync(arquivoDa(p), original);
  estado.token.corpo = { user: {} };
  await assert.rejects(garantirSessaoFresca(p, nuvem), ERRO_BANCO);
  assert.equal(readFileSync(arquivoDa(p), "utf8"), original);
}));

// ---------- aparelho
test("aparelho fica igual entre aberturas", () => {
  const p = pastaTemp();
  const a = aparelhoDoMcp(p);
  assert.match(a, /^mcp[0-9a-z]{8}$/);
  assert.match(a, /^[0-9a-z]{4,40}$/);
  assert.equal(aparelhoDoMcp(p), a);
});

// ---------- lerNuvem
test("lerNuvem acha url e chave", () => {
  const n = lerNuvem();
  assert.match(n.url, /^https:\/\//);
  assert.ok(n.chave.length > 20);
  assert.deepEqual(lerNuvem('x({ url: "https://a.exemplo.com", chave: "k1" })'), { url: "https://a.exemplo.com", chave: "k1" });
});

test("lerNuvem sem url da erro claro em portugues", () => {
  assert.throws(() => lerNuvem("const nada = 1;"), /não achei a URL e a chave do banco/);
});

// ---------- biblioteca real
test("cliente real: criar nao faz pedido, trava nem rejeicao solta; leitura leva o token novo", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const soltas = [];
  const ouvir = (e) => soltas.push(e);
  process.on("unhandledRejection", ouvir);
  try {
    writeFileSync(arquivoDa(p), sessaoTxt(agora() - 500));
    writeFileSync(join(p, "sessao.lock"), "de outra janela");
    const c = criarClienteDoMcp(p, { nuvem });
    await espera(150);
    assert.equal(estado.pedidos.length, 0);
    assert.equal(readFileSync(join(p, "sessao.lock"), "utf8"), "de outra janela");
    rmSync(join(p, "sessao.lock"));
    const { data, error } = await c.from("itens").select();
    assert.equal(error, null);
    assert.deepEqual(data, []);
    const leitura = estado.pedidos.find((q) => q.url.startsWith("/rest/v1/itens"));
    assert.equal(leitura.h.authorization, "Bearer acesso-1");
    assert.equal(leitura.h["user-agent"], "PlanoDeVoo-MCP/1.0");
    assert.equal(leitura.h["x-pv-origem"], "ia-mcp");
    assert.equal(estado.renovacoes, 1);
    const g = await c.auth.getSession();
    assert.equal(g.data.session.access_token, "acesso-1");
    assert.deepEqual(await c.auth.signOut(), { error: null });
    assert.equal(lerSessao(p).access_token, "acesso-1");
    await espera(30);
    assert.deepEqual(soltas, []);
  } finally { process.off("unhandledRejection", ouvir); }
}));

test("cliente real: getSession devolve null so quando precisa entrar de novo", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const c = criarClienteDoMcp(p, { nuvem });
  assert.deepEqual(await c.auth.getSession(), { data: { session: null }, error: null });
  writeFileSync(arquivoDa(p), sessaoTxt(agora() + 5));
  estado.token.status = 500;
  await assert.rejects(c.auth.getSession(), ERRO_BANCO);
}));

// ---------- entrar
function roteiro(respostas) {
  const fila = [...respostas];
  const saida = [];
  return { saida, perguntar: async () => fila.shift(), escrever: (t) => saida.push(String(t)) };
}

test("entrar: caminho feliz grava, confere e nao mostra token", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const r = roteiro(["  ana@exemplo.com ", "123 456"]);
  assert.equal(await entrar({ ...r, pasta: p, nuvem }), 0);
  const otp = JSON.parse(estado.pedidos.find((q) => q.url.startsWith("/auth/v1/otp")).corpo);
  assert.equal(otp.email, "ana@exemplo.com");
  assert.equal(otp.create_user, false);
  assert.deepEqual(otp.data, {});
  const ver = JSON.parse(estado.pedidos.find((q) => q.url.startsWith("/auth/v1/verify")).corpo);
  assert.deepEqual({ email: ver.email, token: ver.token, type: ver.type }, { email: "ana@exemplo.com", token: "123456", type: "email" });
  assert.match(r.saida.join("\n"), /Pronto: o MCP do Plano de Voo entrou como ana@exemplo\.com\./);
  assert.equal(lerSessao(p).access_token, "acesso-do-login");
  assert.doesNotMatch(r.saida.join("\n"), /acesso-do-login|refresh-do-login|123456/);
  assert.equal(existsSync(join(p, "sessao.lock")), false);
}));

test("entrar: codigo recusado, e-mail errado, limite e rede fora, cada um com a sua frase", () => comBanco(async ({ nuvem, estado }) => {
  const rodar = async () => { const r = roteiro(["ana@exemplo.com", "123456"]); const c = await entrar({ ...r, pasta: pastaTemp(), nuvem }); return { c, t: r.saida.join("\n") }; };
  estado.verify.status = 403;
  let x = await rodar();
  assert.equal(x.c, 1); assert.match(x.t, /Código recusado/); assert.doesNotMatch(x.t, /Pronto/);
  estado.verify.status = 200; estado.otp.status = 400;
  x = await rodar(); assert.equal(x.c, 1); assert.match(x.t, /confira o e-mail/i);
  estado.otp.status = 429;
  x = await rodar(); assert.equal(x.c, 1); assert.match(x.t, /muitos pedidos.*um minuto/i);
  estado.otp.status = 500;
  x = await rodar(); assert.equal(x.c, 1); assert.match(x.t, /banco não respondeu/); assert.doesNotMatch(x.t, /e-mail/i);
  const fora = { url: `http://127.0.0.1:${await portaFechada()}`, chave: "k" };
  const r = roteiro(["ana@exemplo.com", "123456"]);
  assert.equal(await entrar({ ...r, pasta: pastaTemp(), nuvem: fora }), 1);
  assert.match(r.saida.join("\n"), /banco não respondeu/);
}));

// O banco responde 422 otp_disabled quando o e-mail nao tem conta (o MCP nunca cria conta): a frase diz isso.
test("entrar: e-mail sem conta no Plano de Voo diz que nao tem conta e nao pede codigo", () => comBanco(async ({ nuvem, estado }) => {
  estado.otp.status = 422;
  estado.otp.corpo = { code: 422, error_code: "otp_disabled", msg: "Signups not allowed for otp" };
  const r = roteiro(["ana@exemplo.com", "123456"]);
  assert.equal(await entrar({ ...r, pasta: pastaTemp(), nuvem }), 1);
  const t = r.saida.join("\n");
  assert.match(t, /Esse e-mail não tem conta no Plano de Voo\. Use o e-mail com que você entra no app\./);
  assert.doesNotMatch(t, /Signups|otp_disabled/);
  assert.equal(estado.pedidos.filter((q) => q.url.includes("verify")).length, 0);
}));

// No console do Windows, process.exit logo depois de fechar o readline derruba o Node com
// "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)". O entrar so marca o codigo de saida.
test("entrar nao chama process.exit", () => {
  const fonte = readFileSync(new URL("../entrar.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(fonte, /process\.exit\(/);
  assert.match(fonte, /process\.exitCode = codigo/);
});

test("entrar: codigo fora de 6 a 10 numeros nem chega ao banco", () => comBanco(async ({ nuvem, estado }) => {
  const r = roteiro(["ana@exemplo.com", "12ab"]);
  assert.equal(await entrar({ ...r, pasta: pastaTemp(), nuvem }), 1);
  assert.equal(estado.pedidos.filter((q) => q.url.includes("verify")).length, 0);
}));

test("entrar de novo sem nada novo gravado nao diz Pronto", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  const original = sessaoTxt(agora() + 3000);
  writeFileSync(arquivoDa(p), original);
  estado.verify.corpo = { user: { email: "ana@exemplo.com" } };
  const r = roteiro(["ana@exemplo.com", "123456"]);
  assert.equal(await entrar({ ...r, pasta: p, nuvem }), 1);
  assert.doesNotMatch(r.saida.join("\n"), /Pronto/);
  assert.equal(readFileSync(arquivoDa(p), "utf8"), original);
}));

test("login durante uma renovacao com o token velho termina com a sessao NOVA", () => comBanco(async ({ nuvem, estado }) => {
  const p = pastaTemp();
  estado.token.atraso = 250;
  writeFileSync(arquivoDa(p), sessaoTxt(agora() - 10));
  const renovando = garantirSessaoFresca(p, nuvem);
  await espera(60);
  const r = roteiro(["ana@exemplo.com", "123456"]);
  assert.equal(await entrar({ ...r, pasta: p, nuvem }), 0);
  await renovando;
  assert.equal(lerSessao(p).access_token, "acesso-do-login");
}));

test("excecao inesperada no entrar vira frase fixa sem texto cru", async () => {
  const r = roteiro(["ana@exemplo.com", "123456"]);
  const pasta = join(pastaTemp(), "nao-existe");
  assert.equal(await entrar({ ...r, perguntar: async () => { throw new Error("segredo-interno"); }, pasta, nuvem: { url: "x", chave: "k" } }), 1);
  assert.doesNotMatch(r.saida.join("\n"), /segredo-interno/);
  assert.match(r.saida.join("\n"), /Algo inesperado/);
});
