// A tela das listas (src/telas-listas.js): Memoria › Listas (a primeira parte da aba) e Acoes › Um dia, que mostram a
// mesma telaDaLista. Os quatro formatos sobre os mesmos itens, o cabecalho (Relembrar e o menu), a linha de baixo, as
// colunas, apagar a lista, ticar, arrastar e as setas, o conteudo estranho e a lista lembrada no aparelho.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM, esc as escala } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const COLS = [{ id: "a", nome: "Quero ver" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Visto" }];
const CFG = { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: COLS, criada: 1 },
  "lista.g": { nome: "Ideias", ordem: 2, ver: "lista", relembrar: false, colunas: COLS, criada: 1 } };
const item = (id, mais = {}) => Object.assign({ id, titulo: "T " + id, lista: "colecao", colecao: "f", plano: null, escala: null }, mais);
/* sete itens em Filmes: dois dentro de outro, um ticado, uma tarefa e um plano */
const SETE = [
  item("x1", { titulo: "Interestelar", ordemLista: 1 }),
  item("x2", { titulo: "A Chegada", ordemLista: 2, coluna: "b" }),
  item("x3", { titulo: "Duna", dentroDe: "x2", ordemLista: 1 }),
  item("x4", { titulo: "Duna 2", dentroDe: "x2", ordemLista: 2 }),
  item("x5", { titulo: "Já visto", ordemLista: 3, feitoEm: AGORA - 1000 }),
  item("x6", { titulo: "Ver no cinema", ordemLista: 4, lista: "proximas" }),
  item("x7", { titulo: "Maratona", ordemLista: 5, lista: "origem", plano: "p1", antes: { lista: "colecao" } }),
];
const PLANOS = [{ id: "p1", origem: "x7", estado: "em_voo", escalas: [escala("e1"), escala("e2")] }];
function mundo(itens = SETE, { cfg = CFG, globais = {} } = {}) {
  const m = carregar({ agoraEm: AGORA, itens, planos: PLANOS, globais });
  m.r(`PV.cfg = ${J(cfg)}; T.busca = ""`);
  return m;
}
const tela = m => m.r('(T.rota = "memoria", telaMemoria())');
const daLista = (m, id = "f") => m.r(`telaDaLista(${J(id)})`);
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const ids = h => [...new Set([...h.matchAll(/data-id="([^"]+)"/g)].map(x => x[1]))].sort();
const emOrdem = (h, ...ts) => { let p = -1; for (const x of ts) { const k = h.indexOf(x, p + 1); assert.ok(k > p, `"${x}" fora de ordem ou ausente`); p = k; } };
const ver = (m, v, id = "f") => { m.r(`PV.cfg[${J("lista." + id)}] = Object.assign({}, PV.cfg[${J("lista." + id)}], { ver: ${J(v)} })`); return daLista(m, id); };
const naLista = (m, id = "f") => m.r(`itensDaLista(${J(id)}).map(i => i.id)`);
/* a coluna do kanban: o trecho do html da secao dela */
const coluna = (h, c) => { const k = h.indexOf(`<section class="ls-col" data-coluna="${c}"`); assert.ok(k > 0, "coluna " + c); const fim = h.indexOf('<section class="ls-col"', k + 1); return h.slice(k, fim < 0 ? undefined : fim); };

test("Listas é a primeira parte da Memória e abre sozinha; a busca filtra a lista aberta sem refazer o campo", () => {
  const m = mundo();
  assert.equal(m.r("T.subs.memoria"), "listas", "a parte de fabrica");
  const h = tela(m);
  emOrdem(h, 'data-acao="memoria-sub" data-v="listas" aria-pressed="true">Listas', 'data-v="anotacoes" aria-pressed="false">Anotações',
    'id="mem-busca"', 'id="mem-corpo"', 'data-acao="ls-abrir" data-v="umdia" aria-pressed="true">Um dia', 'data-v="f" aria-pressed="false">Filmes', 'data-acao="ls-nova"');
  assert.match(h, /placeholder="Procurar na lista…"/);
  m.r('T.subs.memoria = "nada disso"');
  assert.match(tela(m), /data-v="listas" aria-pressed="true"/, "parte desconhecida vale como Listas");
  toque(m, "ls-abrir", { v: "f" });
  assert.equal(m.r("lsAberta()"), "f");
  assert.match(tela(m), /<h2>Filmes<\/h2>/);
  const desenhos = m.r("__desenhou");
  m.noDocumento("input", { target: { id: "mem-busca", value: "DUNA" } });
  const corpo = m.el("mem-corpo").innerHTML;
  assert.ok(corpo.includes('data-id="x3"') && corpo.includes('data-id="x4"'));
  assert.ok(corpo.includes('data-id="x2"'), "o de cima aparece, para dar o contexto");
  for (const id of ["x1", "x5", "x6", "x7"]) assert.ok(!corpo.includes(`data-id="${id}"`), id);
  assert.ok(!corpo.includes('id="mem-busca"'), "o campo da busca fica fora do que e refeito");
  assert.equal(m.r("__desenhou"), desenhos, "a pagina nao e refeita enquanto ele digita");
  m.noDocumento("input", { target: { id: "mem-busca", value: "zzz" } });
  assert.ok(m.el("mem-corpo").innerHTML.includes("Nenhum item com esse texto."));
});

test("os quatro formatos mostram os mesmos itens, e trocar de formato só grava o formato da lista", () => {
  const m = mundo();
  const itensAntes = m.r("__gravou.length");
  let primeiro = null;
  for (const v of ["lista", "tick", "quadro", "arvore"]) {
    const antes = m.r('listaPorId("f")'), cfgAntes = m.r("__cfg.length");
    toque(m, "ls-formato", { lista: "f", v });
    const depois = m.r('listaPorId("f")');
    assert.equal(m.r("__cfg.length"), cfgAntes + 1, v);
    assert.deepEqual(Object.keys(m.r("__cfg")[cfgAntes]), ["lista.f"], v);
    assert.deepEqual(Object.assign({}, depois, { ver: antes.ver }), antes, "so o formato muda: " + v);
    assert.equal(depois.ver, v);
    const h = daLista(m);
    assert.ok(h.includes(`data-acao="ls-formato" data-lista="f" data-v="${v}" aria-pressed="true"`), v);
    if (!primeiro) primeiro = ids(h);
    else assert.deepEqual(ids(h), primeiro, v);
  }
  assert.deepEqual(primeiro, ["x1", "x2", "x3", "x4", "x5", "x6", "x7"]);
  assert.equal(m.r("__gravou.length"), itensAntes, "nenhum item gravado");
  assert.deepEqual(m.r("__brindes"), [], "trocar de formato nao e uma mudanca para desfazer");
});

test("lista sem caixa; tick com os ticados no fim, recolhidos e contados; kanban por coluna; organograma recolhe só na tela", () => {
  const m = mundo();
  /* lista: so os textos, os de dentro no grupo do de cima */
  let h = ver(m, "lista");
  assert.ok(!h.includes('data-acao="ls-ticar"') && !/class="caixa/.test(h), "sem a caixa");
  emOrdem(h, 'data-id="x1"', 'data-id="x2"', 'data-solta="lista-ordem:x2"', 'data-id="x3"', 'data-id="x4"', 'data-id="x5"', 'data-id="x6"', 'data-id="x7"');
  assert.match(h, /<span class="etq ceu">tarefa<\/span>/, "a marca do que ele virou");
  assert.match(h, /<span class="etq mag">plano de voo · \d+%<\/span>/);
  /* tick: os ticados no fim, numa dobra fechada, com a contagem */
  h = ver(m, "tick");
  assert.ok(h.includes('data-acao="ls-ticar" data-lista="f" data-id="x1"'));
  const fim = h.indexOf('class="dobra ls-ticados"');
  assert.ok(fim > 0 && h.indexOf('data-id="x5"') > fim, "o ticado no fim");
  for (const id of ["x1", "x2", "x3", "x4", "x6", "x7"]) assert.ok(h.indexOf(`data-id="${id}"`) < fim, id);
  assert.match(h, /<details class="dobra ls-ticados"><summary data-acao="ls-ticados" data-lista="f"><span class="dobra-titulo">Ticados<span class="conta">1<\/span>/);
  toque(m, "ls-ticados", { lista: "f" });
  assert.match(daLista(m), /<details class="dobra ls-ticados" open>/, "abre e fecha so na tela");
  /* kanban: uma coluna por etapa, com a contagem; o de dentro mostra o de cima; o ticado na ultima */
  h = ver(m, "quadro");
  const a = coluna(h, "a"), b = coluna(h, "b"), c = coluna(h, "c");
  assert.match(a, /<h3>Quero ver<\/h3><span class="conta mono">5<\/span>/);
  for (const id of ["x1", "x3", "x4", "x6", "x7"]) assert.ok(a.includes(`data-id="${id}"`), id);
  assert.ok(b.includes('<span class="conta mono">1</span>') && b.includes('data-id="x2"'));
  assert.ok(c.includes('<span class="conta mono">1</span>') && c.includes('data-id="x5"'), "o ticado na ultima");
  assert.match(a, /data-id="x3"><span class="de-mae">↳ A Chegada<\/span><span class="titulo">Duna<\/span>/, "o de dentro mostra o nome do de cima");
  assert.ok(h.includes('class="ls-quadro"'), "o kanban rola de lado na propria caixa");
  /* organograma: cada ramo recolhe; o recolhido fica so na tela */
  h = ver(m, "arvore");
  assert.ok(h.includes('class="ls-arvore"') && h.includes('data-id="x3"'));
  assert.match(h, /data-acao="ls-ramo" data-id="x2" aria-expanded="true"/);
  const escritas = m.r("__gravou.length + __cfg.length");
  toque(m, "ls-ramo", { id: "x2" });
  h = daLista(m);
  assert.ok(!h.includes('data-id="x3"') && !h.includes('data-id="x4"') && h.includes('data-id="x2"'));
  assert.match(h, /data-acao="ls-ramo" data-id="x2" aria-expanded="false"/);
  assert.equal(m.r("__gravou.length + __cfg.length"), escritas, "recolher nao grava nada");
  toque(m, "ls-ramo", { id: "x2" });
  assert.ok(daLista(m).includes('data-id="x3"'));
  for (const k of ["listas", "relembrar", "formatos", "colunas", "organograma"]) assert.ok(m.r(`AJUDA[${J(k)}] && AJUDA[${J(k)}][1].length > 60`), "ajuda " + k);
  assert.ok(h.includes('data-ajuda="organograma"'));
  assert.ok(ver(m, "quadro").includes('data-ajuda="colunas"') && ver(m, "lista").includes('data-ajuda="formatos"') && daLista(m).includes('data-ajuda="relembrar"'));
});

test("linha de baixo: Enter guarda e o campo fica pronto; Enter duplo guarda uma vez; colar 3 linhas pergunta 3 itens ou 1", () => {
  const m = mundo([]);
  m.r("var __campo = null");
  const forma = t => `({ dataset: { lista: "f" }, querySelector: () => (__campo = { value: ${J(t)} }) })`;
  const h0 = daLista(m);
  assert.match(h0, /<form class="rapido ls-linha" data-form="ls-guardar" data-lista="f" autocomplete="off"><input type="text" id="ls-novo" name="t" data-lista="f"/);
  m.r(`FORMS["ls-guardar"](${forma("Interestelar")})`);
  assert.deepEqual(m.r('itensDaLista("f").map(i => [i.titulo, i.lista, i.colecao])'), [["Interestelar", "colecao", "f"]]);
  assert.equal(m.r("__campo.value"), "", "o campo fica vazio, pronto para o proximo");
  assert.match(daLista(m), /id="ls-novo"[^>]*value=""/);
  assert.equal(m.r("__brindes").at(-1), "Guardado em Filmes.");
  m.r(`FORMS["ls-guardar"](${forma("Interestelar")})`);  // o mesmo Enter de novo, logo em seguida
  assert.equal(m.r('itensDaLista("f").length'), 1, "Enter duplo guarda uma vez");
  m.semTrava();
  m.r(`FORMS["ls-guardar"](${forma("Duna")})`);
  assert.deepEqual(m.r('itensDaLista("f").map(i => i.titulo)'), ["Interestelar", "Duna"]);
  m.r("__desfazer()");
  assert.deepEqual(m.r('itensDaLista("f").map(i => i.titulo)'), ["Interestelar"], "o Desfazer tira o guardado");
  m.semTrava();
  m.r(`FORMS["ls-guardar"](${forma("   ")})`);
  assert.equal(m.r('itensDaLista("f").length'), 1, "vazio nao guarda");
  /* colar varias linhas: a mesma pergunta do + */
  let parou = 0;
  const colar = (texto, valor = "") => m.noDocumento("paste", { target: { id: "ls-novo", value: valor, selectionStart: valor.length, selectionEnd: valor.length, dataset: { lista: "f" } },
    clipboardData: { types: ["text/plain"], getData: () => texto }, preventDefault() { parou++; } });
  colar("Uma linha so");
  assert.equal(parou, 0, "uma linha: o campo cola sozinho");
  colar("Um\nDois\n\n  Três  ");
  assert.equal(parou, 1);
  assert.match(m.html(), /Várias linhas/);
  assert.match(m.html(), /3 itens ou 1\?/);
  toque(m, "ls-linhas-n");
  assert.deepEqual(m.r('itensDaLista("f").map(i => i.titulo)'), ["Interestelar", "Um", "Dois", "Três"]);
  assert.equal(m.r("folhaAtual"), null);
  colar("Ver\ncom calma", "Filme: ");
  toque(m, "ls-linhas-1");
  const ultimo = m.r('itensDaLista("f").at(-1)');
  assert.deepEqual([ultimo.titulo, ultimo.nota], ["Filme: Ver", "com calma"], "1 item: a primeira linha e o titulo, o resto e a nota");
});

test("cabeçalho: Relembrar liga e desliga; o menu tem renomear, colunas, mover na fileira e apagar; Um dia não se renomeia nem se apaga", () => {
  const m = mundo();
  assert.match(daLista(m), /<button type="button" class="bt ls-relembrar" data-acao="ls-relembrar" data-lista="f" aria-pressed="false">/);
  toque(m, "ls-relembrar", { lista: "f" });
  assert.equal(m.r('listaPorId("f").relembrar'), true);
  assert.match(daLista(m), /data-acao="ls-relembrar" data-lista="f" aria-pressed="true">.*Relembrar: ligado/);
  assert.match(m.r("__brindes").at(-1), /^Relembrar ligado/);
  m.r("__desfazer()");
  assert.equal(m.r('listaPorId("f").relembrar'), false, "Desfazer");
  toque(m, "ls-menu", { lista: "f" });
  const menu = m.html();
  for (const a of ["ls-renomear", "ls-colunas", "ls-fileira", "ls-apagar"]) assert.ok(menu.includes(`data-acao="${a}" data-lista="f"`), a);
  m.r("fecharFolha()");
  toque(m, "ls-menu", { lista: "umdia" });
  const um = m.html();
  assert.ok(!um.includes("ls-renomear") && !um.includes("ls-apagar"), "Um dia nao muda de nome nem se apaga");
  assert.ok(um.includes('data-acao="ls-colunas" data-lista="umdia"') && um.includes('data-acao="ls-fileira" data-lista="umdia"'));
  m.r("fecharTodasAsFolhas()");
  /* renomear: o nome repetido e recusado com a mensagem, e a folha fica aberta */
  toque(m, "ls-renomear", { lista: "f" });
  assert.match(m.html(), /<input type="text" id="ls-nome"[^>]*value="Filmes"/);
  m.preencher({ "ls-nome": "ideias" });
  m.r('FORMS["ls-nome"]()');
  assert.match(m.r("__brindes").at(-1), /Já existe a lista “Ideias”/);
  assert.ok(m.html().includes('id="ls-nome"'), "a folha continua aberta");
  m.preencher({ "ls-nome": "Cinema" });
  m.semTrava();
  m.r('FORMS["ls-nome"]()');
  assert.equal(m.r('listaPorId("f").nome'), "Cinema");
  assert.equal(m.r("folhaAtual"), null);
  m.r("__desfazer()");
  assert.equal(m.r('listaPorId("f").nome'), "Filmes");
  /* mover na fileira */
  toque(m, "ls-fileira", { lista: "g", dir: -1 });
  assert.deepEqual(m.r("listasCompletas().map(l => l.id)"), ["umdia", "g", "f"]);
  toque(m, "ls-fileira", { lista: "umdia", dir: -1 });
  assert.deepEqual(m.r("listasCompletas().map(l => l.id)"), ["umdia", "g", "f"], "na ponta nao anda");
  /* + Lista: cria e abre */
  toque(m, "ls-nova");
  m.preencher({ "ls-nome": "Links de estudo" });
  m.semTrava();
  m.r('FORMS["ls-nome"]()');
  const nova = m.r('listasCompletas().find(l => l.nome === "Links de estudo")');
  assert.ok(nova && m.r("lsAberta()") === nova.id, "a lista nova ja abre");
  assert.equal(m.r("__brindes").at(-1), "Criou a lista Links de estudo.");
});

test("apagar lista com itens pergunta: lixo ou outra lista; a vazia pergunta uma vez só", () => {
  const m = mundo([...SETE, item("y1", { colecao: "g" })], { cfg: Object.assign({}, CFG, { "lista.v": { nome: "Vazia", ordem: 3, colunas: COLS } }) });
  toque(m, "ls-apagar", { lista: "f" });
  const h = m.html();
  assert.match(h, /7 itens/);
  assert.ok(h.includes('data-acao="ls-apagar-para" data-para="lixo"') && h.includes('data-para="g"') && h.includes('data-para="umdia"') && !h.includes('data-para="f"'));
  toque(m, "ls-apagar-para", { para: "g" });
  assert.equal(m.r('listaPorId("f")'), null);
  assert.equal(m.r("folhaAtual"), null);
  assert.deepEqual(naLista(m, "g").slice().sort(), ["x1", "x2", "x3", "x4", "x5", "x6", "x7", "y1"]);
  assert.match(m.r("__brindes").at(-1), /Filmes/);
  m.r("__desfazer()");
  assert.ok(m.r('listaPorId("f")'), "Desfazer devolve a lista");
  assert.deepEqual(naLista(m, "f").slice().sort(), ["x1", "x2", "x3", "x4", "x5", "x6", "x7"]);
  /* para o lixo: o so item vai; a tarefa e o plano so perdem a ligacao */
  toque(m, "ls-apagar", { lista: "f" });
  toque(m, "ls-apagar-para", { para: "lixo" });
  assert.equal(m.r('listaPorId("f")'), null);
  assert.equal(m.it("x6").lista, "proximas");
  /* a vazia: uma pergunta so */
  toque(m, "ls-apagar", { lista: "v" });
  assert.match(m.html(), /Apagar a lista “Vazia”\?/);
  assert.ok(!m.html().includes("ls-apagar-para"));
  toque(m, "confirmar-ok");
  assert.equal(m.r('listaPorId("v")'), null);
  assert.equal(m.r("folhaAtual"), null, "nenhuma segunda pergunta");
  toque(m, "ls-apagar", { lista: "umdia" });
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").at(-1), "A lista Um dia não se apaga.");
});

test("colunas: renomear, juntar até 6, tirar até 2, mudar a ordem; a tela diz que a última é a dos feitos", () => {
  const m = mundo();
  toque(m, "ls-colunas", { lista: "f" });
  let h = m.html();
  assert.match(h, /A última coluna é a dos feitos/);
  assert.ok(h.includes('data-ajuda="colunas"'));
  emOrdem(h, 'id="ls-col-0" value="Quero ver"', 'id="ls-col-1" value="Vendo"', 'id="ls-col-2" value="Visto"');
  m.preencher({ "ls-col-0": "Ideia", "ls-col-1": "Vendo", "ls-col-2": "Visto" });
  for (let k = 0; k < 4; k++) toque(m, "ls-col-mais");
  h = m.html();
  assert.ok(h.includes('id="ls-col-5"') && !h.includes('id="ls-col-6"'), "no maximo 6");
  assert.match(h, /data-acao="ls-col-mais" disabled/);
  assert.match(h, /id="ls-col-0" value="Ideia"/, "o que ele escreveu fica");
  for (let k = 0; k < 5; k++) toque(m, "ls-col-tirar", { k: 2 });
  h = m.html();
  assert.ok(h.includes('id="ls-col-1"') && !h.includes('id="ls-col-2"'), "no minimo 2");
  assert.match(h, /data-acao="ls-col-tirar" data-k="0" aria-label="[^"]*" disabled/);
  toque(m, "ls-col-mover", { k: 0, dir: 1 });
  emOrdem(m.html(), 'id="ls-col-0" value="Vendo"', 'id="ls-col-1" value="Ideia"');
  m.preencher({ "ls-col-0": "Vendo", "ls-col-1": "Já vi" });
  m.semTrava();
  m.r('FORMS["ls-colunas"]()');
  const cols = m.r('listaPorId("f").colunas');
  assert.deepEqual(cols.map(c => c.nome), ["Vendo", "Já vi"]);
  assert.deepEqual(cols.map(c => c.id), ["b", "a"], "a coluna mantem o id: os itens dela continuam nela");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").at(-1), "Colunas salvas.");
  m.r("__desfazer()");
  assert.deepEqual(m.r('listaPorId("f").colunas.map(c => c.nome)'), ["Quero ver", "Vendo", "Visto"]);
});

test("Um dia em Ações desenha a tela da lista; a linha guarda em Um dia; o item com passos mostra 2 passos", () => {
  const m = carregar({ agoraEm: AGORA, itens: [
    { id: "talvez", titulo: "Velejar", lista: "umdia", plano: null, escala: null },
    { id: "ft1", titulo: "Curso", lista: "umdia", pai: "talvez", ordem: 0, plano: null, escala: null },
    { id: "ft2", titulo: "Barco", lista: "umdia", pai: "talvez", ordem: 1, plano: null, escala: null }] });
  m.r('PV.cfg = {}; T.rota = "acoes"; T.subs.acoes = "umdia"');
  const h = m.r("telaAcoes()");
  assert.ok(h.includes(m.r('telaDaLista("umdia")')), "a mesma tela da lista Um dia");
  assert.ok(h.includes('data-id="talvez"') && !h.includes('data-id="ft1"'), "os passos nao sao itens da lista");
  assert.match(h, /<span class="etq">2 passos<\/span>/);
  assert.ok(h.includes('data-ajuda="umdia"'));
  m.r('FORMS["ls-guardar"]({ dataset: { lista: "umdia" }, querySelector: () => ({ value: "Aprender a velejar" }) })');
  const novo = m.r('[...PV.itens.values()].find(i => i.titulo === "Aprender a velejar")');
  assert.equal(novo.lista, "umdia");
  assert.ok(!novo.colecao, "Um dia continua a linha de sempre");
  m.semTrava();
  m.r('FORMS.umdia({ querySelector: () => ({ value: "Pela linha antiga" }) })');
  assert.equal(m.r('[...PV.itens.values()].find(i => i.titulo === "Pela linha antiga").lista'), "umdia");
});

test("ticar uma tarefa ou um item de Um dia conclui pelo app; o resto tica na lista", () => {
  const m = mundo([...SETE, { id: "u1", titulo: "Um dia isso", lista: "umdia", plano: null, escala: null }]);
  m.r(`var __conc = [], __tic = []; ACOES.concluir = d => { __conc.push(d.id); };
    { const real = ticarItemDaLista; ticarItemDaLista = (id, t, ms) => { __tic.push([id, t]); return real(id, t, ms); }; }`);
  toque(m, "ls-ticar", { lista: "f", id: "x6" });
  toque(m, "ls-ticar", { lista: "umdia", id: "u1" });
  assert.deepEqual(m.r("__conc"), ["x6", "u1"], "milhas, sequencia e animacao: as de sempre");
  assert.deepEqual(m.r("__tic"), []);
  toque(m, "ls-ticar", { lista: "f", id: "x1" });
  assert.deepEqual(m.r("__tic"), [["x1", true]]);
  assert.ok(m.it("x1").feitoEm, "so o feitoEm");
  assert.equal(m.it("x1").lista, "colecao");
  assert.equal(m.r("__brindes").at(-1), "Ticado.");
  m.r("__desfazer()");
  assert.equal(m.it("x1").feitoEm, null);
  toque(m, "ls-ticar", { lista: "f", id: "x5" });
  assert.deepEqual(m.r("__tic").at(-1), ["x5", false], "desticar");
  assert.equal(m.it("x5").feitoEm, null);
  toque(m, "ls-ticar", { lista: "f", id: "x7" });
  assert.equal(m.r("__brindes").at(-1), "Ele fica ticado quando o plano pousar.");
  /* levar para a ultima coluna e ticar: a tarefa tambem conclui pelo app */
  toque(m, "ls-coluna", { lista: "f", id: "x6", col: "c" });
  assert.deepEqual(m.r("__conc"), ["x6", "u1", "x6"]);
});

test("a vez feita de uma repetição: nem a caixa, nem o botão do cartão, nem soltar no Feito a reabrem (o concluir de verdade)", () => {
  const SERIE = { "serie.s1": { regra: { tipo: "dia" }, modelo: {}, datas: {}, inicio: "2026-12-01", ate: null, geradaAte: "2026-12-21" } };
  const m = mundo([...SETE, item("rv", { titulo: "Regar as plantas", lista: "feito", feitoEm: AGORA - 1000, coluna: "a", serie: { id: "s1", data: "2026-12-21" } })],
    { cfg: Object.assign({}, CFG, SERIE) });
  assert.equal(m.r('ticadoNaLista(PV.itens.get("rv"))'), false, "a repeticao segue: a vez feita nao conta como ticada");
  assert.ok(coluna(ver(m, "quadro"), "a").includes('data-id="rv"'));
  assert.equal(m.r("ACOES.concluir === hjConcluir"), true, "sem substituto: o concluir de verdade");
  const intacta = (como) => {
    assert.equal(m.it("rv").feitoEm, AGORA - 1000, como + ": a vez feita continua feita");
    assert.equal(m.it("rv").lista, "feito", como);
    assert.equal(m.r("__brindes").at(-1), "Esta vez já foi feita. A repetição segue.", como);
  };
  const antes = m.r("__gravou.length");
  toque(m, "ls-coluna", { lista: "f", id: "rv", col: "c" });
  intacta("o botão do cartão");
  m.r("__brindes.length = 0");
  ver(m, "quadro");
  m.semTrava();
  m.r('aoSoltar("lista-coluna:c", "rv", null)');
  intacta("soltar no Feito");
  m.r("__brindes.length = 0");
  toque(m, "ls-ticar", { lista: "f", id: "rv" });
  intacta("a caixa do tick");
  assert.equal(m.r("__gravou.length"), antes, "nada gravado");
  /* levar para uma coluna do meio continua valendo: nao conclui nem reabre */
  toque(m, "ls-coluna", { lista: "f", id: "rv", col: "b" });
  assert.equal(m.it("rv").coluna, "b");
  assert.equal(m.it("rv").feitoEm, AGORA - 1000);
});

test("arrastar: as zonas lista-ordem e lista-coluna, só com itens da lista aberta; setas e botões do cartão dão o mesmo que arrastar", () => {
  const m = mundo([...SETE, item("y1", { colecao: "g" })]);
  let h = ver(m, "lista");
  assert.ok(h.includes('data-solta="lista-ordem:raiz"') && h.includes('data-solta="lista-ordem:x2"') && h.includes('data-arrasta="x3"'));
  h = ver(m, "quadro");
  for (const c of ["a", "b", "c"]) assert.ok(h.includes(`data-solta="lista-coluna:${c}"`), c);
  assert.ok(h.includes('data-arrasta="x1"'));
  assert.equal(m.r('zonaAceita("lista-ordem:raiz", "lista-ordem:x2")'), true);
  assert.equal(m.r('zonaAceita("lista-coluna:a", "lista-coluna:c")'), true);
  assert.equal(m.r('zonaAceita("lista-ordem:raiz", "lista-coluna:a")'), false);
  assert.equal(m.r('zonaAceita("lista-coluna:a", "q1")'), false);
  assert.equal(m.r('zonaAceita("q1", "q2")'), true, "a matriz continua igual");
  /* so os itens da lista aberta */
  ver(m, "lista");
  const antes = m.r("__gravou.length");
  m.r('aoSoltar("lista-ordem:raiz", "y1", null)');
  m.r('aoSoltar("lista-coluna:b", "y1", null)');
  assert.equal(m.r("__gravou.length"), antes, "item de outra lista nao entra");
  /* as setas do Mudar ordem dao o mesmo que arrastar */
  toque(m, "ls-ordenar", { lista: "f" });
  h = daLista(m);
  const seta = /data-acao="ls-ordem" data-lista="f" data-id="x6" data-antes="([^"]*)" aria-label="Subir/.exec(h);
  assert.ok(seta, "a seta de subir do x6");
  assert.equal(seta[1], "x5");
  toque(m, "ls-ordem", { lista: "f", id: "x6", antes: seta[1] });
  const n = mundo([...SETE, item("y1", { colecao: "g" })]);
  ver(n, "lista");
  n.r('aoSoltar("lista-ordem:raiz", "x6", "x5")');
  assert.deepEqual(naLista(m), naLista(n));
  assert.equal(m.it("x6").ordemLista, n.it("x6").ordemLista);
  assert.deepEqual(naLista(m), ["x1", "x2", "x3", "x4", "x6", "x5", "x7"]);
  /* soltar sobre a linha de um de dentro: fica no grupo da zona, depois do de cima */
  n.r('aoSoltar("lista-ordem:raiz", "x7", "x3")');
  assert.deepEqual(naLista(n), ["x1", "x2", "x3", "x4", "x7", "x6", "x5"]);
  /* soltar no grupo de dentro: passa a estar dentro */
  n.r('aoSoltar("lista-ordem:x2", "x1", null)');
  assert.equal(n.it("x1").dentroDe, "x2");
  /* os botoes do cartao dao o mesmo que arrastar para a coluna */
  h = ver(m, "quadro");
  assert.ok(coluna(h, "a").includes('data-acao="ls-coluna" data-lista="f" data-id="x1" data-col="b"'));
  toque(m, "ls-coluna", { lista: "f", id: "x1", col: "b" });
  ver(n, "quadro");
  n.r('aoSoltar("lista-coluna:b", "x1", null)');
  assert.equal(m.it("x1").coluna, "b");
  assert.equal(n.it("x1").coluna, "b");
  assert.equal(m.r("__brindes").at(-1), "Foi para Vendo.");
});

test("conteúdo estranho: nome de lista, de coluna e de item escapados nos quatro formatos e nos menus; título de 280 letras inteiro", () => {
  const LONGO = "palavra ".repeat(35).trim() + "!";
  assert.ok(LONGO.length >= 280);
  const cfg = { "lista.f": { nome: RUIM, ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: RUIM }, { id: "b", nome: "Meio" }, { id: "c", nome: RUIM + "2" }] } };
  const m = mundo([item("r1", { titulo: RUIM }), item("r2", { titulo: RUIM, dentroDe: "r1", coluna: "b" }), item("l1", { titulo: LONGO, nota: "ver https://exemplo.com/a?b=1" })], { cfg });
  const limpo = (h, onde) => { assert.ok(!h.includes(RUIM) && !h.includes("<img"), onde); assert.ok(h.includes(m.r(`esc(${J(RUIM)})`)), onde + ": aparece escapado"); };
  for (const v of ["lista", "tick", "quadro", "arvore"]) {
    const h = ver(m, v);
    limpo(h, v);
    assert.ok(h.includes(LONGO), v + ": o titulo inteiro");
    assert.ok(h.includes('href="https://exemplo.com/a?b=1"'), v + ": o link abre o site");
  }
  toque(m, "ls-abrir", { v: "f" });
  limpo(tela(m), "fileira");
  for (const [acao, d] of [["ls-menu", { lista: "f" }], ["ls-colunas", { lista: "f" }], ["ls-renomear", { lista: "f" }], ["ls-apagar", { lista: "f" }], ["ls-item", { id: "r1" }],
    ["ls-colocar", { id: "r2" }], ["ls-mudar", { id: "r1" }], ["ls-dentro-novo", { id: "r1" }]]) {
    toque(m, acao, d);
    limpo(m.html(), acao);
    m.r("fecharTodasAsFolhas()");
  }
});

