process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirApp } from "../app-sem-tela.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-ao-vivo-")); temporarias.push(p); return p; };

// Os roteiros sao importados com a pasta da sessao numa pasta vazia: se a parte de rodar de verdade disparasse ao
// importar, ela pararia em "entrar de novo", sem chegar ao banco de verdade.
const SEM_SESSAO = pastaTemp();
process.env.PV_MCP_PASTA = SEM_SESSAO;
process.env.LOCALAPPDATA = SEM_SESSAO;
const { rodar } = await import("../teste-ao-vivo.mjs");
const { acharDeTeste, conferir, limpar, limparEConferir, semSegredos } = await import("../limpar-teste.mjs");

const PASSOS = ["limpar sobras", "1 criar_tarefa", "2 editar_tarefa", "3 concluir e reabrir", "4 adiar", "5 mandar_para_o_lixo e tirar_do_lixo",
  "6 criar_plano e concluir_escala", "7 o_que_a_ia_mudou", "8 listas", "limpar no fim", "conferir"];
const TABELAS = ["itens", "planos", "config", "respostas", "tipos_aviso", "processos"];

const semear = (sb, id, mais = {}) => {
  const dados = { id, titulo: "Ligar para Ana", nota: "", lista: "proximas", hoje: null, sapo: false, contexto: "", contextos: [], urgente: false, importante: false,
    minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [], criado: 1, mudado: 1, feitoEm: null, agenda: "", ...mais };
  sb.tabelas.itens.set(id, { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
};
const semearPlano = (sb, id, mais = {}) => {
  const dados = { id, destino: "Viagem", porque: "", data: null, rumo: "", rota: "pessoal", escalas: [{ id: "real-e1", nome: "Comprar passagem", feita: false }],
    chega: [], tempestades: [], diario: [], estado: "em_voo", final: true, criado: 1, mudado: 1, ...mais };
  sb.tabelas.planos.set(id, { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() });
};
// O que o dono ja tinha: uma aberta, uma concluida e uma no lixo (as duas no arquivo), um plano e a configuracao.
function semearDoDono(sb) {
  semear(sb, "real-1", { plano: "real-p1", escala: "real-e1" });
  semear(sb, "real-2", { titulo: "Pagar a conta", lista: "feito", feitoEm: Date.now() - 5 * 864e5 });
  semear(sb, "real-3", { titulo: "Caixa velha", lista: "lixo" });
  semearPlano(sb, "real-p1");
  sb.tabelas.config.set("u1", { dono: "u1", dados: { sequencia: { dias: 3, ultimo: "2026-12-20" }, tema: "noite" } });
}
const COLS = [{ id: "ideia", nome: "Ideia" }, { id: "andamento", nome: "Em andamento" }, { id: "feito", nome: "Feito" }];
const umaLista = (nome, mais = {}) => ({ nome, ordem: 1, ver: "tick", relembrar: false, colunas: COLS, criada: 1, ...mais });
// Poe chaves na configuracao do dono, sem tirar as que ja estao.
const semearCfg = (sb, chaves) => {
  const antes = sb.tabelas.config.get("u1");
  sb.tabelas.config.set("u1", { dono: "u1", dados: { ...(antes ? antes.dados : {}), ...chaves } });
};
// Uma lista apagada fica no banco como a chave com null (o banco junta a configuracao chave por chave): o retrato nao a
// conta, e cada teste diz quais chaves viraram null.
const semListasApagadas = (dados) => Object.fromEntries(Object.entries(dados).filter(([k, v]) => !(k.startsWith("lista.") && v === null)));
const cfgSemApagadas = (linha) => (linha ? { ...linha, dados: semListasApagadas(linha.dados) } : linha);
// Tudo menos o registro (historico), que nao se apaga.
const retrato = (sb) => JSON.stringify(Object.fromEntries(TABELAS.map((t) => [t, [...sb.tabelas[t].entries()].map(([k, v]) => [k, t === "config" ? cfgSemApagadas(v) : v])
  .sort(([a], [b]) => (a < b ? -1 : 1))])));
const cfgDe = (sb) => (sb.tabelas.config.get("u1") || {}).dados || {};
// O nome que a linha do registro guarda: o titulo da tarefa, o destino do plano ou o nome da lista (antes ou depois).
const nomeNoRegistro = (h) => (h.tabela !== "config" ? h.titulo : ((h.campos[h.alvo] || []).find((v) => v && typeof v === "object") || {}).nome);

async function comApp(sb, fn) {
  const pasta = pastaTemp();
  const app = await abrirApp({ pasta, criarCliente: () => sb });
  try { return await fn(app, pasta); } finally { app.fechar(); }
}
async function rodarNoFalso(sb) {
  return comApp(sb, async (app, pasta) => {
    const linhas = [];
    const ok = await rodar(app, { escrever: (l) => linhas.push(l) });
    return { ok, linhas, pasta, saida: linhas.join("\n") };
  });
}
const passoDe = (l) => /^(?:OK|FALHOU) ([^:]*)/.exec(l)[1];
const linhaDo = (linhas, passo) => linhas.find((l) => passoDe(l) === passo);
// Sem titulo, id, e-mail ou pasta do dono na saida.
function semNadaDoDono(saida, pasta) {
  for (const x of ["Ligar para Ana", "Pagar a conta", "Caixa velha", "Viagem", "Comprar passagem", "real-", "ana@exemplo.com", pasta, SEM_SESSAO])
    assert.ok(!saida.includes(x), `a saida mostra ${x}:\n${saida}`);
}

// Importar nao os rodou: se rodassem, o processo deste teste teria saido antes do primeiro teste.
test("os roteiros poem o fuso antes de tudo e nao usam nada dos testes", () => {
  for (const arq of ["teste-ao-vivo.mjs", "limpar-teste.mjs"]) {
    const fonte = readFileSync(new URL(`../${arq}`, import.meta.url), "utf8");
    assert.doesNotMatch(fonte, /testes\//, arq);
    assert.doesNotMatch(fonte, /process\.cwd|PV_MCP_FALSO/, arq);
    assert.match(fonte, /^(?:\/\/.*\r?\n)*process\.env\.TZ = "America\/Sao_Paulo";/, `${arq}: o fuso antes de tudo`);
  }
});

test("rodar passa no banco falso e limpa no fim", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb), configAntes = cfgDe(sb);
  // de uma rodada que parou no meio: uma tarefa no lixo, e a lista de teste com um item dentro (o nome dela se repete)
  semear(sb, "sobra-1", { titulo: "[teste MCP] tarefa", lista: "lixo" });
  semearCfg(sb, { "lista.sobra-l": umaLista("[teste MCP] lista") });
  semear(sb, "sobra-2", { titulo: "[teste MCP] item 1", lista: "colecao", colecao: "sobra-l" });
  const { ok, linhas, saida, pasta } = await rodarNoFalso(sb);

  assert.equal(ok, true, saida);
  assert.deepEqual(linhas.map(passoDe), PASSOS, saida);
  assert.ok(linhas.every((l) => l.startsWith("OK ")), saida);
  assert.match(linhaDo(linhas, "limpar sobras"), /apagou 2 tarefas, 0 planos e 1 lista de teste$/);
  assert.match(linhaDo(linhas, "limpar no fim"), /apagou 4 tarefas, 1 plano e 1 lista de teste$/, "as duas tarefas, os dois itens, o plano e a lista");
  assert.match(linhaDo(linhas, "conferir"), /: 0 linhas de teste e 0 listas de teste no banco$/);

  assert.equal(retrato(sb), antes, "o banco ficou como estava, fora o registro e as listas de teste apagadas");
  const cfg = cfgDe(sb), novas = Object.keys(cfg).filter((k) => !(k in configAntes));
  for (const [k, v] of Object.entries(configAntes)) assert.deepEqual(cfg[k], v, `a chave ${k} da configuracao nao mudou`);
  assert.equal(novas.length, 2, JSON.stringify(cfg));
  assert.ok(novas.every((k) => k.startsWith("lista.") && cfg[k] === null), "so as duas listas de teste, apagadas");
  const daConfig = sb.historico.filter((h) => h.tabela === "config");
  assert.deepEqual(daConfig.map((h) => h.acao), ["apagou", "criou", "apagou"], "apagou a sobra, criou a lista do passo 8 e a apagou");
  assert.ok(daConfig.every((h) => h.alvo.startsWith("lista.") && nomeNoRegistro(h) === "[teste MCP] lista"), JSON.stringify(daConfig));
  const lista = daConfig[1].campos[daConfig[1].alvo][1];
  assert.equal(lista.relembrar, false, "a lista de teste nasce com o relembrar desligado");
  const criadas = sb.historico.filter((h) => h.acao === "criou");
  assert.deepEqual(criadas.map((h) => h.tabela).sort(), ["config", "itens", "itens", "itens", "itens", "planos"], "criou a tarefa, a do plano, o plano, a lista e os dois itens");
  assert.ok(criadas.every((h) => nomeNoRegistro(h).startsWith("[teste MCP] ")), JSON.stringify(criadas.map(nomeNoRegistro)));
  const itensDaLista = criadas.filter((h) => h.tabela === "itens" && h.campos.lista[1] === "colecao");
  assert.deepEqual(itensDaLista.map((h) => [h.titulo, h.campos.colecao[1]]), [["[teste MCP] item 1", daConfig[1].alvo.slice(6)], ["[teste MCP] item 2", daConfig[1].alvo.slice(6)]]);
  assert.ok(sb.historico.every((h) => h.origem === "ia-mcp"), "tudo pelo Banco, com a origem do MCP");
  assert.ok(sb.historico.filter((h) => h.acao === "apagou").every((h) => nomeNoRegistro(h).startsWith("[teste MCP] ")));
  semNadaDoDono(saida, pasta);
});

test("limpar so apaga o que comeca com [teste MCP]", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  semear(sb, "q1", { titulo: "[teste MCP" });
  semear(sb, "q2", { titulo: "x [teste MCP] y" });
  semear(sb, "q3", { titulo: "[Teste MCP] tarefa" });
  semear(sb, "q4", { titulo: " [teste MCP] com espaço antes", lista: "lixo" });
  semearPlano(sb, "qp1", { destino: "[Teste MCP] plano" });
  semearPlano(sb, "qp2", { destino: "x [teste MCP]" });
  const antes = retrato(sb);
  semear(sb, "s1", { titulo: "[teste MCP] aberta" });
  semear(sb, "s2", { titulo: "[teste MCP] no lixo", lista: "lixo" });
  semear(sb, "s3", { titulo: "[teste MCP] concluída", lista: "feito", feitoEm: Date.now() - 864e5 });
  semear(sb, "s4", { titulo: "[teste MCP] passo do plano", lista: "passo", plano: "s-p1" });
  semearPlano(sb, "s-p1", { destino: "[teste MCP] plano" });

  await comApp(sb, async (app) => {
    // as respostas das exclusoes ficam presas: limpar so termina quando o banco confirma
    sb.estado.gravacoes.fechar();
    let acabou = false;
    const limpando = limpar(app).then((n) => { acabou = true; return n; });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(acabou, false, "limpar espera o banco confirmar");
    assert.ok(sb.estado.chamadas.some((c) => c[0] === "delete"), "as exclusoes ja foram pedidas");
    sb.estado.gravacoes.abrir();
    assert.deepEqual(await limpando, { tarefas: 4, planos: 1, listas: 0 });
    assert.deepEqual(await limpar(app), { tarefas: 0, planos: 0, listas: 0 }, "na segunda vez nao ha nada");
  });

  assert.equal(retrato(sb), antes, "so as de teste saíram");
  const apagadas = sb.historico.filter((h) => h.acao === "apagou");
  assert.deepEqual(apagadas.map((h) => h.alvo).sort(), ["s-p1", "s1", "s2", "s3", "s4"]);
  assert.ok(apagadas.every((h) => h.origem === "ia-mcp" && h.aparelho), "pelo Banco do app, que leva a origem e o aparelho");
});

