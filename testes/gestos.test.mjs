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

test("concluir pelo gesto chama ACOES.concluir com o id e brinda com desfazer", () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas", titulo: "Tarefa A" }] });
  m.r(`var __c = []; ACOES.concluir = a => { __c.push(a.id); }; var __m = []; ACOES["menu-rapido"] = a => { __m.push(a.id); };`);
  m.r(`executarGesto("direita", "a")`);
  assert.deepEqual(m.r("__c"), ["a"]);
  assert.equal(m.r("__brindes.length"), 1);
  assert.equal(typeof m.r("__desfazer"), "function");
  m.r(`executarGesto("esquerda", "a")`);
  assert.deepEqual(m.r("__m"), ["a"]);
  m.r(`delete ACOES.concluir; executarGesto("direita", "a")`);  // acao ainda inexistente: nao quebra
  assert.deepEqual(m.r("__c"), ["a"]);
});