test("a lista aberta fica lembrada no aparelho; se ela sumiu em outro aparelho, abre Um dia", () => {
  const guarda = new Map(), localStorage = { getItem: k => (guarda.has(k) ? guarda.get(k) : null), setItem: (k, v) => { guarda.set(k, String(v)); }, removeItem: k => { guarda.delete(k); } };
  const m = mundo(SETE, { globais: { localStorage } });
  assert.equal(m.r("lsAberta()"), "umdia", "de fabrica");
  toque(m, "ls-abrir", { v: "f" });
  assert.equal(guarda.get("pv:lista-aberta"), "f");
  const n = mundo(SETE, { globais: { localStorage } });
  assert.equal(n.r("lsAberta()"), "f", "abrir o app de novo volta na mesma lista");
  n.r('PV.cfg = Object.assign({}, PV.cfg, { "lista.f": null })');
  assert.equal(n.r("lsAberta()"), "umdia");
  assert.match(tela(n), /<h2>Um dia<\/h2>/);
  toque(n, "ls-abrir", { v: "nao-existe" });
  assert.equal(n.r("lsAberta()"), "umdia");
});

/* ---------- o que um toque no item oferece (Task 5) ---------- */
/* as acoes da folha do item, na ordem em que aparecem */
const acoesDaFolha = h => [...h.matchAll(/data-acao="(ls-[a-z-]+)" data-id="/g)].map(x => x[1]);
const SERIE = { "serie.s": { regra: { tipo: "dia" }, modelo: { titulo: "rep", lista: "proximas" }, datas: { dia: { dias: 0 } }, inicio: "2026-12-21", ate: null, geradaAte: "2026-12-21" } };

test("ações do item: Virar tarefa, Virar plano de voo, Abrir, Novo item dentro, Colocar dentro de…, Mudar de lista e Lixo; com endereço, Abrir o site numa aba nova", () => {
  const m = mundo([...SETE, item("l1", { titulo: "Ler depois", nota: "artigo em https://exemplo.com/a?b=1." })]);
  toque(m, "ls-item", { id: "x1" });
  let h = m.html();
  assert.match(h, /<h2>Item da lista<\/h2>/);
  assert.ok(h.includes('data-ajuda="itemlista"'));
  assert.deepEqual(acoesDaFolha(h), ["ls-virar-tarefa", "ls-virar-plano", "ls-ficha", "ls-dentro-novo", "ls-colocar", "ls-mudar", "ls-lixo"]);
  emOrdem(h, "<b>Virar tarefa</b>", "<b>Virar plano de voo</b>", "<b>Abrir</b>", "<b>Novo item dentro</b>", "<b>Colocar dentro de…</b>", "<b>Mudar de lista</b>", "<b>Lixo</b>");
  assert.ok(!h.includes("Abrir o site") && !h.includes("<a "), "sem endereço, sem link");
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "l1" });
  h = m.html();
  emOrdem(h, "<b>Abrir</b>", "<b>Abrir o site</b>", "<b>Novo item dentro</b>");
  assert.match(h, /<a class="escolha" href="https:\/\/exemplo\.com\/a\?b=1" target="_blank" rel="noopener">/, "só o endereço, sem a pontuação do fim, numa aba nova");
  assert.match(h, /<small>exemplo\.com<\/small>/);
  for (const k of ["itemlista", "virartarefalista", "levardentro"]) assert.ok(m.r(`AJUDA[${J(k)}] && AJUDA[${J(k)}][1].length > 60`), "ajuda " + k);
  /* Abrir: a ficha, no lugar da folha do item */
  toque(m, "ls-ficha", { id: "l1" });
  assert.deepEqual([m.r("folhaAtual.id"), m.r("!!folhaAtual.E"), m.r("pilhaDeFolhas.length")], ["l1", true, 1]);
});

