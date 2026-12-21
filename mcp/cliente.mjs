import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { armazemDaSessao, comTrava } from "./sessao.mjs";

export function lerNuvem() {
  const caminho = new URL("../src/config.js", import.meta.url);
  const m = /url:\s*"(https?:\/\/[^"]+)"\s*,\s*chave:\s*"([^"]+)"/.exec(readFileSync(caminho, "utf8"));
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

export function criarClienteDoMcp(pasta, { nuvem = lerNuvem() } = {}) {
  const { createClient } = carregarBiblioteca();
  return createClient(nuvem.url, nuvem.chave, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "pv-sessao",
      storage: armazemDaSessao(pasta),
      lock: (_nome, _tempo, fn) => comTrava(pasta, fn),
    },
    global: { headers: { "User-Agent": "PlanoDeVoo-MCP/1.0", "x-pv-origem": "ia-mcp" } },
  });
}
