process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrirApp, ordemDoMontar } from "../app-sem-tela.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";
import { ORDEM } from "../../testes/apoio-telas.mjs";

const temporarias = [];
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-app-")); temporarias.push(p); return p; };
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });

const ERRO_ENTRAR = /o MCP precisa entrar de novo: rode mcp\/entrar\.cmd/;
const ERRO_BANCO = /o banco não respondeu agora; tente de novo em instantes/;
const hoje = () => new Date().toLocaleDateString("sv");  // AAAA-MM-DD no fuso do teste
const semear = (sb, id, mais = {}) => {
  const dados = { id, titulo: "Ligar para Ana", nota: "", lista: "proximas", hoje: null, sapo: false, contexto: "", contextos: [], urgente: false, importante: false,
    minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [], criado: 1, mudado: 1, feitoEm: null, agenda: "", ...mais };
  sb.tabelas.itens.set(id, { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(1).toISOString() });
};
async function abrir(sb = bancoFalsoDoMcp()) {
  const app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb });
  return { app, sb };
}

test("a ordem dos arquivos e a do montar.py e a dos testes", () => {
  assert.deepEqual(ordemDoMontar(), ORDEM);
});

test("abre e le os itens do banco falso", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  const { app } = await abrir(sb);
  try {
    assert.equal(app.r("PV.pronto"), true);
    assert.equal(app.r('PV.itens.get("t1").titulo'), "Ligar para Ana");
    assert.deepEqual(app.r("[...PV.itens.keys()]"), ["t1"]);
  } finally { app.fechar(); }
});

test("gravacao confirmada resolve esperarGravar", async () => {
  const { app, sb } = await abrir();
  try {
    app.r('criarTarefa({ titulo: "Comprar pao" })');
    await app.esperarGravar();
    assert.equal(sb.tabelas.itens.size, 1);
    assert.equal(app.r("PV.pendentes"), 0);
  } finally { app.fechar(); }
});

test("uma tarefa criada vai ao banco com dono, lista e dados, e deixa historico de origem ia-mcp", async () => {
  const { app, sb } = await abrir();
  try {
    const t = app.r('criarTarefa({ titulo: "Comprar pao" })');
    await app.esperarGravar();
    const linha = sb.tabelas.itens.get(t.id);
    assert.equal(linha.dono, "u1");
    assert.equal(linha.lista, "proximas");
    assert.equal(linha.dados.titulo, "Comprar pao");
    const h = sb.historico.filter((x) => x.alvo === t.id);
    assert.equal(h.length, 1);
    assert.equal(h[0].origem, "ia-mcp");
    assert.equal(h[0].acao, "criou");
    assert.equal(h[0].titulo, "Comprar pao");
    assert.ok(h[0].aparelho, "o aparelho do MCP vai no recado");
    assert.deepEqual(h[0].campos.titulo, [null, "Comprar pao"]);
  } finally { app.fechar(); }
});

test("recusa permanente vira erro, dito uma vez, e a proxima gravacao boa resolve", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = { status: 400, message: "valor invalido" };
    app.r('criarTarefa({ titulo: "Nao vai" })');
    await assert.rejects(() => app.esperarGravar(), /Uma mudança não foi salva/);
    sb.estado.recusar = null;
    app.r('criarTarefa({ titulo: "Vai" })');
    await app.esperarGravar();  // a recusa de antes nao e dita de novo
    assert.deepEqual([...sb.tabelas.itens.values()].map((l) => l.dados.titulo), ["Vai"]);
  } finally { app.fechar(); }
});

test("uma recusa antiga que sobrou nao derruba uma gravacao boa", async () => {
  const { app, sb } = await abrir();
  try {
    app.r('PV.erro = "Uma mudança não foi salva e foi descartada (velha). As outras seguiram."');
    app.r('criarTarefa({ titulo: "Boa" })');
    await app.atualizar();  // cada pedido comeca lendo o banco, que zera o aviso velho
    await app.esperarGravar();
    assert.equal(sb.tabelas.itens.size, 1);
  } finally { app.fechar(); }
});

