// Esconder blocos (src/blocos.js): a digital, a chave com a tela, o relogio de 30 minutos, a linha "Ver todos os blocos"
// e o puxar de lado. O que precisa de pagina de verdade (o hidden, a linha no fim, o x no PC) fica no caminho do navegador.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const AGORA = new Date(2026, 11, 29, 15, 0).getTime(), MIN = 60 * 1000;

/* um bloco de mentira: a tag, as classes e o titulo que so o seletor `sel` acha */
const bloco = (tag, classes, sel, titulo, dataset = {}) => `({ tagName: ${JSON.stringify(tag.toUpperCase())}, classList: ${JSON.stringify(classes)},
  dataset: ${JSON.stringify(dataset)}, id: "", querySelector: s => s === ${JSON.stringify(sel)} ? { textContent: ${JSON.stringify(titulo)} } : null })`;

test("digital ignora os algarismos do titulo", () => {
  const m = carregar({ agoraEm: AGORA });
  const d = (titulo, classes = ["secao", "hj-rotina"]) => m.r(`digitalDoBloco(${bloco("div", classes, ":scope > details:only-of-type > summary", titulo)})`);
  assert.equal(d("Rotina 2 de 5"), d("Rotina 3 de 5"), "Rotina 2 de 5 e Rotina 3 de 5 sao o mesmo bloco");
  assert.equal(d("Rotina 2 de 5"), d("  Rotina   12  de 15 "), "os espacos se juntam");
  assert.notEqual(d("Rotina 2 de 5"), d("Outra 2 de 5"), "outro titulo, outro bloco");
  assert.notEqual(d("Rotina 2 de 5"), d("Rotina 2 de 5", ["secao"]), "as classes contam");
  assert.equal(d("Rotina 2 de 5", ["secao", "hj-rotina", "bloco-puxa"]), d("Rotina 2 de 5"), "as classes que o blocos.js poe nao contam");
  assert.match(d("Rotina 2 de 5"), /^div\.secao\.hj-rotina/);
  assert.match(d("Rotina 2 de 5"), /Rotina de/);
  // o titulo e o primeiro que existe, na ordem: o h2 do header ganha do header inteiro (que tem o contador e o "?")
  const h2 = m.r(`digitalDoBloco({ tagName: "SECTION", classList: ["secao"], dataset: {}, querySelector: s => s === ":scope > header h2" ? { textContent: "Tarefas avulsas" } : s === ":scope > header" ? { textContent: "Tarefas avulsas 2 de 5 ?" } : null })`);
  assert.match(h2, /Tarefas avulsas$/);
  // sem titulo nenhum: so a tag e as classes
  assert.equal(m.r(`digitalDoBloco(${bloco("div", ["aviso"], "nada", "")})`), m.r(`digitalDoBloco(${bloco("div", ["aviso"], "outro", "")})`));
});

test("blocos vencem em 30 minutos", () => {
  const m = carregar({ agoraEm: AGORA });
  const k = JSON.stringify("hoje|hoje||/s:avulsas#0"), tem = () => m.r(`blocosEscondidos.has(${k})`);
  assert.equal(m.r("BLOCOS_VOLTAM_MS"), 30 * MIN);
  m.r(`esconderBloco(${k})`);
  assert.equal(tem(), true);
  assert.equal(m.r(`blocosEscondidos.get(${k})`), AGORA, "guarda quando escondeu");
  assert.equal(m.r(`vencerBlocos(${AGORA + 29 * MIN})`), false, "aos 29 minutos nada vence");
  assert.equal(tem(), true, "e continua escondido");
  assert.equal(m.r(`vencerBlocos(${AGORA + 30 * MIN})`), true, "aos 30 minutos vence");
  assert.equal(tem(), false, "e volta");
  assert.equal(m.r(`vencerBlocos(${AGORA + 60 * MIN})`), false, "sem nada escondido, nada vence");
});