test("item que já virou algo: Abrir a tarefa (ou o plano) e Voltar a ser só item no lugar das duas primeiras", () => {
  const m = mundo([...SETE, item("an", { titulo: "Nota", lista: "referencia" })]);
  toque(m, "ls-item", { id: "x6" });
  let h = m.html();
  assert.deepEqual(acoesDaFolha(h), ["ls-abrir-virou", "ls-voltar", "ls-dentro-novo", "ls-colocar", "ls-mudar", "ls-lixo"], "a tarefa já abre na ficha pelo primeiro");
  emOrdem(h, "<b>Abrir a tarefa</b>", "<b>Voltar a ser só item</b>");
  assert.ok(!h.includes("ls-virar-tarefa") && !h.includes("ls-virar-plano"));
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "x7" });
  h = m.html();
  assert.deepEqual(acoesDaFolha(h).slice(0, 3), ["ls-abrir-virou", "ls-voltar", "ls-ficha"]);
  emOrdem(h, "<b>Abrir o plano</b>", "<b>Voltar a ser só item</b>", "<b>Abrir</b>");
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "an" });
  assert.match(m.html(), /<b>Abrir a anotação<\/b>/);
  m.r("fecharTodasAsFolhas()");
  /* Abrir a tarefa: a ficha dela; Abrir o plano: a tela do plano */
  toque(m, "ls-item", { id: "x6" });
  toque(m, "ls-abrir-virou", { id: "x6" });
  assert.deepEqual([m.r("folhaAtual.id"), m.r("!!folhaAtual.E"), m.r("pilhaDeFolhas.length")], ["x6", true, 1]);
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "x7" });
  toque(m, "ls-abrir-virou", { id: "x7" });
  assert.deepEqual([m.r("T.rota"), m.r("T.planoAberto"), m.r("folhaAtual")], ["planos", "p1", null]);
});

