process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { abrirApp } from "../app-sem-tela.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { montarServidor } from "../montar-servidor.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const SERVIDOR = fileURLToPath(new URL("../servidor.mjs", import.meta.url));
const NOMES = FERRAMENTAS.map((f) => f.nome).sort();
const ERRO_ENTRAR = /^Não deu: o MCP precisa entrar de novo: rode mcp\\entrar\.cmd/;

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-serv-")); temporarias.push(p); return p; };
const texto = (r) => r.content.map((c) => c.text).join("\n");
// Com PV_MCP_FALSO=1 toda resposta comeca por isto: ligado por engano, ninguem acha que gravou no app.
const DE_TESTE = "[banco de teste — nada disto vai para o app]\n";

/* ---------- o processo de verdade, como o Claude Code o roda ---------- */
// LOCALAPPDATA aponta para uma pasta vazia: a pasta de verdade do MCP (plano-de-voo-mcp) apareceria nela.
// cwd fora do repositorio: o servidor acha tudo a partir de si mesmo.
// PV_MCP_FALSO=1: uma linha no stderr ao comecar, e cada resposta comeca dizendo que o banco e de teste.
test("servidor responde a lista de ferramentas e a uma leitura", { timeout: 60000 }, async () => {
  const local = pastaTemp();
  const transporte = new StdioClientTransport({ command: process.execPath, args: [SERVIDOR], cwd: pastaTemp(), env: { PV_MCP_FALSO: "1", LOCALAPPDATA: local }, stderr: "pipe" });
  let erro = "";
  transporte.stderr.on("data", (d) => (erro += d));
  const cliente = new Client({ name: "teste", version: "0" });
  try {
    await cliente.connect(transporte);
    assert.equal(cliente.getServerVersion().name, "plano-de-voo");
    assert.equal(cliente.getServerVersion().version, "1.0.0");
    assert.match(cliente.getInstructions(), /Brasil/);
    assert.match(cliente.getInstructions(), /lixo/i);

    const { tools } = await cliente.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), NOMES);
    for (const t of tools) {
      const f = FERRAMENTAS.find((x) => x.nome === t.name);
      assert.equal(t.annotations.readOnlyHint, !f.grava, t.name);
      assert.equal(t.description, f.descricao, t.name);
      assert.equal(t.inputSchema.type, "object", t.name);
      assert.equal(t.inputSchema.additionalProperties, false, t.name);
    }

    const hoje = await cliente.callTool({ name: "ver_hoje", arguments: {} });
    assert.ok(!hoje.isError, texto(hoje));
    assert.ok(texto(hoje).startsWith(DE_TESTE + "Hoje, "), texto(hoje));

    // o pedido errado chega a ferramenta, que responde em portugues dizendo o campo
    const errado = await cliente.callTool({ name: "ver_hoje", arguments: { campoQueNaoExiste: 1 } });
    assert.equal(errado.isError, true);
    assert.equal(texto(errado), DE_TESTE + 'Não deu: não conheço o campo "campoQueNaoExiste".');
    const semTitulo = await cliente.callTool({ name: "criar_tarefa", arguments: {} });
    assert.equal(semTitulo.isError, true);
    assert.equal(texto(semTitulo), DE_TESTE + 'Não deu: falta o campo "titulo".');
    const criada = await cliente.callTool({ name: "criar_tarefa", arguments: { titulo: "Ligar para Ana" } });
    assert.ok(!criada.isError, texto(criada));
    assert.ok(texto(criada).startsWith(DE_TESTE + "Tarefa criada."), texto(criada));

    const inventada = await cliente.callTool({ name: "apagar_tudo", arguments: {} });
    assert.equal(inventada.isError, true);
    assert.ok(texto(inventada).startsWith(DE_TESTE + 'Não deu: não existe a ferramenta "apagar_tudo"'), texto(inventada));
  } finally { await cliente.close(); }
  assert.deepEqual(readdirSync(local), [], "a pasta de verdade do MCP nem foi criada");
  assert.doesNotMatch(erro, /Error|erro interno/, erro);
  assert.equal(erro.split("\n").filter((l) => /banco de teste/.test(l)).length, 1, erro);
  assert.match(erro, /^Plano de Voo MCP: PV_MCP_FALSO=1, banco de teste na memória: nada do que as ferramentas fizerem vai para o app\.$/m);
});

