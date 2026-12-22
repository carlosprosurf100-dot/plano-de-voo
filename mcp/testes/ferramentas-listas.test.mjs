// As listas pelo MCP (ferramentas-listas.mjs, e o que as ferramentas da etapa 1 ganharam): ler, guardar, mudar, virar
// tarefa ou plano, lixo e os limites. Tudo no banco de mentira (apoio-mcp.mjs), com o app inteiro sem tela.
process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirApp } from "../app-sem-tela.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { DE_MEXER } from "../ferramentas-mexer.mjs";
import { MEXER_LISTAS } from "../ferramentas-listas.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-listas-")); temporarias.push(p); return p; };

const p2 = (n) => String(n).padStart(2, "0");
const daqui = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };

const COLS = [{ id: "a", nome: "Ideia" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Visto" }];
const LISTAS = {
  "lista.f": { nome: "Filmes", ordem: 1, ver: "quadro", relembrar: false, colunas: COLS, criada: 1 },
  "lista.g": { nome: "Ideias", ordem: 2, ver: "lista", relembrar: true, colunas: COLS, criada: 1 },
  "lista.s": { nome: "Séries", ordem: 3, ver: "tick", relembrar: false, colunas: COLS, criada: 1 },
};
const semearListas = (sb, mais = {}) => sb.tabelas.config.set("u1", { dono: "u1", dados: { ...LISTAS, ...mais } });
const semear = (sb, id, mais = {}) => {
  const dados = { id, titulo: id, nota: "", lista: "proximas", hoje: null, sapo: false, contexto: "", contextos: [], urgente: false, importante: false,
    minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [], criado: 1, mudado: 1, feitoEm: null, agenda: "", ...mais };
  sb.tabelas.itens.set(id, { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
};
// so item de Filmes; a tarefa que veio de Filmes
const doFilmes = (sb, id, mais = {}) => semear(sb, id, { lista: "colecao", colecao: "f", ...mais });
const tarefaDoFilmes = (sb, id, mais = {}) => semear(sb, id, { lista: "proximas", colecao: "f", ...mais });
const semearPlano = (sb, id, mais = {}) => {
  const dados = { id, destino: "Viagem", porque: "", data: null, rumo: "", rota: "pessoal", escalas: [], chega: [], tempestades: [], diario: [], estado: "em_voo", final: true, criado: 1, mudado: 1, ...mais };
  sb.tabelas.planos.set(id, { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() });
};
const semearHistorico = (sb, id, mais = {}) => sb.tabelas.historico.set(id, { id, dono: "u1", tabela: "itens", alvo: "t1", titulo: "Ligar para Ana", acao: "mudou",
  campos: { nota: ["antes", "depois"] }, origem: "ia-mcp", agente: null, aparelho: "mcp", lugar: null, via: null, em: new Date().toISOString(), ...mais });

async function comApp(sb, fn) {
  const app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb });
  const usar = (nome, args = {}) => FERRAMENTAS.find((f) => f.nome === nome).executar(app, args);
  try { return await fn(usar, app); } finally { app.fechar(); }
}
const item = (sb, id) => sb.tabelas.itens.get(id)?.dados;
const porTitulo = (sb, t) => [...sb.tabelas.itens.values()].map((l) => l.dados).filter((d) => d.titulo === t);
const cfg = (sb) => sb.tabelas.config.get("u1")?.dados || {};
const gravacoes = (sb) => sb.estado.chamadas.filter((c) => c[0] === "upsert" || c[0] === "delete").length;
async function semGravar(sb, fn) { const antes = gravacoes(sb), r = await fn(); assert.equal(gravacoes(sb), antes, "nada foi gravado"); return r; }
// cada linha do registro que este pedido deixou e da IA
async function soDaIa(sb, fn) {
  const antes = sb.historico.length, r = await fn(), novas = sb.historico.slice(antes);
  assert.ok(novas.length > 0, `o pedido gravou: ${r}`);
  assert.deepEqual([...new Set(novas.map((h) => h.origem))], ["ia-mcp"], r);
  return r;
}

/* ---------- ler ---------- */
test("ver_listas mostra cada lista com o id, o formato, o relembrar e quantos itens", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x");
  doFilmes(sb, "y", { feitoEm: Date.now() });
  semear(sb, "u", { lista: "umdia" });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_listas");
    assert.match(r, /^4 listas\./);
    assert.match(r, /- "Um dia" · id umdia · formato tick · relembrar ligado · 1 item/);
    assert.match(r, /- "Filmes" · id f · formato quadro · relembrar desligado · 2 itens, 1 ticado/);
    assert.match(r, /- "Ideias" · id g · formato lista · relembrar ligado · vazia/);
    assert.ok(r.indexOf('"Um dia"') < r.indexOf('"Filmes"') && r.indexOf('"Filmes"') < r.indexOf('"Ideias"'), "na ordem da fileira");
  });
});

