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
const { conferir, limpar, limparEConferir, semSegredos } = await import("../limpar-teste.mjs");

const PASSOS = ["limpar sobras", "1 criar_tarefa", "2 editar_tarefa", "3 concluir e reabrir", "4 adiar", "5 mandar_para_o_lixo e tirar_do_lixo",
  "6 criar_plano e concluir_escala", "7 o_que_a_ia_mudou", "limpar no fim", "conferir"];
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
// Tudo menos o registro (historico), que nao se apaga.
const retrato = (sb) => JSON.stringify(Object.fromEntries(TABELAS.map((t) => [t, [...sb.tabelas[t].entries()].sort(([a], [b]) => (a < b ? -1 : 1))])));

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
  const antes = retrato(sb), configAntes = JSON.stringify(sb.tabelas.config.get("u1"));
  semear(sb, "sobra-1", { titulo: "[teste MCP] tarefa", lista: "lixo" });  // de uma rodada que parou no meio
  const { ok, linhas, saida, pasta } = await rodarNoFalso(sb);

  assert.equal(ok, true, saida);
  assert.deepEqual(linhas.map(passoDe), PASSOS, saida);
  assert.ok(linhas.every((l) => l.startsWith("OK ")), saida);
  assert.match(linhaDo(linhas, "limpar sobras"), /1 tarefa e 0 planos/);
  assert.match(linhaDo(linhas, "limpar no fim"), /2 tarefas e 1 plano\b/);
  assert.match(linhaDo(linhas, "conferir"), /: 0 linhas de teste/);

  assert.equal(retrato(sb), antes, "o banco ficou como estava, fora o registro");
  assert.equal(JSON.stringify(sb.tabelas.config.get("u1")), configAntes, "nenhuma chave da configuracao mudou");
  assert.equal(sb.historico.filter((h) => h.tabela === "config").length, 0);
  const criadas = sb.historico.filter((h) => h.acao === "criou");
  assert.deepEqual(criadas.map((h) => h.tabela).sort(), ["itens", "itens", "planos"], "criou a tarefa, a do plano e o plano");
  assert.ok(criadas.every((h) => h.titulo.startsWith("[teste MCP] ")), JSON.stringify(criadas.map((h) => h.titulo)));
  assert.ok(sb.historico.every((h) => h.origem === "ia-mcp"), "tudo pelo Banco, com a origem do MCP");
  assert.ok(sb.historico.filter((h) => h.acao === "apagou").every((h) => h.titulo.startsWith("[teste MCP] ")));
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
    assert.deepEqual(await limpando, { tarefas: 4, planos: 1 });
    assert.deepEqual(await limpar(app), { tarefas: 0, planos: 0 }, "na segunda vez nao ha nada");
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
    assert.equal(await conferir(app), "0 linhas de teste no banco", "com a fila confirmada, confere");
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
    assert.equal(await conferir(app), "0 linhas de teste no banco", "a leitura do app nao a ve");
    await assert.rejects(conferir(app, { ids: ["s9", "e-qualquer"] }), /sobrou 1 linha de teste no banco/);
    sb.tabelas.itens.delete("s9");
    assert.equal(await conferir(app, { ids: ["s9"] }), "0 linhas de teste no banco");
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
  assert.match(linhaDo(linhas, "limpar no fim"), /^OK .*1 tarefa e 0 planos/);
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
  assert.match(linhaDo(linhas, "limpar no fim"), /^OK .*2 tarefas e 0 planos/, "a tarefa do plano foi salva sem o plano");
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
  assert.ok(linhas.filter((l) => l.startsWith("FALHOU")).length === 1, saida);
  assert.match(linhaDo(linhas, "conferir"), /^OK .*: 0 linhas de teste/);
  assert.equal(retrato(sb), antes);
});

test("semSegredos so deixa o que e de teste", () => {
  const meus = new Set(["abc12"]);
  const t = semSegredos('Não deu: falta: "Pagar" (id t1), "[teste MCP] tarefa" (id abc12), “Viagem” e “[teste MCP] plano”; ids: t1, abc12. ' +
    "ana@exemplo.com eyJhbGciOi.eyJzdWIi.assinatura https://abcdefghijklmnopqrst.supabase.co/rest C:\\Users\\Ana\\AppData\\Local\\plano-de-voo-mcp", meus);
  assert.equal(t, 'Não deu: falta: "…" (id …), "[teste MCP] tarefa" (id abc12), “…” e “[teste MCP] plano”; ids: …, abc12. (e-mail) (código) (endereço) (arquivo)');
});
