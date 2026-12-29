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

/* ---------- o arquivo da Performance: o mes passado inteiro, nao os 500 mais recentes ---------- */
const DESDE = sp(11, 1, 0);  // o comeco do mes passado, 01/11 00h em Sao Paulo
/* O banco de mentira do arquivo, como o nuvem.js: sem desde, os 500 de mudado mais novo e a janela vazia; com desde, tudo
   o que mudou desde entao (completo: false = parou no limite de paginas). Aqui: 600 no lixo deste mes (os mais novos), 2
   concluidas no dia 03/12 e 7 concluidas no dia 05/11, as mais velhas. Cada pedido espera __solta() quando __segura. */
const ARQUIVO_GRANDE = (completo = true) => `var __pedidos = [], __segura = false, __soltar = [], __solta = () => { const f = __soltar.splice(0); f.forEach(x => x()); };
  var __linhas = [...Array.from({ length: 600 }, (_, k) => ({ id: "x" + k, titulo: "x", lista: "lixo", mudado: ${sp(12, 1)} + k * 60000 })),
    ...["d1", "d2"].map(id => ({ id, titulo: id, lista: "feito", feitoEm: ${sp(12, 3)}, mudado: ${sp(12, 9)} })),
    ...Array.from({ length: 7 }, (_, k) => ({ id: "n" + k, titulo: "n", lista: "feito", feitoEm: ${sp(11, 5)}, mudado: ${sp(11, 5)} }))];
  Banco.buscarArquivo = o => {
    const desde = o && o.desde != null ? o.desde : null;
    __pedidos.push(desde);
    const chegar = () => {
      const l = __linhas.filter(i => desde === null || i.mudado >= desde).sort((a, b) => b.mudado - a.mudado);
      PV.arquivo = (desde === null ? l.slice(0, 500) : l).map(i => novoItem(i));
      PV.arquivoJanela = desde === null ? null : { desde, completo: ${completo} };
    };
    return __segura ? new Promise(ok => __soltar.push(() => { chegar(); ok(); })) : Promise.resolve().then(chegar);
  };`;
const mes = m => celulas(cartao(tela(m), "pf-geral"))[2];
/* deixa correr tudo o que esta pendente (o pedido, a volta dele, o pedido de quem esperava) */
const esvaziar = () => new Promise(ok => setTimeout(ok, 0));

test("o arquivo ja lido pelos Concluidos (500) nao serve: a Performance pede o mes passado inteiro", async () => {
  const m = perf();
  m.r(ARQUIVO_GRANDE());
  m.r(`T.subs.memoria = "concluidos"`);
  m.r("memAoEntrar()");
  await esvaziar();
  assert.deepEqual(m.r("[PV.arquivo.length, PV.arquivo.some(i => i.id === 'n0')]"), [500, false], "os 500 dos Concluidos nao tem o mes passado");
  toque(m, "memoria-sub", { v: "performance" });
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [null, DESDE], "a Performance pede desde o comeco do mes passado");
  assert.deepEqual(mes(m), [2, "↓", "mês passado até este ponto: 7"], "as 7 de novembro contam: sem elas a seta mentiria ↑");
  assert.doesNotMatch(tela(m), /mem-parcial/, "chegou inteiro: nada a avisar");
  toque(m, "memoria-sub", { v: "concluidos" });
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [null, DESDE, null], "os Concluidos continuam com os 500 mais recentes");
});

test("com o pedido dos Concluidos no ar, a Performance espera ele e pede o dela (nao fica com os 500)", async () => {
  const m = perf();
  m.r(ARQUIVO_GRANDE());
  m.r(`__segura = true; T.subs.memoria = "concluidos"`);
  m.r("memAoEntrar()");
  toque(m, "memoria-sub", { v: "performance" });
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [null], "um no ar por vez");
  m.r("__solta()");
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [null, DESDE], "acabou o dos Concluidos: sai o da Performance");
  assert.match(tela(m), /Buscando os mais antigos…/, "os 500 que chegaram nao contam como chegado");
  m.r("__solta()");
  await esvaziar();
  assert.deepEqual(mes(m), [2, "↓", "mês passado até este ponto: 7"]);
  assert.doesNotMatch(tela(m), /mem-parcial/);
  // o mesmo pedido no ar serve a quem pede o mesmo: tocar de novo na Performance nao pede outro
  toque(m, "memoria-sub", { v: "performance" });
  toque(m, "memoria-sub", { v: "performance" });
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [null, DESDE, DESDE]);
  m.r("__solta()");
  await esvaziar();
});

