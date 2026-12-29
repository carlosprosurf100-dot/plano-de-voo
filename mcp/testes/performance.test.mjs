// A Performance pelo MCP (ver_performance), o tipo de cada tarefa e a marca de rotina. Banco de mentira (apoio-mcp.mjs).
process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirApp } from "../app-sem-tela.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-perf-")); temporarias.push(p); return p; };

const semear = (sb, id, mais = {}) => {
  const dados = { id, titulo: id, nota: "", lista: "proximas", hoje: null, sapo: false, contexto: "", contextos: [], urgente: false, importante: false,
    minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [], criado: 1, mudado: mais.feitoEm ?? 1, feitoEm: null, agenda: "", ...mais };  // concluida: mudado >= feitoEm, como no app
  sb.tabelas.itens.set(id, { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
};
const semearPlano = (sb, id) => {
  const dados = { id, destino: "Viagem", porque: "", data: null, rumo: "", rota: "pessoal", escalas: [], chega: [], tempestades: [], diario: [], estado: "em_voo", final: true, criado: 1, mudado: 1 };
  sb.tabelas.planos.set(id, { id, dono: "u1", dados, mudado: new Date(1).toISOString() });
};
async function comApp(sb, fn) {
  const app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb });
  const usar = (nome, args = {}) => FERRAMENTAS.find((f) => f.nome === nome).executar(app, args);
  try { return await fn(usar, app); } finally { app.fechar(); }
}
const item = (sb, id) => sb.tabelas.itens.get(id)?.dados;
const series = (sb) => Object.entries(sb.tabelas.config.get("u1")?.dados || {}).filter(([k]) => k.startsWith("serie.")).map(([, v]) => v);
const sp = (texto) => new Date(`${texto}:00-03:00`).getTime();

/* ---------- ver_performance ---------- */
test("ver_performance mostra os numeros da conta, contando as concluidas do arquivo", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: sp("2027-01-14T15:10") });  // uma quinta
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1");
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "lista.f": { nome: "Compras", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "A" }], criada: 1 } } });
  semear(sb, "planoHoje", { plano: "p1", feitoEm: sp("2027-01-14T10:00") });
  semear(sb, "avulsaHoje", { colecao: "f", feitoEm: sp("2027-01-14T11:00") });
  semear(sb, "planoOntem", { lista: "feito", plano: "p1", feitoEm: sp("2027-01-13T10:00") });
  semear(sb, "semanaPassada", { lista: "feito", feitoEm: sp("2027-01-05T10:00") });
  semear(sb, "mesPassado", { lista: "feito", feitoEm: sp("2026-12-10T10:00") });
  semear(sb, "atrasada", { prazo: "2027-01-10" });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_performance");
    assert.deepEqual(r.split("\n"), [
      "Performance em 14/01/2027 às 15:10 (fuso de São Paulo; semana começa na segunda)",
      "Planos de voo: hoje 1 (ontem até esta hora: 1) · semana 2 (0) · mês 2 (0)",
      "Geral: hoje 2 (1) · semana 3 (1) · mês 4 (1) · atrasadas agora: 1",
      "Por área (geral; hoje · semana · mês): Pessoal 1 (1) · 2 (0) · 2 (0); Sem área 1 (0) · 1 (1) · 2 (1)",
      "Por lista (geral; hoje · semana · mês): Compras 1 (0) · 1 (0) · 1 (0)",
      "Por área (planos de voo; hoje · semana · mês): Pessoal 1 (1) · 2 (0) · 2 (0)",
    ]);
  });
});

test("ver_performance diz na descricao a ordem dos tres numeros das quebras", () => {
  const d = FERRAMENTAS.find((f) => f.nome === "ver_performance").descricao;
  assert.match(d, /hoje · semana · mês/);
  assert.match(d, /entre parênteses/);
});

/* O banco de mentira devolve as linhas na ordem em que entraram: aqui elas entram do mudado mais novo para o mais velho,
   como o order do buscarArquivo pede ao banco de verdade. */
const paginas = (sb) => sb.estado.chamadas.filter((c) => c[0] === "select" && c[1] === "itens" && c[2]).map((c) => c[2]);

test("ver_performance le o mes passado inteiro, mesmo com mais de 500 no arquivo (o lixo junto)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: sp("2027-01-14T15:10") });  // uma quinta
  const sb = bancoFalsoDoMcp();
  semear(sb, "jan", { lista: "feito", feitoEm: sp("2027-01-12T10:00") });
  for (let k = 0; k < 600; k++) semear(sb, "x" + k, { lista: "lixo", mudado: sp("2027-01-11T10:00") - k * 60000 });
  for (let k = 0; k < 3; k++) semear(sb, "dez" + k, { lista: "feito", feitoEm: sp("2026-12-05T10:00") - k * 60000 });  // as mais velhas
  semear(sb, "novembro", { lista: "feito", feitoEm: sp("2026-11-20T10:00") });  // antes do mes passado: nem e pedida
  await comApp(sb, async (usar) => {
    const r = await usar("ver_performance");
    assert.match(r, /^Geral: hoje 0 \(0\) · semana 1 \(0\) · mês 1 \(3\) · atrasadas agora: 0$/m, "as 3 de dezembro contam");
    assert.doesNotMatch(r, /incompletos/);
    assert.deepEqual(paginas(sb), [[0, 499], [500, 999]], "de 500 em 500, ate a pagina curta");
  });
});

