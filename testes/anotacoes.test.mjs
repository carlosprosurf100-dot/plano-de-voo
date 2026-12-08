// Regras das anotacoes (src/anotacoes.js): virar anotacao, pastas e arvore. Sem tela e sem banco.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, PLANO, RUIM } from "./apoio-telas.mjs";

const SUBS = [{ id: "exames", nome: "Exames" }, { id: "consultas", nome: "Consultas" }];
const cfgRotas = { "rota.saude": { subs: SUBS }, "rota.pessoal": { subs: [] } };
const ap = (t, cfg = cfgRotas) => { t.r(`PV.cfg = ${JSON.stringify(cfg)}`); return t; };

test("virar anotacao limpa datas, sapo, bloco e plano, e herda a rota do plano", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { rota: "saude" })],
    itens: [{ id: "a", hoje: "2026-12-05", dia: "2026-12-06", quando: "2026-12-07T10:00", prazo: "2026-12-08", sapo: true, bloco: "b1", escala: "e1", milhas: 500, fotos: ["f1"] }] }));
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  const a = t.it("a");
  assert.equal(a.lista, "referencia");
  assert.deepEqual([a.hoje, a.dia, a.quando, a.prazo, a.sapo, a.bloco, a.plano, a.escala], [null, null, null, null, false, null, null, null]);
  assert.equal(a.rota, "saude");
  assert.equal(a.milhas, 500);
  assert.deepEqual(a.fotos, ["f1"]);
});

test("o item que deu origem a um plano continua ligado a ele", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { origem: "a" })], itens: [{ id: "a", escala: "e1" }] }));
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  assert.deepEqual([t.it("a").plano, t.it("a").escala], ["p", "e1"]);
});

test("arvore: rotas na ordem, subcategorias, Sem subcategoria, Sem pasta no fim, so pastas com anotacao, mais nova primeiro", () => {
  const t = ap(carregar({ planos: [], itens: [
    { id: "s1", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "consultas", criado: 1 },
    { id: "s2", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "exames", criado: 2 },
    { id: "s3", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "exames", criado: 5 },
    { id: "s4", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "apagada", criado: 3 },
    { id: "p1", lista: "referencia", plano: null, escala: null, rota: "pessoal", criado: 4 },
    { id: "o1", lista: "referencia", plano: null, escala: null, rota: "sumiu", criado: 6 },
    { id: "o2", lista: "referencia", plano: null, escala: null, criado: 7 },
  ] }));
  const arv = t.r(`arvoreDeAnotacoes([...PV.itens.values()]).map(f => ({ rota: f.rota && f.rota.id, n: f.n, grupos: f.grupos.map(g => ({ sub: g.sub && g.sub.id, ids: g.itens.map(i => i.id) })) }))`);
  assert.deepEqual(arv, [
    { rota: "saude", n: 4, grupos: [{ sub: "exames", ids: ["s3", "s2"] }, { sub: "consultas", ids: ["s1"] }, { sub: null, ids: ["s4"] }] },
    { rota: "pessoal", n: 1, grupos: [{ sub: null, ids: ["p1"] }] },
    { rota: null, n: 2, grupos: [{ sub: null, ids: ["o2", "o1"] }] },
  ]);
  /* rota apagada vira Sem pasta */
  t.r(`PV.cfg = { "rota.saude": null }`);
  assert.deepEqual(t.r(`arvoreDeAnotacoes([PV.itens.get("s2")]).map(f => [f.rota && f.rota.id, f.grupos[0].sub])`), [[null, null]]);
});

test("nomeDaPasta", () => {
  const t = ap(carregar());
  assert.equal(t.r(`nomeDaPasta("saude", "exames")`), "Saúde › Exames");
  assert.equal(t.r(`nomeDaPasta("saude", "")`), "Saúde");
  assert.equal(t.r(`nomeDaPasta("saude", "apagada")`), "Saúde");
  assert.equal(t.r(`nomeDaPasta(null, null)`), "Sem pasta");
  assert.equal(t.r(`nomeDaPasta("sumiu", "exames")`), "Sem pasta");
});

