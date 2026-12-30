// O menu de abas que expande (Memoria, Acoes e Planos): o "▾ Mais" abre a fileira inteira, o "▴ Menos" fecha.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const ITENS = 'menuDeAbas("memoria", [["a", "A"], ["b", "B"]], "a", "memoria-sub", "memoria", "Partes da memória")';
const aberto = (m, nome) => m.r(`MENU_ABERTO.${nome}`);
const nav = (h, nome) => (new RegExp(`<nav [^>]*data-menu="${nome}"[^>]*>[\\s\\S]*?</nav>`).exec(h) || [""])[0];

test('menuDeAbas fechado mostra "▾ Mais" com aria-expanded=false', () => {
  const h = carregar().r(ITENS);
  assert.match(h, /^<nav class="menu-abas mem-subs" data-menu="memoria" aria-label="Partes da memória"><div class="trilho">/);
  assert.match(h, /<\/div><button type="button" class="pilula menu-mais" data-acao="menu-abas" data-v="memoria" aria-expanded="false" aria-label="Mostrar todas as abas">▾ Mais<\/button><button type="button" class="ajuda" data-ajuda="memoria"[^>]*>\?<\/button><\/nav>$/);
  assert.ok(!h.includes("data-aberto"));
});

test('menuDeAbas aberto mostra "▴ Menos" e data-aberto', () => {
  const m = carregar();
  m.r("MENU_ABERTO.memoria = true");
  const h = m.r(ITENS);
  assert.match(h, /^<nav [^>]*aria-label="Partes da memória" data-aberto>/);
  assert.match(h, /aria-expanded="true" aria-label="Mostrar menos abas">▴ Menos<\/button>/);
});

test("telaMemoria usa o menu, com as 8 abas", () => {
  const m = carregar();
  m.r('T.rota = "memoria"');
  const h = nav(m.r("telaMemoria()"), "memoria");
  assert.match(h, /class="menu-abas mem-subs"/);
  assert.equal([...h.matchAll(/data-acao="memoria-sub"/g)].length, 8);
  assert.match(h, /data-v="performance"/);
  assert.match(h, /data-acao="menu-abas"/);
});

test("Ações e Planos usam o menu", () => {
  const m = carregar();
  for (const [rota, tela, classe, abas] of [["acoes", "telaAcoes()", "ac-subs", 7], ["planos", "telaPlanos()", "pl-subs", 5]]) {
    m.r(`T.rota = "${rota}"`);
    const h = nav(m.r(tela), rota);
    assert.ok(h.includes(`class="menu-abas ${classe}"`), rota);
    assert.equal([...h.matchAll(new RegExp(`data-acao="${rota}-sub"`, "g"))].length, abas, rota);
    assert.match(h, /data-acao="menu-abas"/);
  }
});

test("escolher uma aba fecha o menu", () => {
  const m = carregar();
  for (const [nome, v] of [["memoria", "performance"], ["acoes", "matriz"], ["planos", "mapa"]]) {
    m.semTrava();
    m.r(`T.rota = "${nome}"; MENU_ABERTO.${nome} = true; ACOES["${nome}-sub"]({ v: "${v}" })`);
    assert.equal(aberto(m, nome), false, nome);
    assert.equal(m.r(`T.subs.${nome}`), v);
  }
});

test("o botão alterna, só o menu daquela tela, e redesenha", () => {
  const m = carregar();
  const antes = m.r("__desenhou");
  m.r('ACOES["menu-abas"]({ v: "planos" })');
  assert.equal(aberto(m, "planos"), true);
  m.semTrava();
  m.r('ACOES["menu-abas"]({ v: "planos" })');
  assert.equal(aberto(m, "planos"), false);
  assert.deepEqual([aberto(m, "memoria"), aberto(m, "acoes")], [false, false]);
  assert.equal(m.r("__desenhou") - antes, 2);
});

test("outras pílulas não mudam", () => {
  assert.equal(carregar().r('pilulas([["a","A"]], "a", "x")'),
    '<div class="trilho"><button type="button" class="pilula" data-acao="x" data-v="a" aria-pressed="true">A</button></div>');
});

/* Um menu de mentira: a fileira tem `conteudo` px; a caixa dela tem `largura` px, menos 90 quando o botao aparece.
   A pilula escolhida fica em [esq, esq + 100]; scrollIntoView rolaria a pagina e por isso nunca e chamado. */