test("virar tarefa e virar plano pela folha do item: a folha do item fecha e a outra abre; o item de Um dia também vira tarefa", () => {
  const m = mundo([...SETE, item("x8", { titulo: "Ticado", feitoEm: AGORA - 5 })]);
  toque(m, "ls-item", { id: "x1" });
  toque(m, "ls-virar-tarefa", { id: "x1" });
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("!!folhaAtual.VT")], [1, true]);
  assert.match(m.html(), /<h2>Virar tarefa<\/h2>/);
  assert.ok(m.html().includes('id="vt-prazo"'), "com o prazo opcional");
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "x1" });
  toque(m, "ls-virar-plano", { id: "x1" });
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual.W.p.destino"), m.r("folhaAtual.W.p.origem")], [1, "Interestelar", "x1"]);
  m.r("fecharTodasAsFolhas()");
  toque(m, "ls-item", { id: "x8" });
  toque(m, "ls-virar-plano", { id: "x8" });
  assert.equal(m.r("__brindes").at(-1), "Este item está ticado. Destique antes de virar plano.");
  assert.equal(m.r("folhaAtual.lsItem"), "x8", "a folha do item continua");
  /* Ações › Um dia: o menu de deslizar saiu; a folha do item o substitui */
  const u = carregar({ agoraEm: AGORA, itens: [{ id: "u1", titulo: "Velejar", lista: "umdia", plano: null, escala: null }] });
  u.r("PV.cfg = {}");
  toque(u, "ls-item", { id: "u1" });
  assert.equal(acoesDaFolha(u.html())[0], "ls-virar-tarefa");
  toque(u, "ls-virar-tarefa", { id: "u1" });
  toque(u, "vt", { modo: "hoje" });
  const v = u.it("u1");
  assert.deepEqual([v.lista, v.hoje, v.colecao], ["proximas", "2026-12-21", "umdia"]);
  assert.deepEqual([u.r('listaDoItem(PV.itens.get("u1"))'), u.r('marcaNaLista(PV.itens.get("u1"))')], ["umdia", "tarefa"], "continua em Um dia, com a marca (a estrela não é data)");
  assert.equal(u.r("__brindes").at(-1), "Virou tarefa e entrou em Hoje. Continua em Um dia.");
});