test("anotacao nunca aparece no Hoje, em Acoes, no Hangar, nem nas contas do plano", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { rota: "saude", estado: "voando" })],
    itens: [{ id: "a", titulo: "ZZZ-unica", lista: "proximas", hoje: true, quando: "2026-12-05T10:00", escala: "e1" }] }));
  assert.equal(t.r(`paraHoje().some(i => i.id === "a")`), true, "antes: aparece no Hoje");
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  assert.equal(t.r(`paraHoje().some(i => i.id === "a")`), false);
  assert.equal(t.r(`agendados().some(i => i.id === "a")`), false);
  assert.equal(t.r(`acoesDoPlano("p").some(i => i.id === "a")`), false);
  t.r(`T.planosSub = "hangar"`);
  assert.equal(t.r(`telaPlanos().includes("ZZZ-unica")`), false);
});

/* ---------- na tela: Arquivo, Despejo e triagem ---------- */
const nota = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "referencia", plano: null, escala: null }, mais);
const arq = itens => { const t = ap(carregar({ itens })); t.r(`T.rota = "arquivo"; T.arquivoSub = "referencia"; T.busca = ""; T.anotFechado.clear()`); return t; };
const ordem = (h, ...ts) => { let p = -1; for (const x of ts) { const k = h.indexOf(x, p + 1); assert.ok(k > p, `"${x}" fora de ordem ou ausente`); p = k; } };

test("Arquivo mostra Anotacoes em arvore, com + Anotacao e a busca pelo titulo e detalhes", () => {
  const t = arq([nota("n1", { titulo: "Colesterol", rota: "saude", sub: "exames", criado: 2 }), nota("n2", { titulo: RUIM, rota: "saude", criado: 1, nota: "palavraunica" }),
    nota("n3", { titulo: "Solta", criado: 3 }), nota("n4", { titulo: "Outra", rota: "saude", sub: "consultas", criado: 4 })]);
  const h = t.r(`telaArquivo()`);
  ordem(h, "Anotações", "Concluídos", "Lixo", "Registro", "+ Anotação", "Saúde · 3", "Exames · 1", "Sem subcategoria · 1", "Sem pasta · 1");
  assert.ok(!h.includes(RUIM) && h.includes(t.r(`esc(${JSON.stringify(RUIM)})`)));
  t.r(`T.busca = "palavraunica"`);
  const b = t.r(`telaArquivo()`);
  assert.ok(b.includes("Saúde · 1") && !b.includes("Colesterol") && !b.includes("Sem pasta"));
  t.r(`T.arquivoSub = "feito"`);
  assert.ok(!t.r(`telaArquivo()`).includes("+ Anotação"));
});

test("recolher uma pasta esconde as anotacoes dela; com busca tudo abre", () => {
  const t = arq([nota("n1", { titulo: "Colesterol", rota: "saude", sub: "exames" })]);
  assert.ok(t.r(`telaArquivo()`).includes("Colesterol"));
  t.r(`ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude" })`);
  assert.ok(!t.r(`telaArquivo()`).includes("Colesterol"));
  t.r(`ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude" })`);
  t.r(`ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude:s:exames" })`);
  assert.ok(!t.r(`telaArquivo()`).includes("Colesterol"));
  t.r(`T.busca = "colest"`);
  assert.ok(t.r(`telaArquivo()`).includes("Colesterol"));
});

test("Arquivo vazio de anotacoes explica", () => {
  const h = arq([]).r(`telaArquivo()`);
  assert.ok(h.includes("Nenhuma anotação") && h.includes("Use + Anotação para tirar algo da cabeça sem virar tarefa."));
});

test("despejo guarda cada linha como anotacao na pasta escolhida", () => {
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo")`);
  t.r(`C.rota = "saude"; C.sub = "exames"`);
  t.preencher({ "c-texto": `um\n${RUIM}\n\ntres` });
  t.r(`capturar()`);
  const g = t.r(`__gravou`).filter(x => x[0] === "item").map(x => x[1]);
  assert.equal(g.length, 3);
  for (const i of g) { assert.equal(i.lista, "referencia"); assert.equal(i.rota, "saude"); assert.equal(i.sub, "exames"); assert.ok(!i.hoje && !i.dia && !i.quando && !i.prazo); }
  assert.equal(g[1].titulo, RUIM);
  assert.equal(t.r(`__brindes`).pop(), "3 anotações guardadas em Saúde › Exames.");
  t.r(`abrirCaptura("despejo")`); t.preencher({ "c-texto": "so uma" }); t.r(`capturar()`);
  assert.equal(t.r(`__brindes`).pop(), "1 anotação guardada em Sem pasta.");
});

