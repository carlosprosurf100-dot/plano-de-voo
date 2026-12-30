process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrirApp, ordemDoMontar } from "../app-sem-tela.mjs";
import { criarClienteDoMcp } from "../cliente.mjs";
import { gravarSessao } from "../sessao.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";
import { ORDEM } from "../../testes/apoio-telas.mjs";

const temporarias = [];
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-app-")); temporarias.push(p); return p; };
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });

const ERRO_ENTRAR = /o MCP precisa entrar de novo: rode mcp\\entrar\.cmd/;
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

// ---------- a promessa de "salvo" (rodada de correcao 1) ----------
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function comStderr(fn) {
  const velho = process.stderr.write; let txt = "";
  process.stderr.write = (c) => { txt += c; return true; };
  try { await fn(); } finally { process.stderr.write = velho; }
  return txt;
}
const titulos = (sb) => [...sb.tabelas.itens.values()].map((l) => l.dados.titulo).sort();
const recusaTitulo = (re) => (tabela, linha) => (tabela === "itens" && re.test(linha.dados.titulo || "") ? { status: 400, message: "valor invalido" } : null);
const serieDiaria = (inicio, titulo) => ({ regra: { tipo: "dia" }, modelo: { titulo, lista: "proximas" }, datas: { lembrete: null, prazo: null, dia: null }, inicio, ate: null, geradaAte: inicio });
const diasAtras = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("sv"); };

test("recusada antes da espera: esperarGravar diz qual foi, e a boa que veio depois esta no banco", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = recusaTitulo(/^Ruim/);
    app.r('criarTarefa({ titulo: "Ruim 1" })');
    await espera(20);
    app.r('criarTarefa({ titulo: "Boa 1" })');
    await assert.rejects(() => app.esperarGravar(), /Ruim 1/);
    assert.deepEqual(titulos(sb), ["Boa 1"]);
    await app.esperarGravar();  // dita uma vez so
  } finally { app.fechar(); }
});

test("uma so gravacao recusada e um await antes da espera: ainda estoura", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = recusaTitulo(/^Ruim/);
    app.r('criarTarefa({ titulo: "Ruim 2" })');
    await espera(20);
    await assert.rejects(() => app.esperarGravar(), /Ruim 2/);
    assert.equal(sb.tabelas.itens.size, 0);
  } finally { app.fechar(); }
});

test("recusada e depois Banco.atualizar() antes da espera: ainda estoura", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = recusaTitulo(/^Ruim/);
    app.r('criarTarefa({ titulo: "Ruim 3" })');
    await app.r("Banco.atualizar()");  // a leitura zera o aviso da pagina
    await assert.rejects(() => app.esperarGravar(), /Ruim 3/);
  } finally { app.fechar(); }
});

test("recusada, boa, recusada: um erro so, com as duas, depois de a boa ser salva", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = recusaTitulo(/^Ruim/);
    app.r('criarTarefa({ titulo: "Ruim A" })');
    app.r('criarTarefa({ titulo: "Boa B" })');
    app.r('criarTarefa({ titulo: "Ruim C" })');
    await assert.rejects(() => app.esperarGravar(), (e) => /Ruim A/.test(e.message) && /Ruim C/.test(e.message) && /valor invalido/.test(e.message));
    assert.deepEqual(titulos(sb), ["Boa B"]);
    assert.equal(app.r("PV.pendentes"), 0);
  } finally { app.fechar(); }
});

test("arrumacao recusada nao derruba a gravacao boa do pedido, tres vezes seguidas, e vai para o stderr", async () => {
  const sb = bancoFalsoDoMcp();
  const inicio = diasAtras(3);
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": serieDiaria(inicio, "Pagar boleto") } });
  sb.estado.recusar = (tabela, linha) => (tabela === "itens" && linha.dados.serie ? { status: 400, message: "serie recusada" } : null);
  const { app } = await abrir(sb);
  try {
    const erro = await comStderr(async () => {
      for (const n of [1, 2, 3]) {
        await app.atualizar();
        app.r(`criarTarefa({ titulo: "Boa ${n}" })`);
        await app.esperarGravar();
      }
    });
    assert.deepEqual(titulos(sb), ["Boa 1", "Boa 2", "Boa 3"]);
    assert.match(erro, /serie recusada/);
    assert.deepEqual(app.recusasTardias(), []);
  } finally { app.fechar(); }
});