test("esconder e ver todos", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`esconderBloco("a"); esconderBloco("b")`);
  assert.equal(m.r("blocosEscondidos.size"), 2);
  m.r("mostrarTodosOsBlocos()");
  assert.equal(m.r("blocosEscondidos.size"), 0, "ver todos traz todos, de todas as abas");
  // o x do canto (no PC): esconde o bloco dele, brinda "Bloco escondido" e o Desfazer traz de volta
  m.r(`var __bt = { closest: s => s === "[data-bloco]" ? { dataset: { bloco: "hoje|hoje||/s:avulsas#0" } } : null };
    __desenhou = 0; ACOES["bloco-esconder"]({}, __bt, { preventDefault() {} })`);
  assert.equal(m.r(`blocosEscondidos.has("hoje|hoje||/s:avulsas#0")`), true);
  assert.deepEqual(m.r("__brindes"), ["Bloco escondido"]);
  assert.ok(m.r("__desenhou") >= 1, "a tela e refeita sem o bloco");
  assert.equal(typeof m.r("__desfazer"), "function", "o brinde tem Desfazer");
  m.r("__desfazer()");
  assert.equal(m.r("blocosEscondidos.size"), 0, "Desfazer traz o bloco de volta");
  // a linha do fim: Ver todos os blocos
  m.r(`esconderBloco("x"); __desenhou = 0; ACOES["blocos-ver-todos"]()`);
  assert.equal(m.r("blocosEscondidos.size"), 0);
  assert.ok(m.r("__desenhou") >= 1);
  // o estado e so da memoria da pagina: nada no banco nem nas configuracoes
  assert.deepEqual(m.r("__gravou"), []);
  assert.deepEqual(m.r("__cfg"), []);
});

test("a chave inclui a tela", () => {
  const m = carregar({ agoraEm: AGORA });
  const secao = bloco("section", ["secao"], ":scope > header h2", "Sem dia", { secao: "semdia" });
  const chave = () => m.r(`chaveDoBloco(chaveDaTelaDosBlocos(), ${secao}, 0)`);
  m.r(`T.rota = "hoje"; T.subs.hoje = "amanha"`);
  const amanha = chave();
  m.r(`T.subs.hoje = "semana"`);
  const semana = chave();
  assert.notEqual(amanha, semana, "a mesma secao em duas subs sao dois blocos");
  assert.match(semana, /semdia/);
  m.r(`T.subs.hoje = "amanha"`);
  assert.equal(chave(), amanha, "a mesma tela, a mesma chave");
  m.r(`T.rota = "planos"; T.planoAberto = "p1"`);
  const p1 = m.r("chaveDaTelaDosBlocos()");
  m.r(`T.planoAberto = "p2"`);
  assert.notEqual(m.r("chaveDaTelaDosBlocos()"), p1, "cada plano aberto e uma tela");
  // data-secao, senao id, senao a digital; e a ordem entre iguais
  const tela = JSON.stringify("t");
  assert.notEqual(m.r(`chaveDoBloco(${tela}, ${secao}, 0)`), m.r(`chaveDoBloco(${tela}, ${secao}, 1)`));
  const comId = `({ tagName: "DETAILS", classList: ["dobra"], dataset: {}, id: "proc-resolvidos", querySelector: () => null })`;
  assert.match(m.r(`chaveDoBloco(${tela}, ${comId}, 0)`), /proc-resolvidos/);
  const sem = bloco("div", ["aviso"], ":scope > header h2", "Faz 3 dias");
  assert.equal(m.r(`chaveDoBloco(${tela}, ${sem}, 0)`), m.r(`chaveDoBloco(${tela}, ${bloco("div", ["aviso"], ":scope > header h2", "Faz 9 dias")}, 0)`));
});

