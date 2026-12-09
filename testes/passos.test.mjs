// Passos com detalhes: editar, mudar a ordem, notas, links e fotos (src/subtarefas.js, folhas.js, agora.js, registro.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const campos = {};
  const elemento = () => ({ innerHTML: "", textContent: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const els = {};
  const documento = { body: elemento(), activeElement: null, createElement: elemento,
    getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "anotacoes.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js", "agora.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var desenhar = () => {}; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t, f || null]); };
    var Nativo = { P: null }; var imgFoto = id => '<img data-foto="' + esc(id) + '">';
    var Banco = { item: it => { __ch.push(["item", copia(it)]); PV.itens.set(it.id, it); }, cfg: p => { __ch.push(["cfg", copia(p)]); PV.cfg = Object.assign({}, PV.cfg, p); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r, ctx, campos, html: () => els.folha ? els.folha.innerHTML : "", el: id => els[id] };
}
const S = (id, mais = {}) => Object.assign({ id, texto: id, feito: null }, mais);
const tarefa = (subs, mais = {}) => JSON.stringify(Object.assign({ id: "a", titulo: "Pagar boleto", nota: "", lista: "proximas", quando: null, feitoEm: null, fotos: [], criado: 1, subtarefas: subs }, mais));
const ids = r => r => r.map(s => s.id);
const gravados = r => r("__ch.filter(c => c[0] === 'item').map(c => c[1])");
const ultimo = r => gravados(r).pop();
const brindes = r => r("__ch.filter(c => c[0] === 'brinde').map(c => c[1])");
const ficha = (campos, valores = {}) => {
  for (const k of Object.keys(campos)) delete campos[k];
  for (const [k, v] of Object.entries(Object.assign({ "e-titulo": "Pagar boleto", "e-nota": "", "e-lista": "proximas", "e-ctx": "", "e-min": "", "e-quem": "", "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "", "e-sub-novo": "" }, valores))) campos["#" + k] = { value: v, checked: false };
};
const livre = r => r("botoesMudaramEm = 0");

/* ---------- regras puras ---------- */
test("editar: texto e detalhes mudam so o passo pedido; vazio nao apaga o texto; detalhes vazios tiram o campo", () => {
  const { r } = carregar();
  const it = tarefa([S("a"), S("b", { nota: "velha", fotos: ["f1"] })]);
  let o = r(`editarSubtarefa(${it}, "a", { texto: "  novo  ", nota: " ligar 0800 " })`);
  assert.deepEqual(o.map(s => [s.id, s.texto, s.nota]), [["a", "novo", "ligar 0800"], ["b", "b", "velha"]]);
  o = r(`editarSubtarefa(${it}, "a", { texto: "   " })`);
  assert.equal(o[0].texto, "a");
  o = r(`editarSubtarefa(${it}, "b", { nota: "  " })`);
  assert.equal("nota" in o[1], false);
  assert.deepEqual(o[1].fotos, ["f1"]);
  // nunca mexe no item recebido
  const { r: r2 } = carregar();
  r2(`var it0 = ${it}; var antes = JSON.stringify(it0); editarSubtarefa(it0, "b", { texto: "x", nota: "" }); moverSubtarefa(it0, "a", 1); fotosDaSubtarefa(it0, "a", ["z"]);`);
  assert.equal(r2("JSON.stringify(it0) === antes"), true);
  // passo que nao existe: copia igual
  assert.deepEqual(r(`editarSubtarefa(${it}, "zz", { texto: "x" })`).map(s => s.texto), ["a", "b"]);
});
test("mover: setas trocam com o vizinho, na ponta nada muda, e nenhum passo some ou repete", () => {
  const { r } = carregar();
  const it = tarefa([S("a"), S("b"), S("c")]);
  const o = (cod) => r(cod).map(s => s.id).join("");
  assert.equal(o(`moverSubtarefa(${it}, "b", -1)`), "bac");
  assert.equal(o(`moverSubtarefa(${it}, "b", 1)`), "acb");
  assert.equal(o(`moverSubtarefa(${it}, "a", -1)`), "abc");
  assert.equal(o(`moverSubtarefa(${it}, "c", 1)`), "abc");
  assert.equal(o(`moverSubtarefa(${it}, "zz", 1)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", 2)`), "bca");
  assert.equal(o(`moverSubtarefaPara(${it}, "c", 0)`), "cab");
  assert.equal(o(`moverSubtarefaPara(${it}, "c", 99)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", -5)`), "abc");
  assert.equal(o(`moverSubtarefaPara(${it}, "a", "x")`), "abc");
  assert.equal(r(`moverSubtarefa(${tarefa([S("a", { feito: 5, nota: "n" }), S("b")])}, "a", 1)`)[1].nota, "n");  // leva o que e dele
});
test("fotos do passo: sem repetir, e vazio tira o campo", () => {
  const { r } = carregar();
  const it = tarefa([S("a", { fotos: ["f1"] }), S("b")]);
  assert.deepEqual(r(`fotosDaSubtarefa(${it}, "a", ["f1", "f2", "f2", "", 3])`)[0].fotos, ["f1", "f2"]);
  assert.equal("fotos" in r(`fotosDaSubtarefa(${it}, "a", [])`)[0], false);
  assert.deepEqual(r(`fotosDaSubtarefa(${it}, "b", ["x"])`)[1].fotos, ["x"]);
});
test("etiquetas e links: so http e https, sem a pontuacao do fim", () => {
  const { r } = carregar();
  assert.deepEqual(r(`rotulosDoPasso({ nota: "x", fotos: ["a"] })`), ["nota", "1 foto"]);
  assert.deepEqual(r(`rotulosDoPasso({ nota: "  ", fotos: ["a", "b"] })`), ["2 fotos"]);
  assert.deepEqual(r(`rotulosDoPasso({})`), []);
  assert.deepEqual(r(`linksDoTexto("veja https://a.com/x, e http://b.org. javascript:alert(1) ftp://c.com data:text/html,x https://a.com/x")`), ["https://a.com/x", "http://b.org"]);
});

/* ---------- registro ---------- */
test("registro: texto, detalhes e ordem tem frase propria; o resto continua 'Mudou os passos'", () => {
  const { r } = carregar();
  const f = (a, b) => r(`regFrasesItem({ acao: "mudou", campos: { subtarefas: [${JSON.stringify(a)}, ${JSON.stringify(b)}] } }, null, 0)`);
  const base = [S("a", { texto: "ligar" }), S("b", { texto: "pagar" })];
  assert.deepEqual(f(base, [S("a", { texto: "ligar pro banco" }), base[1]]), ["Mudou o passo: ligar → ligar pro banco"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { nota: "0800" }), base[1]]), ["Pôs detalhes no passo ligar"]);
  assert.deepEqual(f(base, [base[1], base[0]]), ["Mudou a ordem dos passos"]);
  assert.deepEqual(f(base, [...base, S("c")]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [base[0]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { feito: 5 }), base[1]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { fotos: ["x"] }), base[1]]), ["Mudou os passos"]);
  // passo novo e movido: ordem dos que ja existiam nao mudou
  assert.deepEqual(f(base, [S("c"), ...base]), ["Mudou os passos"]);
});

/* ---------- a ficha ---------- */
test("ficha: o texto do passo abre o Passo, as etiquetas aparecem e o Mudar ordem so com 2 passos", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { nota: "x" }), S("s2", { fotos: ["f1", "f2"] })])}); abrirEdicao("a");`);
  const h = html();
  assert.match(h, /data-acao="passo-abrir"[^>]*data-sub="s1"[\s\S]*?<span class="etq">nota<\/span>/);
  assert.match(h, /<span class="etq">2 fotos<\/span>/);
  assert.match(h, /data-acao="passos-ordem"[^>]*>Mudar ordem</);
  assert.match(h, /data-ajuda="ordempassos"/);
  r(`PV.itens.set("b", ${tarefa([S("s1")], { id: "b" })}); abrirEdicao("b");`);
  assert.doesNotMatch(html(), /passos-ordem/);
  assert.doesNotMatch(html(), /<span class="etq">/);
});
test("Mudar ordem: setas gravam na hora a partir do item lido de novo; Pronto desliga", () => {
  const { r, el } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2"), S("s3")])}); abrirEdicao("a");`);
  livre(r);
  r(`ACOES_SUBTAREFAS["passos-ordem"]({ id: "a" })`);
  let h = el("e-subs").innerHTML;
  assert.match(h, /data-solta="passos:a"/);
  assert.match(h, /data-arrasta="s2"/);
  assert.match(h, /data-acao="sub-mover"[^>]*data-sub="s1"[^>]*data-dir="-1"[^>]*disabled/);
  assert.doesNotMatch(h, /data-acao="sub-tirar"/);
  assert.match(h, />Pronto</);
  // outro aparelho acrescentou um passo no meio tempo: a seta trabalha no item vivo, nada some nem repete
  r(`PV.itens.get("a").subtarefas = PV.itens.get("a").subtarefas.concat([{ id: "z", texto: "de fora", feito: null }])`);
  livre(r);
  r(`ACOES_SUBTAREFAS["sub-mover"]({ id: "a", sub: "s3", dir: "-1" })`);
  assert.deepEqual(ultimo(r).subtarefas.map(s => s.id), ["s1", "s3", "s2", "z"]);
  // na ponta nao grava
  const n = gravados(r).length;
  livre(r);
  r(`ACOES_SUBTAREFAS["sub-mover"]({ id: "a", sub: "s1", dir: "-1" })`);
  assert.equal(gravados(r).length, n);
  r(`ACOES_SUBTAREFAS["passos-ordem"]({ id: "a" })`);
  assert.doesNotMatch(el("e-subs").innerHTML, /data-solta="passos:a"/);
  assert.match(el("e-subs").innerHTML, /sub-tirar/);
});
test("arrastar: soltar antes de outro, no fim, e no mesmo lugar", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2"), S("s3")])}); abrirEdicao("a");`);
  livre(r); r(`soltarPasso("passos:a", "s3", "s1")`);
  assert.deepEqual(ultimo(r).subtarefas.map(s => s.id), ["s3", "s1", "s2"]);
  livre(r); r(`soltarPasso("passos:a", "s3", null)`);
  assert.deepEqual(ultimo(r).subtarefas.map(s => s.id), ["s1", "s2", "s3"]);
  const n = gravados(r).length;
  livre(r); r(`soltarPasso("passos:a", "s2", "s3")`);  // ja esta antes do s3
  livre(r); r(`soltarPasso("passos:a", "zz", "s3")`);
  assert.equal(gravados(r).length, n);
});