const FALSO = `var __menu = (conteudo, largura, { aberto = false, esq = 0 } = {}) => {
  const attrs = new Set(aberto ? ["data-aberto"] : []), caixa = () => largura - (attrs.has("data-transborda") ? 90 : 0);
  const trilho = { scrollLeft: 0, get clientWidth() { return caixa(); }, get scrollWidth() { return aberto ? caixa() : Math.max(conteudo, caixa()); },
    getBoundingClientRect: () => ({ left: 0, right: caixa() }),
    querySelector: () => ({ getBoundingClientRect: () => ({ left: esq - trilho.scrollLeft, right: esq + 100 - trilho.scrollLeft }),
      scrollIntoView() { throw new Error("rolaria a pagina"); } }) };
  return { attrs, trilho, querySelector: () => trilho, querySelectorAll: () => [trilho], hasAttribute: n => attrs.has(n),
    toggleAttribute(n, liga) { if (liga) attrs.add(n); else attrs.delete(n); } };
}; var __medir = e => marcarMenusQueTransbordam({ querySelectorAll: s => s === ".menu-abas" ? [e] : [] });`;

test("marcarMenusQueTransbordam: o botão só com aba de fora, medindo sem ele", () => {
  const m = carregar();
  m.r(FALSO);
  assert.equal(m.r('var e = __menu(700, 390); __medir(e); e.attrs.has("data-transborda")'), true);
  assert.equal(m.r('var e = __menu(390, 390); __medir(e); e.attrs.has("data-transborda")'), false);
  assert.equal(m.r('var e = __menu(391, 390); __medir(e); e.attrs.has("data-transborda")'), false, "1 px de arredondamento nao conta");
  /* a janela alargou: com o botao a caixa teria 340 e o conteudo (400) nao caberia; sem ele, cabe */
  assert.equal(m.r('var e = __menu(400, 430); e.attrs.add("data-transborda"); __medir(e); e.attrs.has("data-transborda")'), false);
  m.r("marcarMenusQueTransbordam(null); marcarMenusQueTransbordam({})");  // sem raiz: nada quebra
});

test("marcarMenusQueTransbordam: fechado, a aba escolhida fica à vista sem rolar a página", () => {
  const m = carregar();
  m.r(FALSO);
  /* cabia ate 390, mas o botao tirou 90 px: a escolhida (250 a 350) anda para dentro dos 300 */
  assert.equal(m.r("var e = __menu(700, 390, { esq: 250 }); __medir(e); e.trilho.scrollLeft"), 66);
  assert.equal(m.r("var e = __menu(700, 390, { esq: 250, aberto: true }); __medir(e); e.trilho.scrollLeft"), 0);
});

test("mudar o tamanho da janela mede de novo", () => {
  const m = carregar();
  m.r(FALSO + 'var e = __menu(700, 390); document.querySelectorAll = s => s === ".menu-abas" ? [e] : []');
  m.disparar("resize");
  assert.equal(m.r('e.attrs.has("data-transborda")'), true);
});

test("trocar de aba principal fecha os menus; voltar acha fechado", () => {
  const m = carregar();
  m.r('navegar("memoria"); MENU_ABERTO.memoria = true; MENU_ABERTO.planos = true; navegar("memoria")');
  assert.equal(aberto(m, "memoria"), true, "tocar na aba em que ja esta nao fecha");
  m.r('navegar("hoje"); navegar("memoria")');
  assert.deepEqual([aberto(m, "memoria"), aberto(m, "acoes"), aberto(m, "planos")], [false, false, false]);
  assert.ok(!nav(m.r("telaMemoria()"), "memoria").includes("data-aberto"));
});

/* o toque duplo: abrir ou fechar o menu muda os botoes de lugar debaixo do dedo; o segundo toque e eco (nucleo.js) */
test("o segundo toque logo depois não desfaz o abrir do menu", () => {
  const m = carregar();
  m.r('ACOES["menu-abas"]({ v: "planos" }); ACOES["menu-abas"]({ v: "planos" })');
  assert.equal(aberto(m, "planos"), true);
});

test("o segundo toque logo depois do ▾ Mais não escolhe aba", () => {
  for (const [nome, v] of [["memoria", "performance"], ["acoes", "matriz"], ["planos", "hangar"]]) {
    const m = carregar();
    m.r(`T.rota = "${nome}"; ACOES["menu-abas"]({ v: "${nome}" }); ACOES["${nome}-sub"]({ v: "${v}" })`);
    assert.equal(aberto(m, nome), true, nome);
    assert.notEqual(m.r(`T.subs.${nome}`), v, nome);
  }
});

test('o segundo toque depois do ▴ Menos, ou de escolher no menu aberto, não abre o "+ Lista"', () => {
  for (const primeiro of ['ACOES["menu-abas"]({ v: "memoria" })', 'ACOES["memoria-sub"]({ v: "listas" })']) {
    const m = carregar();
    m.r(`T.rota = "memoria"; MENU_ABERTO.memoria = true; ${primeiro}; ACOES["ls-nova"]({})`);
    assert.equal(m.r("pilhaDeFolhas.length + (folhaAtual ? 1 : 0)"), 0, primeiro);
  }
});
