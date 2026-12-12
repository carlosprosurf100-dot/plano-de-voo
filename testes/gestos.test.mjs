// Os gestos das fichas (src/gestos.js): a decisao pura e a ligacao unica.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const R = { limiar: 44, trava: 10 };
const decide = (m, dx, dy, dt) => m.r(`decidirGesto(${dx}, ${dy}, ${dt}, { limiar: 44, trava: 10 })`);

test("decidirGesto: rolar, direita, esquerda, segurar e nada", () => {
  const m = carregar();
  assert.equal(decide(m, 6, 12, 50), "rolar");
  assert.equal(decide(m, 60, 4, 200), "direita");
  assert.equal(decide(m, -60, 4, 200), "esquerda");
  assert.equal(decide(m, 2, 2, 400), "segurar");
  assert.equal(decide(m, 20, 0, 100), null);
  assert.equal(decide(m, 44, 0, 100), "direita", "no limiar executa");
  assert.equal(decide(m, 43, 0, 100), null);
  assert.equal(decide(m, 60, 70, 200), "rolar", "mais vertical que horizontal: rola");
  assert.equal(decide(m, 30, 0, 500), null, "andou: nao e segurar");
  assert.equal(decide(m, 60, 4, 500), "direita", "deslizou devagar tambem vale");
  assert.equal(m.r("decidirGesto(60, 4, 200)"), "direita", "o limiar tem padrao");
});

test("ligarGestos liga uma vez so por raiz", () => {
  const m = carregar();
  m.r(`var __n = 0; var __raiz = { dataset: {}, addEventListener() { __n++; } }; ligarGestos(__raiz); ligarGestos(__raiz); ligarGestos(__raiz);`);
  const depois = m.r("__n");
  assert.ok(depois > 0, "ligou os ouvintes");
  assert.equal(m.r("__raiz.dataset.gestos"), "1");
  m.r("ligarGestos(__raiz)");
  assert.equal(m.r("__n"), depois, "sem ouvintes empilhados");
  m.r("ligarGestos(null)");
});

test("concluir pelo gesto chama ACOES.concluir com id e origem, e nao brinda (o brinde e da acao)", () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas", titulo: "Tarefa A" }] });
  m.r(`var __c = []; ACOES.concluir = a => { __c.push(a.id + ":" + a.origem); }; var __m = []; ACOES["menu-rapido"] = a => { __m.push(a.id); };`);
  m.r(`executarGesto("direita", "a")`);
  assert.deepEqual(m.r("__c"), ["a:gesto"]);
  assert.equal(m.r("__brindes.length"), 0);
  m.r(`executarGesto("esquerda", "a")`);
  assert.deepEqual(m.r("__m"), ["a"]);
  m.r(`delete ACOES.concluir; executarGesto("direita", "a")`);  // acao ainda inexistente: nao quebra
  assert.deepEqual(m.r("__c"), ["a:gesto"]);
});

/* Uma ficha de bloco do Hoje e arrastavel (arrastar.js) e deslizavel: com o mouse, o arrasto comeca aos 6 px e o deslizar
   travaria o eixo aos 10 px, os dois na mesma ficha. Com o arrasto em andamento (body.arrastando), o deslizar desiste:
   a ficha volta ao lugar e soltar nao conclui. Sem arrasto, o deslizar segue como sempre. */
test("com um arrasto em andamento, o deslizar desiste: soltar nao conclui; sem arrasto, conclui", () => {
  const casos = [
    ["toque, sem arrasto", "touch", "nunca", ["a:gesto"]],
    ["mouse, sem arrasto", "mouse", "nunca", ["a:gesto"]],
    ["mouse, arrasto desde o comeco", "mouse", "logo", []],
    ["toque segurado, arrasto desde o comeco", "touch", "logo", []],
    ["arrasto que comeca com o deslizar ja travado", "mouse", "depois", []],
  ];
  for (const [nome, tipo, quando, esperado] of casos) {
    const m = carregar();
    m.r(`var __c = []; ACOES.concluir = a => { __c.push(a.id + ":" + a.origem); }; var __arr = ${JSON.stringify(quando === "logo")};
      document.body.classList = { contains: c => c === "arrastando" && __arr };
      var __ouve = {}; var __raiz = { dataset: {}, addEventListener(t, fn) { __ouve[t] = fn; } }; ligarGestos(__raiz);
      var __ficha = { dataset: { id: "a" }, style: {}, classList: { add() {}, remove() {} }, parentNode: null, offsetWidth: 0, setPointerCapture() {} };
      var __ev = (x, y, type = "") => ({ target: { closest: () => __ficha }, isPrimary: true, pointerType: ${JSON.stringify(tipo)}, button: 0, pointerId: 1, clientX: x, clientY: y, type });
      __ouve.pointerdown(__ev(100, 100));
      __ouve.pointermove(__ev(112, 100));`);
    if (quando === "depois") {
      assert.equal(m.r("__ficha.style.transform"), "translateX(12px)", nome + ": o deslizar tinha travado o eixo");
      m.r("__arr = true");
    }
    m.r(`__ouve.pointermove(__ev(170, 101)); __ouve.pointerup(__ev(170, 101, "pointerup"));`);
    assert.deepEqual(m.r("__c"), esperado, nome);
    if (!esperado.length) assert.equal(m.r("__ficha.style.transform"), "", nome + ": a ficha volta ao lugar");
  }
});

/* No PC, segurar o mouse numa ficha abre o menu rapido. Na ficha que se arrasta (dentro de uma zona: os blocos do Hoje, a
   matriz), segurar parado um instante antes de arrastar abria o menu por cima do arrasto: ali o mouse so arrasta. O toque
   segue com o arrastar.js (segurar e arrastar). */
test("segurar com o mouse: abre o menu na ficha comum, nunca na que se arrasta; o toque nao muda", async () => {
  const casos = [["mouse, ficha comum", "mouse", false, ["a"]], ["mouse, ficha que se arrasta", "mouse", true, []], ["toque, ficha que se arrasta", "touch", true, []], ["toque, ficha comum", "touch", false, []]];
  for (const [nome, tipo, arrasta, esperado] of casos) {
    const m = carregar();
    m.r(`var __m = []; ACOES["menu-rapido"] = a => { __m.push(a.id); };
      var __ouve = {}; var __raiz = { dataset: {}, addEventListener(t, fn) { __ouve[t] = fn; } }; ligarGestos(__raiz);
      var __ficha = { dataset: { id: "a" }, style: {}, classList: { add() {}, remove() {} }, parentNode: null, offsetWidth: 0, setPointerCapture() {},
        matches: s => ${arrasta} && s === "[data-solta] [data-arrasta]" };
      __ouve.pointerdown({ target: { closest: () => __ficha }, isPrimary: true, pointerType: ${JSON.stringify(tipo)}, button: 0, pointerId: 1, clientX: 100, clientY: 100 });`);
    await new Promise(ok => setTimeout(ok, 420));
    assert.deepEqual(m.r("__m"), esperado, nome);
  }
});
