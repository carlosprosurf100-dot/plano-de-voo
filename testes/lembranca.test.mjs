// A lembranca no Hoje (src/lembranca.js e o cartao em src/telas-hoje.js): 2 itens de cada vez das listas com o Relembrar
// ligado, na ordem de cada lista, um a um, alternando entre as listas. Os cartoes trocam a cada abertura do app (do zero,
// ou na volta depois de 15 minutos ou mais fora). A fila fica em config.lembranca, a mesma no PC e no celular; os cartoes
// da vez e os Agora nao ficam no aparelho. Os pontos que a revisao olha: a escolha so com a leitura fresca do banco (o
// celular abre com os dados do aparelho), sem internet nada troca, e a gravacao da propria escolha nao escolhe de novo.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const SRC = new URL("../src/", import.meta.url), MCP = new URL("../mcp/", import.meta.url);
const ler = a => readFileSync(new URL(a, SRC), "utf8").replace(/\r\n/g, "\n");  // o git do Windows pode trazer CRLF
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const DIA = 864e5, MIN = 60000;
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
const mostrados = m => m.r("lembrancasDaVez().map(i => i.id)");
/* a pagina acaba de abrir: escolhe (a vez ja vem pedida) e o cartao mostra */
const primeira = m => { m.r("lembrarSePuder(agora())"); return mostrados(m); };
/* sai do app, fica min minutos fora e volta: a pagina escolhe (na nuvem, quem chama e a releitura) e o cartao mostra */
const abrirDeNovo = (m, min = 15) => {
  m.r(`lbAoMudarVisibilidade("hidden", agora()); __agora += ${min * MIN}; lbAoMudarVisibilidade("visible", agora()); lembrarSePuder(agora())`);
  return mostrados(m);
};
/* n aberturas: a primeira e as voltas depois de 15 minutos */
const aberturas = (m, n) => Array.from({ length: n }, (_, k) => (k ? abrirDeNovo(m) : primeira(m)));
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
test("uma lista de 5: dois a cada abertura, na ordem da lista; ninguém repete antes de a volta acabar", () => {
  const m = mundo(cinco());
  assert.deepEqual(aberturas(m, 5), [["i1", "i2"], ["i3", "i4"], ["i5", "i1"], ["i2", "i3"], ["i4", "i5"]]);
  assert.deepEqual(estado(m), { ultimaLista: "a", ultimos: { a: { id: "i5", caminho: [5] } } }, "no banco, só a fila");
  assert.equal(gravouLembranca(m), 5, "uma gravação por abertura");
  /* Review Focus 2: a gravacao da propria escolha volta pelo aoMudarDados, que chama de novo: nada muda */
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.equal(gravouLembranca(m), 5, "sem abertura nova, não escolhe de novo");
  assert.deepEqual(mostrados(m), ["i4", "i5"]);
});

test("volta com menos de 15 minutos mantém os cartões; com 15 ou mais, troca", () => {
  const m = mundo(cinco());
  assert.deepEqual(primeira(m), ["i1", "i2"]);
  assert.equal(m.r(`lbAoMudarVisibilidade("hidden", agora()); __agora += ${14.99 * MIN}; lbAoMudarVisibilidade("visible", agora())`), false);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual(mostrados(m), ["i1", "i2"], "14,99 minutos fora: os mesmos");
  assert.equal(m.r(`lbAoMudarVisibilidade("hidden", agora()); __agora += ${15 * MIN}; lbAoMudarVisibilidade("visible", agora())`), true);
  assert.equal(m.r("lembrarSePuder(agora())"), true);
  assert.deepEqual(mostrados(m), ["i3", "i4"], "15 minutos fora: os próximos");
  assert.equal(m.r(`__agora += ${20 * MIN}; lbAoMudarVisibilidade("visible", agora())`), false, "visible sem ter saído não conta");
  assert.deepEqual(abrirDeNovo(m, 60), ["i5", "i1"]);
});

test("alterna entre três listas: 1ª abertura A e B, 2ª C e A, 3ª B e C; desligada ou sem nada perde a vez", () => {
  const cfg = { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2), "lista.c": lista("Ideias", 3),
    "lista.d": lista("Compras", 4, false), "lista.e": lista("Vazia", 5) };
  const m = mundo([item("a1", "a"), item("a2", "a"), item("b1", "b"), item("b2", "b"), item("c1", "c"), item("c2", "c"), item("d1", "d")], cfg);
  assert.deepEqual(aberturas(m, 4), [["a1", "b1"], ["c1", "a2"], ["b2", "c2"], ["a1", "b1"]]);
  assert.equal(estado(m).ultimaLista, "b");
});

