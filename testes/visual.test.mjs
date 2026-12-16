import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZ = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const ler = caminho => readFileSync(join(RAIZ, caminho), "utf8");
const ROSA = /b0126b|ff5fb0|fbe9f2|8a0f55|magenta|176,\s*18,\s*107/i;

// Le um dos tres blocos de tokens do estilo.css ("claro" | "escuro-auto" | "escuro") e devolve nome -> valor.
function bloco(css, qual) {
  const aberturas = {
    "claro": /(^|\n):root \{/,
    "escuro-auto": /:root:not\(\[data-theme="light"\]\) \{/,
    "escuro": /:root\[data-theme="dark"\] \{/,
  };
  const m = aberturas[qual].exec(css);
  assert.ok(m, "bloco nao achado: " + qual);
  const ini = m.index + m[0].length;
  const fim = css.indexOf("}", ini);
  const corpo = css.slice(ini, fim).replace(/\/\*[\s\S]*?\*\//g, "");
  const mapa = new Map();
  for (const decl of corpo.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const nome = decl.slice(0, i).trim();
    if (nome.startsWith("--")) mapa.set(nome, decl.slice(i + 1).trim().replace(/\s+/g, " "));
  }
  return mapa;
}

test("tokens: o destaque é violeta nos três blocos, com os valores do desenho", () => {
  const css = ler("src/estilo.css");
  const claro = bloco(css, "claro"), auto = bloco(css, "escuro-auto"), escuro = bloco(css, "escuro");
  assert.equal(claro.get("--destaque"), "#5a3fd6");
  assert.equal(claro.get("--rota"), "#5a3fd6");
  assert.equal(claro.get("--papel"), "#edf1f7");
  assert.equal(claro.get("--folha-2"), "#e4eaf3");
  assert.equal(claro.get("--linha"), "#cfd9e6");
  assert.equal(claro.get("--grad"), "linear-gradient(90deg, #5a3fd6, #3f57d6)");
  assert.equal(escuro.get("--destaque"), "#a78bff");
  assert.equal(escuro.get("--papel"), "#060a13");
  assert.equal(escuro.get("--folha"), "#0d1524");
  assert.equal(escuro.get("--folha-2"), "#141f36");
  assert.equal(escuro.get("--tinta"), "#e9f1fb");
  assert.equal(escuro.get("--grad"), "linear-gradient(90deg, #a78bff, #8fa3ff)");
  for (const v of ["--brilho", "--borda-viva", "--halo", "--grade"]) assert.ok(claro.has(v) && escuro.has(v), v);
  assert.deepEqual([...auto], [...escuro], "os dois escuros são idênticos");
});

test("nenhum rosa sobrou no site: src/ e montar.py", () => {
  const arquivos = readdirSync(join(RAIZ, "src")).filter(n => statSync(join(RAIZ, "src", n)).isFile()).map(n => "src/" + n).concat("montar.py");
  for (const a of arquivos) assert.ok(!ROSA.test(ler(a)), a);
});