test("ver_lista mostra a coluna, quem esta dentro de quem, o ticado e a marca, com cada id", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar", coluna: "b", ordemLista: 1 });
  doFilmes(sb, "y", { titulo: "Rever o final", dentroDe: "x", ordemLista: 1 });
  doFilmes(sb, "z", { titulo: "Duna", feitoEm: Date.now(), ordemLista: 2 });
  tarefaDoFilmes(sb, "t", { titulo: "Comprar ingresso", dia: daqui(1), ordemLista: 3 });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_lista", { lista: "filmes" });
    assert.match(r, /^Lista "Filmes" · id f · formato quadro · relembrar desligado · 4 itens, 1 ticado/);
    assert.match(r, /Colunas: "Ideia" \(id a\), "Vendo" \(id b\), "Visto" \(id c, a dos feitos\)/);
    assert.match(r, /\n- "Interestelar" · id x · coluna "Vendo"\n {2}- "Rever o final" · id y · coluna "Ideia"\n/);
    assert.match(r, /- "Comprar ingresso" · id t · coluna "Ideia" · tarefa · amanhã/);
    assert.ok(!r.includes('"Duna"'), "o ticado fica escondido sem ticados: true");
    assert.match(r, /1 ticado escondido; para ver, ticados: true/);
    const todos = await usar("ver_lista", { lista: "f", ticados: true });
    assert.match(todos, /- "Duna" · id z · coluna "Visto" · ticado/);
    assert.ok(!todos.includes("escondido"), todos);
  });
});

test("ver_lista aceita o nome sem acento nem maiuscula, e o nome desconhecido diz os que existem", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  await comApp(sb, async (usar) => {
    for (const nome of ["séries", "SERIES", " Series ", "s"]) assert.match(await usar("ver_lista", { lista: nome }), /^Lista "Séries" · id s/, nome);
    assert.match(await usar("ver_lista", { lista: "um dia" }), /^Lista "Um dia" · id umdia[\s\S]*nada guardado ainda/);
    assert.match(await usar("ver_lista", { lista: "Livros" }), /^Não deu: não achei a lista "Livros"; as que existem: "Um dia", "Filmes", "Ideias", "Séries"/);
  });
});

/* ---------- guardar ---------- */
test("guardar_na_lista grava cada item no fim, com dentro de, a linha do registro e da IA e a resposta diz a lista e o item", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar", ordemLista: 5 });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("guardar_na_lista", { lista: "Filmes", itens: [{ titulo: "Duna", nota: "no cinema" }, { titulo: "Rever o final", dentro_de: "x" }] }));
    const [duna] = porTitulo(sb, "Duna"), [rever] = porTitulo(sb, "Rever o final");
    assert.deepEqual([duna.lista, duna.colecao, duna.nota, duna.ordemLista, duna.dentroDe], ["colecao", "f", "no cinema", 6, undefined]);
    assert.deepEqual([rever.lista, rever.colecao, rever.dentroDe, rever.ordemLista], ["colecao", "f", "x", 1]);
    for (const k of ["hoje", "dia", "quando", "prazo", "plano", "serie"]) assert.ok(!duna[k], `um so item nao tem ${k}`);
    assert.match(r, /^Guardei 2 itens em "Filmes"\./);
    assert.ok(r.includes(`- "Duna" · id ${duna.id} · item da lista "Filmes"`), r);
    assert.ok(r.includes(`- "Rever o final" · id ${rever.id} · item da lista "Filmes" · dentro de "Interestelar" (id x)`), r);
    const registro = await usar("o_que_a_ia_mudou");
    assert.match(registro, /"Duna".*Guardou em Filmes/);
  });
});

test("guardar_na_lista recusa sem gravar: 21 itens, campo de fora (fotos), dentro de outra lista e sem titulo", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  semear(sb, "i1", { lista: "colecao", colecao: "g" });
  await comApp(sb, (usar) => semGravar(sb, async () => {
    const itens = Array.from({ length: 21 }, (_, k) => ({ titulo: `Filme ${k}` }));
    assert.match(await usar("guardar_na_lista", { lista: "Filmes", itens }), /^Não deu: no campo "itens": no máximo 20 itens por pedido/);
    assert.match(await usar("guardar_na_lista", { lista: "Filmes", itens: [{ titulo: "Duna", fotos: ["https://exemplo.com/a.jpg"] }] }), /^Não deu: não conheço o campo "fotos"/);
    assert.match(await usar("guardar_na_lista", { lista: "Filmes", itens: [{ titulo: "Duna", dentro_de: "i1" }] }), /^Não deu: "i1" não é um item da lista "Filmes"/);
    assert.match(await usar("guardar_na_lista", { lista: "Filmes", itens: [{ titulo: "Duna" }, { titulo: "  " }] }), /^Não deu: o item 2 está sem título/);
    assert.match(await usar("guardar_na_lista", { lista: "Livros", itens: [{ titulo: "Duna" }] }), /^Não deu: não achei a lista "Livros"/);
    assert.equal(sb.tabelas.itens.size, 1);
  }));
});