test("voltar a ser só item avisa antes, com as contas: passos que viram itens dentro dele, a repetição que acaba, o plano que continua", () => {
  const m = mundo([...SETE,
    item("t", { titulo: "Ver a trilogia", lista: "proximas", dia: "2026-12-21", plano: "p2", serie: { id: "s", data: "2026-12-21" }, criado: 50 }),
    { id: "q1", titulo: "Passo 1", lista: "proximas", pai: "t", ordem: 0, plano: null, escala: null },
    { id: "q2", titulo: "Passo 2", lista: "proximas", pai: "t", ordem: 1, plano: null, escala: null },
    item("s1", { titulo: "Simples", lista: "proximas", hoje: "2026-12-21" })],
  { cfg: Object.assign({}, CFG, SERIE) });
  m.r('PV.planos.set("p2", novoPlano({ id: "p2", destino: "Cinema", estado: "em_voo", escalas: [] }))');
  toque(m, "ls-item", { id: "t" });
  toque(m, "ls-voltar", { id: "t" });
  const h = m.html();
  assert.match(h, /Voltar “Ver a trilogia” a ser só item da lista\?/);
  for (const t of ["2 passos viram itens dentro dele.", "A repetição acaba.", "O plano continua em Planos."]) assert.ok(h.includes(t), t);
  assert.equal(m.it("t").lista, "proximas", "só pergunta");
  toque(m, "confirmar-ok");
  assert.deepEqual([m.r('situacaoNaLista(PV.itens.get("t"))'), m.it("t").dia, m.it("t").plano], ["item", null, null]);
  assert.deepEqual(m.r('dentroNaLista("t").map(i => i.id)'), ["q1", "q2"]);
  assert.equal(m.r("__brindes").at(-1), "Voltou a ser só item.");
  assert.equal(m.r("folhaAtual"), null);
  /* sem nada a contar, a pergunta diz só o principal; Desfazer devolve a tarefa */
  toque(m, "ls-item", { id: "s1" });
  toque(m, "ls-voltar", { id: "s1" });
  assert.ok(!/passo|repetição|O plano/.test(m.html()));
  toque(m, "confirmar-ok");
  assert.equal(m.it("s1").lista, "colecao");
  m.r("__desfazer()");
  assert.deepEqual([m.it("s1").lista, m.it("s1").hoje], ["proximas", "2026-12-21"]);
});