// O banco le, mas as gravacoes nao voltam: as exclusoes ficam na fila. A fila posta por cima da leitura esconderia as
// linhas que ainda estao la; conferir espera a fila e, se ela nao esvaziar, falha.
test("conferir nao diz 0 linhas enquanto as exclusoes estao na fila", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  semear(sb, "s1", { titulo: "[teste MCP] aberta" });
  semear(sb, "s2", { titulo: "[teste MCP] no lixo", lista: "lixo" });
  semearPlano(sb, "s-p1", { destino: "[teste MCP] plano" });
  const deTeste = () => [...sb.tabelas.itens.keys(), ...sb.tabelas.planos.keys()].filter((id) => id.startsWith("s"));
  await comApp(sb, async (app) => {
    sb.estado.gravacoes.fechar();
    try {
      await assert.rejects(limpar(app, { espera: 200 }), /ainda não foi confirmada/);
      assert.ok(deTeste().length, "ainda ha linha de teste no banco");
      await assert.rejects(conferir(app, { espera: 200 }), /a fila do app ainda não subiu/);
    } finally { sb.estado.gravacoes.abrir(); }
    assert.equal(await conferir(app), "0 linhas de teste e 0 listas de teste no banco", "com a fila confirmada, confere");
  });
  assert.deepEqual(deTeste(), []);
});