test("o limite por hora conta cada item guardado", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  for (let k = 0; k < 95; k++) semearHistorico(sb, 1000 + k);
  await comApp(sb, async (usar) => {
    const itens = (n) => Array.from({ length: n }, (_, k) => ({ titulo: `Filme ${k}` }));
    await semGravar(sb, async () => assert.match(await usar("guardar_na_lista", { lista: "f", itens: itens(6) }), /^Não deu: acima do limite por hora/));
    assert.match(await usar("guardar_na_lista", { lista: "f", itens: itens(5) }), /^Guardei 5 itens/);
    assert.equal(sb.tabelas.itens.size, 5);
  });
});

/* ---------- mudar ---------- */
test("mudar_item_da_lista muda o texto, a coluna, o tique, quem contem e a ordem", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar", nota: "velha", ordemLista: 1 });
  doFilmes(sb, "y", { titulo: "Duna", ordemLista: 2 });
  doFilmes(sb, "w", { titulo: "Alien", ordemLista: 3 });
  await comApp(sb, async (usar) => {
    let r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "x", titulo: "Interestelar (2014)", nota: "nova" }));
    assert.deepEqual([item(sb, "x").titulo, item(sb, "x").nota], ["Interestelar (2014)", "nova"]);
    assert.match(r, /^Item mudado na lista "Filmes"\.[\s\S]*- "Interestelar \(2014\)" · id x · item da lista "Filmes"/);
    assert.match(r, /O texto que estava nos detalhes:\nvelha/);
    r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "x", coluna: "vendo" }));
    assert.equal(item(sb, "x").coluna, "b");
    await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "x", coluna: "Visto" }));
    assert.ok(item(sb, "x").feitoEm, "a ultima coluna tica");
    r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "x", ticado: false }));
    assert.equal(item(sb, "x").feitoEm, null);
    assert.equal(item(sb, "x").coluna, "b", "volta para a coluna de antes");
    r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "y", ticado: true }));
    assert.ok(item(sb, "y").feitoEm);
    assert.match(r, /- "Duna" · id y · item da lista "Filmes" · ticado/);
    await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "w", dentro_de: "x" }));
    assert.equal(item(sb, "w").dentroDe, "x");
    await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "w", dentro_de: null, antes_de: "x" }));
    assert.equal(item(sb, "w").dentroDe, undefined);
    assert.ok(item(sb, "w").ordemLista < item(sb, "x").ordemLista, "antes de Interestelar");
    assert.match(await usar("mudar_item_da_lista", { id: "y", ticado: true }), /^Nada mudou: "Duna" já estava assim\./);
  });
});

test("mudar_item_da_lista leva para outra lista com os de dentro, e explica o que nao da", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar" });
  doFilmes(sb, "y", { titulo: "Rever o final", dentroDe: "x" });
  semear(sb, "t9", { titulo: "Solta" });
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => {
      assert.match(await usar("mudar_item_da_lista", { id: "x" }), /^Não deu: diga pelo menos um campo para mudar/);
      assert.match(await usar("mudar_item_da_lista", { id: "x", coluna: "Lendo" }), /^Não deu: não achei a coluna "Lendo" em "Filmes"; as que existem: "Ideia" \(id a\)/);
      assert.match(await usar("mudar_item_da_lista", { id: "x", coluna: "a", ticado: true }), /^Não deu: use coluna ou ticado/);
      assert.match(await usar("mudar_item_da_lista", { id: "x", lista: "Ideias", coluna: "a" }), /^Não deu: mudar de lista/);
      assert.match(await usar("mudar_item_da_lista", { id: "x", dentro_de: "y" }), /^Não deu: Esse item está dentro dele: não dá para inverter\./);
      assert.match(await usar("mudar_item_da_lista", { id: "t9", titulo: "X" }), /^Não deu: "Solta" não está em nenhuma lista; use editar_tarefa/);
    });
    const r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "x", lista: "ideias" }));
    assert.deepEqual([item(sb, "x").colecao, item(sb, "y").colecao, item(sb, "y").dentroDe], ["g", "g", "x"]);
    assert.match(r, /^"Interestelar" foi de "Filmes" para "Ideias", com 1 item de dentro\./);
  });
});

