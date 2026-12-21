import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, existsSync } from "node:fs";
import { writeFile, readFile, rm, stat, utimes } from "node:fs/promises";
import { join, resolve } from "node:path";
import { homedir } from "node:os";

const CHAVE = "pv-sessao";
const OCUPADO = new Set(["EEXIST", "EPERM", "EACCES", "EBUSY"]);
const PADRAO = { esperaMs: 5000, velhaMs: 10000, tentaMs: 50, batidaMs: 2000 };
const ERRO_ENTRAR = "o MCP precisa entrar de novo: rode mcp/entrar.cmd";
const ERRO_BANCO = "o banco não respondeu agora; tente de novo em instantes";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const arquivoDaSessao = (pasta) => join(pasta, "sessao.json");

export function pastaDoMcp() {
  const base = process.env.PV_MCP_PASTA
    || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "plano-de-voo-mcp");
  mkdirSync(base, { recursive: true });
  return base;
}

function lerArquivo(arquivo) {
  let texto;
  try { texto = readFileSync(arquivo, "utf8"); } catch { return null; }
  try { JSON.parse(texto); } catch { return null; }
  return texto;
}

// Grava num arquivo ao lado e troca por rename. Quem chama ja segura a trava.
function gravarAtomico(arquivo, texto) {
  const tmp = `${arquivo}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, texto);
  const limite = Date.now() + 1000;
  for (;;) {
    try { renameSync(tmp, arquivo); return; } catch (e) {
      // no Windows o rename falha enquanto outro processo le o destino
      if (!OCUPADO.has(e.code) || Date.now() > limite) { rmSync(tmp, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

export function armazemDaSessao(pasta) {
  const memoria = new Map();
  const arquivo = arquivoDaSessao(pasta);
  return {
    getItem(k) { return k === CHAVE ? lerArquivo(arquivo) : (memoria.get(k) ?? null); },
    setItem(k, v) { if (k === CHAVE) gravarAtomico(arquivo, String(v)); else memoria.set(k, String(v)); },
    removeItem(k) { if (k === CHAVE) rmSync(arquivo, { force: true }); else memoria.delete(k); },
  };
}

const segurando = new AsyncLocalStorage();

async function tirarSeVelha(caminho, velhaMs) {
  try {
    const antes = await stat(caminho);
    if (Date.now() - antes.mtimeMs <= velhaMs) return;
    const agora = await stat(caminho);
    if (agora.mtimeMs === antes.mtimeMs) await rm(caminho, { force: true });
  } catch { /* sumiu sozinha */ }
}

async function pegar(caminho, op) {
  const id = randomUUID();
  const inicio = Date.now();
  for (;;) {
    try { await writeFile(caminho, id, { flag: "wx" }); return id; } catch (e) {
      if (!OCUPADO.has(e.code)) throw e;
    }
    await tirarSeVelha(caminho, op.velhaMs);
    if (Date.now() - inicio > op.esperaMs) {
      throw new Error("outra janela está usando a sessão do MCP; tente de novo em instantes");
    }
    await espera(op.tentaMs);
  }
}

async function soltar(caminho, id) {
  try {
    if ((await readFile(caminho, "utf8")) === id) await rm(caminho, { force: true });
  } catch { /* ja foi */ }
}

// Reentrante por cadeia assincrona: quem esta dentro de fn entra direto; chamada independente espera.
export async function comTrava(pasta, fn, opcoes = {}) {
  const chave = resolve(pasta);
  const dentro = segurando.getStore();
  if (dentro?.has(chave)) return fn();
  const op = { ...PADRAO, ...opcoes };
  const caminho = join(pasta, "sessao.lock");
  const id = await pegar(caminho, op);
  const batida = setInterval(() => {
    const t = new Date();
    utimes(caminho, t, t).catch(() => {});
  }, op.batidaMs);
  batida.unref();
  try {
    return await segurando.run(new Set([...(dentro ?? []), chave]), fn);
  } finally {
    clearInterval(batida);
    await soltar(caminho, id);
  }
}

export async function garantirSessaoFresca(cliente, pasta) {
  return comTrava(pasta, async () => {
    const arquivo = arquivoDaSessao(pasta);
    const texto = lerArquivo(arquivo);
    if (!texto) throw new Error(ERRO_ENTRAR);
    const atual = JSON.parse(texto);
    if (typeof atual.expires_at === "number" && atual.expires_at - Date.now() / 1000 >= 60) return;
    let erro;
    try {
      // sem argumentos: a biblioteca relê o armazém e nunca gasta um token já usado
      ({ error: erro } = await cliente.auth.refreshSession());
    } catch (e) {
      erro = e;
    }
    if (!erro) return;
    if ([400, 401, 403].includes(erro.status)) throw new Error(ERRO_ENTRAR);
    // a biblioteca apaga a sessão em qualquer erro que não seja de rede; falha passageira não pode custar o login
    if (!existsSync(arquivo)) gravarAtomico(arquivo, texto);
    throw new Error(ERRO_BANCO);
  });
}

export function aparelhoDoMcp(pasta) {
  const arquivo = join(pasta, "aparelho.txt");
  try {
    const t = readFileSync(arquivo, "utf8").trim();
    if (/^[0-9a-z]{4,40}$/.test(t)) return t;
  } catch { /* primeira vez */ }
  let id = "mcp";
  while (id.length < 11) id += randomBytes(8).readBigUInt64BE().toString(36);
  id = id.slice(0, 11);
  writeFileSync(arquivo, id);
  return id;
}