// O que o limpar-teste.mjs roda: com as gravacoes presas, as duas linhas falham e a saida do processo nao e 0.
test("limpar-teste: gravacoes presas dao FALHOU conferir e saida diferente de 0", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  semear(sb, "s1", { titulo: "[teste MCP] aberta" });
  semear(sb, "s2", { titulo: "[teste MCP] concluída", lista: "feito", feitoEm: Date.now() - 864e5 });
  await comApp(sb, async (app, pasta) => {
    sb.estado.gravacoes.fechar();
    const linhas = [];
    let codigo;
    try { codigo = await limparEConferir(app, { escrever: (l) => linhas.push(l), espera: 200 }); } finally { sb.estado.gravacoes.abrir(); }
    assert.notEqual(codigo, 0);
    assert.deepEqual(linhas.map(passoDe), ["limpar", "conferir"], linhas.join("\n"));
    assert.match(linhas[0], /^FALHOU limpar: /);
    assert.match(linhas[1], /^FALHOU conferir: a fila do app ainda não subiu/);
    semNadaDoDono(linhas.join("\n"), pasta);
    await app.esperarFila(5000);
  });
});

// Uma linha desta rodada que a leitura do app nao alcanca (o arquivo so traz as 500 mais recentes) e procurada pelo id.
test("conferir procura pelo id as linhas desta rodada que a leitura do app nao alcanca", async () => {
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 500; k++) semear(sb, `velha-${k}`, { titulo: "Caixa velha", lista: "lixo" });
  semear(sb, "s9", { titulo: "[teste MCP] longe", lista: "lixo" });
  await comApp(sb, async (app) => {
    assert.equal(await conferir(app), "0 linhas de teste e 0 listas de teste no banco", "a leitura do app nao a ve");
    await assert.rejects(conferir(app, { ids: ["s9", "e-qualquer"] }), /sobrou 1 linha de teste no banco/);
    sb.tabelas.itens.delete("s9");
    assert.equal(await conferir(app, { ids: ["s9"] }), "0 linhas de teste e 0 listas de teste no banco");
  });
});