test("abrirCaptura zera a pasta e o destino do despejo", () => {
  const t = ap(carregar());
  t.r(`C.rota = "saude"; C.sub = "exames"; C.vira = "entrada"; C.novaSub = true; abrirCaptura("despejo")`);
  assert.deepEqual(t.r(`[C.rota, C.sub, C.vira, C.novaSub]`), ["", "", "anotacao", false]);
  assert.equal(t.r(`estadoDoDestino("c") === C`), true);
});

test("despejo pode mandar para a caixa de entrada", () => {
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo"); ACOES_ANOTACOES["despejo-vira"]({ v: "entrada" })`);
  assert.ok(!t.html().includes("data-ajuda=\"ondeguardar\""));
  t.preencher({ "c-texto": "a\nb" }); t.r(`capturar()`);
  const g = t.r(`__gravou`).filter(x => x[0] === "item").map(x => x[1]);
  assert.deepEqual(g.map(i => i.lista), ["entrada", "entrada"]);
  assert.ok(g.every(i => !i.rota));
  assert.equal(t.r(`__brindes`).pop(), "2 itens guardados na caixa de entrada.");
});

/* O print do despejo vai para o PRIMEIRO item que ele cria; o envio que ainda estiver no ar cai nele tambem. */
const gravados = t => t.r(`__gravou`).filter(x => x[0] === "item").map(x => x[1]);
test("despejo com print: uma linha leva a foto", () => {
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo"); C.fotos.push("f1")`);
  t.preencher({ "c-texto": "exame de sangue" }); t.r(`capturar()`);
  const g = gravados(t);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].titulo, g[0].lista, g[0].fotos], ["exame de sangue", "referencia", ["f1"]]);
  assert.equal(t.r(`__brindes`).pop(), "1 anotação guardada em Sem pasta.");
});

test("despejo com print e tres linhas: so a primeira leva a foto (anotacao ou caixa de entrada)", () => {
  for (const vira of ["anotacao", "entrada"]) {
    const t = ap(carregar());
    t.r(`abrirCaptura("despejo"); C.vira = ${JSON.stringify(vira)}; C.fotos.push("f1", "f2")`);
    t.preencher({ "c-texto": "um\ndois\ntres" }); t.r(`capturar()`);
    const g = gravados(t);
    assert.deepEqual(g.map(i => i.titulo), ["um", "dois", "tres"], vira);
    assert.deepEqual(g.map(i => i.fotos), [["f1", "f2"], [], []], vira);
    assert.deepEqual(g.map(i => i.lista), Array(3).fill(vira === "anotacao" ? "referencia" : "entrada"), vira);
  }
});

test("despejo so com print (sem texto) guarda um item chamado Foto", () => {
  for (const [vira, lista, brinde] of [["anotacao", "referencia", "1 anotação guardada em Sem pasta."], ["entrada", "entrada", "1 item guardado na caixa de entrada."]]) {
    const t = ap(carregar());
    t.r(`abrirCaptura("despejo"); C.vira = ${JSON.stringify(vira)}; C.fotos.push("f1")`);
    t.preencher({ "c-texto": "  \n " }); t.r(`capturar()`);
    const g = gravados(t);
    assert.equal(g.length, 1, vira);
    assert.deepEqual([g[0].titulo, g[0].lista, g[0].fotos], ["Foto", lista, ["f1"]], vira);
    assert.equal(t.r(`__brindes`).pop(), brinde);
  }
  // sem texto e sem foto continua recusando
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo")`); t.preencher({ "c-texto": "" }); t.r(`capturar()`);
  assert.equal(gravados(t).length, 0);
  assert.equal(t.r(`__brindes`).pop(), "Escreva ou dite alguma coisa primeiro.");
});