test("ticar um item que virou plano recusa com a mensagem do app", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  semearPlano(sb, "p1", { destino: "Maratona", origem: "x" });
  semear(sb, "x", { titulo: "Maratona", lista: "origem", colecao: "f", plano: "p1", antes: { lista: "colecao", plano: null, escala: null } });
  semear(sb, "d1", { titulo: "Anotado", lista: "referencia", colecao: "f" });
  await comApp(sb, (usar) => semGravar(sb, async () => {
    assert.match(await usar("mudar_item_da_lista", { id: "x", ticado: true }), /^Não deu: "Maratona" virou plano de voo\. Ele fica ticado quando o plano pousar\./);
    assert.match(await usar("mudar_item_da_lista", { id: "x", coluna: "Visto" }), /Ele fica ticado quando o plano pousar/);
    assert.match(await usar("mudar_item_da_lista", { id: "d1", ticado: true }), /Uma anotação não se tica/);
    assert.match(await usar("ver_lista", { lista: "f" }), /- "Maratona" · id x · coluna "Ideia" · plano de voo · 0%/);
  }));
});

test("ticar uma tarefa de lista conclui pela funcao do app, com os passos", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  tarefaDoFilmes(sb, "t", { titulo: "Comprar ingresso" });
  semear(sb, "t1", { titulo: "Ver horários", pai: "t", ordem: 0 });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("mudar_item_da_lista", { id: "t", ticado: true }));
    assert.ok(item(sb, "t").feitoEm && item(sb, "t1").feitoEm, "o passo aberto fecha junto");
    assert.match(r, /- "Comprar ingresso" · id t · Próximas ações · da lista "Filmes" · concluída/);
  });
});

/* ---------- virar tarefa e voltar ---------- */
test("item_vira_tarefa: sem data, hoje, dia ou quando, com prazo; continua na lista", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  for (const id of ["a1", "a2", "a3", "a4"]) doFilmes(sb, id, { titulo: `Filme ${id}` });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("item_vira_tarefa", { id: "a1" }));
    assert.deepEqual([item(sb, "a1").lista, item(sb, "a1").colecao], ["proximas", "f"]);
    assert.match(r, /^"Filme a1" virou tarefa em Próximas ações e continua na lista "Filmes", com a marca\.[\s\S]*- "Filme a1" · id a1 · Próximas ações · da lista "Filmes"/);
    await usar("item_vira_tarefa", { id: "a2", hoje: true, prazo: "31/12/2030" });
    assert.deepEqual([item(sb, "a2").hoje, item(sb, "a2").prazo], [daqui(0), "2030-12-31"]);
    await usar("item_vira_tarefa", { id: "a3", dia: "amanhã" });
    assert.equal(item(sb, "a3").dia, daqui(1));
    await usar("item_vira_tarefa", { id: "a4", quando: "amanhã 15h" });
    assert.deepEqual([item(sb, "a4").quando, item(sb, "a4").alarme], [`${daqui(1)}T15:00`, "lembrete"]);
    await semGravar(sb, async () => {
      assert.match(await usar("item_vira_tarefa", { id: "a1" }), /^Não deu: "Filme a1" já virou tarefa/);
      assert.match(await usar("item_vira_tarefa", { id: "a1", hoje: true, dia: "amanhã" }), /^Não deu: escolha um só/);
      assert.match(await usar("item_vira_tarefa", { id: "a1", dia: "amanhã 15h" }), /^Não deu: /);
    });
    assert.match(await usar("ver_lista", { lista: "Filmes" }), /- "Filme a3" · id a3 · coluna "Ideia" · tarefa · amanhã/);
  });
});

test("editar_tarefa com lista umdia numa tarefa de Filmes: Voltou para Filmes", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  tarefaDoFilmes(sb, "t", { titulo: "Comprar ingresso", dia: daqui(1), prazo: daqui(3) });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("editar_tarefa", { id: "t", lista: "umdia" }));
    assert.deepEqual([item(sb, "t").lista, item(sb, "t").colecao, item(sb, "t").dia, item(sb, "t").prazo], ["colecao", "f", null, null]);
    assert.match(r, /^Voltou para Filmes\./);
    assert.match(r, /- "Comprar ingresso" · id t · item da lista "Filmes"/);
  });
});