test("limpar avisa quando o banco recusa uma exclusao", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "s1", { titulo: "[teste MCP] presa" });
  sb.estado.recusar = (tabela, linha) => (tabela === "itens" && linha.id === "s1" ? { status: 400, message: "recusado pelo teste" } : null);
  await comApp(sb, async (app) => {
    await assert.rejects(limpar(app), /não foi salva: "\[teste MCP\] presa" \(recusado pelo teste\)/);
  });
  assert.ok(sb.tabelas.itens.has("s1"));
});

test("rodar limpa no fim mesmo quando um passo estoura", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb);
  const f = FERRAMENTAS.find((x) => x.nome === "criar_plano"), original = f.executar;
  f.executar = async () => { throw new Error('estourou com "Ligar para Ana" (id real-1) e ana@exemplo.com'); };
  let r;
  try { r = await rodarNoFalso(sb); } finally { f.executar = original; }
  const { ok, linhas, saida, pasta } = r;
  assert.equal(ok, false);
  assert.deepEqual(linhas.map(passoDe), PASSOS, saida);
  assert.equal(linhaDo(linhas, "6 criar_plano e concluir_escala"), 'FALHOU 6 criar_plano e concluir_escala: estourou com "…" (id …) e (e-mail)');
  assert.match(linhaDo(linhas, "7 o_que_a_ia_mudou"), /^FALHOU .*não rodou/);
  assert.match(linhaDo(linhas, "8 listas"), /^FALHOU .*não rodou/);
  assert.match(linhaDo(linhas, "limpar no fim"), /^OK .*1 tarefa, 0 planos e 0 listas de teste$/);
  assert.match(linhaDo(linhas, "conferir"), /^OK .*: 0 linhas de teste/);
  assert.equal(retrato(sb), antes);
  semNadaDoDono(saida, pasta);
});