test("lixo com itens dentro pergunta com a contagem e diz o que fica; sem nada dentro, vai direto", () => {
  const m = mundo([...SETE, item("y8", { titulo: "Sozinho" }),
    item("x9", { titulo: "Plano de dentro", dentroDe: "x2", lista: "origem", plano: "p9", antes: { lista: "colecao", plano: null, escala: null } })]);
  m.r('PV.planos.set("p9", novoPlano({ id: "p9", destino: "Nove", estado: "em_voo", origem: "x9", escalas: [] }))');
  toque(m, "ls-item", { id: "x2" });
  toque(m, "ls-lixo", { id: "x2" });
  assert.match(m.html(), /Mandar para o lixo “A Chegada” e 2 itens de dentro\? “Plano de dentro” fica na lista: virou plano de voo\./);
  assert.deepEqual(naLista(m).filter(i => ["x2", "x3", "x4"].includes(i)), ["x2", "x3", "x4"], "só pergunta");
  toque(m, "confirmar-ok");
  assert.ok(!["x2", "x3", "x4"].some(i => naLista(m).includes(i)));
  assert.ok(naLista(m).includes("x9"), "o plano fica, na raiz");
  m.r("__desfazer()");
  assert.deepEqual(m.r('dentroNaLista("x2").map(i => i.id)'), ["x3", "x4", "x9"]);
  toque(m, "ls-item", { id: "y8" });
  toque(m, "ls-lixo", { id: "y8" });
  assert.equal(m.r("folhaAtual"), null, "sem pergunta");
  assert.ok(!naLista(m).includes("y8"));
});