test("um so item de lista nao recebe data nem plano: editar_tarefa, adiar e por_tarefa_no_plano recusam antes de gravar", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar" });
  semearPlano(sb, "p1");
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => {
      for (const args of [{ dia: "amanhã" }, { hoje: true }, { prazo: "31/12/2030" }, { lembrete: "amanhã 15h" }, { sapo: true }, { plano: "p1" }, { lista: "umdia", dia: "amanhã" }])
        assert.match(await usar("editar_tarefa", { id: "x", ...args }), /^Não deu: Isso é um item da lista Filmes\. Vire tarefa antes de (pôr data|levar para um plano)\./, JSON.stringify(args));
      assert.match(await usar("editar_tarefa", { id: "x", repetir: { tipo: "dia" } }), /^Não deu: Isso é um item da lista Filmes\. Vire tarefa antes/);
      assert.match(await usar("adiar", { id: "x", para: "amanha" }), /^Não deu: Isso é um item da lista Filmes\. Vire tarefa antes de pôr data\./);
      assert.match(await usar("por_tarefa_no_plano", { id: "x", plano: "p1" }), /^Não deu: Isso é um item da lista Filmes\. Vire tarefa antes de levar para um plano\./);
      assert.match(await usar("concluir", { id: "x" }), /^Não deu: "Interestelar" é um item da lista Filmes: para ticar, use mudar_item_da_lista/);
    });
    // sair da lista "colecao" no mesmo pedido pode
    await usar("editar_tarefa", { id: "x", lista: "proximas", dia: "amanhã" });
    assert.deepEqual([item(sb, "x").lista, item(sb, "x").dia, item(sb, "x").colecao], ["proximas", daqui(1), "f"]);
  });
});

/* ---------- criar e editar lista ---------- */
test("criar_lista grava a lista com o formato, as colunas e o relembrar; o nome nao repete", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("criar_lista", { nome: "Livros", formato: "quadro", relembrar: true, colunas: [{ nome: "Quero ler" }, { nome: "Lendo" }, { nome: "Lido" }] }));
    const [chave, l] = Object.entries(cfg(sb)).find(([, v]) => v && v.nome === "Livros");
    assert.deepEqual([l.ver, l.relembrar, l.colunas.map((c) => c.nome)], ["quadro", true, ["Quero ler", "Lendo", "Lido"]]);
    const id = chave.slice(6);
    assert.match(r, new RegExp(`^Lista criada\\.\\n- "Livros" · id ${id} · formato quadro · relembrar ligado · colunas: "Quero ler" \\(id [\\w-]+\\), "Lendo" \\(id [\\w-]+\\), "Lido" \\(id [\\w-]+, a dos feitos\\)`));
    const padrao = await usar("criar_lista", { nome: "Links" });
    assert.match(padrao, /formato tick · relembrar desligado · colunas: "Ideia" \(id ideia\), "Em andamento" \(id andamento\), "Feito" \(id feito, a dos feitos\)/);
    await semGravar(sb, async () => {
      assert.match(await usar("criar_lista", { nome: "filmés" }), /^Não deu: Já existe a lista “Filmes”\./);
      assert.match(await usar("criar_lista", { nome: "X".repeat(61) }), /^Não deu: O nome da lista cabe em até 60 letras\./);
      assert.match(await usar("criar_lista", { nome: "Y", colunas: [{ nome: "Só uma" }] }), /^Não deu: Uma lista tem de 2 a 6 colunas/);
      assert.match(await usar("criar_lista", { nome: "Y", formato: "grade" }), /^Não deu: o campo "formato" só aceita: lista, tick, quadro, arvore/);
    });
    assert.match(await usar("o_que_a_ia_mudou"), /Criou a lista Livros/);
  });
});