test("rodar limpa no fim quando o banco recusa um passo, e o que sobrou dele sai junto", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb);
  sb.estado.recusar = (tabela, linha) => (tabela === "planos" && linha.dados ? { status: 400, message: "recusado pelo teste" } : null);
  const { ok, linhas, saida, pasta } = await rodarNoFalso(sb);
  assert.equal(ok, false);
  assert.match(linhaDo(linhas, "6 criar_plano e concluir_escala"), /^FALHOU .*Não deu: Uma mudança não foi salva: "\[teste MCP\] plano" \(recusado pelo teste\)/);
  assert.match(linhaDo(linhas, "limpar no fim"), /^OK .*2 tarefas, 0 planos e 0 listas de teste$/, "a tarefa do plano foi salva sem o plano");
  assert.match(linhaDo(linhas, "conferir"), /^OK .*: 0 linhas de teste/);
  assert.equal(retrato(sb), antes);
  semNadaDoDono(saida, pasta);
});

test("o passo 7 so vale com a origem ia-mcp: a arrumacao nao conta", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb);
  // quando o registro e lido para o passo 7, a linha do concluir passa a ser da arrumacao
  const de = sb.from;
  sb.from = (nome) => {
    const q = de.call(sb, nome);
    if (nome !== "historico") return q;
    const sel = q.select;
    q.select = (colunas) => {
      if (String(colunas).includes("acao")) {
        for (const h of sb.tabelas.historico.values()) {
          const f = h.campos && h.campos.feitoEm;
          if (h.acao === "mudou" && f && f[0] == null && f[1] != null) h.origem = "ia-mcp-arrumacao";
        }
      }
      return sel.call(q, colunas);
    };
    return q;
  };
  const { ok, linhas, saida } = await rodarNoFalso(sb);
  assert.equal(ok, false);
  assert.match(linhaDo(linhas, "7 o_que_a_ia_mudou"), /^FALHOU 7 o_que_a_ia_mudou: .*não mostra: concluir$/, saida);
  assert.deepEqual(linhas.filter((l) => l.startsWith("FALHOU")).map(passoDe), ["7 o_que_a_ia_mudou", "8 listas"], saida);
  assert.match(linhaDo(linhas, "8 listas"), /^FALHOU .*não rodou/);
  assert.match(linhaDo(linhas, "conferir"), /^OK .*: 0 linhas de teste/);
  assert.equal(retrato(sb), antes);
});