test("linha Ver todos so aparece com bloco escondido", () => {
  const m = carregar({ agoraEm: AGORA });
  assert.equal(m.r("linhaDosBlocosEscondidos(0)"), "");
  const um = m.r("linhaDosBlocosEscondidos(1)"), tres = m.r("linhaDosBlocosEscondidos(3)");
  assert.match(um, /class="blocos-escondidos"/);
  assert.match(um, /1 bloco escondido · <button type="button"[^>]*data-acao="blocos-ver-todos"[^>]*>Ver todos os blocos<\/button>/);
  assert.match(tres, /3 blocos escondidos · /);
  assert.doesNotMatch(tres, /3 bloco escondido /);
});

test("o x do canto: botao com aria-label, que o desenho poe em cada bloco", () => {
  const m = carregar({ agoraEm: AGORA });
  const x = m.r("botaoEsconderBloco()");
  assert.match(x, /^<button type="button" class="bloco-x" data-acao="bloco-esconder"[^>]* aria-label="Esconder este bloco"/);
  assert.match(x, /<svg/);
});

test("o limite do puxar: max(80 px, 30% da largura)", () => {
  const m = carregar({ agoraEm: AGORA });
  assert.equal(m.r("blocoSaida(200)"), 80);
  assert.equal(m.r("blocoSaida(358)"), 0.3 * 358);
  assert.equal(m.r("blocoSaida(0)"), 80);
});

/* O puxar com ponteiro, com elementos de mentira: o mesmo jeito do gestos.test.mjs. `alvo` e onde o dedo encostou. */
const puxar = (m, { tipo = "touch", pontos, excluido = false, arrastando = false, primario = true } = {}) => {
  m.r(`var __arr = ${arrastando}; document.body.classList = { contains: c => c === "arrastando" && __arr };
    var __ouve = {}; var __raiz = { dataset: {}, addEventListener(t, fn) { __ouve[t] = fn; } }; ligarBlocos(__raiz);
    var __bloco = { dataset: { bloco: "hoje|hoje||/s:avulsas#0" }, offsetWidth: 358, style: {}, classList: { add() {}, remove() {} }, setPointerCapture() {}, hidden: false };
    var __puxa = { closest: s => s === "[data-bloco]" ? __bloco : null };
    var __alvo = { closest: s => s === ".bloco-puxa" ? __puxa : ${excluido} && s.includes("[data-deslizar]") ? {} : null };
    var __ev = (x, y, type = "") => ({ target: __alvo, isPrimary: ${primario}, pointerType: ${JSON.stringify(tipo)}, button: 0, pointerId: 1, clientX: x, clientY: y, type });`);
  const [p0, ...resto] = pontos;
  m.r(`__ouve.pointerdown(__ev(${p0[0]}, ${p0[1]}, "pointerdown"))`);
  for (const [x, y] of resto) m.r(`__ouve.pointermove(__ev(${x}, ${y}, "pointermove"))`);
  const [xf, yf] = pontos.at(-1);
  m.r(`__ouve.pointerup(__ev(${xf}, ${yf}, "pointerup"))`);
};
const escondido = m => m.r(`blocosEscondidos.has("hoje|hoje||/s:avulsas#0")`);

test("puxar o titulo de lado alem do limite esconde; antes disso o bloco volta ao lugar", () => {
  for (const tipo of ["touch", "mouse"]) {
    const m = carregar({ agoraEm: AGORA });
    puxar(m, { tipo, pontos: [[300, 100], [288, 101], [100, 104]] });
    assert.equal(escondido(m), true, tipo + ": 200 px para a esquerda esconde");
    assert.deepEqual(m.r("__brindes"), ["Bloco escondido"], tipo);
    const n = carregar({ agoraEm: AGORA });
    puxar(n, { tipo, pontos: [[100, 100], [112, 100], [200, 102]] });
    assert.equal(escondido(n), false, tipo + ": 100 px (menos de 30% de 358) volta");
    assert.equal(n.r("__bloco.style.transform"), "", tipo + ": e o bloco volta ao lugar");
    assert.deepEqual(n.r("__brindes"), []);
  }
  const d = carregar({ agoraEm: AGORA });
  puxar(d, { pontos: [[60, 100], [72, 100], [260, 100]] });
  assert.equal(escondido(d), true, "para a direita tambem esconde");
});