test("Concluidos, Performance e Concluidos de novo com tudo no ar: vale o ultimo que ele escolheu", async () => {
  const m = perf();
  m.r(ARQUIVO_GRANDE());
  m.r(`__segura = true; T.subs.memoria = "concluidos"`);
  m.r("memAoEntrar()");
  toque(m, "memoria-sub", { v: "performance" });
  toque(m, "memoria-sub", { v: "concluidos" });
  for (let k = 0; k < 3; k++) { m.r("__solta()"); await esvaziar(); }
  assert.deepEqual(m.r("__pedidos"), [null, DESDE, null], "os Concluidos nao ficam com a janela da Performance");
  assert.deepEqual(m.r("[PV.arquivo.length, PV.arquivoJanela, memArquivo]"), [500, null, "ok"]);
  assert.doesNotMatch(tela(m), /mem-parcial/);
});

test("arquivo de 500 que chegou por outro caminho (o Hangar): a Performance diz que nao chegou e o botao pede a janela", async () => {
  const m = perf();
  m.r(ARQUIVO_GRANDE());
  m.r("memAoEntrar()");
  await esvaziar();
  m.r("Banco.buscarArquivo().then(() => {})");  // o Hangar pede os 500 direto ao banco
  await esvaziar();
  const h = tela(m);
  assert.match(h, /Mostrando só o que está neste aparelho/);
  assert.match(h, /data-acao="mem-arquivo"/);
  toque(m, "mem-arquivo");
  await esvaziar();
  assert.deepEqual(m.r("__pedidos"), [DESDE, null, DESDE]);
  assert.deepEqual(mes(m), [2, "↓", "mês passado até este ponto: 7"]);
});

test("a janela que parou no limite de paginas: a tela avisa que os numeros podem estar incompletos", async () => {
  const m = perf();
  m.r(ARQUIVO_GRANDE(false));
  m.r("memAoEntrar()");
  await esvaziar();
  const h = tela(m);
  assert.match(h, /<p class="sub mem-parcial pf-incompleto" role="status">Números podem estar incompletos: não consegui ler todas as concluídas do mês passado\.<\/p>/);
  assert.doesNotMatch(h, /Buscar mais antigos/);
  assert.deepEqual(mes(m), [2, "↓", "mês passado até este ponto: 7"], "os numeros que chegaram aparecem");
});

test("a falha ao pedir a janela e a de sempre: o erro nao fica no topo e o botao tenta de novo", async () => {
  const m = perf();
  m.r(`var __pedidos = []; PV.erro = ""; Banco.buscarArquivo = o => { __pedidos.push(o ? o.desde : null); PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return Promise.resolve(); }`);
  m.r("memAoEntrar()");
  await esvaziar();
  assert.equal(m.r("PV.erro"), "");
  assert.match(tela(m), /Mostrando só o que está neste aparelho[\s\S]*data-acao="mem-arquivo"/);
  assert.deepEqual(m.r("__pedidos"), [DESDE]);
});

test("as ajudas existem", () => {
  const m = perf(BASE());
  const h = tela(m);
  for (const k of ["performance", "performancedestaque", "performanceseta", "performancerecorte", "performancearea", "performancelista"]) {
    assert.ok(m.r(`AJUDA[${J(k)}][1].length > 40`), k);
  }
  for (const k of ["performance", "performancedestaque", "performanceseta", "performancerecorte", "performancearea"]) assert.ok(h.includes(`data-ajuda="${k}"`), k);
});