test("editar_lista muda o nome, o formato, o relembrar e as colunas, e diz o que saiu da coluna", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { coluna: "b" });
  await comApp(sb, async (usar) => {
    let r = await soDaIa(sb, () => usar("editar_lista", { lista: "filmes", nome: "Filmes e séries", formato: "arvore", relembrar: true }));
    assert.deepEqual([cfg(sb)["lista.f"].nome, cfg(sb)["lista.f"].ver, cfg(sb)["lista.f"].relembrar], ["Filmes e séries", "arvore", true]);
    assert.match(r, /^Lista mudada\.\n- "Filmes e séries" · id f · formato arvore · relembrar ligado/);
    // a coluna pelo nome guarda o id (os itens ficam nela); a que saiu manda os itens para a primeira
    r = await soDaIa(sb, () => usar("editar_lista", { lista: "f", colunas: [{ nome: "ideia" }, { nome: "Assistido" }] }));
    assert.deepEqual(cfg(sb)["lista.f"].colunas.map((c) => c.id).slice(0, 1), ["a"]);
    assert.match(r, /1 item estava numa coluna que saiu e agora aparece em "ideia"/);
    await semGravar(sb, async () => {
      assert.match(await usar("editar_lista", { lista: "umdia", nome: "Algum dia" }), /^Não deu: A lista Um dia não muda de nome\./);
      assert.match(await usar("editar_lista", { lista: "f", nome: "Ideias" }), /^Não deu: Já existe a lista “Ideias”\./);
      assert.match(await usar("editar_lista", { lista: "f", colunas: [{ id: "zz", nome: "A" }, { nome: "B" }] }), /^Não deu: não há coluna com id "zz"/);
      assert.match(await usar("editar_lista", { lista: "f", relembrar: true }), /^Nada mudou: a lista "Filmes e séries" já estava assim\./);
      assert.match(await usar("editar_lista", { lista: "f" }), /^Não deu: diga pelo menos um campo para mudar/);
    });
    await usar("editar_lista", { lista: "Um dia", formato: "quadro", relembrar: false });
    assert.deepEqual([cfg(sb)["lista.umdia"].ver, cfg(sb)["lista.umdia"].relembrar, cfg(sb)["lista.umdia"].nome], ["quadro", false, undefined]);
  });
});

/* ---------- virar plano ---------- */
test("criar_plano a_partir_de: o item vira plano, os de dentro viram passos e tudo continua na lista", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Maratona de filmes" });
  doFilmes(sb, "y", { titulo: "Escolher os filmes", dentroDe: "x", ordemLista: 1 });
  doFilmes(sb, "z", { titulo: "Comprar pipoca", dentroDe: "x", ordemLista: 2 });
  doFilmes(sb, "w", { titulo: "Outra ideia" });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("criar_plano", { destino: "Maratona de filmes", a_partir_de: "x", escalas: [{ nome: "Preparar" }] }));
    const plano = [...sb.tabelas.planos.values()].map((l) => l.dados).find((p) => p.destino === "Maratona de filmes"), e1 = plano.escalas[0].id;
    assert.equal(plano.origem, "x");
    assert.deepEqual([item(sb, "x").plano, item(sb, "x").colecao, !!item(sb, "x").antes], [plano.id, "f", true]);
    for (const [id, ordem] of [["y", 1], ["z", 2]]) assert.deepEqual([item(sb, id).lista, item(sb, id).plano, item(sb, id).escala, item(sb, id).ordem, item(sb, id).colecao], ["passo", plano.id, e1, ordem, "f"], id);
    assert.equal(sb.historico.filter((h) => h.tabela === "planos").length, 1, "o plano e gravado uma vez so, ja com o item de origem");
    assert.match(r, /^Plano criado, em voo, a partir de "Maratona de filmes" \(lista Filmes\); 2 itens de dentro viraram passos\./);
    assert.match(await usar("ver_lista", { lista: "f" }), /- "Maratona de filmes" · id x · coluna "Ideia" · plano de voo · 0%\n {2}- "Escolher os filmes" · id y · coluna "Ideia" · passo do plano/);
    await semGravar(sb, async () => {
      assert.match(await usar("criar_plano", { destino: "De novo", a_partir_de: "x" }), /^Não deu: "Maratona de filmes" já virou plano/);
      assert.match(await usar("criar_plano", { destino: "Sem item", levar_dentro: true }), /^Não deu: levar_dentro só vale com a_partir_de/);
    });
    await usar("criar_plano", { destino: "Outra", a_partir_de: "w", levar_dentro: false });
    assert.equal(item(sb, "w").plano !== null, true);
  });
});

/* ---------- lixo ---------- */
test("mandar_para_o_lixo num so item leva os de dentro, diz quais e tirar_do_lixo devolve para a lista", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Maratona" });
  doFilmes(sb, "y", { titulo: "Escolher", dentroDe: "x" });
  doFilmes(sb, "w", { titulo: "Pipoca", dentroDe: "y" });
  await comApp(sb, async (usar) => {
    const r = await soDaIa(sb, () => usar("mandar_para_o_lixo", { ids: ["x"] }));
    for (const id of ["x", "y", "w"]) assert.equal(sb.tabelas.itens.get(id).lista, "lixo", id);
    assert.equal(item(sb, "y").lixoCom, "x");
    assert.match(r, /^Item da lista "Filmes" foi para o lixo\./);
    assert.match(r, /"Maratona" levou junto 2 itens de dentro: "Escolher" \(id y\) e "Pipoca" \(id w\)\./);
    const volta = await soDaIa(sb, () => usar("tirar_do_lixo", { id: "x" }));
    assert.match(volta, /^De volta na lista "Filmes"\./);
    for (const id of ["x", "y", "w"]) assert.equal(sb.tabelas.itens.get(id).lista, "colecao", id);
  });
});