test("origens: a arrumacao e ia-mcp-arrumacao e o que o pedido faz depois e ia-mcp", async () => {
  const sb = bancoFalsoDoMcp();
  const inicio = diasAtras(2);
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": serieDiaria(inicio, "Serie um"), "serie.s2": serieDiaria(inicio, "Serie dois") } });
  const { app } = await abrir(sb);
  try {
    await app.atualizar();
    const id = "r-s1-" + hoje().replaceAll("-", "");
    assert.ok(sb.tabelas.itens.has(id));
    app.r(`editarTarefa(${JSON.stringify(id)}, { titulo: "Serie um editada" })`);
    app.r('Banco.cfg({ "teste.chave": 1 })');
    await app.esperarGravar();
    const de = (alvo, acao) => sb.historico.filter((h) => h.alvo === alvo && h.acao === acao).map((h) => h.origem);
    assert.deepEqual(de(id, "criou"), ["ia-mcp-arrumacao"]);
    assert.deepEqual(de("gerada.s1", "criou").concat(de("gerada.s1", "mudou")).filter((o) => o !== "ia-mcp-arrumacao"), []);
    assert.ok(de("gerada.s1", "criou").length + de("gerada.s1", "mudou").length >= 1);
    assert.deepEqual(de(id, "mudou"), ["ia-mcp"]);
    assert.deepEqual(de("teste.chave", "criou"), ["ia-mcp"]);
  } finally { app.fechar(); }
});

test("edicao do pedido que ficou na fila depois de um tempo esgotado continua ia-mcp", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.foraDoAr = true;
    app.r('criarTarefa({ titulo: "Presa" })');
    await assert.rejects(() => app.esperarGravar(100), /ainda não foi confirmada/);
    sb.estado.foraDoAr = false;
    await app.atualizar();
    await app.esperarGravar();
    const h = sb.historico.filter((x) => x.titulo === "Presa");
    assert.deepEqual(h.map((x) => x.origem), ["ia-mcp"]);
  } finally { app.fechar(); }
});

test("recusa tardia: aparece uma vez em recusasTardias e a proxima gravacao boa resolve", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.foraDoAr = true;
    app.r('criarTarefa({ titulo: "Ruim tarde" })');
    await assert.rejects(() => app.esperarGravar(100), /ainda não foi confirmada/);
    sb.estado.foraDoAr = false;
    sb.estado.recusar = recusaTitulo(/^Ruim/);
    await app.atualizar();  // manda o que ficou na fila; o banco recusa agora
    sb.estado.recusar = null;
    const tardias = app.recusasTardias();
    assert.equal(tardias.length, 1);
    assert.match(tardias[0], /Ruim tarde/);
    assert.deepEqual(app.recusasTardias(), []);
    app.r('criarTarefa({ titulo: "Boa depois" })');
    await app.esperarGravar();
    assert.deepEqual(titulos(sb), ["Boa depois"]);
  } finally { app.fechar(); }
});

test("o banco falso junta a configuracao chave por chave e nao inventa 'apagou'", async () => {
  const sb = bancoFalsoDoMcp();
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": serieDiaria(diasAtras(2), "Serie um"), "rota.saude": { nome: "Saude" } } });
  const { app } = await abrir(sb);
  try {
    await app.atualizar();
    const dados = sb.tabelas.config.get("u1").dados;
    assert.ok(dados["serie.s1"] && dados["rota.saude"], "as chaves que ninguem mexeu continuam no banco");
    assert.ok(dados["gerada.s1"]);
    assert.deepEqual(sb.historico.filter((h) => h.acao === "apagou"), []);
    app.r('Banco.cfg({ "rota.saude": null })');
    await app.esperarGravar();
    const l = sb.historico.find((h) => h.alvo === "rota.saude");
    assert.equal(l.acao, "apagou");
    assert.equal(l.titulo, "Saude");
  } finally { app.fechar(); }
});