test("puxar na vertical rola; na linha de tarefa, com arrasto ou com o segundo dedo, nada", () => {
  const casos = [
    ["vertical", { pontos: [[100, 100], [102, 112], [104, 300]] }],
    ["vertical que depois vai de lado", { pontos: [[100, 100], [101, 114], [-200, 120]] }],
    ["na linha de tarefa", { excluido: true, pontos: [[300, 100], [288, 100], [60, 100]] }],
    ["com um arrasto em andamento", { arrastando: true, pontos: [[300, 100], [288, 100], [60, 100]] }],
    ["o segundo dedo", { primario: false, pontos: [[300, 100], [288, 100], [60, 100]] }],
  ];
  for (const [nome, op] of casos) {
    const m = carregar({ agoraEm: AGORA });
    puxar(m, op);
    assert.equal(escondido(m), false, nome);
    assert.deepEqual(m.r("__brindes"), [], nome);
  }
});

test("ligarBlocos liga uma vez so por raiz", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`var __n = 0; var __raiz = { dataset: {}, addEventListener() { __n++; } }; ligarBlocos(__raiz); ligarBlocos(__raiz);`);
  const depois = m.r("__n");
  assert.ok(depois > 0);
  assert.equal(m.r("__raiz.dataset.blocos"), "1");
  m.r("ligarBlocos(__raiz); ligarBlocos(null)");
  assert.equal(m.r("__n"), depois, "sem ouvintes empilhados");
});

test("a volta do segundo plano redesenha so se algum bloco venceu", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`var __raiz = { dataset: {}, addEventListener() {} }; ligarBlocos(__raiz); esconderBloco("k"); __desenhou = 0;
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })`);
  m.noDocumento("visibilitychange", {});
  assert.equal(m.r("__desenhou"), 0, "nada venceu: nada a refazer");
  m.r(`blocosEscondidos.set("k", ${AGORA - 31 * MIN})`);
  m.noDocumento("visibilitychange", {});
  assert.equal(m.r("__desenhou"), 1, "venceu: a tela e refeita");
  assert.equal(m.r(`blocosEscondidos.has("k")`), false);
});

test("o desenho de sempre segue com o palco sem DOM do teste (aplicarBlocos nao quebra)", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`esconderBloco("k"); desenhar()`);
  m.r(`aplicarBlocos(null); aplicarBlocos({})`);
});

/* Um palco de mentira para o aplicarBlocos: filhos com tag, classes e id. O matches entende o que o blocos.js pergunta
   (tag, .classe, #id e tag.classe, separados por virgula); o querySelector nao acha nada (sem titulo, sem x de antes);
   o html que o desenho poe dentro de cada um fica em .html. */
const PALCO_DE_MENTIRA = `var __el = (tag, classes = [], filhos = [], id = "") => {
  const el = { tagName: tag.toUpperCase(), id, dataset: {}, hidden: false, children: filhos, html: [],
    classList: Object.assign([...classes], { add(c) { if (!this.includes(c)) this.push(c); }, contains(c) { return this.includes(c); } }),
    matches: sel => sel.split(",").map(s => s.trim()).some(s => {
      if (s.startsWith("#")) return id === s.slice(1);
      const p = /^([a-z0-9]*)((?:[.][a-z0-9-]+)*)$/.exec(s);
      return !!p && (!p[1] || p[1] === tag) && p[2].split(".").filter(Boolean).every(c => el.classList.includes(c));
    }),
    querySelector: () => null, closest: () => null, insertAdjacentHTML(onde, h) { el.html.push(h); } };
  return el;
};`;