/* ---------- a folha do Passo ---------- */
test("tocar no passo salva a ficha primeiro; Salvar grava e a ficha volta com o que ele digitou", async () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { texto: "ligar" })])}); abrirEdicao("a");`);
  ficha(campos, { "e-titulo": "Titulo digitado", "e-nota": "nota digitada", "e-sub-novo": "rascunho de passo" });
  livre(r);
  await r(`ACOES_SUBTAREFAS["passo-abrir"]({ id: "a", sub: "s1" })`);
  const it = r(`PV.itens.get("a")`);
  assert.equal(it.titulo, "Titulo digitado");
  assert.equal(it.nota, "nota digitada");
  assert.match(html(), /id="p-texto" value="ligar"/);
  assert.match(html(), /Texto do passo[\s\S]*Detalhes[\s\S]*Fotos/);
  assert.match(html(), /data-ajuda="passo"/);
  for (const t of ["Apagar passo", "Salvar", ">Feito<"]) assert.ok(html().includes(t), t);
  // vazio nao grava
  campos["#p-texto"] = { value: "   " }; campos["#p-nota"] = { value: "x" };
  livre(r); const n = gravados(r).length;
  r(`ACOES_SUBTAREFAS["passo-salvar"]()`);
  assert.equal(gravados(r).length, n);
  assert.equal(brindes(r).pop(), "O passo precisa de um texto.");
  assert.equal(r("folhaAtual.PS !== undefined"), true);
  campos["#p-texto"] = { value: " ligar pro banco " }; campos["#p-nota"] = { value: "ver https://banco.com/x" };
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-salvar"]()`);
  const novo = ultimo(r);
  assert.deepEqual(novo.subtarefas.map(s => [s.texto, s.nota]), [["ligar pro banco", "ver https://banco.com/x"]]);
  // a Ficha voltou, com o titulo salvo e o rascunho do "+ passo"
  assert.match(html(), /id="e-titulo" value="Titulo digitado"/);
  assert.match(html(), /<span class="etq">nota<\/span>/);
  assert.equal(campos["#e-sub-novo"].value, "rascunho de passo");
  assert.equal(r("folhaAtual.E !== undefined"), true);
});
test("Passo: links http e https clicaveis, texto do usuario escapado", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { texto: "<b>x</b>", nota: 'abrir http://a.com/p?x=1&y="2" e https://b.org. javascript:alert(1)' })])}); abrirPasso("a", "s1");`);
  const h = html();
  assert.match(h, /<a class="bt" href="http:\/\/a\.com\/p\?x=1&amp;y=" target="_blank" rel="noopener">Abrir a\.com<\/a>/);
  assert.match(h, /href="https:\/\/b\.org"/);
  assert.doesNotMatch(h, /href="javascript/);
  assert.doesNotMatch(h, /<b>x<\/b>/);
});
test("Feito no ultimo passo conclui a tarefa, com Desfazer; no meio so marca; Desfazer reabre", () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { feito: 5 }), S("s2", { texto: "dois" })])}); abrirPasso("a", "s2");`);
  campos["#p-texto"] = { value: "dois editado" }; campos["#p-nota"] = { value: "" };
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-feito"]({ feito: "1" })`);
  const it = ultimo(r);
  assert.ok(it.feitoEm > 0);
  assert.equal(it.subtarefas[1].texto, "dois editado");
  assert.ok(it.subtarefas[1].feito > 0);
  const b = r("__ch.filter(c => c[0] === 'brinde').pop()");
  assert.equal(b[1], "Todos os passos feitos — tarefa concluída");
  assert.equal(typeof b[2], "object");
  r(`PV.itens.get("a").titulo = "mudou fora"; __ch.filter(c => c[0] === 'brinde').pop()[2]()`);
  const des = ultimo(r);
  assert.equal(des.feitoEm, null);
  assert.equal(des.titulo, "mudou fora");
  assert.equal(des.subtarefas[1].feito, null);
  // passo feito mostra Desfazer
  r(`PV.itens.set("b", ${tarefa([S("s1", { feito: 5 }), S("s2")], { id: "b" })}); abrirPasso("b", "s1");`);
  assert.match(html(), /data-acao="passo-feito" data-feito="">Desfazer</);
  // no meio: so marca, sem brinde de conclusao
  r(`PV.itens.set("c", ${tarefa([S("s1"), S("s2")], { id: "c" })}); abrirPasso("c", "s1"); __ch.length = 0;`);
  campos["#p-texto"] = { value: "s1" }; campos["#p-nota"] = { value: "" };
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-feito"]({ feito: "1" })`);
  assert.equal(ultimo(r).feitoEm, null);
  assert.deepEqual(brindes(r), []);
});
test("Apagar passo: sem nada apaga direto; com detalhes ou fotos pede confirmacao e guarda o que ele digitou", () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2", { nota: "algo" })])}); abrirPasso("a", "s1");`);
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar"]()`);
  assert.deepEqual(ultimo(r).subtarefas.map(s => s.id), ["s2"]);
  r(`PV.itens.set("b", ${tarefa([S("s1", { fotos: ["f"] })], { id: "b" })}); abrirPasso("b", "s1");`);
  campos["#p-texto"] = { value: "digitado" }; campos["#p-nota"] = { value: "texto novo" };
  const n = gravados(r).length;
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar"]()`);
  assert.equal(gravados(r).length, n);
  assert.match(html(), /Apagar este passo\?/);
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar-nao"]()`);
  assert.match(html(), /id="p-texto" value="digitado"/);
  assert.match(html(), />texto novo<\/textarea>/);
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar"]()`);  // abre a confirmacao de novo
  assert.match(html(), /Apagar este passo\?/);
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar"]()`);  // confirmou
  assert.deepEqual(ultimo(r).subtarefas, []);
});
test("fotos do passo: entram no passo mesmo com a folha fechada, e nunca na tarefa", async () => {
  const { r, ctx } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2")], { fotos: ["da-tarefa"] })});
     var __sobe = []; Cap.fotos = { upload: a => new Promise(res => __sobe.push(() => res({ id: "nova-" + a }))) };
     abrirPasso("a", "s1");`);
  assert.deepEqual(r("folhaAtual.PS.fotos"), []);
  const lista = vm.runInContext("folhaAtual.PS.fotos", ctx);
  const p1 = vm.runInContext(`enviarFoto(folhaAtual.PS.fotos, "um")`, ctx);
  const p2 = vm.runInContext(`enviarFoto(folhaAtual.PS.fotos, "dois")`, ctx);
  assert.equal(r("temFoto(folhaAtual.PS.fotos)"), true);
  r("fecharFolha()");  // a folha fecha antes de a subida acabar
  r("__sobe[0]()"); await p1;
  r("__sobe[1]()"); await p2;
  const it = r(`PV.itens.get("a")`);
  assert.deepEqual(it.subtarefas[0].fotos, ["nova-um", "nova-dois"]);
  assert.equal("fotos" in it.subtarefas[1], false);
  assert.deepEqual(it.fotos, ["da-tarefa"]);
  assert.deepEqual(JSON.parse(JSON.stringify(lista)), ["nova-um", "nova-dois"]);
  // passo apagado antes de a foto chegar: nao quebra, nao grava
  r(`PV.itens.set("b", ${tarefa([S("s1")], { id: "b" })}); abrirPasso("b", "s1"); var __lb = folhaAtual.PS.fotos;`);
  const p3 = vm.runInContext(`enviarFoto(__lb, "tres")`, ctx);
  r(`PV.itens.get("b").subtarefas = []; __sobe[2]()`);
  assert.match(await p3, /não está mais aqui/);
});
test("tirar a foto do passo grava na hora", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { fotos: ["f1", "f2"] })])}); abrirPasso("a", "s1");`);
  livre(r);
  r(`ACOES_SUBTAREFAS["tirar-foto-passo"]({ k: "0" })`);
  assert.deepEqual(ultimo(r).subtarefas[0].fotos, ["f2"]);
  assert.deepEqual(r("folhaAtual.PS.fotos"), ["f2"]);
  livre(r);
  r(`ACOES_SUBTAREFAS["tirar-foto-passo"]({ k: "0" })`);
  assert.equal("fotos" in ultimo(r).subtarefas[0], false);
});
test("x da ficha num passo com detalhes avisa e devolve no mesmo lugar", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2", { nota: "importante" }), S("s3")])}); abrirEdicao("a"); livre = 0;`);
  livre(r);
  r(`ACOES_SUBTAREFAS["sub-tirar"]({ id: "a", sub: "s2" })`);
  assert.deepEqual(ultimo(r).subtarefas.map(s => s.id), ["s1", "s3"]);
  const b = r("__ch.filter(c => c[0] === 'brinde').pop()");
  assert.equal(typeof b[2], "object");
  r(`__ch.filter(c => c[0] === 'brinde').pop()[2]()`);
  const volta = ultimo(r).subtarefas;
  assert.deepEqual(volta.map(s => s.id), ["s1", "s2", "s3"]);
  assert.equal(volta[1].nota, "importante");
});