test("mandar_para_o_lixo numa tarefa de lista leva so ela e diz o que ficou na lista", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  tarefaDoFilmes(sb, "t", { titulo: "Comprar ingresso" });
  doFilmes(sb, "u", { titulo: "Ver o trailer", dentroDe: "t" });
  await comApp(sb, async (usar) => {
    const r = await usar("mandar_para_o_lixo", { ids: ["t"] });
    assert.equal(sb.tabelas.itens.get("t").lista, "lixo");
    assert.equal(sb.tabelas.itens.get("u").lista, "colecao");
    assert.match(r, /^Tarefa foi para o lixo\./);
    assert.match(r, /Ficaram na lista "Filmes" os que estavam dentro de "Comprar ingresso": "Ver o trailer" \(id u\)\./);
  });
});

test("o limite do lixo por hora conta os itens de dentro", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  for (let k = 0; k < 18; k++) semearHistorico(sb, 1000 + k, { campos: { lista: ["proximas", "lixo"] } });
  doFilmes(sb, "x");
  doFilmes(sb, "y", { dentroDe: "x" });
  doFilmes(sb, "w", { dentroDe: "x" });
  await comApp(sb, (usar) => semGravar(sb, async () => assert.match(await usar("mandar_para_o_lixo", { ids: ["x"] }), /^Não deu: acima do limite por hora: .*mandaria mais 3/)));
});

/* ---------- o que nenhuma ferramenta faz ---------- */
test("nenhuma ferramenta apaga uma lista, e a regra do nome nao roda pelo MCP", async () => {
  assert.ok(FERRAMENTAS.every((f) => !/apagar|excluir/.test(f.nome)), FERRAMENTAS.map((f) => f.nome).join(", "));
  for (const arq of ["ferramentas.mjs", "ferramentas-ler.mjs", "ferramentas-mexer.mjs", "ferramentas-listas.mjs"])
    assert.doesNotMatch(readFileSync(new URL(`../${arq}`, import.meta.url), "utf8"), /apagarLista/, arq);
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  await comApp(sb, async (usar) => {
    assert.match(await usar("editar_lista", { lista: "f", apagar: true }), /^Não deu: não conheço o campo "apagar"/);
    await usar("criar_tarefa", { titulo: "lista filmes Interestelar", lista: "entrada" });
    await usar("ver_hoje");
    await usar("criar_tarefa", { titulo: "Outra" });  // cada chamada roda a arrumacao de novo
    const [t] = porTitulo(sb, "lista filmes Interestelar");
    assert.ok(t, "o titulo ficou como foi escrito");
    assert.deepEqual([t.lista, t.colecao, t.porNome], ["entrada", undefined, undefined]);
    assert.ok("lista.f" in cfg(sb));
  });
});

/* ---------- busca e ver_tarefa ---------- */
test("buscar mostra o item de lista no grupo Listas, com o nome da lista; ver_tarefa diz onde ele esta", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Interestelar", coluna: "b" });
  doFilmes(sb, "y", { titulo: "Interestelar de novo", dentroDe: "x" });
  tarefaDoFilmes(sb, "t", { titulo: "Interestelar no cinema", dia: daqui(1) });
  await comApp(sb, async (usar) => {
    const r = await usar("buscar", { termo: "interestelar" });
    assert.match(r, /Listas:\n- "Interestelar" · id x · item da lista "Filmes"/);
    assert.match(r, /Tarefas:\n- "Interestelar no cinema" · id t · Próximas ações · da lista "Filmes"/);
    const v = await usar("ver_tarefa", { id: "x" });
    assert.match(v, /\nNa lista: "Filmes" \(id f\) · coluna "Vendo" · 1 item dentro/);
    assert.match(await usar("ver_tarefa", { id: "y" }), /\nNa lista: "Filmes" \(id f\) · coluna "Ideia" · dentro de "Interestelar" \(id x\)/);
    assert.match(await usar("ver_tarefa", { id: "t" }), /\nNa lista: "Filmes" \(id f\) · coluna "Ideia" · tarefa · amanhã/);
  });
});

