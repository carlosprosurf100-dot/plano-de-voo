// Testes do visor de foto (src/visor.js): o desenho e as contas do zoom, sem navegador.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { RUIM, carregar } from "./apoio-telas.mjs";

const RAIZ = new URL("../src/", import.meta.url);
function visor() {
  const ctx = vm.createContext({ console });
  for (const arq of ["dados.js", "ajuda.js", "entrar.js", "visor.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
}

test("visor: a foto pedida, a conta, as setas e o fechar; com uma foto só, sem setas nem conta", () => {
  const r = visor();
  const h = r('htmlDoVisor(["a", "b", "c"], 1)');
  assert.equal((h.match(/<img /g) || []).length, 1);
  assert.match(h, /data-foto="b"/);
  assert.match(h, />2 de 3</);
  assert.match(h, /data-acao="visor-passar" data-dir="-1"/);
  assert.match(h, /data-acao="visor-passar" data-dir="1"/);
  assert.match(h, /data-acao="visor-fechar"/);
  const primeira = r('htmlDoVisor(["a", "b"], 0)');
  assert.match(primeira, /data-dir="-1"[^>]*disabled/);
  assert.ok(!/data-dir="1"[^>]*disabled/.test(primeira));
  const uma = r('htmlDoVisor(["a"], 0)');
  assert.ok(!uma.includes("visor-passar"));
  assert.ok(!uma.includes(" de 1<"));
  assert.match(uma, /data-acao="visor-fechar"/);
  const ruim = r(`htmlDoVisor([${JSON.stringify(RUIM)}], 0)`);
  assert.ok(!ruim.includes(RUIM), "o nome da foto vai escapado");
});

test("visor: o zoom fica entre 1 e 5 e a foto aproximada não sai da tela", () => {
  const r = visor();
  assert.deepEqual([r("limitarZoom(0.3)"), r("limitarZoom(2)"), r("limitarZoom(9)")], [1, 2, 5]);
  assert.deepEqual(r("limitarDeslocamento(500, -500, 2, 400, 300)"), { x: 200, y: -150 });
  assert.deepEqual(r("limitarDeslocamento(50, -20, 2, 400, 300)"), { x: 50, y: -20 });
  assert.deepEqual(r("limitarDeslocamento(80, 80, 1, 400, 300)"), { x: 0, y: 0 });
});

test("as fotos da ficha e do plano abrem o visor; as miniaturas das listas continuam abrindo a ficha", () => {
  const { r } = carregar({ itens: [{ id: "a", lista: "proximas", fotos: ["f1.png", "f2.png"] }] });
  const bloco = r('blocoFotos(["f1.png", "f2.png"], "nada")');
  assert.match(bloco, /data-acao="ver-foto" data-k="0"[^>]*><img[^>]*data-foto="f1.png"/);
  assert.match(bloco, /data-acao="ver-foto" data-k="1"/);
  assert.ok(!r('etiquetas(PV.itens.get("a"))').includes("ver-foto"));
});