test("Novo item dentro guarda logo dentro e deixa o campo pronto; sem lugar para mais um nível, avisa", () => {
  const fundo = [item("n1"), item("n2", { dentroDe: "n1" }), item("n3", { dentroDe: "n2" }), item("n4", { dentroDe: "n3" }), item("n5", { dentroDe: "n4" })];
  const m = mundo([...SETE, ...fundo]);
  toque(m, "ls-item", { id: "x1" });
  toque(m, "ls-dentro-novo", { id: "x1" });
  assert.match(m.html(), /<h2>Novo item dentro<\/h2>/);
  assert.match(m.html(), /Dentro de “Interestelar”/);
  assert.match(m.html(), /<form class="col" data-form="ls-dentro"/);
  m.preencher({ "ls-dentro-t": "Os bastidores" });
  m.semTrava(); m.r('FORMS["ls-dentro"]()');
  const novo = m.r('[...PV.itens.values()].find(i => i.titulo === "Os bastidores")');
  assert.deepEqual([novo.lista, novo.colecao, novo.dentroDe], ["colecao", "f", "x1"]);
  assert.equal(m.campos["#ls-dentro-t"].value, "", "o campo fica vazio");
  assert.equal(m.r("!!folhaAtual.lsDentro"), true, "a folha fica, pronta para o próximo");
  assert.equal(m.r("__brindes").at(-1), "Guardado dentro de “Interestelar”.");
  m.r("__desfazer()");
  assert.equal(m.r('[...PV.itens.values()].some(i => i.titulo === "Os bastidores")'), false);
  toque(m, "ls-dentro-pronto", { id: "x1" });
  assert.equal(m.r("folhaAtual"), null, "Pronto fecha esta e a do item");
  toque(m, "ls-item", { id: "n5" });
  toque(m, "ls-dentro-novo", { id: "n5" });
  assert.equal(m.r("__brindes").at(-1), "Cabem no máximo 5 níveis de item dentro de item.");
  assert.equal(m.r("folhaAtual.lsItem"), "n5");
});

