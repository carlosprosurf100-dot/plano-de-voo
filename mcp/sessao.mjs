import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, existsSync } from "node:fs";
import { writeFile, readFile, rm, stat, rename } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

const OCUPADO = new Set(["EEXIST", "EPERM", "EACCES", "EBUSY"]);
const PADRAO = { esperaMs: 20000, velhaMs: 15000, tentaMs: 50 };
const ERRO_ENTRAR = "o MCP precisa entrar de novo: rode mcp\\entrar.cmd";
const ERRO_BANCO = "o banco não respondeu agora; tente de novo em instantes";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const esperaSeca = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const arquivoDaSessao = (pasta) => join(pasta, "sessao.json");

export function pastaDoMcp() {
  const base = process.env.PV_MCP_PASTA
    || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "plano-de-voo-mcp");
  mkdirSync(base, { recursive: true });
  return base;
}

// Nao e reentrante: nunca chame comTrava dentro de uma fn que ja esta em comTrava.
// Trava velha (15 s) e renomeada para um nome so nosso antes de apagada, para dois que esperam nao a "removerem" juntos.
// A corrida que sobra e inofensiva: o Supabase aceita o pai do refresh token ativo.
async function tirarSeVelha(caminho, velhaMs) {
  try {
    if (Date.now() - (await stat(caminho)).mtimeMs <= velhaMs) return;
    const meu = `${caminho}.velha.${randomUUID()}`;
    await rename(caminho, meu);
    await rm(meu, { force: true });
  } catch { /* sumiu sozinha ou outro a tomou */ }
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

export async function comTrava(pasta, fn, opcoes = {}) {
  const op = { ...PADRAO, ...opcoes };
  const caminho = join(pasta, "sessao.lock");
  const id = await pegar(caminho, op);
  try {
    return await fn();
  } finally {
    try { if ((await readFile(caminho, "utf8")) === id) await rm(caminho, { force: true }); } catch { /* ja foi */ }
  }
}

function valida(s) {
  return s && typeof s === "object" && !Array.isArray(s)
    && typeof s.access_token === "string" && typeof s.refresh_token === "string";
}

// null so para: arquivo ausente, JSON quebrado ou sem os dois tokens. Nunca apaga o arquivo.
export function lerSessao(pasta, { ler = readFileSync, esperaMs = 1000 } = {}) {
  const arquivo = arquivoDaSessao(pasta);
  const limite = Date.now() + esperaMs;
  for (;;) {
    try {
      const s = JSON.parse(ler(arquivo, "utf8"));
      return valida(s) ? s : null;
    } catch (e) {
      if (e.code === "ENOENT" || e instanceof SyntaxError) return null;
      if (!OCUPADO.has(e.code) || Date.now() > limite) throw new Error(ERRO_BANCO);
      esperaSeca(20);
    }
  }
}

export function gravarSessao(pasta, sessao) {
  const s = { ...sessao };
  if (s.expires_at == null && typeof s.expires_in === "number") s.expires_at = Math.floor(Date.now() / 1000) + s.expires_in;
  const arquivo = arquivoDaSessao(pasta);
  const tmp = `${arquivo}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, JSON.stringify(s));
  const limite = Date.now() + 1000;
  for (;;) {
    try { renameSync(tmp, arquivo); return; } catch (e) {
      // no Windows o rename falha enquanto outro processo le o destino
      if (!OCUPADO.has(e.code) || Date.now() > limite) { rmSync(tmp, { force: true }); throw e; }
      esperaSeca(20);
    }
  }
}

export async function chamarAuth(nuvem, caminho, corpo) {
  let r;
  try {
    r = await fetch(`${nuvem.url}/auth/v1/${caminho}`, {
      method: "POST",
      headers: { apikey: nuvem.chave, "Content-Type": "application/json", "User-Agent": "PlanoDeVoo-MCP/1.0" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
  } catch { throw new Error(ERRO_BANCO); }
  let json = null;
  try { json = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, corpo: json };
}

const fresca = (s) => typeof s.expires_at === "number" && s.expires_at - Date.now() / 1000 >= 60;

export async function garantirSessaoFresca(pasta, nuvem) {
  const lida = lerSessao(pasta);
  if (!lida) throw new Error(ERRO_ENTRAR);
  if (fresca(lida)) return lida;
  return comTrava(pasta, async () => {
    const atual = lerSessao(pasta);
    if (!atual) throw new Error(ERRO_ENTRAR);
    if (fresca(atual)) return atual;
    const r = await chamarAuth(nuvem, "token?grant_type=refresh_token", { refresh_token: atual.refresh_token });
    if ([400, 401, 403].includes(r.status)) throw new Error(ERRO_ENTRAR);
    const nova = r.corpo;
    if (r.status !== 200 || !valida(nova)) throw new Error(ERRO_BANCO);
    gravarSessao(pasta, nova);
    return lerSessao(pasta);
  });
}

export function aparelhoDoMcp(pasta) {
  const arquivo = join(pasta, "aparelho.txt");
  const ler = () => { try { const t = readFileSync(arquivo, "utf8").trim(); return /^[0-9a-z]{4,40}$/.test(t) ? t : null; } catch { return null; } };
  const existente = ler();
  if (existente) return existente;
  let id = "mcp";
  while (id.length < 11) id += randomBytes(8).readBigUInt64BE().toString(36);
  id = id.slice(0, 11);
  try { writeFileSync(arquivo, id, { flag: "wx" }); return id; } catch (e) {
    if (e.code !== "EEXIST") throw e;
    for (let i = 0; i < 20; i++) { const t = ler(); if (t) return t; esperaSeca(25); }
    writeFileSync(arquivo, id);
    return id;
  }
}