test("navegacao e controles nunca sao blocos: a barra da Agenda, o Quem faz?, as fileiras de botoes", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(PALCO_DE_MENTIRA);
  /* cada um e so controle: a barra de cima da Agenda (Semana/Mes, setas, Hoje, filtros), o filtro Quem faz?, Montar o dia
     1-3-5, Novo plano / Novo processo, os botoes do fim do plano e do processo, os filtros do Mapa, a captura da Entrada,
     uma fileira de pilulas solta (o recorte da Performance); e o cabecalho do plano e do processo abertos, que tem o unico
     voltar da tela (‹ Planos / ‹ Processos) */
  for (const [tag, classes] of [["div", ["ag-topo"]], ["div", ["hj-quem"]], ["div", ["hj-ferramentas"]], ["div", ["pl-novo"]], ["div", ["pl-fim"]],
    ["div", ["mp-ctrl"]], ["form", ["cartao", "ent-captura"]], ["div", ["trilho"]], ["div", ["entrar"]], ["header", ["pl-cab"]], ["header", ["pl-cab", "proc-cab"]]]) {
    const r = m.r(`blocosDe(__el("div", [], [__el(${JSON.stringify(tag)}, ${JSON.stringify(classes)}), __el("section", ["secao"])])).map(b => b.classList.join(".")).join(",")`);
    assert.equal(r, "secao", classes.join(".") + " nao e bloco");
  }
  // dentro do embrulho da Memoria: o cabecalho (+ Anotacao, Esvaziar o lixo) nao e bloco; as pastas sao
  assert.equal(m.r(`blocosDe(__el("div", [], [__el("div", ["mem-corpo"], [__el("div", ["mem-cab"]), __el("div", ["mem-pastas"])], "mem-corpo")])).map(b => b.classList.join(".")).join(",")`), "mem-pastas");
  // o desenho nao poe chave nem x neles
  m.r(`var __agTopo = __el("div", ["ag-topo"]), __hjQuem = __el("div", ["hj-quem"]), __sec = __el("section", ["secao"]); aplicarBlocos(__el("div", [], [__agTopo, __hjQuem, __sec]))`);
  for (const v of ["__agTopo", "__hjQuem"]) {
    assert.equal(m.r(`${v}.dataset.bloco`), undefined, v + " sem chave");
    assert.equal(m.r(`${v}.html.length`), 0, v + " sem x");
  }
  assert.ok(m.r("__sec.dataset.bloco"), "a secao continua bloco");
  assert.equal(m.r("__sec.html.length"), 1, "com o x");
});

test("a tela de entrar e a de carregar nao tem blocos", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(PALCO_DE_MENTIRA);
  m.r(`esconderBloco("qualquer")`);  // com bloco escondido, a linha do fim apareceria
  m.r(`PV.precisaEntrar = true; var __form = __el("div", ["cartao"]), __p = __el("div", [], [__form]); aplicarBlocos(__p)`);
  assert.equal(m.r("__form.dataset.bloco"), undefined, "entrar: sem chave");
  assert.equal(m.r("__form.html.length"), 0, "entrar: sem x");
  assert.equal(m.r("__p.html.length"), 0, "entrar: sem a linha do fim");
  m.r(`PV.precisaEntrar = false; PV.pronto = false; var __esq = __el("div", ["esqueleto"]); aplicarBlocos(__el("div", [], [__esq]))`);
  assert.equal(m.r("__esq.dataset.bloco"), undefined, "carregando: sem chave");
  m.r(`PV.pronto = true; aplicarBlocos(__el("div", [], [__esq]))`);
  assert.ok(m.r("__esq.dataset.bloco"), "pronto e dentro: volta a valer");
});