test("despejo: o print que ainda esta subindo cai no primeiro item salvo", async () => {
  const t = ap(carregar());
  t.r(`var __soltar; Cap.fotos = { upload: () => new Promise(ok => { __soltar = () => ok({ id: "f9" }); }) }`);
  t.r(`abrirCaptura("despejo"); var __envio = enviarFoto(C.fotos, {})`);
  t.preencher({ "c-texto": "" }); t.r(`capturar()`);  // so a foto no ar: guarda um item "Foto"
  const primeiro = gravados(t)[0];
  assert.deepEqual([primeiro.titulo, primeiro.fotos], ["Foto", []]);
  t.r(`__soltar()`);
  assert.equal(await t.r(`__envio`), "Foto anexada a “Foto”.");
  assert.deepEqual(t.it(primeiro.id).fotos, ["f9"]);
  // com texto e mais de uma linha, o envio no ar cai so no primeiro
  const u = ap(carregar());
  u.r(`var __soltar; Cap.fotos = { upload: () => new Promise(ok => { __soltar = () => ok({ id: "f8" }); }) }`);
  u.r(`abrirCaptura("despejo"); var __envio = enviarFoto(C.fotos, {})`);
  u.preencher({ "c-texto": "a\nb" }); u.r(`capturar()`);
  u.r(`__soltar()`); await u.r(`__envio`);
  const [a, b] = gravados(u).slice(0, 2);
  assert.deepEqual([u.it(a.id).fotos, u.it(b.id).fotos], [["f8"], []]);
});

test("despejo mostra Onde guardar e Cada linha vira, com ?", () => {
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo")`);
  const h = t.html();
  assert.ok(h.includes("Onde guardar") && h.includes("Cada linha vira") && h.includes('data-ajuda="ondeguardar"') && h.includes('data-ajuda="cadalinha"'));
  assert.ok(!h.includes("Milhas") && !h.includes("Prazo"));
  assert.ok(h.includes("Item da Caixa de entrada"));
});

test("triagem: Anotacao guarda na rota escolhida e sem prazo", async () => {
  const t = ap(carregar({ itens: [{ id: "i", lista: "entrada", plano: null, escala: null, prazo: "2026-12-09", hoje: "2026-12-05" }] }));
  t.r(`abrirTriagem("i")`);
  const h = t.html();
  assert.ok(h.includes(">Anotação<") && !h.includes(">Guardar<"));
  t.preencher({ "t-titulo": "i" });
  t.semTrava(); await t.r(`triar("referencia")`);
  t.r(`folhaAtual.Tr.rota = "saude"; folhaAtual.Tr.prazo = "2026-12-10"`);
  t.semTrava(); await t.r(`triar("referencia-ok")`);
  const i = t.it("i");
  assert.deepEqual([i.lista, i.rota, i.prazo, i.hoje], ["referencia", "saude", null, null]);
});

test("nenhum Referencia sobra na tela", () => {
  const t = arq([nota("n1")]);
  assert.ok(!t.r(`telaArquivo()`).includes("Referência"));
  assert.ok(!t.r(`JSON.stringify(listasDaFicha(PV.itens.get("n1")))`).includes("Referência"));
  assert.ok(!t.r(`JSON.stringify(AJUDA)`).includes("Referência"));
  assert.ok(!t.r(`JSON.stringify(NOME_DA_LISTA)`).includes("Referência"));
});

test("o seletor de subcategoria do despejo funciona de verdade", async () => {
  const t = ap(carregar());
  t.r(`abrirCaptura("despejo"); C.rota = "saude"`);
  t.r(`mudouSubDoDestino({ id: "c-sub", value: "exames" })`);
  assert.equal(t.r(`C.sub`), "exames");
  t.r(`mudouSubDoDestino({ id: "c-sub", value: "__nova" })`);
  assert.equal(t.r(`C.novaSub`), true);
  t.r(`redesenharFolha()`);
  assert.ok(t.html().includes('id="c-sub-nome"'));
  t.r(`botoesMudaramEm = 0`);
  t.preencher({ "c-sub-nome": "Vacinas" });
  t.r(`ACOES_DESTINO["dest-sub-nova"]({ p: "c" })`);
  const nova = t.r(`rotaPorId("saude").subs.find(s => s.nome === "Vacinas")`);
  assert.ok(nova, "a subcategoria entrou no cfg");
  assert.deepEqual(t.r(`[C.sub, C.novaSub]`), [nova.id, false]);
});

test("o listener de change aceita o prefixo c do despejo", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8");
  const m = fonte.match(/if \((\/\^\[\w+\]-sub\$\/)\.test\(el\.id\)\) mudouSubDoDestino/);
  assert.ok(m, "listener encontrado");
  assert.ok(eval(m[1]).test("c-sub") && eval(m[1]).test("e-sub") && eval(m[1]).test("t-sub"));
});
