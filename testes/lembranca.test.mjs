// A lembranca do dia no Hoje (src/lembranca.js e o cartao em src/telas-hoje.js): ate 2 itens por dia das listas com o
// Relembrar ligado, na ordem de cada lista, um a um, alternando entre as listas. A escolha fica em config.lembranca e e a
// mesma em todos os aparelhos. Os pontos que a revisao olha: a escolha so com a leitura fresca do banco (o celular abre
// com os dados do aparelho) e a virada do dia com o app aberto.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const SRC = new URL("../src/", import.meta.url), MCP = new URL("../mcp/", import.meta.url);
const ler = a => readFileSync(new URL(a, SRC), "utf8").replace(/\r\n/g, "\n");  // o git do Windows pode trazer CRLF
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const DIA = 864e5;
const lista = (nome, ordem, relembrar = true) => ({ nome, ordem, ver: "tick", relembrar, criada: 1 });
const FILMES = { "lista.a": lista("Filmes", 1) };
/* um so item de uma lista (o apoio poe os de teste num plano: aqui, soltos); o de Um dia e a linha de sempre */
const item = (id, colecao, mais = {}) => Object.assign({ id, titulo: id, lista: "colecao", colecao, plano: null, escala: null }, mais);
const deUmDia = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "umdia", plano: null, escala: null }, mais);
const cinco = () => ["i1", "i2", "i3", "i4", "i5"].map(id => item(id, "a"));
function mundo(itens = [], cfg = FILMES, mais = {}) {
  const m = carregar(Object.assign({ agoraEm: AGORA, itens }, mais));
  m.r(`PV.cfg = ${J(cfg)}`);
  return m;
}
const mostrados = m => m.r("lembrancasDeHoje().map(i => i.id)");
/* o dia n depois de AGORA, ao meio-dia: a pagina escolhe (como ao abrir) e o cartao mostra */
const noDia = (m, n) => { m.r(`__agora = ${AGORA + n * DIA}; lembrarSePuder(agora())`); return mostrados(m); };
const estado = m => m.r("PV.cfg.lembranca");
const gravouLembranca = m => m.r("__cfg.filter(c => 'lembranca' in c).length");
const toque = (m, acao, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(acao)}](${J(d)})`); };
/* o cartao da lembranca no Hoje ("" sem ele) */
const cartao = h => { const k = h.indexOf('data-secao="lembranca"'); return k < 0 ? "" : h.slice(k, h.indexOf("</section>", k)); };
const telaHoje = m => m.r("telaHoje()");

/* A partida de verdade (acoes.js), que o apoio nao carrega porque liga a pagina inteira: aqui entram so a arrumacao do
   dia (varrer), o aoMudarDados e a linha da virada do dia do relogio de 60 s, copiados do arquivo como estao. */
const ACOES_JS = ler("acoes.js");
const pedaco = (de, ate) => { const a = ACOES_JS.indexOf(de); return ACOES_JS.slice(a, ACOES_JS.indexOf(ate, a) + ate.length); };
const VARRER = pedaco("function varrer()", "\n}"), AO_MUDAR = pedaco("function aoMudarDados()", "\n}\n");
const VIRADA = ACOES_JS.split("\n").find(l => l.includes("varreuEm !== diaISO()")).trim();
const comPartida = m => m.r(`var varreuEm = "", lugarAquecido = true, entrouNaAbaDaPartida = true; ${VARRER}\n${AO_MUDAR}`);

/* ---------- a escolha ---------- */
test("uma lista de 5: dois por dia, na ordem da lista; ninguém repete antes de a volta acabar", () => {
  const m = mundo(cinco());
  assert.deepEqual([0, 1, 2, 3, 4].map(n => noDia(m, n)), [["i1", "i2"], ["i3", "i4"], ["i5", "i1"], ["i2", "i3"], ["i4", "i5"]]);
  assert.deepEqual(estado(m), { dia: "2026-12-25", ids: ["i4", "i5"], dispensados: [], ultimaLista: "a", ultimos: { a: { id: "i5", caminho: [5] } } });
  assert.equal(gravouLembranca(m), 5, "uma gravação por dia");
  noDia(m, 4);
  assert.equal(gravouLembranca(m), 5, "o mesmo dia não escolhe de novo");
  assert.equal(m.r("escolherLembrancas(PV.cfg.lembranca, diaISO())"), null);
  assert.equal(m.r(`escolherLembrancas(Object.assign({}, PV.cfg.lembranca, { dia: "2026-12-26" }), diaISO())`), null, "dia guardado no futuro: null");
});

test("alterna entre três listas: dia 1 A e B, dia 2 C e A, dia 3 B e C; desligada ou sem nada perde a vez", () => {
  const cfg = { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2), "lista.c": lista("Ideias", 3),
    "lista.d": lista("Compras", 4, false), "lista.e": lista("Vazia", 5) };
  const m = mundo([item("a1", "a"), item("a2", "a"), item("b1", "b"), item("b2", "b"), item("c1", "c"), item("c2", "c"), item("d1", "d")], cfg);
  assert.deepEqual([0, 1, 2, 3].map(n => noDia(m, n)), [["a1", "b1"], ["c1", "a2"], ["b2", "c2"], ["a1", "b1"]]);
  assert.equal(estado(m).ultimaLista, "b");
});

test("dois aparelhos escolhem igual: os mesmos dados em outra ordem dão o mesmo estado, dia após dia", () => {
  const cfg = { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2) };
  const outraOrdem = { "lista.b": cfg["lista.b"], "lista.a": cfg["lista.a"] };
  const dados = [
    item("x", "a", { criado: 10, ordemLista: 1 }),
    item("y", "a", { criado: 10, ordemLista: 1 }),  // empata com x na ordem: vale o id
    item("w", "a", { criado: 12, ordemLista: 2 }),  // um grupo: aparecem os de dentro
    item("w2", "a", { criado: 14, ordemLista: 2, dentroDe: "w" }),
    item("w1", "a", { criado: 13, ordemLista: 1, dentroDe: "w" }),
    item("b1", "b", { criado: 15 }),
    deUmDia("u1", { criado: 16 }),
  ];
  const m = mundo(dados, cfg), n = mundo([...dados].reverse(), outraOrdem);
  for (let d = 0; d < 6; d++) {
    noDia(m, d); noDia(n, d);
    assert.deepEqual(estado(n), estado(m), "dia " + d);
  }
  const k = mundo(dados, cfg);
  assert.deepEqual([0, 1, 2, 3].map(d => noDia(k, d)), [["u1", "x"], ["b1", "u1"], ["y", "b1"], ["u1", "w1"]]);
  assert.equal(k.r(`escolherLembrancas(undefined, "2026-12-21").ids.join()`), "u1,x", "sem nada guardado: do começo da fileira");
});

test("quem entra: só o item aberto, sem data e sem item aberto dentro, de lista com o relembrar ligado", () => {
  const cfg = { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2, false) };
  const m = mundo([
    item("ok", "a"),
    item("tarefa", "a", { lista: "proximas" }),
    item("plano", "a", { lista: "origem", plano: "pv", antes: { lista: "colecao" } }),
    item("ticado", "a", { feitoEm: AGORA - DIA }),
    item("grupo", "a"),
    item("dentro", "a", { dentroDe: "grupo" }),
    item("fechado", "a"),
    item("ticadoDentro", "a", { dentroDe: "fechado", feitoEm: AGORA - DIA }),
    deUmDia("comDia", { dia: "2026-12-30" }), deUmDia("comEstrela", { hoje: "2026-12-21" }), deUmDia("comPrazo", { prazo: "2026-12-30" }),
    deUmDia("comHora", { quando: "2026-12-30T09:00" }), deUmDia("passo", { pai: "outra" }), deUmDia("umdia"),
    item("desligada", "b"),
  ], cfg, { planos: [{ id: "pv", destino: "Viagem", origem: "plano", escalas: [] }] });
  assert.equal(m.r('situacaoNaLista(PV.itens.get("plano"))'), "plano");
  const vistos = new Set();
  for (let d = 0; d < 6; d++) for (const id of noDia(m, d)) vistos.add(id);
  assert.deepEqual([...vistos].sort(), ["dentro", "fechado", "ok", "umdia"]);
});

test("o último mostrado saiu da lista: continua de onde estava, pelo lugar guardado; se ainda está nela, pelo lugar de agora", () => {
  const m = mundo(cinco(), { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2, false) });
  assert.deepEqual(noDia(m, 0), ["i1", "i2"]);
  m.r('jogarForaDaLista("i2")');
  assert.deepEqual(noDia(m, 1), ["i3", "i4"], "foi para o lixo");
  m.r('mudarDeLista("i4", "b")');
  assert.deepEqual(noDia(m, 2), ["i5", "i1"], "foi para outra lista");
  const n = mundo(cinco());
  assert.deepEqual(noDia(n, 0), ["i1", "i2"]);
  n.r('moverNaLista("i2", { antesDe: null })');  // foi para o fim da lista
  assert.deepEqual(noDia(n, 1), ["i1", "i3"], "depois do fim, recomeça");
});

/* Review Focus 1: o celular abre com os dados do aparelho; outro aparelho ja pode ter escolhido hoje. A leitura que conta
   e a recente (PV.leuEm ha menos de 30 s, bancoLidoHaPouco). */
test("espera a leitura fresca: com os dados velhos nada é gravado e o banco é lido de novo; lido, vale a escolha de quem chegou antes", () => {
  const m = mundo(cinco());
  m.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = PV.frescoEm = agora() - 60000`);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual([gravouLembranca(m), m.r("__leituras"), mostrados(m)], [0, 1, []]);
  m.r("lembrarSePuder(agora())");
  assert.equal(m.r("__leituras"), 1, "uma leitura por vez");
  m.r("__agora += 31000; lembrarSePuder(agora())");
  assert.equal(m.r("__leituras"), 2, "passados 30 s, pede de novo");
  // a leitura chega: outro aparelho ja escolheu hoje
  const deOutro = { dia: "2026-12-21", ids: ["i3", "i4"], dispensados: [], ultimaLista: "a", ultimos: { a: { id: "i4", caminho: [4] } } };
  m.r(`PV.cfg = Object.assign({}, PV.cfg, { lembranca: ${J(deOutro)} }); PV.leuEm = PV.frescoEm = agora()`);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual([gravouLembranca(m), mostrados(m)], [0, ["i3", "i4"]], "não grava por cima");
  // ninguem escolheu ainda: com a leitura fresca, escolhe
  const n = mundo(cinco());
  n.r("Banco.nuvem = true; Banco.atualizar = () => {}; PV.leuEm = PV.frescoEm = agora()");
  assert.equal(n.r("lembrarSePuder(agora())"), true);
  assert.deepEqual(mostrados(n), ["i1", "i2"]);
  // abrindo do aparelho (o banco ainda nao foi lido nesta pagina): espera a leitura do ligar, sem pedir outra
  const o = mundo(cinco());
  o.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; }; PV.leuEm = PV.frescoEm = 0");
  assert.deepEqual([o.r("lembrarSePuder(agora())"), o.r("__leituras"), gravouLembranca(o)], [false, 0, 0]);
  // a partida: o aoMudarDados escolhe, so com a leitura fresca
  const p = mundo(cinco());
  comPartida(p);
  p.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; }; PV.leuEm = PV.frescoEm = agora() - 60000; aoMudarDados()");
  assert.deepEqual([gravouLembranca(p), p.r("__leituras")], [0, 1]);
  p.r("PV.leuEm = PV.frescoEm = agora(); aoMudarDados()");
  assert.deepEqual(mostrados(p), ["i1", "i2"]);
  assert.match(cartao(p.el("palco").innerHTML), /data-id="i1"[^]*data-id="i2"/, "e já desenha");
});