test("Colocar dentro de… escolhe um item da lista; a recusa vem com a mensagem e a folha fica; Mudar de lista leva os de dentro", () => {
  const m = mundo([...SETE, item("y1", { colecao: "g" })]);
  toque(m, "ls-item", { id: "x1" });
  toque(m, "ls-colocar", { id: "x1" });
  let h = m.html();
  assert.match(h, /<h2>Colocar dentro de…<\/h2>/);
  const alvos = [...h.matchAll(/data-acao="ls-colocar-em" data-id="x1" data-em="([^"]*)"/g)].map(x => x[1]);
  assert.deepEqual(alvos, ["x2", "x3", "x4", "x5", "x6", "x7"], "os outros itens da lista, na ordem dela");
  assert.match(h, /data-em="x3" style="--nivel:1"/, "os de dentro recuados");
  toque(m, "ls-colocar-em", { id: "x1", em: "x2" });
  assert.equal(m.it("x1").dentroDe, "x2");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").at(-1), "Foi para dentro de “A Chegada”.");
  m.r("__desfazer()");
  assert.equal(m.it("x1").dentroDe, undefined);
  /* o de cima nao cabe dentro do de dentro: a mensagem de podeFicarDentro, e a escolha continua aberta */
  toque(m, "ls-item", { id: "x2" });
  toque(m, "ls-colocar", { id: "x2" });
  assert.ok(!/data-em="x[234]"/.test(m.html()), "nem ele nem os de dentro dele são oferecidos");
  toque(m, "ls-colocar-em", { id: "x2", em: "x3" });
  assert.equal(m.r("__brindes").at(-1), "Esse item está dentro dele: não dá para inverter.");
  assert.equal(m.r("!!folhaAtual.lsColocar"), true);
  m.r("fecharTodasAsFolhas()");
  /* o de dentro pode sair para a raiz */
  toque(m, "ls-item", { id: "x3" });
  toque(m, "ls-colocar", { id: "x3" });
  h = m.html();
  assert.match(h, /data-acao="ls-colocar-em" data-id="x3" data-em=""/);
  assert.match(h, /data-em="x2"[^>]*>.*?<small>Ele já está dentro deste<\/small>/s);
  toque(m, "ls-colocar-em", { id: "x3", em: "" });
  assert.equal(m.r('listaArvore("f").pai.has("x3")'), false);
  /* Mudar de lista */
  toque(m, "ls-item", { id: "x2" });
  toque(m, "ls-mudar", { id: "x2" });
  h = m.html();
  assert.match(h, /<h2>Mudar de lista<\/h2>/);
  assert.deepEqual([...h.matchAll(/data-acao="ls-mudar-para" data-id="x2" data-para="([^"]+)"/g)].map(x => x[1]), ["umdia", "g"]);
  toque(m, "ls-mudar-para", { id: "x2", para: "g" });
  assert.deepEqual(naLista(m, "g"), ["y1", "x2", "x4"]);
  assert.equal(m.r("__brindes").at(-1), "Foi para Ideias, com 1 item de dentro.");
  assert.equal(m.r("folhaAtual"), null);
  m.r("__desfazer()");
  assert.deepEqual(naLista(m, "g"), ["y1"]);
});

test("a linha antiga (lista umdia, colecao f) em Filmes tica na lista: nem a caixa nem a última coluna concluem pelo app", () => {
  const m = mundo([...SETE, item("velha", { titulo: "Duna velha", lista: "umdia", ordemLista: 6 }), { id: "u1", titulo: "Um dia isso", lista: "umdia", plano: null, escala: null }]);
  m.r(`var __conc = []; ACOES.concluir = d => { __conc.push(d.id); };`);
  toque(m, "ls-ticar", { lista: "f", id: "velha" });
  assert.deepEqual(m.r("__conc"), [], "nada de milhas nem Concluídos");
  assert.deepEqual([m.it("velha").lista, m.it("velha").colecao, !!m.it("velha").feitoEm], ["colecao", "f", true]);
  assert.equal(m.r("__brindes").at(-1), "Ticado.");
  m.r("__desfazer()");
  assert.deepEqual([m.it("velha").lista, m.it("velha").feitoEm || null], ["umdia", null]);
  toque(m, "ls-coluna", { lista: "f", id: "velha", col: "c" });
  assert.deepEqual(m.r("__conc"), []);
  assert.ok(m.it("velha").feitoEm, "a última coluna tica na lista");
  /* o de Um dia de verdade continua concluindo pelo app */
  toque(m, "ls-ticar", { lista: "umdia", id: "u1" });
  assert.deepEqual(m.r("__conc"), ["u1"]);
});

test("o item de Um dia concluído e guardado no dia seguinte: sem a marca tarefa, e a folha oferece Virar tarefa, não Voltar a ser só item", () => {
  const u = carregar({ agoraEm: AGORA, itens: [{ id: "u1", titulo: "Velejar", lista: "umdia", feitoEm: AGORA - 864e5, plano: null, escala: null }] });
  u.r("PV.cfg = {}");
  u.r("guardarConcluidas()");
  assert.equal(u.it("u1").lista, "feito");
  const h = u.r(`telaDaLista("umdia")`);
  assert.ok(h.includes('data-id="u1"'), "continua em Um dia");
  assert.ok(!/etq ceu">tarefa</.test(h), "sem a marca tarefa");
  toque(u, "ls-item", { id: "u1" });
  const a = acoesDaFolha(u.html());
  assert.equal(a[0], "ls-virar-tarefa");
  assert.ok(!a.includes("ls-voltar") && !a.includes("ls-abrir-virou"), a.join(" "));
});

test("a ajuda da busca da Memória fala da lista aberta", () => {
  const m = mundo();
  assert.match(m.r("AJUDA.membusca[1]"), /^Filtra a parte aberta da Memória enquanto você digita: os itens da lista aberta \(com os de cima deles\),/);
});