/* ---------- as listas de teste (passo 8) ---------- */
test("rodar limpa a lista do passo 8 quando ele para no meio", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb);
  const f = FERRAMENTAS.find((x) => x.nome === "item_vira_tarefa"), original = f.executar;
  f.executar = async () => { throw new Error("estourou no item_vira_tarefa"); };
  let r;
  try { r = await rodarNoFalso(sb); } finally { f.executar = original; }
  const { ok, linhas, saida, pasta } = r;
  assert.equal(ok, false);
  assert.deepEqual(linhas.map(passoDe), PASSOS, saida);
  assert.deepEqual(linhas.filter((l) => l.startsWith("FALHOU")).map(passoDe), ["8 listas"], saida);
  assert.equal(linhaDo(linhas, "8 listas"), "FALHOU 8 listas: estourou no item_vira_tarefa");
  assert.match(linhaDo(linhas, "limpar no fim"), /^OK .*4 tarefas, 1 plano e 1 lista de teste$/, "a lista e os dois itens saem com o resto");
  assert.match(linhaDo(linhas, "conferir"), /^OK .*: 0 linhas de teste e 0 listas de teste/);
  assert.equal(retrato(sb), antes);
  assert.deepEqual(Object.entries(cfgDe(sb)).filter(([k]) => k.startsWith("lista.")).map(([, v]) => v), [null]);
  semNadaDoDono(saida, pasta);
});

test("limpar acha os itens da lista de teste (os da lista, o ticado e o que virou tarefa) e apaga a lista pela chave", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  const antes = retrato(sb);
  semearCfg(sb, { "lista.t1": umaLista("[teste MCP] lista") });
  semear(sb, "i1", { titulo: "[teste MCP] item 1", lista: "proximas", colecao: "t1", hoje: "2026-12-22" });  // virou tarefa, para hoje
  semear(sb, "i2", { titulo: "[teste MCP] item 2", lista: "colecao", colecao: "t1", dentroDe: "i1", feitoEm: Date.now() });  // ticado
  semear(sb, "i3", { titulo: "[teste MCP] item 3", lista: "colecao", colecao: "t1" });
  semear(sb, "i4", { titulo: "[teste MCP] item 4", lista: "feito", colecao: "t1", feitoEm: Date.now() - 864e5 });  // tarefa da lista, concluida
  await comApp(sb, async (app) => {
    const achou = await acharDeTeste(app);
    assert.deepEqual([...achou.itens].sort(), ["i1", "i2", "i3", "i4"], "a busca acha as linhas da lista e a tarefa que o item virou");
    assert.deepEqual(achou.listas, ["lista.t1"]);
    assert.deepEqual(await limpar(app), { tarefas: 4, planos: 0, listas: 1 });
    assert.equal(await conferir(app), "0 linhas de teste e 0 listas de teste no banco");
  });
  assert.equal(retrato(sb), antes, "so a lista de teste e os itens dela saíram");
  assert.equal(cfgDe(sb)["lista.t1"], null, "a chave da lista virou null, como o app apaga uma lista");
  const apagadas = sb.historico.filter((h) => h.acao === "apagou");
  assert.deepEqual(apagadas.map((h) => h.alvo).sort(), ["i1", "i2", "i3", "i4", "lista.t1"]);
  assert.ok(apagadas.every((h) => h.origem === "ia-mcp" && h.aparelho), "pelo Banco do app, que leva a origem e o aparelho");
  assert.equal(sb.historico.length, apagadas.length, "nada alem das exclusoes");
});