/* Mais de 1.000 tarefas ativas: a leitura vem cortada (frescoEm = 0, dadosFrescos nunca) mas a configuracao vem inteira,
   e a escolha so olha cfg.lembranca. Vale a hora da leitura (leuEm). */
test("leitura cortada: a lembrança é escolhida e gravada, e o banco não é relido à toa", () => {
  const m = mundo(cinco());
  m.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = agora(); PV.frescoEm = 0`);
  assert.equal(m.r("Banco.dadosFrescos()"), false, "a leitura cortada nunca fica fresca");
  assert.equal(m.r("lembrarSePuder(agora())"), true);
  assert.deepEqual([mostrados(m), gravouLembranca(m), m.r("__leituras")], [["i1", "i2"], 1, 0]);
  // o dia seguinte com o app aberto e a leitura de ontem: pede uma; ela volta cortada (o aoMudarDados) e escolhe
  m.r(`__agora += ${DIA}; Banco.atualizar = () => { __leituras++; PV.leuEm = agora(); PV.frescoEm = 0; lembrarSePuder(agora()); return Promise.resolve(true); }`);
  m.r("lembrarSePuder(agora())");
  assert.deepEqual([m.r("__leituras"), mostrados(m)], [1, ["i3", "i4"]]);
  for (const passo of [31000, 10 * 60000]) m.r(`__agora += ${passo}; lembrarSePuder(agora()); levarPeloNome(agora())`);
  assert.equal(m.r("__leituras"), 1, "escolhida, nada mais lê o banco");
});

/* Review Focus 4: o app fica aberto de um dia para o outro. */
test("virada do dia com o app aberto: depois da meia-noite vem o par seguinte, sem abrir de novo", () => {
  // sem nuvem: o relogio de 60 s escolhe na hora
  const m = mundo(cinco());
  comPartida(m);
  m.r(`__agora = ${new Date(2026, 11, 21, 23, 59).getTime()}; aoMudarDados()`);
  assert.match(cartao(m.el("palco").innerHTML), /data-id="i1"[^]*data-id="i2"/);
  m.r(`__agora = ${new Date(2026, 11, 22, 0, 1).getTime()}`);
  assert.deepEqual(mostrados(m), [], "a escolha de ontem não vale hoje");
  m.r(VIRADA);
  assert.deepEqual(mostrados(m), ["i3", "i4"]);
  assert.match(cartao(m.el("palco").innerHTML), /data-id="i3"[^]*data-id="i4"/);
  // na nuvem: a virada le o banco de novo, e a resposta (aoMudarDados) escolhe
  const n = mundo(cinco());
  comPartida(n);
  n.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; PV.leuEm = PV.frescoEm = agora(); aoMudarDados(); return Promise.resolve(true); }");
  n.r(`__agora = ${new Date(2026, 11, 21, 23, 59).getTime()}; PV.leuEm = PV.frescoEm = agora(); aoMudarDados()`);
  assert.deepEqual(mostrados(n), ["i1", "i2"]);
  n.r(`__agora = ${new Date(2026, 11, 22, 0, 1).getTime()}`);
  n.r(VIRADA);
  assert.equal(n.r("__leituras"), 1, "uma leitura só");
  assert.deepEqual(mostrados(n), ["i3", "i4"]);
  assert.match(cartao(n.el("palco").innerHTML), /data-id="i3"[^]*data-id="i4"/);
});

test("sem candidato não grava; o item guardado mais tarde no mesmo dia aparece", () => {
  const m = mundo([item("feito", "a", { feitoEm: AGORA - DIA })]);
  assert.equal(m.r("escolherLembrancas(PV.cfg.lembranca, diaISO())"), null);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual([gravouLembranca(m), m.r("PV.cfg.lembranca === undefined"), cartao(telaHoje(m))], [0, true, ""]);
  m.r("__agora += 3 * 36e5");
  m.r('guardarNaLista("a", [{ titulo: "Duna" }])');
  assert.equal(m.r("lembrarSePuder(agora())"), true);
  assert.deepEqual(m.r("lembrancasDeHoje().map(i => i.titulo)"), ["Duna"]);
  assert.match(cartao(telaHoje(m)), /Duna/);
});

/* ---------- o cartao ---------- */
test("o cartão no Hoje: o nome da lista, o de cima, o texto e os três botões, com esc; nada para lembrar, nada de cartão", () => {
  const m = mundo([item("g", "a", { titulo: "Série" }), item("e1", "a", { titulo: RUIM, dentroDe: "g" }), item("e2", "a", { titulo: "Episódio 2", dentroDe: "g" }),
    item("s", "a", { titulo: "Solto" })], { "lista.a": lista("Filmes " + RUIM, 1) });
  assert.deepEqual(noDia(m, 0), ["e1", "e2"], "o grupo não aparece; os de dentro sim");
  const c = cartao(telaHoje(m)), e = m.r(`esc(${J(RUIM)})`);
  assert.ok(!c.includes("<img src=x") && c.includes("Filmes " + e) && c.includes(e), "o nome da lista e o texto passam por esc");
  assert.match(c, /<h2>Para relembrar<\/h2>[^]*data-ajuda="lembranca"/);
  assert.match(c, /data-acao="hj-lemb-abrir" data-id="e1">[^]*Filmes [^]*↳ Série[^]*&quot;&gt;&lt;img src=x/);
  for (const [acao, nome] of [["hj-lemb-hoje", "Fazer hoje"], ["hj-lemb-data", "Marcar data"], ["hj-lemb-nao", "Agora não"]])
    assert.match(c, new RegExp(`data-acao="${acao}" data-id="e1">${nome}</button>`), acao);
  assert.ok(!c.includes('data-id="g"') && !c.includes('data-id="s"'));
  for (const k of new Set([...c.matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]))) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), k);
  const vazio = mundo([item("t", "a", { lista: "proximas" })]);
  vazio.r("lembrarSePuder(agora())");
  assert.equal(cartao(telaHoje(vazio)), "");
});

test("Fazer hoje vira tarefa com a estrela e sai do cartão, sem outro no lugar; o Desfazer devolve", () => {
  const m = mundo(cinco());
  noDia(m, 0);
  toque(m, "hj-lemb-hoje", { id: "i1" });
  const i1 = m.it("i1");
  assert.deepEqual([i1.lista, i1.hoje, i1.colecao], ["proximas", "2026-12-21", "a"]);
  assert.equal(m.r("__brindes.at(-1)"), "Virou tarefa e entrou em Hoje. Continua em Filmes.");
  assert.deepEqual(mostrados(m), ["i2"], "não entra outro no lugar");
  assert.match(telaHoje(m), /data-secao="parahoje"|data-secao="qualquer"/);
  m.r("__desfazer()");
  assert.deepEqual([m.it("i1").lista, mostrados(m)], ["colecao", ["i1", "i2"]]);
});

test("Marcar data abre a folha Virar tarefa do item; tocar no texto abre a folha do item", () => {
  const m = mundo(cinco());
  noDia(m, 0);
  toque(m, "hj-lemb-data", { id: "i2" });
  assert.deepEqual(m.r("[folhaAtual.VT.id, folhaAtual.VT.daLista]"), ["i2", true]);
  assert.match(m.html(), /Virar tarefa/);
  m.r("fecharTodasAsFolhas()");
  toque(m, "hj-lemb-abrir", { id: "i1" });
  assert.equal(m.r("folhaAtual.lsItem"), "i1");
  assert.match(m.html(), /Item da lista/);
});

test("Agora não: sai por hoje em todos os aparelhos, sem outro no lugar, com Desfazer; amanhã a lista segue", () => {
  const m = mundo(cinco());
  noDia(m, 0);
  toque(m, "hj-lemb-nao", { id: "i1" });
  assert.deepEqual(estado(m).dispensados, ["i1"]);
  assert.deepEqual(mostrados(m), ["i2"]);
  assert.ok(!cartao(telaHoje(m)).includes('data-id="i1"'));
  assert.equal(m.r("__brindes.at(-1)"), "Fica para a próxima volta da lista.");
  const outro = mundo(cinco());  // o mesmo banco em outro aparelho
  outro.r(`PV.cfg = ${J(m.r("PV.cfg"))}; __agora = ${AGORA}`);
  assert.deepEqual(mostrados(outro), ["i2"]);
  m.r("__desfazer()");
  assert.deepEqual([estado(m).dispensados, mostrados(m)], [[], ["i1", "i2"]]);
  toque(m, "hj-lemb-nao", { id: "i1" });
  assert.deepEqual(noDia(m, 1), ["i3", "i4"], "amanhã vêm os próximos");
  assert.deepEqual(m.r('(() => { try { dispensarLembranca("i1"); return ""; } catch (e) { return e.message; } })()'), "Essa lembrança já mudou.");
});

/* ---------- fora do Registro e so o app com tela ---------- */
test("fora do Registro: a escolha do dia e o Agora não não viram linha", () => {
  const m = carregar();
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "lembranca" })'), true);
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "lista.a" })'), false);
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "itens", alvo: "lembranca" })'), false);
  const linha = (id, alvo, campos) => ({ id, tabela: "config", alvo, acao: "mudou", em: new Date(AGORA).toISOString(), feito_em: null, aparelho: "aaaa",
    titulo: null, campos, origem: "site", agente: "Mozilla/5.0 (Windows NT 10.0)", via: null, lugar: null });
  m.r(`T.rota = "memoria"; T.subs.memoria = "registro"; T.busca = ""; R.estado = "ok"; R.fim = true; R.linhas = ${J([
    linha(2, "lembranca", { lembranca: [null, { dia: "2026-12-21", ids: ["i1"], dispensados: [] }] }),
    linha(1, "agendaLigada", { agendaLigada: [false, true] })])}`);
  const h = m.r("telaRegistro()");
  assert.ok(h.includes("Ligou a Agenda"));
  assert.ok(!h.includes("Mudou uma configuração"));
});

test("só o app com tela escolhe: o aoMudarDados (logo depois do nome da lista) e a virada do dia; o MCP não", () => {
  const chamam = readdirSync(SRC).filter(a => a.endsWith(".js") && a !== "lembranca.js" && /lembrarSePuder\(/.test(ler(a)));
  assert.deepEqual(chamam, ["acoes.js"]);
  const k = AO_MUDAR.indexOf("lembrarSePuder(agora())");
  assert.ok(k > AO_MUDAR.indexOf("levarPeloNome(agora())") && k < AO_MUDAR.indexOf("desenhar();"), "depois do levarPeloNome e antes do desenho");
  assert.match(VIRADA, /gerarNaViradaDoDia\(agora\(\)\)[^]*lembrarSePuder\(agora\(\)\)[^]*desenhar\(\)/);
  for (const a of readdirSync(MCP).filter(a => a.endsWith(".mjs"))) assert.doesNotMatch(readFileSync(new URL(a, MCP), "utf8"), /lembrarSePuder/, a);
  assert.match(readFileSync(new URL("app-sem-tela.mjs", MCP), "utf8"), /filter\(\(a\) => a !== "config\.js" && a !== "acoes\.js"\)/, "o MCP não carrega o acoes.js");
});
