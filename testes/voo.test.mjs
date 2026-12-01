// Testes das contas do mapa (src/voo.js): rotas dos planos que chegam e o que um toque acerta.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carregar, esc } from "./apoio-telas.mjs";

const CHEGA = (escala, plano = "p") => [{ plano, escala }];
const P = { id: "p", escalas: [esc("e1"), esc("e2"), esc("e3"), esc("e4"), esc("e5")] };

test("cada rota termina no ponto certo e fica inteira dentro do mapa, no celular e no PC", () => {
  const planos = [P, ...["e1", "e2", "e3", "e4", "e5", null].flatMap((e, k) => [0, 1].map(j => ({ id: `v${k}${j}`, chega: CHEGA(e) })))];
  const m = carregar({ planos });
  for (const [W, H] of [[320, 220], [360, 220], [880, 360]]) {
    const { rotas } = m.r(`rotasQueChegam(PV.planos.get("p"), ${W}, ${H})`);
    assert.equal(rotas.length, 12);
    for (const r of rotas) {
      const k = Number(r.plano.id[1]), [x, y] = m.r(`pontoDaRota(${k === 5 ? 1 : `posicaoDaEscala(${k}, 5)`}, ${W}, ${H})`);
      assert.deepEqual([r.x, r.y], [x, y]);
      for (const [a, b] of [[r.x0, r.y0], [r.cx, r.cy], [r.x, r.y]]) assert.ok(a >= 0 && a <= W && b >= 0 && b <= H, JSON.stringify(r));
    }
    for (const r of rotas) assert.ok(r.y0 < H / 2 || r.x0 >= W * 0.07 + 60, "o nome nao cobre o HOJE, que fica embaixo a esquerda");
    for (let k = 0; k < 12; k += 2) assert.notEqual(rotas[k].y0, rotas[k + 1].y0, "dois no mesmo ponto vem de lados opostos");
  }
});

test("no maximo dois por ponto: os outros viram +N; um circulo nao trava", () => {
  const m = carregar({ planos: [P, { id: "a", chega: CHEGA("e2") }, { id: "b", chega: CHEGA("e2") }, { id: "c", chega: CHEGA("e2") }, { id: "d", estado: "pousou", chega: CHEGA("apagada") }, { id: "r", estado: "rascunho", chega: CHEGA(null) }] });
  m.r('PV.planos.get("p").chega = [{ plano: "a", escala: null }]');
  const { rotas, extras } = m.r('rotasQueChegam(PV.planos.get("p"), 360, 220)');
  assert.deepEqual(rotas.map(r => [r.plano.id, r.estado]), [["a", "em_voo"], ["b", "em_voo"], ["d", "pousou"], ["r", "rascunho"]]);
  assert.deepEqual(extras.map(e => e.n), [1]);
  assert.ok(rotas.every(r => r.progresso >= 0 && r.progresso <= 1));
});

test("toque: perto da rota abre o plano, em cima da escala vai para ela, longe nao faz nada", () => {
  const m = carregar({ planos: [P, { id: "v", chega: CHEGA("e3") }] });
  const r = m.r('(() => { const r = rotasQueChegam(PV.planos.get("p"), 360, 220).rotas[0]; return Object.assign({ meio: pontoDaChegada(r, 0.5) }, r); })()');
  const tocou = (x, y) => m.r(`oQueFoiTocado(PV.planos.get("p"), rotasQueChegam(PV.planos.get("p"), 360, 220).rotas, 360, 220, ${x}, ${y})`);
  assert.deepEqual(tocou(r.meio[0] + 12, r.meio[1]), { plano: "v" });
  assert.deepEqual(tocou(r.x0, r.y0), { plano: "v" });
  assert.deepEqual(tocou(r.x, r.y), { escala: "e3" });
  const [x1, y1] = m.r("pontoDaRota(posicaoDaEscala(0, 5), 360, 220)");
  assert.deepEqual(tocou(x1 + 20, y1), { escala: "e1" });
  assert.equal(tocou(355, 5), null);
  assert.ok(m.r(`distanciaDaRota(${JSON.stringify(r)}, ${r.meio[0]}, ${r.meio[1]})`) < 3);
});

test("a estimativa que passou nao faz mais o aviao tremer", () => {
  const codigo = readFileSync(new URL("../src/voo.js", import.meta.url), "utf8");
  assert.ok(!/atrasado|plano\.data/.test(codigo));
});