// Pre-carregado no filho: assim que o transporte comeca a ler o stdin, um console.log, um console.info e o fuso em uso.
const VAZAR = "data:text/javascript," + encodeURIComponent('process.stdin.on("newListener", (e) => { if (e === "data") setImmediate(() => { ' +
  'console.log("vazou do log"); console.info("vazou do info"); console.error("fuso " + Intl.DateTimeFormat().resolvedOptions().timeZone); }); });');

test("o stdout e so do protocolo, o fuso e o de Sao Paulo, e o fim do stdin fecha o servidor e apaga a pasta temporaria", { timeout: 60000 }, async () => {
  const local = pastaTemp(), temp = pastaTemp();
  const filho = spawn(process.execPath, ["--import", VAZAR, SERVIDOR], {
    cwd: pastaTemp(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    env: { ...getDefaultEnvironment(), PV_MCP_FALSO: "1", LOCALAPPDATA: local, TEMP: temp, TMP: temp, TZ: "Asia/Tokyo" },
  });
  let saida = "", erro = "";
  const respostas = new Map(), esperando = new Map();
  filho.stderr.on("data", (d) => (erro += d));
  filho.stdout.on("data", (d) => {
    saida += d;
    for (const linha of saida.split("\n").slice(0, -1)) {
      try { const m = JSON.parse(linha); if (m.id !== undefined && !respostas.has(m.id)) { respostas.set(m.id, m); esperando.get(m.id)?.(m); } } catch { /* conferido no fim */ }
    }
  });
  const fim = new Promise((ok) => filho.on("close", (codigo) => ok(codigo)));
  const pedir = (id, method, params) => new Promise((ok) => {
    esperando.set(id, ok);
    filho.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

  try {  // uma conferencia que falha aqui nao deixa o filho vivo segurando o teste
    await pedir(1, "initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "teste", version: "0" } });
    filho.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    const criada = await pedir(2, "tools/call", { name: "criar_tarefa", arguments: { titulo: "Ligar para Ana" } });
    assert.ok(criada.result.content[0].text.startsWith(DE_TESTE + "Tarefa criada."), criada.result.content[0].text);
    assert.equal(readdirSync(temp).length, 1, "a pasta do banco de mentira fica no TEMP do filho");
  } catch (e) { filho.kill(); throw e; }

  filho.stdin.end();
  const codigo = await Promise.race([fim, new Promise((ok) => setTimeout(() => { filho.kill(); ok("preso"); }, 20000).unref())]);
  assert.equal(codigo, 0, erro);
  for (const linha of saida.split("\n").filter(Boolean)) assert.equal(JSON.parse(linha).jsonrpc, "2.0", linha);
  assert.match(erro, /vazou do log/);
  assert.match(erro, /vazou do info/);
  assert.match(erro, /fuso America\/Sao_Paulo/);
  assert.deepEqual(readdirSync(temp), [], "a pasta temporaria foi apagada na saida");
  assert.deepEqual(readdirSync(local), [], "a pasta de verdade do MCP nem foi criada");
});

/* ---------- o servidor sem o stdio ---------- */
async function conectar(opcoes) {
  const avisos = [];
  const { servidor, encerrar } = montarServidor({ avisar: (t) => avisos.push(t), ...opcoes });
  const [doCliente, doServidor] = InMemoryTransport.createLinkedPair();
  const cliente = new Client({ name: "teste", version: "0" });
  await Promise.all([servidor.connect(doServidor), cliente.connect(doCliente)]);
  const chamar = (name, args = {}) => cliente.callTool({ name, arguments: args });
  return { chamar, encerrar, avisos, fechar: () => cliente.close() };
}
// abrir() que conta as aberturas e guarda o app aberto
function abridor(sb) {
  const a = { vezes: 0, app: null };
  a.abrir = async () => { a.vezes++; return (a.app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb })); };
  return a;
}

test("chamadas juntas abrem o app uma vez, e a abertura que falhou e tentada de novo na proxima", async () => {
  const sb = bancoFalsoDoMcp();
  sb.estado.sessao = "nula";
  const a = abridor(sb), s = await conectar({ abrir: a.abrir });
  try {
    const juntas = await Promise.all([s.chamar("ver_hoje"), s.chamar("listar", { lista: "proximas" })]);
    assert.equal(a.vezes, 1);
    for (const r of juntas) { assert.equal(r.isError, true); assert.match(texto(r), ERRO_ENTRAR); }

    sb.estado.sessao = "ok";
    const r = await s.chamar("ver_hoje");
    assert.ok(!r.isError, texto(r));
    assert.equal(a.vezes, 2, "a falha nao ficou guardada");
    await Promise.all([s.chamar("ver_hoje"), s.chamar("ver_planos")]);
    assert.equal(a.vezes, 2, "aberto uma vez, usado por todas");
  } finally { a.app?.fechar(); await s.fechar(); }
});

test("a abertura que falha diz o porque em portugues, e o erro de dentro vai so para o stderr", async () => {
  const semRede = bancoFalsoDoMcp();
  semRede.estado.sessao = "rede";
  const s1 = await conectar({ abrir: abridor(semRede).abrir });
  try {
    assert.equal(texto(await s1.chamar("ver_hoje")), "Não deu: o banco não respondeu agora; tente de novo em instantes");
  } finally { await s1.fechar(); }

  const s2 = await conectar({ abrir: async () => { throw new TypeError("x.y is not a function"); } });
  try {
    const r = await s2.chamar("ver_hoje");
    assert.equal(r.isError, true);
    assert.equal(texto(r), "Não deu: não consegui abrir o Plano de Voo agora; tente de novo em instantes");
    assert.match(s2.avisos.join("\n"), /x\.y is not a function/);
  } finally { await s2.fechar(); }
});

test("ao fechar sem nada na fila, sai na hora, mesmo com muito tempo de espera", { timeout: 10000 }, async () => {
  const a = abridor(bancoFalsoDoMcp()), s = await conectar({ abrir: a.abrir });
  try {
    assert.equal(await s.encerrar(60000), 0, "sem app aberto");
    await s.chamar("criar_tarefa", { titulo: "Ligar para Ana" });
    assert.equal(await s.encerrar(60000), 0);
    assert.deepEqual(s.avisos, []);
  } finally { await s.fechar(); }
});

test("ao fechar, a fila tem o tempo dado para subir", async () => {
  const sb = bancoFalsoDoMcp(), a = abridor(sb), s = await conectar({ abrir: a.abrir });
  try {
    await s.chamar("ver_hoje");
    sb.estado.gravacoes.fechar();  // o banco recebe e nao responde
    a.app.r('criarTarefa({ titulo: "Presente da Ana" })');
    setTimeout(() => sb.estado.gravacoes.abrir(), 100);
    assert.equal(await s.encerrar(30000), 0);
    assert.deepEqual(s.avisos, []);
  } finally { await s.fechar(); }
});

test("ao fechar com a fila presa, diz quantas mudancas ficaram sem dizer o titulo", async () => {
  const sb = bancoFalsoDoMcp(), a = abridor(sb), s = await conectar({ abrir: a.abrir });
  try {
    await s.chamar("ver_hoje");
    sb.estado.gravacoes.fechar();
    a.app.r('criarTarefa({ titulo: "Presente da Ana" })');
    assert.equal(await s.encerrar(200), 1);
    assert.equal(s.avisos.length, 1);
    assert.match(s.avisos[0], /1 mudança ainda sem confirmação do banco/);
    assert.doesNotMatch(s.avisos[0], /Presente|Ana/);
  } finally { await s.fechar(); }
});
