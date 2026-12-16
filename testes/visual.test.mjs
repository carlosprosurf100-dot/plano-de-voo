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

test("o aviso que substituiu o artefato antigo também é violeta, com o texto do botão legível nos dois temas", () => {
  const aviso = ler("dist/aviso-artefato.html");
  assert.ok(!ROSA.test(aviso) && !/ff62b0/i.test(aviso));
  assert.match(aviso, /--destaque: #5a3fd6; --sobre-cor: #ffffff;/);
  assert.equal(aviso.match(/--destaque: #a78bff; --sobre-cor: #0b1220;/g).length, 2);
  assert.match(aviso, /background: var\(--destaque\); color: var\(--sobre-cor\);/);
});

// As regras do CSS, sem os comentarios: [seletores, declaracoes]. As de dentro de um @media entram tambem (a expressao
// so casa o bloco mais de dentro).
function regras(css) {
  const lista = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) lista.push([m[1].trim(), m[2]]);
  return lista;
}
// As declaracoes da regra cujo corpo tem o trecho.
function regraCom(css, trecho) {
  const r = regras(css).find(([, corpo]) => corpo.includes(trecho));
  assert.ok(r, "nenhuma regra com " + trecho);
  return r[1];
}
// As declaracoes de todas as regras cuja lista de seletores tem o seletor, juntas (um componente pode estar em mais de uma).
function regraDe(css, seletor) {
  const achadas = regras(css).filter(([sel]) => sel.split(",").map(s => s.trim()).includes(seletor));
  assert.ok(achadas.length, "nenhuma regra para " + seletor);
  return achadas.map(([, corpo]) => corpo).join(";");
}

test("camada: nada que trave a rolagem ou custe bateria", () => {
  const css = ler("src/estilo.css");
  assert.ok(!/background-attachment\s*:\s*fixed/.test(css));
  assert.ok(!/backdrop-filter/.test(css));
  assert.ok(!/\bfilter\s*:[^;{}]*\bblur\(/.test(css), "nenhum filter: blur(");
});

// "#rrggbb" ou "rgba(r, g, b, a)" -> [r, g, b, a]; a sobre b; contraste WCAG.
function cor(v) {
  const h = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  if (h) return [parseInt(h[1], 16), parseInt(h[2], 16), parseInt(h[3], 16), 1];
  const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(v);
  assert.ok(m, "cor que o teste nao le: " + v);
  return m.slice(1).map(Number);
}
const sobre = (a, b) => [0, 1, 2].map(k => a[k] * a[3] + b[k] * (1 - a[3])).concat(1);
const luz = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contraste = (a, b) => { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test("camada: no claro, as cores de aviso passam de 4,5:1 também sob o halo inteiro (o pior ponto do fundo)", () => {
  const claro = bloco(ler("src/estilo.css"), "claro");
  const fundo = sobre(cor(claro.get("--halo")), cor(claro.get("--papel")));
  for (const v of ["--ceu", "--ambar", "--verde", "--vermelho"]) {
    const r = contraste(cor(claro.get(v)), fundo);
    assert.ok(r >= 4.5, `${v} sob o halo: ${r.toFixed(2)}:1`);
  }
});

// O bloco de um @media (o texto entre as chaves dele), sem os comentarios.
function blocoMedia(css, consulta) {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, ""), ini = limpo.indexOf("@media " + consulta + " {");
  assert.ok(ini >= 0, "nenhum @media " + consulta);
  let nivel = 0;
  for (let i = limpo.indexOf("{", ini); i < limpo.length; i++) {
    if (limpo[i] === "{") nivel++;
    else if (limpo[i] === "}" && --nivel === 0) return limpo.slice(limpo.indexOf("{", ini) + 1, i);
  }
  assert.fail("@media sem fim: " + consulta);
}

test("camada: no PC (mouse) a grade e o halo rolam com a página, sem a camada parada (que tira o ClearType); o celular fica com ela", () => {
  const PC = "(hover: hover) and (pointer: fine)", pc = blocoMedia(ler("src/estilo.css"), PC);
  assert.match(regraDe(pc, "body::before"), /display:\s*none/);
  const fundo = regraDe(pc, "body");
  for (const v of ["--halo", "--grade", "--papel"]) assert.ok(fundo.includes(`var(${v})`), v);
  assert.ok(!/fixed/.test(fundo));
  assert.match(regraDe(pc, "#topo"), /background-repeat:\s*no-repeat/);
  // o topo anda com a rolagem so onde o fundo rola: a mesma consulta no nucleo.js
  assert.ok(ler("src/nucleo.js").includes(`matchMedia("${PC}")`));
});

test("camada: a grade fica atrás de tudo e não recebe toque", () => {
  const regra = regraCom(ler("src/estilo.css"), "var(--grade)");
  assert.match(regra, /position\s*:\s*fixed/);
  assert.match(regra, /pointer-events\s*:\s*none/);
  assert.match(regra, /z-index\s*:\s*-\d+/);
});

test("camada: os componentes comuns ganham a borda viva, o degradê e o título em maiúsculas", () => {
  const css = ler("src/estilo.css"), claro = bloco(css, "claro");
  assert.equal(claro.get("--raio"), "10px");
  assert.equal(claro.get("--raio-p"), "6px");
  assert.match(regraDe(css, ".cartao"), /border:\s*1px solid var\(--borda-viva\)/);
  assert.match(regraDe(css, ".agora-cartao"), /border-top:\s*2px solid var\(--destaque\)/);
  assert.match(regraDe(css, ".bt.forte"), /background:\s*var\(--grad\)/);
  assert.match(regraDe(css, "#mais"), /background:\s*var\(--grad\)/);
  assert.match(regraDe(css, "#topo h1"), /text-transform:\s*uppercase/);
  assert.match(regraDe(css, "#abas"), /border-top:\s*1px solid var\(--borda-viva\)/);
  assert.match(regraDe(css, ".abas .conta"), /background:\s*var\(--destaque\)/);
});

// Os arquivos .xml, .java, .json e .gradle de uma pasta, sem as subpastas em `fora` (assets e uma copia do site feita por cap sync).
function arquivosDeTexto(pasta, fora) {
  const achados = [];
  for (const nome of readdirSync(join(RAIZ, pasta))) {
    const caminho = pasta + "/" + nome;
    if (statSync(join(RAIZ, caminho)).isDirectory()) { if (!fora.includes(nome)) achados.push(...arquivosDeTexto(caminho, fora)); }
    else if (/\.(xml|java|json|gradle)$/.test(nome)) achados.push(caminho);
  }
  return achados;
}

test("nenhum rosa sobrou fora do site: ícones, atalho do PC e Android", () => {
  const soltos = ["app/icones.py", "app/capacitor.config.json", "instalar_atalho.py"];
  for (const a of soltos) assert.ok(!ROSA.test(ler(a)), a);
  const pasta = "app/android/app/src/main";
  for (const a of arquivosDeTexto(pasta, ["assets"])) assert.ok(!ROSA.test(ler(a)), a);
});

test("o gerador de ícones escreve as duas cores do Android", () => {
  const xml = ler("app/android/app/src/main/res/values/ic_launcher_background.xml");
  assert.match(xml, /name="ic_launcher_background">#5A3FD6</);
  assert.match(xml, /name="ic_entrada_fundo">#ECE8FB</);
  const gerador = ler("app/icones.py");
  assert.ok(gerador.includes("ic_entrada_fundo") && gerador.includes("#ECE8FB"));
});
