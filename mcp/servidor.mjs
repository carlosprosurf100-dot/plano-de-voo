// O MCP do Plano de Voo: o Claude Code roda `node <repositorio>\mcp\servidor.mjs` e conversa pelo stdin e pelo stdout.
// Nada depende da pasta de onde ele e rodado: cada modulo se acha a partir de si mesmo.
// Os imports estaticos rodam antes da primeira linha: so os do Node (que nao usam datas ao carregar) sao estaticos;
// o resto chega por import dinamico, depois do fuso.
process.env.TZ = "America/Sao_Paulo";
// O stdout e so do protocolo: um console.log de qualquer modulo (o app, a biblioteca do banco) vai para o stderr.
globalThis.console = new console.Console({ stdout: process.stderr, stderr: process.stderr });

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
const { abrirApp } = await import("./app-sem-tela.mjs");
const { pastaDoMcp } = await import("./sessao.mjs");
const { montarServidor } = await import("./montar-servidor.mjs");

let abrir, limpar = () => {};
const deTeste = process.env.PV_MCP_FALSO === "1";
if (deTeste) {
  // So o teste de fumaca: o banco de mentira e uma pasta temporaria. A pasta de verdade nem e lida nem criada.
  // Ligado por engano, tudo "daria certo" num banco que some ao fechar: o stderr diz uma vez, e cada resposta tambem.
  process.stderr.write("Plano de Voo MCP: PV_MCP_FALSO=1, banco de teste na memória: nada do que as ferramentas fizerem vai para o app.\n");
  const { bancoFalsoDoMcp } = await import("./testes/apoio-mcp.mjs");
  const sb = bancoFalsoDoMcp(), pasta = mkdtempSync(join(tmpdir(), "pv-mcp-falso-"));
  abrir = () => abrirApp({ pasta, criarCliente: () => sb });
  limpar = () => rmSync(pasta, { recursive: true, force: true });
} else {
  abrir = () => abrirApp({ pasta: pastaDoMcp() });
}

const { servidor, encerrar } = montarServidor({ abrir, deTeste });
let saindo = false;
// O Claude fechou o stdin, ou pediram para parar: ate 5 s para a fila subir, e sai com 0 depois de o stderr escoar.
async function sair() {
  if (saindo) return;
  saindo = true;
  try { await encerrar(5000); } catch (e) { process.stderr.write(`Plano de Voo MCP: erro ao fechar: ${(e && e.stack) || e}\n`); }
  limpar();
  process.stderr.write("", () => process.exit(0));
}
process.stdin.on("end", sair);
process.stdin.on("close", sair);
process.on("SIGINT", sair);
process.on("SIGTERM", sair);
await servidor.connect(new StdioServerTransport());