test("o ceu do dia tem a mesma chave de manha, a noite e pousado", () => {
  const m = carregar({ agoraEm: AGORA });
  const ceu = classes => m.r(`digitalDoBloco(${bloco("header", classes, "nada", "")})`);
  assert.equal(ceu(["ceu-do-dia", "tarde"]), ceu(["ceu-do-dia", "noite"]), "a hora vira: o mesmo ceu");
  assert.equal(ceu(["ceu-do-dia", "tarde"]), ceu(["ceu-do-dia", "tarde", "pousou"]), "a ultima tarefa concluida: o mesmo ceu");
  assert.equal(ceu(["ceu-do-dia", "manha"]), ceu(["ceu-do-dia", "madrugada", "pousou"]));
  assert.notEqual(ceu(["ceu-do-dia", "tarde"]), ceu(["aviso", "tarde"]), "as outras classes contam");
});

test("o x nunca vai dentro de botao, link, lista ou tabela", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(PALCO_DE_MENTIRA);
  for (const tag of ["button", "a", "ul", "ol", "table"]) {
    m.r(`var __b = __el(${JSON.stringify(tag)}, ["algo"]); aplicarBlocos(__el("div", [], [__b]))`);
    assert.ok(m.r("__b.dataset.bloco"), tag + ": continua bloco (o puxar vale)");
    assert.equal(m.r("__b.html.length"), 0, tag + ": sem x dentro");
  }
  m.r(`var __s = __el("section", ["secao"]), __d = __el("p", ["sub"]); aplicarBlocos(__el("div", [], [__s, __d]))`);
  assert.equal(m.r("__s.html.length"), 1, "secao: com o x");
  assert.equal(m.r("__d.html.length"), 1, "paragrafo: botao dentro de p vale");
});

/* O HTML que a tela desenha, virado em elementos de mentira para a digital e a chave: tag, classes, data-*, id, o texto e
   o querySelector dos seletores do titulo do blocos.js (tag, .classe, :scope e :only-of-type, com espaco e >). Entra no
   app pelo texto da funcao: nao usa nada de fora dela. */
function arvoreDeMentira(html) {
  const VAZIOS = ["area", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"];
  const elementos = n => n.filhos.filter(f => f.tag);
  const casaUm = (el, parte, escopo) => {
    if (parte === ":scope") return el === escopo;
    if (!el.tag || el.tag === "#raiz") return false;
    const tag = /^[a-z][\w-]*/.exec(parte), classes = [...parte.matchAll(/\.([\w-]+)/g)].map(c => c[1]);
    if ((tag && tag[0] !== el.tag) || !classes.every(c => el.classList.includes(c))) return false;
    return !parte.includes(":only-of-type") || elementos(el.pai).filter(f => f.tag === el.tag).length === 1;
  };
  const casa = (el, partes, k, escopo) => {
    if (!el || !casaUm(el, partes[k], escopo)) return false;
    if (k === 0) return true;
    if (partes[k - 1] === ">") return casa(el.pai, partes, k - 2, escopo);
    for (let a = el.pai; a; a = a.pai) if (casa(a, partes, k - 1, escopo)) return true;
    return false;
  };
  const descendentes = function* (n) { for (const f of elementos(n)) { yield f; yield* descendentes(f); } };
  const texto = n => (n.tag ? n.filhos.map(texto).join("") : n.texto);
  const no = (tag, attrs, pai) => {
    const el = { tag, filhos: [], pai, tagName: tag.toUpperCase(), id: attrs.id || "", classList: (attrs.class || "").split(/\s+/).filter(Boolean), dataset: {} };
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) el.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v;
    Object.defineProperty(el, "textContent", { get: () => texto(el) });
    el.querySelector = sel => {
      const partes = sel.trim().split(/\s*(>)\s*|\s+/).filter(Boolean);
      for (const d of descendentes(el)) if (casa(d, partes, partes.length - 1, el)) return d;
      return null;
    };
    return el;
  };
  const raiz = { tag: "#raiz", filhos: [], pai: null };
  let atual = raiz;
  for (const x of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    if (x[5] !== undefined) { atual.filhos.push({ texto: x[5] }); continue; }
    const tag = x[2].toLowerCase();
    if (x[1]) { let a = atual; while (a && a.tag !== tag) a = a.pai; if (a && a.pai) atual = a.pai; continue; }
    const attrs = {};
    for (const a of x[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] === undefined ? "" : a[2];
    const el = no(tag, attrs, atual);
    atual.filhos.push(el);
    if (!x[4] && !VAZIOS.includes(tag)) atual = el;
  }
  return elementos(raiz)[0];
}

test("o titulo da digital: a dobra unica da o titulo; uma lista de dobras, nao", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`var __html = ${arvoreDeMentira}`);
  const d = html => m.r(`digitalDoBloco(__html(${JSON.stringify(html)}))`);
  const dobra = (t, n) => `<details class="dobra"><summary>${t} <span class="conta">${n === 1 ? "1 anotação" : n + " anotações"}</span></summary></details>`;
  assert.match(d(`<div class="secao">${dobra("Rotina", 2)}</div>`), /\|Rotina anotações$/, "uma dobra so: o titulo e o dela");
  assert.equal(d(`<div class="lista">${dobra("Saúde", 1)}${dobra("Pessoal", 2)}</div>`), "div.lista|", "duas dobras: sem titulo");
  assert.equal(d(`<div class="lista">${dobra("Saúde", 2)}${dobra("Pessoal", 2)}</div>`), d(`<div class="lista">${dobra("Saúde", 1)}${dobra("Pessoal", 2)}</div>`),
    "o plural da primeira dobra nao muda a digital");
});

