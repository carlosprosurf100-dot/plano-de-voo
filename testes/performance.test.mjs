// A tela Performance (src/telas-performance.js): Memoria › Performance, as tarefas concluidas hoje, na semana e no mes.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM, PLANO } from "./apoio-telas.mjs";

const J = JSON.stringify;
/* Sao Paulo esta em -03:00: o instante sai igual em qualquer fuso de quem roda o teste */
const sp = (m, d, h = 9) => Date.UTC(2026, m - 1, d, h + 3, 0);
const AGORA = sp(12, 10, 10);  // quinta, 10/12/2026, 10h
const CFG = { "rota.saude": { subs: [] }, "rota.pessoal": { subs: [] } };
const feita = (id, feitoEm, mais = {}) => Object.assign({ id, titulo: id, lista: "feito", plano: null, escala: null, feitoEm }, mais);
const perf = (itens = []) => {
  const m = carregar({ agoraEm: AGORA, itens, planos: [PLANO] });
  m.r(`PV.cfg = ${J(CFG)}; T.rota = "memoria"; T.subs.memoria = "performance"; T.busca = ""`);
  return m;
};
const tela = m => m.r("telaMemoria()");
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const cartao = (h, classe) => h.split(/(?=<div class="(?:cartao|trilho))/).find(p => p.startsWith(`<div class="cartao ${classe}"`));
/* [numero, seta, rotulo do numero anterior] de cada celula, na ordem Hoje, Semana, Mes */
const celulas = h => [...h.matchAll(/<b class="mono">(\d+)<\/b><span class="pf-seta" role="img" aria-label="([^"]*)" title="[^"]*">(.)<\/span>/g)].map(x => [Number(x[1]), x[3], x[2]]);
/* a linha da tabela com esse nome: os tres numeros */
const linha = (h, nome) => {
  const r = new RegExp(`<tr><th scope="row">${nome}</th>([\\s\\S]*?)</tr>`).exec(h);
  return r ? celulas(r[1]).map(c => c[0]) : null;
};
/* hoje 2 (antes 1), semana 3 (antes 4), mes 7 (antes 7); tudo do plano */
const BASE = () => {
  const f = (id, m, d, h) => feita(id, sp(m, d, h), { plano: "p", escala: "e1" });
  return [f("a", 12, 10), f("b", 12, 10), f("c", 12, 9, 8), ...[1, 2, 3, 4].map(k => f("s" + k, 12, 1)), ...[1, 2, 3, 4, 5, 6, 7].map(k => f("m" + k, 11, 5))];
};

test("aba Performance aparece em Memoria antes de Progresso", () => {
  const m = perf();
  const subs = m.r("MEM_SUBS").map(([v]) => v);
  assert.equal(subs.indexOf("performance"), subs.indexOf("progresso") - 1);
  const h = tela(m);
  assert.match(h, /data-acao="memoria-sub" data-v="performance" aria-pressed="true">Performance/);
  assert.doesNotMatch(h, /id="mem-busca"/, "nada a filtrar");
});

test("destaque mostra hoje semana e mes com seta", () => {
  const h = cartao(tela(perf(BASE())), "pf-destaque");
  assert.match(h, /Planos de voo/);
  assert.deepEqual(celulas(h), [[2, "↑", "ontem até esta hora: 1"], [3, "↓", "semana passada até este ponto: 4"], [7, "=", "mês passado até este ponto: 7"]]);
  assert.match(h, /Hoje[\s\S]*Semana[\s\S]*Mês/);
});

test("geral mostra atrasadas agora", () => {
  const m = perf([...BASE(), { id: "v", titulo: "v", lista: "proximas", plano: null, escala: null, prazo: "2026-12-01" }]);
  const h = cartao(tela(m), "pf-geral");
  assert.deepEqual(celulas(h).map(c => c[0]), [2, 3, 7]);
  assert.match(h, /Atrasadas agora: <b class="mono">1<\/b>/);
});

test("pilula troca o recorte das quebras", () => {
  const m = perf([feita("a", sp(12, 10), { plano: "p", escala: "e1", rota: "saude" }), feita("b", sp(12, 10), { rota: "saude" }), feita("c", sp(12, 10))]);
  let h = tela(m);
  assert.match(h, /data-acao="performance-recorte" data-v="planos" aria-pressed="true"/);
  assert.match(h, /data-ajuda="performancerecorte"/);
  assert.match(h, /<h2>Por área<\/h2>/);
  assert.deepEqual(linha(h, "Saúde"), [1, 1, 1]);
  assert.equal(linha(h, "Sem área"), null);
  toque(m, "performance-recorte", { v: "geral" });
  assert.deepEqual(m.r("T.performance"), { recorte: "geral" });
  h = tela(m);
  assert.match(h, /data-acao="performance-recorte" data-v="geral" aria-pressed="true"/);
  assert.deepEqual(linha(h, "Saúde"), [2, 2, 2]);
  assert.deepEqual(linha(h, "Sem área"), [1, 1, 1]);
});

test("secao sem linhas nao aparece", () => {
  const h = tela(perf([feita("c", sp(12, 10))]));  // avulsa: o recorte Planos de voo nao tem linha
  assert.doesNotMatch(h, /<h2>Por (área|lista)<\/h2>/);
  assert.match(h, /pf-destaque/);
});

test("nome da area e da lista passa por esc", () => {
  const m = perf();
  const id = m.r(`criarLista({ nome: ${J(RUIM)} }).lista.id`);
  m.r(`PV.itens.set("a", novoItem(${J(feita("a", sp(12, 10), { colecao: id }))})); T.performance = { recorte: "geral" }`);
  m.r(`PV.cfg["rota.saude"] = { nome: ${J(RUIM)}, subs: [] }; PV.itens.set("b", novoItem(${J(feita("b", sp(12, 10), { rota: "saude" }))}))`);
  const h = tela(m);
  assert.match(h, /<h2>Por lista<\/h2>/);
  assert.ok(!h.includes(RUIM));
  assert.equal(h.split(`<th scope="row">${m.r(`esc(${J(RUIM)})`)}</th>`).length - 1, 2, "a area e a lista, escapadas");
});

test("sem nada mostra o vazio", () => {
  const h = tela(perf());
  assert.match(h, /Nada concluído ainda/);
  assert.doesNotMatch(h, /pf-destaque|performance-recorte/);
});

test("so atrasadas, sem nada concluido: os cartoes aparecem", () => {
  const h = tela(perf([{ id: "v", titulo: "v", lista: "proximas", plano: null, escala: null, dia: "2026-12-09" }]));
  assert.doesNotMatch(h, /Nada concluído ainda/);
  assert.match(h, /Atrasadas agora: <b class="mono">1<\/b>/);
});

test("o arquivo: a sub o pede ao entrar e os feitos dele contam", async () => {
  const m = perf();
  m.r(`var __arq = 0; Banco.buscarArquivo = () => { __arq++; PV.arquivo = ${J([feita("av", sp(12, 10))])}.map(i => novoItem(i)); return Promise.resolve(); }`);
  assert.match(tela(m), /Buscar mais antigos/);
  m.r("memAoEntrar()");
  await m.assentar();
  assert.equal(m.r("__arq"), 1);
  assert.deepEqual(celulas(cartao(tela(m), "pf-geral")).map(c => c[0]), [1, 1, 1]);
});

test("as ajudas existem", () => {
  const m = perf(BASE());
  const h = tela(m);
  for (const k of ["performance", "performancedestaque", "performanceseta", "performancerecorte", "performancearea", "performancelista"]) {
    assert.ok(m.r(`AJUDA[${J(k)}][1].length > 40`), k);
  }
  for (const k of ["performance", "performancedestaque", "performanceseta", "performancerecorte", "performancearea"]) assert.ok(h.includes(`data-ajuda="${k}"`), k);
});