test("banco fora do ar estoura o tempo com a mensagem de nao repetir", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.foraDoAr = true;
    app.r('criarTarefa({ titulo: "Sem rede" })');
    await assert.rejects(() => app.esperarGravar(200), /a mudança ainda não foi confirmada pelo banco; não repita: confira com ver_tarefa daqui a pouco/);
    assert.equal(sb.tabelas.itens.size, 0);
  } finally { app.fechar(); }
});

test("sessao recusada vira erro de entrar", async () => {
  const sb = bancoFalsoDoMcp();
  sb.estado.sessao = "nula";
  await assert.rejects(() => abrir(sb), ERRO_ENTRAR);
});

test("rede fora na abertura diz que o banco nao respondeu, e nao 'entrar de novo'", async () => {
  const sb = bancoFalsoDoMcp();
  sb.estado.sessao = "rede";
  await assert.rejects(() => abrir(sb), (e) => ERRO_BANCO.test(e.message) && !ERRO_ENTRAR.test(e.message));
});

test("leitura que falha na abertura diz que o banco nao respondeu", async () => {
  const sb = bancoFalsoDoMcp();
  sb.estado.foraDoAr = true;
  await assert.rejects(() => abrir(sb), ERRO_BANCO);
});

test("atualizar tambem confere a sessao e o banco", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.sessao = "nula";
    await assert.rejects(() => app.atualizar(), ERRO_ENTRAR);
    sb.estado.sessao = "ok"; sb.estado.foraDoAr = true;
    await assert.rejects(() => app.atualizar(), ERRO_BANCO);
  } finally { app.fechar(); }
});

test("cabecalho de origem e ia-mcp na gravacao", async () => {
  const { app, sb } = await abrir();
  try {
    app.r('criarTarefa({ titulo: "Origem" })');
    await app.esperarGravar();
    assert.deepEqual([...new Set(sb.historico.map((h) => h.origem))], ["ia-mcp"]);
  } finally { app.fechar(); }
});

test("atualizar gera a ocorrencia de hoje de uma serie, com origem de arrumacao", async () => {
  const sb = bancoFalsoDoMcp();
  const d = new Date(); d.setDate(d.getDate() - 3);
  const inicio = d.toLocaleDateString("sv");
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": { regra: { tipo: "dia" }, modelo: { titulo: "Pagar boleto", lista: "proximas" },
    datas: { lembrete: null, prazo: null, dia: null }, inicio, ate: null, geradaAte: inicio } } });
  const { app } = await abrir(sb);
  try {
    await app.atualizar();
    await app.esperarGravar();
    const id = "r-s1-" + hoje().replaceAll("-", "");
    assert.ok(sb.tabelas.itens.has(id), "a ocorrencia de hoje nasceu");
    const criadas = sb.historico.filter((h) => h.tabela === "itens" && h.acao === "criou");
    assert.ok(criadas.length >= 1);
    assert.deepEqual([...new Set(sb.historico.map((h) => h.origem))], ["ia-mcp-arrumacao"]);
    // e o que uma ferramenta pede, logo depois, volta a ser ia-mcp
    app.r('criarTarefa({ titulo: "Pedido" })');
    await app.esperarGravar();
    const ultimo = sb.historico.at(-1);
    assert.equal(ultimo.titulo, "Pedido");
    assert.equal(ultimo.origem, "ia-mcp");
  } finally { app.fechar(); }
});

test("guardarConcluidas roda so na primeira atualizacao do dia", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "velha", { feitoEm: Date.now() - 3 * 864e5, titulo: "Feita ha dias" });
  const { app } = await abrir(sb);
  try {
    await app.atualizar();
    await app.esperarGravar();
    assert.equal(sb.tabelas.itens.get("velha").lista, "feito");
    assert.equal(sb.historico.find((h) => h.alvo === "velha").origem, "ia-mcp-arrumacao");
    // outra concluida de ha dias que aparece no mesmo dia: a arrumacao nao passa de novo
    semear(sb, "outra", { feitoEm: Date.now() - 3 * 864e5, titulo: "Feita tambem" });
    await app.atualizar();
    await app.esperarGravar();
    assert.equal(sb.tabelas.itens.get("outra").lista, "proximas");
  } finally { app.fechar(); }
});