test("dois aparelhos escolhem igual: os mesmos dados em outra ordem dão o mesmo estado, abertura após abertura", () => {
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
    const vm = d ? abrirDeNovo(m) : primeira(m), vn = d ? abrirDeNovo(n) : primeira(n);
    assert.deepEqual([estado(n), vn], [estado(m), vm], "abertura " + d);
  }
  const k = mundo(dados, cfg);
  assert.deepEqual(aberturas(k, 4), [["u1", "x"], ["b1", "u1"], ["y", "b1"], ["u1", "w1"]]);
  assert.equal(k.r("escolherLembrancas(undefined).ids.join()"), "u1,x", "sem nada guardado: do começo da fileira");
});

test("PC e celular dividem a fila; cada aparelho mostra os seus cartões", () => {
  const pc = mundo(cinco()), cel = mundo(cinco());
  comPartida(pc);
  assert.deepEqual(primeira(pc), ["i1", "i2"]);
  cel.r(`PV.cfg = ${J(pc.r("PV.cfg"))}`);  // o celular abre depois e lê o banco
  assert.deepEqual(primeira(cel), ["i3", "i4"], "o celular continua de onde o PC parou");
  pc.r(`PV.cfg = ${J(cel.r("PV.cfg"))}; aoMudarDados()`);  // a fila do celular chega ao PC aberto
  assert.deepEqual(mostrados(pc), ["i1", "i2"], "os cartões do PC não mudam enquanto ele está na tela");
  assert.equal(gravouLembranca(pc), 1);
  assert.match(cartao(pc.el("palco").innerHTML), /data-id="i1"[^]*data-id="i2"/);
  assert.deepEqual(abrirDeNovo(pc), ["i5", "i1"], "na próxima abertura, o PC segue a fila do celular");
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
  for (const ids of aberturas(m, 6)) for (const id of ids) vistos.add(id);
  assert.deepEqual([...vistos].sort(), ["dentro", "fechado", "ok", "umdia"]);
});

test("o último mostrado saiu da lista: continua de onde estava, pelo lugar guardado; se ainda está nela, pelo lugar de agora", () => {
  const m = mundo(cinco(), { "lista.a": lista("Filmes", 1), "lista.b": lista("Livros", 2, false) });
  assert.deepEqual(primeira(m), ["i1", "i2"]);
  m.r('jogarForaDaLista("i2")');
  assert.deepEqual(abrirDeNovo(m), ["i3", "i4"], "foi para o lixo");
  m.r('mudarDeLista("i4", "b")');
  assert.deepEqual(abrirDeNovo(m), ["i5", "i1"], "foi para outra lista");
  const n = mundo(cinco());
  assert.deepEqual(primeira(n), ["i1", "i2"]);
  n.r('moverNaLista("i2", { antesDe: null })');  // foi para o fim da lista
  assert.deepEqual(abrirDeNovo(n), ["i1", "i3"], "depois do fim, recomeça");
});

/* o celular abre com os dados do aparelho; outro aparelho ja pode ter andado a fila. A leitura que conta e a recente
   (PV.leuEm ha menos de 30 s, bancoLidoHaPouco). */