// ---------- um banco que aceita a conexao e nao responde, com a biblioteca de verdade ----------
async function subirMudo() {
  const estado = { modo: "ok" };  // "ok" | "tudo" (cala tudo) | "escritas"
  const servidor = http.createServer((req, res) => {
    req.resume();
    if (estado.modo === "tudo" || (estado.modo === "escritas" && req.method !== "GET")) return;
    res.writeHead(200, { "content-type": "application/json" });
    res.end("[]");
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${servidor.address().port}`;
  after(() => { servidor.closeAllConnections(); servidor.close(); });
  return { estado, url };
}
const sessaoDaAna = (pasta) => gravarSessao(pasta, { access_token: "acesso", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u1", email: "ana@exemplo.com" } });
// Com o banco mudo, cada espera dura o esperaMs inteiro: contar as esperas e medir o tempo sem depender da carga da maquina.
// Uma espera comeca quando um pedido sai sem nenhum outro no ar; os que saem juntos (as leituras do recarregar) esperam juntos.
function contarEsperas() {
  const original = globalThis.fetch;
  let noAr = 0, esperas = 0;
  globalThis.fetch = (...a) => {
    if (noAr++ === 0) esperas++;
    return original(...a).finally(() => { noAr--; });
  };
  return { esperas: () => esperas, soltar: () => { globalThis.fetch = original; } };
}
const SEM_FIM = 20000;  // so para nao prender a suite se o prazo dos pedidos sumir; o normal e menos de um segundo

test("banco mudo: atualizar termina com a mensagem do banco e a gravacao fica na fila", { timeout: SEM_FIM }, async () => {
  const srv = await subirMudo();
  const pasta = pastaTemp(); sessaoDaAna(pasta);
  const app = await abrirApp({ pasta, criarCliente: (p) => criarClienteDoMcp(p, { nuvem: { url: srv.url, chave: "chave-falsa" }, esperaMs: 300 }) });
  const conta = contarEsperas();
  try {
    srv.estado.modo = "tudo";
    app.r('criarTarefa({ titulo: "Sem resposta" })');
    await assert.rejects(() => app.atualizar(), ERRO_BANCO);
    assert.ok(conta.esperas() <= 2, `${conta.esperas()} esperas`);
    assert.equal(app.r("PV.pendentes"), 1, "um pedido abortado e erro de rede: a mudanca continua na fila");
    await assert.rejects(() => app.esperarGravar(100), /ainda não foi confirmada/);
  } finally { conta.soltar(); app.fechar(); }
});

test("banco mudo: o processo termina logo depois de fechar, com uma gravacao sem resposta", async () => {
  const srv = await subirMudo();
  const pasta = pastaTemp(); sessaoDaAna(pasta);
  const filho = spawn(process.execPath, ["--input-type=module", "-e", `
    process.env.TZ = "America/Sao_Paulo";
    const { abrirApp } = await import(${JSON.stringify(new URL("../app-sem-tela.mjs", import.meta.url).href)});
    const { criarClienteDoMcp } = await import(${JSON.stringify(new URL("../cliente.mjs", import.meta.url).href)});
    const app = await abrirApp({ pasta: ${JSON.stringify(pasta)}, criarCliente: (p) => criarClienteDoMcp(p, { nuvem: { url: ${JSON.stringify(srv.url)}, chave: "chave-falsa" }, esperaMs: 60000 }) });
    process.stdout.write("aberto\\n");
    await new Promise((ok) => setTimeout(ok, 300));   // o servidor passa a calar as escritas
    app.r('criarTarefa({ titulo: "Sem resposta" })');
    await new Promise((ok) => setTimeout(ok, 150));
    app.fechar();
  `], { stdio: ["ignore", "pipe", "pipe"] });
  filho.stdout.on("data", (d) => { if (String(d).includes("aberto")) srv.estado.modo = "escritas"; });
  let erro = "";
  filho.stderr.on("data", (d) => (erro += d));
  const fim = await Promise.race([
    new Promise((ok) => filho.on("close", (c) => ok(c))),
    new Promise((ok) => setTimeout(() => { filho.kill(); ok("preso"); }, 10000)),
  ]);
  assert.equal(fim, 0, erro);
});

// ---------- a recusa diz a mudanca certa (rodada de correcao 2) ----------
const so400 = { status: 400, message: "valor invalido" };

test("criar A, criar B, editar A com o banco recusando A: o erro nomeia so A e B esta no banco", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = (t, l) => (t === "itens" && l.dados && l.dados.titulo === "Aluguel" ? so400 : null);
    const a = app.r('criarTarefa({ titulo: "Aluguel" })');
    app.r('criarTarefa({ titulo: "Banco" })');
    app.r(`editarTarefa(${JSON.stringify(a.id)}, { nota: "dia 5" })`);
    await assert.rejects(() => app.esperarGravar(), (e) => /^Uma mudança não foi salva: "Aluguel"/.test(e.message) && !/Banco/.test(e.message));
    assert.deepEqual(titulos(sb), ["Banco"]);
  } finally { app.fechar(); }
});

test("so a primeira versao recusada e a segunda aceita: resolve e o banco tem a segunda", async () => {
  const { app, sb } = await abrir();
  try {
    let n = 0, a = null;
    sb.estado.recusar = (t, l) => {
      if (!(t === "itens" && l.dados && l.dados.titulo === "Aluguel" && n++ === 0)) return null;
      app.r(`editarTarefa(${JSON.stringify(l.id)}, { nota: "dia 5" })`);  // muda de novo com a primeira versao no ar
      return so400;
    };
    a = app.r('criarTarefa({ titulo: "Aluguel" })');
    await app.esperarGravar();
    assert.equal(sb.tabelas.itens.get(a.id).dados.nota, "dia 5");
    assert.equal(n, 2, "a primeira versao foi e foi recusada; a segunda foi e passou");
  } finally { app.fechar(); }
});

test("configuracao recusada seguida de outra chave na mesma chamada: a recusa e dita", async () => {
  const { app, sb } = await abrir();
  try {
    sb.estado.recusar = (t) => (t === "config" ? so400 : null);
    app.r('Banco.cfg({ "a.chave": 1 })');
    app.r('Banco.cfg({ "b.chave": 2 })');
    await assert.rejects(() => app.esperarGravar(), /Uma mudança não foi salva/);
  } finally { app.fechar(); }
});

test("exclusao recusada diz qual era o item", async () => {
  const { app, sb } = await abrir();
  try {
    const t = app.r('criarTarefa({ titulo: "Velha" })');
    await app.esperarGravar();
    sb.estado.recusar = (tab, l) => (tab === "itens" && !l.dados ? so400 : null);
    app.r(`Banco.apagarItem(${JSON.stringify(t.id)})`);
    await assert.rejects(() => app.esperarGravar(), /"Velha"/);
  } finally { app.fechar(); }
});

test("banco mudo com sobra na fila: atualizar gasta no maximo dois tempos", { timeout: SEM_FIM }, async () => {
  const srv = await subirMudo();
  const pasta = pastaTemp(); sessaoDaAna(pasta);
  const app = await abrirApp({ pasta, criarCliente: (p) => criarClienteDoMcp(p, { nuvem: { url: srv.url, chave: "chave-falsa" }, esperaMs: 600 }) });
  let conta = null;
  try {
    srv.estado.modo = "tudo";
    app.r('criarTarefa({ titulo: "Sobra" })');
    await assert.rejects(() => app.esperarGravar(1000), /ainda não foi confirmada/);  // o envio abortou: fica na fila
    assert.equal(app.r("PV.pendentes"), 1);
    conta = contarEsperas();
    await assert.rejects(() => app.atualizar(), ERRO_BANCO);
    assert.ok(conta.esperas() <= 2, `${conta.esperas()} esperas`);  // o envio da sobra, depois a leitura
  } finally { if (conta) conta.soltar(); app.fechar(); }
});

test("com sobra na fila, duas leituras boas no mesmo milissegundo nao viram banco sem resposta", async () => {
  const { app, sb } = await abrir();
  const relogio = Date.now;
  try {
    sb.estado.recusar = { status: 503, message: "servico fora do ar" };
    app.r('criarTarefa({ titulo: "Presa" })');
    await assert.rejects(() => app.esperarGravar(20), /ainda não foi confirmada/);
    const agora = relogio();
    Date.now = () => agora;
    await app.atualizar();
    await app.atualizar();
    assert.equal(app.r("PV.pendentes"), 1);
  } finally { Date.now = relogio; app.fechar(); }
});