test("as pastas das Anotacoes: a mesma chave quando a primeira muda de conta ou some (a busca)", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`PV.cfg = ${JSON.stringify({ "rota.saude": { subs: [] }, "rota.pessoal": { subs: [] } })}; T.anotFechado.clear(); var __html = ${arvoreDeMentira}`);
  const nota = (id, rota) => ({ id, titulo: id, lista: "referencia", plano: null, escala: null, rota, criado: 1 });
  const pastas = notas => m.r(`telaAnotacoes(${JSON.stringify(notas)}.map(i => novoItem(i)), false)`);
  const chave = notas => m.r(`chaveDoBloco("memoria|anotacoes||", __html(${JSON.stringify(pastas(notas))}), 0)`);
  const s1 = nota("s1", "saude"), s2 = nota("s2", "saude"), p1 = nota("p1", "pessoal"), p2 = nota("p2", "pessoal");
  assert.match(pastas([s1, p1]), /^<div class="mem-pastas"[^>]*><details[\s\S]*Saúde[\s\S]*Pessoal/, "Saúde é a primeira pasta");
  const antes = chave([s1, p1, p2]);
  assert.equal(chave([s1, s2, p1, p2]), antes, "a primeira pasta de 1 para 2 anotações");
  assert.equal(chave([p1, p2]), antes, "a busca tira a primeira pasta (sobra uma)");
  assert.equal(chave([p1]), antes, "e a que sobra muda de conta");
  assert.equal(chave([s1, s2, p1]), antes);
});

test("a faixa das nao confirmadas: a mesma chave com uma e com duas", () => {
  const tarefa = id => ({ id, titulo: id, lista: "proximas", plano: null, escala: null, quando: "2026-12-29T14:00", alarme: "urgente", criado: 1 });
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a")] });
  m.r(`var __html = ${arvoreDeMentira}`);
  const chave = () => m.r(`chaveDoBloco("hoje|hoje||", __html(blocoNaoConfirmados()), 0)`);
  assert.match(m.r("blocoNaoConfirmados()"), /<h2>Não confirmada<\/h2>/);
  const uma = chave();
  m.r(`PV.itens.set("b", novoItem(${JSON.stringify(tarefa("b"))}))`);
  assert.match(m.r("blocoNaoConfirmados()"), /<h2>Não confirmadas<\/h2>/);
  assert.equal(chave(), uma);
});