test("espera a leitura fresca: com os dados velhos nada é gravado e o banco é lido de novo; lido, segue a fila de quem chegou antes", () => {
  const m = mundo(cinco());
  m.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = PV.frescoEm = agora() - 60000`);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual([gravouLembranca(m), m.r("__leituras"), mostrados(m)], [0, 1, []]);
  m.r("lembrarSePuder(agora())");
  assert.equal(m.r("__leituras"), 1, "uma leitura por vez");
  m.r("__agora += 31000; lembrarSePuder(agora())");
  assert.equal(m.r("__leituras"), 2, "passados 30 s, pede de novo");
  // a leitura chega: outro aparelho ja andou a fila
  const deOutro = { ultimaLista: "a", ultimos: { a: { id: "i4", caminho: [4] } } };
  m.r(`PV.cfg = Object.assign({}, PV.cfg, { lembranca: ${J(deOutro)} }); PV.leuEm = PV.frescoEm = agora()`);
  assert.equal(m.r("lembrarSePuder(agora())"), true);
  assert.deepEqual([gravouLembranca(m), mostrados(m)], [1, ["i5", "i1"]], "continua de onde o outro parou");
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

/* Review Focus 1: volta depois de 20 minutos sem internet. A releitura falha (PV.leuEm nao muda): os cartoes ficam,
   nada e gravado, e a vez continua pedida para quando o banco for lido. */
test("sem internet não troca: os cartões ficam e a troca espera a leitura", () => {
  const m = mundo(cinco());
  m.r("var __leituras = 0; Banco.nuvem = true; PV.leuEm = PV.frescoEm = agora(); Banco.atualizar = () => { __leituras++; return Promise.resolve(false); }");
  assert.deepEqual(primeira(m), ["i1", "i2"]);
  assert.deepEqual(abrirDeNovo(m, 20), ["i1", "i2"]);
  assert.deepEqual([gravouLembranca(m), m.r("__leituras"), m.r("LB.pedida")], [1, 1, true]);
  assert.match(cartao(telaHoje(m)), /data-id="i1"[^]*data-id="i2"/, "o cartão continua lá");
  m.r("PV.leuEm = PV.frescoEm = agora()");  // a internet voltou e o banco foi lido
  assert.equal(m.r("lembrarSePuder(agora())"), true);
  assert.deepEqual([mostrados(m), gravouLembranca(m), m.r("LB.pedida")], [["i3", "i4"], 2, false]);
});

/* Os cartoes da vez tambem ficam guardados no aparelho (so os ids): abrir do zero, antes de o banco ser lido, mostra os
   da ultima vez no mesmo lugar, e sem internet eles ficam a sessao inteira. */
const guardaFalsa = () => { const g = new Map(); return { getItem: k => (g.has(k) ? g.get(k) : null), setItem: (k, v) => g.set(k, String(v)) }; };
test("abrir do zero: os cartões da última vez deste aparelho ficam até a vez nova; sem internet, a sessão inteira", () => {
  const disco = guardaFalsa(), noDisco = (cfg) => mundo(cinco(), cfg, { globais: { localStorage: disco } });
  const a = noDisco(FILMES);
  assert.deepEqual(primeira(a), ["i1", "i2"]);
  toque(a, "hj-lemb-nao", { id: "i1" });
  // o app fecha e abre de novo, com o que estava no aparelho (o banco ainda nao foi lido) e sem internet
  const b = noDisco(a.r("PV.cfg"));
  b.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(false); }; PV.leuEm = PV.frescoEm = 0");
  assert.equal(b.r("lembrarSePuder(agora())"), false);
  assert.deepEqual(mostrados(b), ["i2"], "os da última vez, menos o do Agora não");
  assert.match(cartao(telaHoje(b)), /data-id="i2"/);
  assert.equal(b.r('voltarLembranca("i1")'), true, "o Desfazer também fica guardado");
  assert.deepEqual(mostrados(noDisco(a.r("PV.cfg"))), ["i1", "i2"]);
  b.r("PV.leuEm = PV.frescoEm = agora()");  // a internet voltou e o banco foi lido
  assert.equal(b.r("lembrarSePuder(agora())"), true);
  assert.deepEqual(mostrados(b), ["i3", "i4"]);
  assert.deepEqual(mostrados(noDisco(b.r("PV.cfg"))), ["i3", "i4"], "a vez nova fica guardada");
  // a guarda estragada ou cheia: comeca vazio, sem erro
  const d = mundo(cinco(), FILMES, { globais: { localStorage: { getItem: () => "{x", setItem: () => { throw new Error("cheio"); } } } });
  assert.deepEqual([mostrados(d), primeira(d)], [[], ["i1", "i2"]]);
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
  // volta depois de 20 minutos com a leitura velha: pede uma; ela volta cortada (o aoMudarDados) e escolhe
  m.r("Banco.atualizar = () => { __leituras++; PV.leuEm = agora(); PV.frescoEm = 0; lembrarSePuder(agora()); return Promise.resolve(true); }");
  assert.deepEqual([abrirDeNovo(m, 20), m.r("__leituras")], [["i3", "i4"], 1]);
  for (const passo of [31000, 10 * MIN]) m.r(`__agora += ${passo}; lembrarSePuder(agora()); levarPeloNome(agora())`);
  assert.equal(m.r("__leituras"), 1, "escolhida, nada mais lê o banco");
});

test("a virada do dia com o app aberto não troca os cartões", () => {
  const m = mundo(cinco());
  comPartida(m);
  m.r(`__agora = ${new Date(2026, 11, 21, 23, 59).getTime()}; aoMudarDados()`);
  assert.deepEqual(mostrados(m), ["i1", "i2"]);
  m.r(`__agora = ${new Date(2026, 11, 22, 0, 1).getTime()}`);
  m.r(VIRADA);
  assert.deepEqual([mostrados(m), gravouLembranca(m)], [["i1", "i2"], 1]);
  assert.match(cartao(m.el("palco").innerHTML), /data-id="i1"[^]*data-id="i2"/);
});

test("sem candidato não grava; o item guardado depois aparece", () => {
  const m = mundo([item("feito", "a", { feitoEm: AGORA - DIA })]);
  assert.equal(m.r("escolherLembrancas(PV.cfg.lembranca)"), null);
  assert.equal(m.r("lembrarSePuder(agora())"), false);
  assert.deepEqual([gravouLembranca(m), m.r("PV.cfg.lembranca === undefined"), cartao(telaHoje(m))], [0, true, ""]);
  m.r("__agora += 3 * 36e5");
  m.r('guardarNaLista("a", [{ titulo: "Duna" }])');
  assert.equal(m.r("lembrarSePuder(agora())"), true, "a vez continuou pedida");
  assert.deepEqual(m.r("lembrancasDaVez().map(i => i.titulo)"), ["Duna"]);
  assert.match(cartao(telaHoje(m)), /Duna/);
});

/* Review Focus 5: um aparelho ainda na 4.9 gravou { dia, ids, dispensados, ultimaLista, ultimos }. */
test("dados da 4.9: segue a fila deles e regrava só os dois campos", () => {
  const m = mundo(cinco());
  m.r(`PV.cfg.lembranca = ${J({ dia: "2026-12-21", ids: ["i1", "i2"], dispensados: ["i1"], ultimaLista: "a", ultimos: { a: { id: "i2", caminho: [2] } } })}`);
  assert.deepEqual(primeira(m), ["i3", "i4"]);
  assert.deepEqual(estado(m), { ultimaLista: "a", ultimos: { a: { id: "i4", caminho: [4] } } });
});

/* ---------- o cartao ---------- */
test("o cartão no Hoje: o nome da lista, o de cima, o texto e os três botões, com esc; nada para lembrar, nada de cartão", () => {
  const m = mundo([item("g", "a", { titulo: "Série" }), item("e1", "a", { titulo: RUIM, dentroDe: "g" }), item("e2", "a", { titulo: "Episódio 2", dentroDe: "g" }),
    item("s", "a", { titulo: "Solto" })], { "lista.a": lista("Filmes " + RUIM, 1) });
  assert.deepEqual(primeira(m), ["e1", "e2"], "o grupo não aparece; os de dentro sim");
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
  primeira(m);
  toque(m, "hj-lemb-hoje", { id: "i1" });
  const i1 = m.it("i1");
  assert.deepEqual([i1.lista, i1.hoje, i1.colecao], ["proximas", "2026-12-21", "a"]);
  assert.equal(m.r("__brindes.at(-1)"), "Virou tarefa e entrou em Hoje. Continua em Filmes.");
  assert.deepEqual(mostrados(m), ["i2"], "não entra outro no lugar");
  assert.match(telaHoje(m), /data-secao="avulsas"[\s\S]*class="ficha" data-id="i1"/, "entrou nas Tarefas avulsas");
  m.r("__desfazer()");
  assert.deepEqual([m.it("i1").lista, mostrados(m)], ["colecao", ["i1", "i2"]]);
});

test("Marcar data abre a folha Virar tarefa do item; tocar no texto abre a folha do item", () => {
  const m = mundo(cinco());
  primeira(m);
  toque(m, "hj-lemb-data", { id: "i2" });
  assert.deepEqual(m.r("[folhaAtual.VT.id, folhaAtual.VT.daLista]"), ["i2", true]);
  assert.match(m.html(), /Virar tarefa/);
  m.r("fecharTodasAsFolhas()");
  toque(m, "hj-lemb-abrir", { id: "i1" });
  assert.equal(m.r("folhaAtual.lsItem"), "i1");
  assert.match(m.html(), /Item da lista/);
});

/* Review Focus 4: o Desfazer de um Agora nao que chega depois de uma vez nova nao ressuscita o cartao velho. */
test("Agora não: sai desta tela, sem outro no lugar, com Desfazer; na próxima abertura vêm os próximos", () => {
  const m = mundo(cinco());
  primeira(m);
  toque(m, "hj-lemb-nao", { id: "i1" });
  assert.deepEqual(mostrados(m), ["i2"]);
  assert.ok(!cartao(telaHoje(m)).includes('data-id="i1"'));
  assert.deepEqual(estado(m), { ultimaLista: "a", ultimos: { a: { id: "i2", caminho: [2] } } }, "não vai para o banco");
  assert.equal(gravouLembranca(m), 1);
  assert.equal(m.r("__brindes.at(-1)"), "Fica para a próxima volta da lista.");
  m.r("__desfazer()");
  assert.deepEqual(mostrados(m), ["i1", "i2"]);
  toque(m, "hj-lemb-nao", { id: "i1" });
  assert.deepEqual(abrirDeNovo(m), ["i3", "i4"], "na próxima abertura vêm os próximos");
  assert.equal(m.r('(() => { try { dispensarLembranca("i1"); return ""; } catch (e) { return e.message; } })()'), "Essa lembrança já mudou.");
  assert.equal(m.r('voltarLembranca("i1")'), false);
  m.r("__desfazer()");  // o Desfazer do Agora nao de antes, tocado depois da troca
  assert.deepEqual([mostrados(m), m.r("__brindes.at(-1)")], [["i3", "i4"], "Isso já mudou. Nada foi desfeito."]);
});

/* ---------- fora do Registro e so o app com tela ---------- */
test("fora do Registro: a fila da lembrança não vira linha", () => {
  const m = carregar();
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "lembranca" })'), true);
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "lista.a" })'), false);
  assert.equal(m.r('linhaDoRegistroEscondida({ tabela: "itens", alvo: "lembranca" })'), false);
  const linha = (id, alvo, campos) => ({ id, tabela: "config", alvo, acao: "mudou", em: new Date(AGORA).toISOString(), feito_em: null, aparelho: "aaaa",
    titulo: null, campos, origem: "site", agente: "Mozilla/5.0 (Windows NT 10.0)", via: null, lugar: null });
  m.r(`T.rota = "memoria"; T.subs.memoria = "registro"; T.busca = ""; R.estado = "ok"; R.fim = true; R.linhas = ${J([
    linha(2, "lembranca", { lembranca: [null, { ultimaLista: "a", ultimos: { a: { id: "i1", caminho: [1] } } }] }),
    linha(1, "agendaLigada", { agendaLigada: [false, true] })])}`);
  const h = m.r("telaRegistro()");
  assert.ok(h.includes("Ligou a Agenda"));
  assert.ok(!h.includes("Mudou uma configuração"));
});

test("só o app com tela escolhe: o aoMudarDados (logo depois do nome da lista) e a volta para a tela; a virada do dia e o MCP não", () => {
  const chamam = readdirSync(SRC).filter(a => a.endsWith(".js") && a !== "lembranca.js" && /lembrarSePuder\(/.test(ler(a)));
  assert.deepEqual(chamam, ["acoes.js"]);
  const k = AO_MUDAR.indexOf("lembrarSePuder(agora())");
  assert.ok(k > AO_MUDAR.indexOf("levarPeloNome(agora())") && k < AO_MUDAR.indexOf("desenhar();"), "depois do levarPeloNome e antes do desenho");
  assert.doesNotMatch(VIRADA, /lembrarSePuder/, "a virada do dia não troca os cartões");
  const partida = pedaco("(function iniciar()", "\n})();"), tela = partida.indexOf("lbAoMudarVisibilidade(document.visibilityState, agora())");
  assert.ok(tela > 0 && tela < partida.indexOf("if (Banco.nuvem) {"), "o ouvinte da tela antes do da nuvem");
  for (const a of readdirSync(MCP).filter(a => a.endsWith(".mjs"))) assert.doesNotMatch(readFileSync(new URL(a, MCP), "utf8"), /lembrarSePuder/, a);
  assert.match(readFileSync(new URL("app-sem-tela.mjs", MCP), "utf8"), /filter\(\(a\) => a !== "config\.js" && a !== "acoes\.js"\)/, "o MCP não carrega o acoes.js");
});

/* ---------- os textos ---------- */
test("os textos falam de abertura, não de dia", () => {
  const m = carregar();
  const lembranca = m.r("AJUDA.lembranca[1]"), relembrar = m.r("AJUDA.relembrar[1]");
  assert.match(lembranca, /15 minutos/);
  for (const t of [lembranca, relembrar]) assert.doesNotMatch(t, /por dia/);
  assert.ok(!ler("telas-listas.js").includes("itens por dia"), "o aviso ao ligar o Relembrar");
  const mcp = readFileSync(new URL("ferramentas-listas.mjs", MCP), "utf8");
  assert.ok(!mcp.includes("por dia no total") && mcp.includes("a cada abertura"), "a descrição do relembrar no MCP");
});