test("sem canal ao vivo", async () => {
  const { app, sb } = await abrir();
  try {
    assert.equal(sb.estado.canais, 0);
    assert.equal(app.r('typeof Banco.nuvem'), "boolean");
  } finally { app.fechar(); }
});

test("r: promessa resolve e e clonada, erro do app e Error daqui", async () => {
  const { app } = await abrir();
  try {
    const v = await app.r("Promise.resolve({ a: [1, 2] })");
    assert.deepEqual(v, { a: [1, 2] });
    assert.equal(app.r("undefined"), undefined);
    assert.throws(() => app.r('criarTarefa({ titulo: "" })'), (e) => e instanceof Error && /precisa de um titulo/.test(e.message));
    await assert.rejects(() => app.r("Promise.reject(new Error('x'))"), (e) => e instanceof Error && e.message === "x");
  } finally { app.fechar(); }
});

test("o contexto nao recebe process, require nem fetch", async () => {
  const { app } = await abrir();
  try {
    assert.equal(app.r("[typeof process, typeof require, typeof fetch, typeof navigator].join()"), "undefined,undefined,undefined,undefined");
  } finally { app.fechar(); }
});

test("nada do app escreve na saida padrao", async () => {
  const dir = pastaTemp();
  const filho = spawn(process.execPath, ["--input-type=module", "-e", `
    process.env.TZ = "America/Sao_Paulo";
    const { abrirApp } = await import(${JSON.stringify(new URL("../app-sem-tela.mjs", import.meta.url).href)});
    const { bancoFalsoDoMcp } = await import(${JSON.stringify(new URL("./apoio-mcp.mjs", import.meta.url).href)});
    const sb = bancoFalsoDoMcp();
    const app = await abrirApp({ pasta: ${JSON.stringify(dir)}, criarCliente: () => sb });
    app.r("console.log('oi'); console.warn('aviso')");
    app.fechar(); app.fechar();
  `], { stdio: ["ignore", "pipe", "pipe"] });
  let saida = "", erro = "";
  filho.stdout.on("data", (d) => (saida += d)); filho.stderr.on("data", (d) => (erro += d));
  const codigo = await new Promise((ok) => filho.on("close", ok));
  assert.equal(codigo, 0, erro);
  assert.equal(saida, "");
  assert.match(erro, /oi/);
});

for (const fechando of [true, false]) {
  test(`o processo termina sozinho ${fechando ? "depois de fechar" : "mesmo sem fechar"}, com relogio do app e gravacao esperando a rede`, async () => {
    const dir = pastaTemp();
    const filho = spawn(process.execPath, ["--input-type=module", "-e", `
      process.env.TZ = "America/Sao_Paulo";
      const { abrirApp } = await import(${JSON.stringify(new URL("../app-sem-tela.mjs", import.meta.url).href)});
      const { bancoFalsoDoMcp } = await import(${JSON.stringify(new URL("./apoio-mcp.mjs", import.meta.url).href)});
      const sb = bancoFalsoDoMcp();
      const app = await abrirApp({ pasta: ${JSON.stringify(dir)}, criarCliente: () => sb });
      sb.estado.foraDoAr = true;
      app.r('criarTarefa({ titulo: "Fica na fila" })');
      app.r("setInterval(() => {}, 1000); setTimeout(() => {}, 60000); 0");
      await new Promise((ok) => setTimeout(ok, 50));
      ${fechando ? "app.fechar(); app.fechar();" : ""}
    `], { stdio: ["ignore", "ignore", "pipe"] });
    let erro = "";
    filho.stderr.on("data", (d) => (erro += d));
    const fim = await Promise.race([
      new Promise((ok) => filho.on("close", (c) => ok(c))),
      new Promise((ok) => setTimeout(() => { filho.kill(); ok("preso"); }, 8000)),
    ]);
    assert.equal(fim, 0, erro);
  });
}
