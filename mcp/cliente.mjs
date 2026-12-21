import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { garantirSessaoFresca } from "./sessao.mjs";

export function lerNuvem(texto = readFileSync(new URL("../src/config.js", import.meta.url), "utf8")) {
  const m = /url:\s*"(https?:\/\/[^"]+)"\s*,\s*chave:\s*"([^"]+)"/.exec(texto);
  if (!m) throw new Error("não achei a URL e a chave do banco em src/config.js");
  return { url: m[1], chave: m[2] };
}

// A biblioteca e um UMD de navegador; o shim existe so durante o require.
function carregarBiblioteca() {
  const nomes = ["self", "importScripts", "location"];
  const tinha = nomes.map((n) => [n, Object.prototype.hasOwnProperty.call(globalThis, n), globalThis[n]]);
  globalThis.self = globalThis;
  globalThis.importScripts = () => {};
  globalThis.location = { href: "file:///x/supabase.js" };
  try {
    const mod = createRequire(import.meta.url)("../vendor/supabase.js");
    return mod.createClient ? mod : mod.supabase;
  } finally {
    for (const [n, existia, valor] of tinha) {
      if (existia) globalThis[n] = valor; else delete globalThis[n];
    }
  }
}

// Com accessToken a biblioteca nao roda codigo de login (sem partida, sem trava, sem apagar arquivo);
// a sessao e nossa. O Banco do app so chama auth.getSession e auth.signOut.
export function criarClienteDoMcp(pasta, { nuvem = lerNuvem() } = {}) {
  const { createClient } = carregarBiblioteca();
  const cliente = createClient(nuvem.url, nuvem.chave, {
    accessToken: async () => (await garantirSessaoFresca(pasta, nuvem)).access_token,
    global: { headers: { "User-Agent": "PlanoDeVoo-MCP/1.0", "x-pv-origem": "ia-mcp" } },
  });
  cliente.auth = {
    async getSession() {
      try {
        return { data: { session: await garantirSessaoFresca(pasta, nuvem) }, error: null };
      } catch (e) {
        if (/precisa entrar de novo/.test(e.message)) return { data: { session: null }, error: null };
        throw e;
      }
    },
    async signOut() { return { error: null }; },
  };
  return cliente;
}