/* ---------- a conta ---------- */
test("listas: a conta feita antes de gravar nunca e menor que o que o banco anotou", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  doFilmes(sb, "x", { titulo: "Maratona" });
  doFilmes(sb, "y", { dentroDe: "x" });
  doFilmes(sb, "w", { dentroDe: "y" });
  tarefaDoFilmes(sb, "t", { dia: daqui(2) });
  semear(sb, "t1", { pai: "t", ordem: 0 });
  doFilmes(sb, "k", { dentroDe: "t" });
  doFilmes(sb, "m");
  doFilmes(sb, "m1", { dentroDe: "m" });
  await comApp(sb, async (usar, app) => {
    const passos = [["guardar_na_lista", { lista: "f", itens: [{ titulo: "A" }, { titulo: "B", dentro_de: "x" }] }], ["mudar_item_da_lista", { id: "x", titulo: "Nova", coluna: "b" }],
      ["mudar_item_da_lista", { id: "t", ticado: true }], ["mudar_item_da_lista", { id: "t", ticado: false }], ["mudar_item_da_lista", { id: "x", lista: "g" }],
      ["mudar_item_da_lista", { id: "k", dentro_de: null, antes_de: "m" }], ["item_vira_tarefa", { id: "m", quando: "amanhã 10h" }], ["editar_tarefa", { id: "m", lista: "umdia" }],
      ["criar_lista", { nome: "Livros" }], ["editar_lista", { lista: "Livros", formato: "quadro" }], ["criar_plano", { destino: "Maratona", a_partir_de: "m", escalas: [{ nome: "A" }] }],
      ["mandar_para_o_lixo", { ids: ["x"] }], ["tirar_do_lixo", { id: "x" }]];
    const todas = [...DE_MEXER, ...MEXER_LISTAS];
    for (const [nome, args] of passos) {
      await app.atualizar();
      const { custo } = await todas.find((f) => f.nome === nome).preparar(app, args);
      const da = () => sb.historico.filter((h) => h.origem === "ia-mcp"), antes = da().length;
      const r = await usar(nome, args), novas = da().slice(antes);
      assert.ok(!/^(Não deu|Nada mudou)/.test(r), `${nome} ${JSON.stringify(args)}: ${r}`);
      assert.ok(novas.length > 0 && custo.mudancas >= novas.length, `${nome} ${JSON.stringify(args)}: contou ${custo.mudancas}, o banco anotou ${novas.length}`);
      assert.ok((custo.lixo || 0) >= novas.filter((h) => h.campos.lista?.[1] === "lixo").length, `${nome}: lixo`);
    }
  });
});

test("mudar_item_da_lista recusa levar data para uma lista de itens, antes de gravar: o lembrete, a estrela e o de dentro", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  semear(sb, "u1", { titulo: "Ligar para Ana", lista: "umdia", quando: `${daqui(7)}T09:00`, alarme: "lembrete" });
  semear(sb, "u2", { titulo: "Com estrela", lista: "umdia", hoje: daqui(0) });
  semear(sb, "u3", { titulo: "Viagem", lista: "umdia" });
  semear(sb, "u4", { titulo: "Passaporte", lista: "umdia", dentroDe: "u3", dia: daqui(3) });
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => {
      assert.match(await usar("mudar_item_da_lista", { id: "u1", lista: "Filmes" }), /^Não deu: Um item de lista não tem data\. Tire a data na ficha antes de guardar em Filmes\./);
      assert.match(await usar("mudar_item_da_lista", { id: "u2", lista: "Filmes" }), /^Não deu: Um item de lista não tem data\. Tire a data na ficha antes de guardar em Filmes\./);
      assert.match(await usar("mudar_item_da_lista", { id: "u3", lista: "Filmes" }), /^Não deu: Um item de lista não tem data\. Tire a data de “Passaporte” na ficha antes de guardar em Filmes\./);
    });
    assert.deepEqual([item(sb, "u1").lista, item(sb, "u1").quando, item(sb, "u1").alarme], ["umdia", `${daqui(7)}T09:00`, "lembrete"]);
  });
});

test("o item de Um dia concluído e guardado pela arrumação continua só item: ver_lista sem a marca, item_vira_tarefa o reabre", async () => {
  const sb = bancoFalsoDoMcp();
  semearListas(sb);
  semear(sb, "u1", { titulo: "Velejar", lista: "umdia", feitoEm: Date.now() - 2 * 864e5 });
  await comApp(sb, async (usar) => {
    const v = await usar("ver_lista", { lista: "umdia", ticados: true });
    assert.equal(item(sb, "u1").lista, "feito", "a arrumação guardou");
    assert.match(v, /^- "Velejar" · id u1 · coluna "Feito" · ticado$/m);
    await soDaIa(sb, () => usar("item_vira_tarefa", { id: "u1" }));
    const t = item(sb, "u1");
    assert.deepEqual([t.lista, t.feitoEm, t.colecao, "eraItem" in t], ["proximas", null, "umdia", false]);
  });
});