test("limpar so apaga a lista cujo nome comeca com [teste MCP]: Um dia, Filmes [teste MCP] e as outras ficam", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  semearCfg(sb, {
    "lista.umdia": { ordem: 0, ver: "tick", relembrar: true, colunas: COLS },
    "lista.f": umaLista("Filmes [teste MCP]"),
    "lista.g": umaLista("Filmes"),
    "lista.q1": umaLista("[Teste MCP] lista"),
    "lista.q2": umaLista(" [teste MCP] com espaço antes"),
    "lista.q3": umaLista("[teste MCP"),
    "lista.q4": { nome: ["[teste MCP] lista"], ordem: 5 },
    "lista.q5": "[teste MCP] lista",
    "lista.q6": null,
    "rota.r1": { nome: "[teste MCP] rota" },
    "[teste MCP] solta": { nome: "[teste MCP] solta" },
  });
  semear(sb, "f1", { titulo: "Interestelar", lista: "colecao", colecao: "f" });
  semear(sb, "f2", { titulo: "Duna", lista: "colecao", colecao: "f", dentroDe: "f1", feitoEm: Date.now() });
  semear(sb, "u1-a", { titulo: "Aprender a velejar", lista: "umdia" });
  semear(sb, "g1", { titulo: "Alien", lista: "proximas", colecao: "g" });
  const antes = retrato(sb), cfgAntes = JSON.stringify(cfgDe(sb));
  semearCfg(sb, { "lista.t1": umaLista("[teste MCP] lista") });
  semear(sb, "s1", { titulo: "[teste MCP] item 1", lista: "colecao", colecao: "t1" });
  await comApp(sb, async (app) => {
    assert.deepEqual((await acharDeTeste(app)).listas, ["lista.t1"]);
    assert.deepEqual(await limpar(app), { tarefas: 1, planos: 0, listas: 1 });
    assert.deepEqual(await limpar(app), { tarefas: 0, planos: 0, listas: 0 }, "na segunda vez nao ha nada");
  });
  assert.equal(retrato(sb), antes, "so a lista de teste e o item dela saíram");
  const { "lista.t1": apagada, ...resto } = cfgDe(sb);
  assert.equal(apagada, null);
  assert.equal(JSON.stringify(resto), cfgAntes, "nenhuma outra chave da configuracao mudou");
  assert.deepEqual(sb.historico.filter((h) => h.tabela === "config").map((h) => [h.alvo, h.acao]), [["lista.t1", "apagou"]]);

  // "Um dia" nunca se apaga, nem com a marca no nome guardado
  const sb2 = bancoFalsoDoMcp();
  semearCfg(sb2, { "lista.umdia": { nome: "[teste MCP] Um dia", ordem: 0, ver: "tick", relembrar: true, colunas: COLS } });
  const antes2 = retrato(sb2);
  await comApp(sb2, async (app) => { assert.deepEqual(await limpar(app), { tarefas: 0, planos: 0, listas: 0 }); });
  assert.equal(retrato(sb2), antes2);
});

test("conferir acusa a lista de teste ou o item dela que sobrou no banco", async () => {
  const sb = bancoFalsoDoMcp();
  semearDoDono(sb);
  semearCfg(sb, { "lista.f": umaLista("Filmes [teste MCP]"), "lista.t1": umaLista("[teste MCP] lista") });
  await comApp(sb, async (app) => {
    await assert.rejects(conferir(app), /^Error: sobrou 1 lista de teste no banco$/);
    semear(sb, "s1", { titulo: "[teste MCP] item 1", lista: "colecao", colecao: "t1" });
    semearCfg(sb, { "lista.t2": umaLista("[teste MCP] outra") });
    await assert.rejects(conferir(app), /^Error: sobraram 1 linha de teste e 2 listas de teste no banco$/);
    semearCfg(sb, { "lista.t1": null, "lista.t2": null });
    await assert.rejects(conferir(app), /^Error: sobrou 1 linha de teste no banco$/, "o item da lista apagada ainda esta la");
    sb.tabelas.itens.delete("s1");
    assert.equal(await conferir(app), "0 linhas de teste e 0 listas de teste no banco");
  });
});

test("semSegredos so deixa o que e de teste", () => {
  const meus = new Set(["abc12"]);
  const t = semSegredos('Não deu: falta: "Pagar" (id t1), "[teste MCP] tarefa" (id abc12), “Viagem” e “[teste MCP] plano”; ids: t1, abc12. ' +
    "ana@exemplo.com eyJhbGciOi.eyJzdWIi.assinatura https://abcdefghijklmnopqrst.supabase.co/rest C:\\Users\\Ana\\AppData\\Local\\plano-de-voo-mcp", meus);
  assert.equal(t, 'Não deu: falta: "…" (id …), "[teste MCP] tarefa" (id abc12), “…” e “[teste MCP] plano”; ids: …, abc12. (e-mail) (código) (endereço) (arquivo)');
});