test("ver_performance avisa quando o arquivo parou no limite de paginas", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: sp("2027-01-14T15:10") });
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 5001; k++) semear(sb, "x" + k, { lista: "lixo", mudado: sp("2027-01-11T10:00") - k * 1000 });
  await comApp(sb, async (usar) => {
    const linhas = (await usar("ver_performance")).split("\n");
    assert.equal(linhas[1], "Números podem estar incompletos: não consegui ler todas as concluídas do mês passado.");
    assert.match(linhas[2], /^Planos de voo: /);
    assert.equal(paginas(sb).length, 10);
  });
});

test("ver_performance sem nada concluido mostra zeros e nenhuma quebra", async () => {
  await comApp(bancoFalsoDoMcp(), async (usar) => {
    const r = await usar("ver_performance");
    assert.match(r, /^Performance em /);
    assert.match(r, /\nPlanos de voo: hoje 0 \(ontem até esta hora: 0\) · semana 0 \(0\) · mês 0 \(0\)\nGeral: hoje 0 \(0\) · semana 0 \(0\) · mês 0 \(0\) · atrasadas agora: 0$/);
  });
});

/* ---------- o tipo ---------- */
const comOsTipos = () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1");
  semear(sb, "marcada", { rotina: true, plano: "p1" });
  semear(sb, "mae", { plano: "p1" });
  semear(sb, "passo", { pai: "mae" });
  semear(sb, "solta");
  return sb;
};

test("ver_tarefa mostra o tipo: rotina, plano de voo (tambem pela mae) e avulsa", async () => {
  await comApp(comOsTipos(), async (usar) => {
    for (const [id, tipo] of [["marcada", "rotina"], ["mae", "plano de voo"], ["passo", "plano de voo"], ["solta", "avulsa"]])
      assert.match(await usar("ver_tarefa", { id }), new RegExp(`^Tipo: ${tipo}$`, "m"), id);
  });
});

test("listar marca (rotina) so nas de rotina", async () => {
  await comApp(comOsTipos(), async (usar) => {
    const linhas = (await usar("listar", { lista: "proximas" })).split("\n");
    assert.deepEqual(linhas.filter((l) => l.endsWith(" (rotina)")).map((l) => / id (\S+)/.exec(l)[1]), ["marcada"]);
    assert.equal(linhas.filter((l) => l.includes("(rotina)")).length, 1);
  });
});

/* ---------- a marca ---------- */
test("editar_tarefa rotina true e false grava a marca e entra no registro", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, async (usar) => {
    assert.match(await usar("editar_tarefa", { id: "t1", rotina: true }), /^Tarefa mudada\.[\s\S]*\(rotina\)/);
    assert.equal(item(sb, "t1").rotina, true);
    assert.match(await usar("editar_tarefa", { id: "t1", rotina: false }), /^Tarefa mudada\./);
    assert.equal(item(sb, "t1").rotina, false);
    const reg = await usar("o_que_a_ia_mudou");
    assert.ok(reg.includes("Marcou como rotina") && reg.includes("Deixou de ser rotina"), reg);
    assert.deepEqual(sb.historico.map((h) => h.campos.rotina), [[null, true], [true, false]]);
  });
});

test("rotina em anotacao, item de lista ou passo de plano e recusada, como na ficha", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1");
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "A" }], criada: 1 } } });
  semear(sb, "anot", { lista: "referencia" });
  semear(sb, "itemF", { lista: "colecao", colecao: "f" });
  semear(sb, "pp", { lista: "passo", plano: "p1" });
  await comApp(sb, async (usar) => {
    for (const id of ["anot", "itemF", "pp"]) {
      assert.match(await usar("editar_tarefa", { id, rotina: true }), /^Não deu: .*não têm essa marca/, id);
      assert.equal(item(sb, id).rotina, undefined, id);
    }
  });
});

test("rotina em ocorrencia segue a regra dos campos do modelo: so esta muda", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    await usar("criar_tarefa", { titulo: "Regar", dia: "hoje", repetir: { tipo: "dia" } });
    const daSerie = () => [...sb.tabelas.itens.values()].map((l) => l.dados).filter((d) => d.serie).sort((a, b) => a.serie.data.localeCompare(b.serie.data));
    const [primeira, seguinte] = daSerie();
    assert.match(await usar("ver_tarefa", { id: primeira.id }), /^Tipo: rotina$/m, "a repeticao ja e rotina");
    const r = await usar("editar_tarefa", { id: primeira.id, rotina: false });
    assert.match(r, /só esta mudou/);
    assert.equal(item(sb, primeira.id).rotina, false);
    assert.equal(item(sb, seguinte.id).rotina, undefined);
    assert.equal(series(sb)[0].modelo.rotina, undefined);
    assert.match(await usar("ver_tarefa", { id: primeira.id }), /^Tipo: avulsa$/m);
  });
});

test("criar_tarefa com rotina: a marca entra no modelo da repeticao", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    await usar("criar_tarefa", { titulo: "Regar", dia: "hoje", rotina: false, repetir: { tipo: "dia" } });
    assert.equal(series(sb)[0].modelo.rotina, false);
  });
});