/* ---------- Dividir e cronometro ---------- */
test("Dividir mostra as etiquetas; o passo do cronometro mostra detalhes e fotos; passo apagado nao quebra", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { nota: "ver https://x.com/a", fotos: ["f1"] }), S("s2")])}); abrirAgora("a"); livre = 0;`);
  livre(r); r(`ACOES_AGORA["agora-dividir"]()`);
  assert.match(html(), /<span class="etq">nota<\/span><span class="etq">1 foto<\/span>/);
  assert.doesNotMatch(html(), /passo-abrir/);
  livre(r); r(`ACOES_AGORA["agora-passo"]({ id: "a", sub: "s1" })`);
  const h = html();
  assert.match(h, /Passo: s1/);
  assert.match(h, /ver https:\/\/x\.com\/a/);
  assert.match(h, /href="https:\/\/x\.com\/a"/);
  assert.match(h, /data-foto="f1"/);
  assert.match(h, /id="a-min"/);
  // passo sem detalhes: nada extra
  livre(r); r(`ACOES_AGORA["agora-passo"]({ id: "a", sub: "s2" })`);
  assert.doesNotMatch(html(), /passo-detalhes/);
  // Tempo!: mostra os detalhes do passo
  r(`fecharFolha(); abrirTempo({ item: "a", sub: "s1", titulo: "Pagar boleto › s1" })`);
  assert.match(html(), /passo-detalhes/);
  assert.match(html(), /data-foto="f1"/);
  // o passo some enquanto o cronometro corre: o Tempo! abre sem quebrar e o Feito nao grava nada
  r(`fecharFolha(); PV.itens.get("a").subtarefas = [{ id: "s2", texto: "s2", feito: null }]; abrirTempo({ item: "a", sub: "s1", titulo: "Pagar boleto › s1" })`);
  assert.doesNotMatch(html(), /passo-detalhes/);
  const n = gravados(r).length;
  livre(r); r(`ACOES_AGORA["tempo-feito"]()`);
  assert.equal(gravados(r).length, n);
  assert.equal(brindes(r).pop(), "Este passo não existe mais.");
});
test("os controles novos tem ?", () => {
  const { r } = carregar();
  for (const k of ["passo", "ordempassos"]) assert.ok(r(`AJUDA.${k}[1].length`) > 30, k);
});

/* ---------- correcoes da revisao ---------- */
test("tirar a foto do passo: o segundo toque, logo depois, nao tira a outra", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { fotos: ["f1", "f2"] })])}); abrirPasso("a", "s1");`);
  livre(r);
  r(`ACOES_SUBTAREFAS["tirar-foto-passo"]({ k: "0" })`);
  r(`ACOES_SUBTAREFAS["tirar-foto-passo"]({ k: "0" })`);  // o duplo toque: as fotos ja andaram
  assert.deepEqual(ultimo(r).subtarefas[0].fotos, ["f2"]);
  assert.deepEqual(r("folhaAtual.PS.fotos"), ["f2"]);
});
test("voltar para a Ficha trava o toque seguinte; Salvar e Feito sem mudanca tambem", () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1")])}); abrirPasso("a", "s1", () => voltarParaFicha("a", null, ""));`);
  campos["#p-texto"] = { value: "s1" }; campos["#p-nota"] = { value: "" };
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-salvar"]()`);  // nada mudou: a Ficha reabre
  assert.equal(r("folhaAtual.E !== undefined"), true);
  assert.equal(r("toqueRepetido()"), true);
  r(`PV.itens.set("b", ${tarefa([S("s1")], { id: "b" })}); abrirPasso("b", "s1");`);
  campos["#p-texto"] = { value: "s1" }; campos["#p-nota"] = { value: "" };
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-feito"]({ feito: "" })`);  // ja estava nao feito: nada muda
  assert.equal(r("toqueRepetido()"), true);
});
test("passo apagado por outro aparelho: Salvar e Feito fecham e avisam, sem gravar", () => {
  for (const acao of [`passo-salvar"]()`, `passo-feito"]({ feito: "1" })`]) {
    const { r, campos } = carregar();
    r(`PV.itens.set("a", ${tarefa([S("s1"), S("s2")])}); abrirPasso("a", "s1");`);
    campos["#p-texto"] = { value: "digitei" }; campos["#p-nota"] = { value: "e mais" };
    r(`PV.itens.get("a").subtarefas = [{ id: "s2", texto: "s2", feito: null }]`);
    const n = gravados(r).length;
    livre(r);
    r(`ACOES_SUBTAREFAS["${acao}`);
    assert.equal(gravados(r).length, n, acao);
    assert.equal(brindes(r).pop(), "Este passo não existe mais.", acao);
    assert.equal(r("folhaAtual"), null, acao);
  }
});
test("Apagar passo: o que ele digitou e nao salvou tambem pede confirmacao", () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1")])}); abrirPasso("a", "s1");`);
  campos["#p-texto"] = { value: "s1" }; campos["#p-nota"] = { value: "algo importante" };
  const n = gravados(r).length;
  livre(r);
  r(`ACOES_SUBTAREFAS["passo-apagar"]()`);
  assert.equal(gravados(r).length, n);
  assert.match(html(), /Apagar este passo\?/);
});
test("timer que acabou com a Ficha aberta: tocar no passo nao perde o Tempo!", async () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1", { texto: "ligar" })])}); abrirEdicao("a");
     tempoPendente = { item: "a", sub: null, titulo: "Pagar boleto" };`);
  ficha(campos);
  livre(r);
  await r(`ACOES_SUBTAREFAS["passo-abrir"]({ id: "a", sub: "s1" })`);
  assert.equal(r("folhaAtual.PS !== undefined"), true, "o Passo esta na frente");
  assert.notEqual(r("tempoPendente"), null, "o Terminou? continua esperando");
  r("fecharFolha()");  // o Passo fecha e a Ficha volta
  assert.equal(r("folhaAtual.E !== undefined"), true);
  r("fecharFolha()");  // a Ficha fecha: agora o Tempo! aparece
  assert.match(html(), /Terminou Pagar boleto\?/);
  assert.equal(r("tempoPendente"), null);
});
test("foto do passo que chega com a folha fechada atualiza a etiqueta na Ficha", async () => {
  const { r, ctx, el } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1")])}); var __sobe = []; Cap.fotos = { upload: a => new Promise(res => __sobe.push(() => res({ id: "nova-" + a }))) };
     abrirEdicao("a"); abrirPasso("a", "s1", () => voltarParaFicha("a", null, ""));`);
  const p = vm.runInContext(`enviarFoto(folhaAtual.PS.fotos, "um")`, ctx);
  r("fecharFolha()");  // a Ficha voltou, o envio ainda corre
  assert.equal(r("folhaAtual.E !== undefined"), true);
  r("__sobe[0]()"); await p;
  assert.match(el("e-subs").innerHTML, /<span class="etq">1 foto<\/span>/);
});
test("Salvar a Ficha com o evento na Agenda nao apaga o que chegou no passo durante a espera", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa([S("s1")])}); abrirEdicao("a"); Cap.mcp = {};
     var criarNaAgenda = async it => { PV.itens.set("a", Object.assign({}, PV.itens.get("a"), { subtarefas: [{ id: "s1", texto: "s1", feito: null, fotos: ["chegou"] }] })); return "ev"; };`);
  ficha(campos, { "e-quando": "2026-12-20T09:00" });
  campos["#e-agenda"] = { value: "", checked: true };
  livre(r);
  assert.equal(await r(`salvarItem("a")`), true);
  assert.deepEqual(r(`PV.itens.get("a").subtarefas[0].fotos`), ["chegou"]);
});
test("Ver passo: o botao do timer so aparece com detalhes; a folha e so de leitura", () => {
  const { r, html } = carregar();
  const timer = sub => `PV.cfg = Object.assign({}, PV.cfg, { timer: { fim: Date.now() + 60000, item: "a", sub: ${JSON.stringify(sub)}, titulo: "x" } })`;
  r(`PV.itens.set("a", ${tarefa([S("s1", { texto: "ligar", nota: "ver https://x.com/a", fotos: ["f1"] }), S("s2")])})`);
  r(timer("s1")); assert.match(r("blocoTimer()"), /data-acao="timer-passo"[^>]*>Ver passo</);
  r(timer("s2")); assert.doesNotMatch(r("blocoTimer()"), /timer-passo/);
  r(timer(null)); assert.doesNotMatch(r("blocoTimer()"), /timer-passo/);
  r(timer("zz")); assert.doesNotMatch(r("blocoTimer()"), /timer-passo/);
  r(timer("s1"));
  livre(r);
  r(`ACOES_AGORA["timer-passo"]()`);
  const h = html();
  assert.match(h, /ligar/);
  assert.match(h, /href="https:\/\/x\.com\/a"/);
  assert.match(h, /data-foto="f1"/);
  assert.match(h, /data-acao="ver-foto"/);
  assert.match(h, /data-ajuda="verpasso"/);
  assert.match(h, />Fechar</);
  assert.doesNotMatch(h, /<input|<textarea|passo-salvar/);
  // o passo some com o timer correndo
  r("fecharFolha()");
  r(`PV.itens.get("a").subtarefas = []`);
  livre(r);
  r(`ACOES_AGORA["timer-passo"]()`);
  assert.equal(brindes(r).pop(), "Este passo não existe mais.");
  assert.equal(r("folhaAtual"), null);
});
test("o ? do Ver passo existe", () => {
  const { r } = carregar();
  assert.ok(r("AJUDA.verpasso[1].length") > 30);
});
