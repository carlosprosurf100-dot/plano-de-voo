// As pecas de tela da cabine nova (src/componentes.js), os textos do "?" (src/ajuda.js) e os icones.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Tarefa " + id, lista: "proximas", plano: null, escala: null }, mais);

/* ---------- ficha de item ---------- */
test("fichaItem: grid caixa, corpo e estrela, com data-id e data-deslizar; o titulo passa por esc", () => {
  const m = carregar({ itens: [tarefa("a", { titulo: RUIM })] });
  const h = m.r('fichaItem(PV.itens.get("a"))');
  assert.ok(!h.includes("<img src=x") && h.includes("&quot;&gt;&lt;img src=x"), "titulo escapado");
  assert.match(h, /^<div class="ficha" data-id="a" data-deslizar>/);
  assert.match(h, /<button type="button" class="caixa" data-acao="concluir" data-id="a" aria-label="Concluir"/);
  assert.match(h, /<button type="button" class="corpo" data-acao="editar" data-id="a">/);
  assert.match(h, /class="estrela" data-acao="hoje" data-id="a" aria-pressed="false" aria-label="[^"]+"/);
  assert.ok(!m.r('fichaItem(PV.itens.get("a"), { deslizar: false })').includes("data-deslizar"));
  assert.match(m.r('fichaItem(PV.itens.get("a"), { arrastavel: true })'), /data-arrasta="a"/);
});

test("fichaItem: feita risca e vira Reabrir; triar troca a caixa; simples tira a estrela; passo vira tarefa", () => {
  const m = carregar({ itens: [tarefa("f", { feitoEm: 5 }), tarefa("e", { lista: "entrada" }), tarefa("s", { sapo: true }), { id: "p", lista: "passo" }] });
  const f = m.r('fichaItem(PV.itens.get("f"))');
  assert.match(f, /^<div class="ficha feita"/);
  assert.match(f, /aria-label="Reabrir"/);
  const t = m.r('fichaItem(PV.itens.get("e"), { modo: "triar" })');
  assert.match(t, /class="caixa triar" data-acao="triar" data-id="e"/);
  assert.ok(!t.includes('data-acao="hoje"'));
  assert.ok(!m.r('fichaItem(PV.itens.get("e"), { modo: "simples" })').includes('data-acao="hoje"'));
  assert.match(m.r('fichaItem(PV.itens.get("s"))'), /^<div class="ficha sapo"/);
  assert.match(m.r('fichaItem(PV.itens.get("p"))'), /data-acao="virar-tarefa" data-id="p">Virar tarefa</);
  assert.match(m.r('fichaItem(PV.itens.get("e"), { etqExtra: "<span class=\\"etq\\">extra</span>" })'), /<span class="etq">extra<\/span>/);
});

test("fichaItem do passo de uma tarefa (passos.js): ↳ <mãe> em cima do título, escapado; comMae: false tira; mãe no lixo ou sumida, sem ↳", () => {
  const m = carregar({ itens: [tarefa("m", { titulo: RUIM }), tarefa("f", { titulo: "Ligar", pai: "m", ordem: 0 }), tarefa("lx", { lista: "lixo" }),
    tarefa("g", { pai: "lx", ordem: 0 }), tarefa("o", { pai: "sumiu", ordem: 0 })] });
  const h = m.r('fichaItem(PV.itens.get("f"))');
  assert.match(h, /<button type="button" class="corpo" data-acao="editar" data-id="f"><span class="de-mae">↳ &quot;&gt;&lt;img src=x onerror=1&gt;<\/span><span class="titulo">Ligar<\/span>/);
  assert.ok(!h.includes("<img src=x"));
  assert.ok(!m.r('fichaItem(PV.itens.get("f"), { comMae: false })').includes("de-mae"));
  for (const id of ["g", "o", "m"]) assert.ok(!m.r(`fichaItem(PV.itens.get(${J(id)}))`).includes("de-mae"), id);
  // a mae mostra passos feitos / total (o passo antigo, de antes do 4.3, so quando nao ha passos novos)
  m.r('PV.itens.set("f2", novoItem({ id: "f2", titulo: "x", lista: "proximas", pai: "m", ordem: 1, feitoEm: 5 })); PV.itens.get("m").subtarefas = [{ id: "s", texto: "velho", feito: null }]');
  assert.match(m.r('etiquetas(PV.itens.get("m"))'), /<span class="etq">1\/2<\/span>/);
});

test("fichas: a lista inteira, com as mesmas opcoes em cada ficha", () => {
  const m = carregar({ itens: [tarefa("a"), tarefa("b")] });
  const h = m.r('fichas([PV.itens.get("a"), PV.itens.get("b")], { deslizar: false })');
  assert.match(h, /^<div class="fichas">/);
  assert.equal(h.split('class="ficha"').length, 3);
  assert.ok(!h.includes("data-deslizar"));
});

/* ---------- etiquetas ---------- */
test("etiquetas: as de antes, e a do processo com o icone SVG (nunca emoji), com o titulo escapado", () => {
  const m = carregar({ itens: [tarefa("a", { processo: "pr1", minutos: 25, nota: "x", sapo: true, quem: RUIM })], processos: [{ id: "pr1", titulo: "Reclamação " + RUIM, estado: "andamento" }] });
  const e = m.r('etiquetas(PV.itens.get("a"))');
  assert.match(e, /<span class="etq ver">SAPO<\/span>/);
  assert.match(e, /<span class="etq">25 min<\/span>/);
  assert.match(e, /<span class="etq">nota<\/span>/);
  assert.match(e, /<span class="etq ceu"><svg[^>]*aria-hidden="true">[\s\S]*?<\/svg>Reclamação &quot;&gt;&lt;img/);
  assert.ok(!e.includes("<img src=x"));
  assert.ok(!/\p{Extended_Pictographic}/u.test(e));
  m.r('PV.processos.clear()');
  assert.ok(!m.r('etiquetas(PV.itens.get("a"))').includes('class="etq ceu"'), "processo apagado nao vira etiqueta");
});

/* vindos dos testes de tela do 3.0 (dia, hoje, ficha, telas-avisos, assistente), que sairam na 4.0 */
test("etiquetas: as do 3.0 continuam (dia de antes, dia marcado, prazo, visto, passos, plano em rascunho)", () => {
  const m = carregar({ agoraEm: new Date(2026, 11, 10, 12, 0).getTime(), itens: [
    tarefa("atrasada", { dia: "2026-12-08" }), tarefa("so-dia", { dia: "2026-12-20" }), tarefa("amanha", { dia: "2026-12-11" }),
    tarefa("v", { prazo: "2026-12-09" }), tarefa("v2", { prazo: "2026-12-08" }), tarefa("h", { prazo: "2026-12-10" }), tarefa("hp", { prazo: "2026-12-10T09:00" }),
    tarefa("hf", { prazo: "2026-12-10T15:00" }), tarefa("f", { prazo: "2026-12-11" }), tarefa("g", { milhas: 500, prazo: "2026-12-20" }), tarefa("feito", { prazo: "2026-12-09", feitoEm: 5 }),
    tarefa("visto", { quando: "2026-12-10T09:00" }), tarefa("outra-hora", { quando: "2099-01-01T10:00" }), tarefa("encerrado", { quando: "2026-12-10T09:00" }),
    tarefa("passos", { subtarefas: [1, 2, 3, 4, 5].map(n => ({ id: "s" + n, texto: "p" + n, feito: n <= 2 ? 9 : null })) }), tarefa("origem", { lista: "entrada" })] });
  const e = id => m.r(`etiquetas(PV.itens.get(${J(id)}))`);
  assert.match(e("atrasada"), />de 08\/12</);
  assert.ok(!e("amanha").includes(">de "));
  assert.match(e("so-dia"), />dia 20\/12</);
  assert.match(e("amanha"), />amanhã</);
  assert.match(e("v"), />venceu ontem</);
  assert.match(e("v2"), />venceu 08\/12</);
  assert.match(e("h"), />vence hoje</);
  assert.match(e("hp"), />venceu hoje</);
  assert.match(e("hf"), />vence hoje</);
  assert.match(e("f"), />prazo amanhã</);
  assert.match(e("g"), />500 milhas</);
  assert.ok(!e("feito").includes("venceu"));
  m.r('PV.respostas.set("visto@2026-12-10T09:00", { resposta: "visto" }); PV.respostas.set("encerrado@2026-12-10T09:00", { resposta: "encerrado" })');
  assert.match(e("visto"), />visto</);
  assert.doesNotMatch(e("outra-hora"), />visto</);
  assert.doesNotMatch(e("encerrado"), />visto</);
  m.r('PV.itens.get("visto").feitoEm = 5');
  assert.doesNotMatch(e("visto"), />visto</, "concluida nao leva visto");
  assert.match(e("passos"), /<span class="etq">2\/5<\/span>/);
  assert.doesNotMatch(e("f"), /\d\/\d<\/span>/);
  assert.ok(!e("origem").includes("plano em rascunho"));
  m.r('PV.planos.set("r", novoPlano({ id: "r", destino: "Meu plano", estado: "rascunho", origem: "origem" }))');
  assert.match(e("origem"), /plano em rascunho/);
});

test("etiquetas: a hora leva a faixa de faixaDoHorario (da aba Hoje) so enquanto a tarefa esta aberta", () => {
  const m = carregar({ agoraEm: new Date(2026, 11, 10, 12, 0).getTime(), itens: [tarefa("a", { quando: "2026-12-10T12:30" }), tarefa("b", { quando: "2026-12-10T12:30", feitoEm: 1 })] });
  assert.match(m.r('etiquetas(PV.itens.get("a"))'), /class="etq ceu hora-breve">hoje 12:30 · em 30 min</, "a faixa da aba Hoje (telas-hoje.js)");
  m.r("faixaDoHorario = undefined");
  assert.match(m.r('etiquetas(PV.itens.get("a"))'), /class="etq ceu">hoje 12:30</, "sem a aba Hoje carregada, sem faixa");
  m.r('var faixaDoHorario = () => ({ classe: "hora-breve", texto: "em 30 min" })');
  assert.match(m.r('etiquetas(PV.itens.get("a"))'), /class="etq ceu hora-breve">hoje 12:30 · em 30 min</);
  assert.match(m.r('etiquetas(PV.itens.get("b"))'), /class="etq ceu">hoje 12:30</);
});

/* vindo de hangar.test.mjs (o nomeCtx morava no telas.js; as frases de lugar do registro.js usam) */
test("nomeCtx: o nome do local pelo id; local apagado ou desconhecido, vazio", () => {
  const m = carregar();
  m.r('PV.cfg = { "local.rua": null }');
  assert.deepEqual(m.r('[nomeCtx("carro"), nomeCtx("rua"), nomeCtx("zzz")]'), ["No carro", "", ""]);
});

test("etiquetas: anexos contam; sem nada, vazio", () => {
  const m = carregar({ itens: [tarefa("a", { anexos: [{ caminho: "u/a.webm", tipo: "audio/webm", nome: "Gravação" }, { caminho: "u/b.pdf", tipo: "application/pdf", nome: "b.pdf" }] }), tarefa("b")] });
  assert.match(m.r('etiquetas(PV.itens.get("a"))'), /<span class="etq"><svg[\s\S]*?<\/svg>2 anexos<\/span>/);
  assert.equal(m.r('etiquetas(PV.itens.get("b"))'), "");
});

/* ---------- pilulas, campo, secoes ---------- */
test("pilulas: aria-pressed so na atual, valor e texto escapados, e o ? da chave", () => {
  const m = carregar();
  const h = m.r(`pilulas([["todas", "Todas"], ["proximas", "Próximas"], [${J(RUIM)}, ${J(RUIM)}]], "proximas", "sub-acoes", "filtros")`);
  assert.match(h, /^<div class="trilho">/);
  assert.match(h, /<button type="button" class="pilula" data-acao="sub-acoes" data-v="todas" aria-pressed="false">Todas<\/button>/);
  assert.match(h, /data-v="proximas" aria-pressed="true">Próximas</);
  assert.ok(!h.includes("<img src=x"));
  assert.match(h, /data-ajuda="filtros"/);
  assert.ok(!m.r('pilulas([["a", "A"]], "a", "x")').includes("data-ajuda"));
});

test("campo: o rotulo aponta para o controle e o ? fica fora do label", () => {
  const m = carregar();
  const h = m.r(`campo("Prazo", '<input type="date" id="e-prazo">', "prazo")`);
  assert.match(h, /^<div class="campo"><div class="rotulo-linha"><label class="rotulo" for="e-prazo">Prazo<\/label><button type="button" class="ajuda" data-ajuda="prazo"/);
  assert.match(h, /<input type="date" id="e-prazo"><\/div>$/);
  assert.match(m.r(`campo("Sem id", "<span>x</span>")`), /<span class="rotulo">Sem id<\/span>/);
});

test("secaoRecolhivel: details com summary, aberta quando pedida e lembrada depois que ele mexe", () => {
  const m = carregar();
  const fechada = m.r('secaoRecolhivel("f-quando", "Quando", "<p>corpo</p>", false, "quando")');
  assert.match(fechada, /^<details class="dobra" id="f-quando"><summary><span class="dobra-titulo">Quando<\/span><button type="button" class="ajuda" data-ajuda="quando"/);
  assert.match(fechada, /<div class="dobra-corpo"><p>corpo<\/p><\/div><\/details>$/);
  assert.match(m.r('secaoRecolhivel("f-onde", "Onde", "", true)'), /^<details class="dobra" id="f-onde" open>/);
  m.r('lembrarDobra("f-quando", true); lembrarDobra("f-onde", false)');
  assert.match(m.r('secaoRecolhivel("f-quando", "Quando", "", false)'), /id="f-quando" open>/, "ele abriu: continua aberta no proximo desenho");
  assert.ok(!m.r('secaoRecolhivel("f-onde", "Onde", "", true)').includes(" open"));
});

test("vazio, esqueleto, rodape, linhaRapida e cabecalhoFolha (com o apelido cabecalho)", () => {
  const m = carregar();
  assert.equal(m.r('vazio("Pista livre", "Nada esperando decisão.")'), '<div class="vazio"><b>Pista livre</b><p>Nada esperando decisão.</p></div>');
  assert.match(m.r(`vazio("A", "B", '<button class="bt">C</button>')`), /<p>B<\/p><button class="bt">C<\/button><\/div>$/);
  assert.equal(m.r('esqueleto(4)').split("<i></i>").length, 5);
  assert.equal(m.r('esqueleto(9)').split("<i></i>").length, 6, "no maximo 5 barras");
  assert.match(m.r('esqueleto()'), /^<div class="esqueleto" role="status" aria-label="Carregando">/);
  assert.equal(m.r('rodape("<b>x</b>")'), '<div class="rodape"><b>x</b></div>');
  assert.match(m.r('linhaRapida("hoje", "Algo para fazer hoje…")'), /^<form class="rapido" data-form="hoje" autocomplete="off"><input type="text" id="rapido-hoje" name="t" placeholder="Algo para fazer hoje…" aria-label="Algo para fazer hoje…" enterkeyhint="done"><button class="bt" type="submit">Adicionar<\/button><\/form>$/);
  const cab = m.r('cabecalhoFolha("Novo prazo?", "prazo", "<span>extra</span>")');
  assert.match(cab, /^<header class="folha-cab"><div class="esq"><h2>Novo prazo\?<\/h2><button type="button" class="ajuda" data-ajuda="prazo"/);
  assert.match(cab, /<span>extra<\/span><button type="button" class="fechar" data-acao="fechar-folha" aria-label="Fechar"><svg/);
  assert.equal(m.r('cabecalho("X", "prazo") === cabecalhoFolha("X", "prazo")'), true);
});

test("anel: SVG com stroke-dasharray da fracao, entre 28 e 64 px", () => {
  const m = carregar();
  const h = m.r("anel(0.5, 40)");
  assert.match(h, /^<svg class="anel" width="40" height="40"/);
  const [feito, volta] = /stroke-dasharray="([\d.]+) ([\d.]+)"/.exec(h).slice(1).map(Number);
  assert.ok(Math.abs(feito / volta - 0.5) < 0.001);
  assert.match(h, /aria-label="50%"/);
  assert.match(m.r("anel(2, 200)"), /width="64"[\s\S]*aria-label="100%"/);
  assert.match(m.r("anel(-1, 10)"), /width="28"[\s\S]*aria-label="0%"/);
});

/* ---------- anexos ---------- */
test("blocoAnexos: audio vira player, imagem vira foto que abre o visor, outro vira botao Abrir", () => {
  const m = carregar();
  const lista = [{ caminho: "u/gravacao.webm", tipo: "audio/webm", nome: "Gravação " + RUIM }, { caminho: "u/print.jpg", tipo: "image/jpeg", nome: "print.jpg" },
    { caminho: "u/relatorio.pdf", tipo: "application/pdf", nome: "relatorio.pdf" }, { caminho: "u/foto2.png", tipo: "image/png", nome: "foto2.png" }];
  const h = m.r(`blocoAnexos(${J(lista)})`);
  assert.match(h, /<audio controls preload="none" data-anexo="u\/gravacao.webm"/);
  assert.match(h, /<button type="button" class="ver-foto" data-acao="ver-foto" data-k="0" aria-label="Ver a foto grande"><img [^>]*data-foto="u\/print.jpg"/);
  assert.match(h, /data-k="1"[^>]*><img [^>]*data-foto="u\/foto2.png"/, "a conta das fotos e so das imagens (o visor so ve as imagens)");
  assert.match(h, /<a class="bt" data-anexo="u\/relatorio.pdf" target="_blank" rel="noopener" aria-disabled="true"><svg[\s\S]*?<\/svg>Abrir relatorio.pdf<\/a>/);
  assert.ok(!h.includes("<img src=x") && h.includes("Gravação &quot;&gt;&lt;img"), "o nome passa por esc");
  assert.ok(!h.includes('aria-label="Tirar este anexo"'));
  const comTirar = m.r(`blocoAnexos(${J(lista.slice(0, 2))}, "tirar-anexo")`);
  assert.match(comTirar, /data-acao="tirar-anexo" data-k="0" aria-label="Tirar este anexo"/);
  assert.match(comTirar, /data-acao="tirar-anexo" data-k="1" aria-label="Tirar este anexo"/);
  assert.equal(m.r("blocoAnexos([])"), "");
  assert.equal(m.r('blocoAnexos([{ tipo: "audio/webm" }])'), "", "anexo sem caminho nao aparece");
  assert.match(m.r(`blocoAnexos([null, ${J(lista[2])}], "tirar-anexo")`), /data-acao="tirar-anexo" data-k="1"/, "o tirar aponta a posicao na lista recebida");
});

test("preencherAnexos assina cada anexo uma vez: audio ganha src, o botao ganha o link", async () => {
  const m = carregar();
  m.r(`var __pedidos = [];
    Banco.fotos = { url: c => { __pedidos.push(c); return Promise.resolve("https://assinado.test/" + c); } };
    var __audio = { tagName: "AUDIO", dataset: { anexo: "u/a.webm" }, removeAttribute() {} };
    var __link = { tagName: "A", dataset: { anexo: "u/b.pdf" }, tirou: "", removeAttribute(n) { this.tirou = n; } };
    var __raiz = { querySelectorAll: s => (s === "[data-anexo]" ? [__audio, __link] : []) };
    preencherAnexos(__raiz); preencherAnexos(__raiz);`);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(m.r("__pedidos"), ["u/a.webm", "u/b.pdf"]);
  assert.deepEqual(m.r("[__audio.src, __link.href, __link.tirou]"), ["https://assinado.test/u/a.webm", "https://assinado.test/u/b.pdf", "aria-disabled"]);
  m.r("delete Banco.fotos");
  assert.doesNotThrow(() => m.r("preencherAnexos(__raiz)"), "sem banco de fotos (modo local) nao faz nada");
});

/* ---------- os textos do "?" e os icones ---------- */
const CHAVES_DO_3_0 = ["entrada", "triagem", "hoje", "sapo", "proximas", "aguardando", "agendadas", "umdia", "matriz", "quemfaz", "todas", "filtros", "contexto", "minutos", "planos",
  "tras", "escalas", "passos", "virartarefa", "deondeveio", "convergencia", "rascunho", "estimativa", "vez", "mudarordem", "semescala", "parados", "semplano", "tempestades",
  "diario", "copiloto", "destinofinal", "equilibrio", "milhasvoadas", "hangar", "locais", "rotahangar", "peso", "agenda", "lembrete", "dia", "celular", "tipoaviso",
  "naoconfirmada", "jeitos", "repetir", "repetiraviso", "timer", "despejo", "ondeguardar", "importante", "ia", "iajamandei", "iamandei", "iaajustes", "iacopiar", "comia",
  "maisdetalhes", "cadalinha", "anotacao", "rota", "sub", "milhas", "prazo", "vencehoje", "qualquerhora", "blocohoje", "bloco", "passo", "verpasso", "ordempassos",
  "subtarefas", "fimdebloco", "quando", "agora", "tempo", "torre", "congestionamento", "grade", "rotinas", "livregrade", "dia135", "revisao", "referencia", "concluidos",
  "historico", "registro", "lugar", "mic", "programa", "voz", "entrar", "fila", "foto"];
const CHAVES_NOVAS = ["agora-cartao", "amanha", "semana", "semdia", "processos", "processo", "protocolo", "acontecimento", "anexos", "gravar", "proximaacao", "resolver",
  "memoria", "busca", "ajustes", "tema", "celebracoes", "sequencia", "resgate", "deslizar", "segurar"];

test("AJUDA: todas as chaves do 3.0 continuam e as novas existem, cada uma com titulo e uma explicacao de verdade", () => {
  const m = carregar();
  for (const k of [...CHAVES_DO_3_0, ...CHAVES_NOVAS]) {
    assert.equal(m.r(`Array.isArray(AJUDA[${J(k)}]) && AJUDA[${J(k)}].length === 2 && AJUDA[${J(k)}][0].length > 2`), true, k);
    assert.ok(m.r(`AJUDA[${J(k)}][1].length`) > 40, k);
  }
  assert.match(m.r('ajuda("processo")'), /^<button type="button" class="ajuda" data-ajuda="processo" title="[^"]+" aria-label="O que é isto\?">\?<\/button>$/);
});

/* textos do 3.0 que os testes de tela conferiam (ficha, filtros, hangar, quem, repetir, avisos, planos, todas, triagem) */
test("AJUDA: os textos que as telas do 3.0 conferiam continuam como eram", () => {
  const m = carregar();
  assert.match(m.r("AJUDA.bloco[1]"), /dia/i);
  assert.equal(m.r("AJUDA.filtros[0]"), "Filtrar");
  assert.ok(m.r('AJUDA.grade[1].includes("Só avisa, nunca trava")') && m.r("!!AJUDA.livregrade"));
  assert.ok(m.r("AJUDA.rotinas[1].length") > 40);
  assert.equal(m.r("AJUDA.quemfaz[0]"), "Quem faz?");
  assert.ok(m.r("AJUDA.contexto[1]").includes("vários lugares"));
  assert.ok(m.r("AJUDA.repetir[1].length") > 60 && m.r("AJUDA.repetiraviso[1].length") > 20);
  for (const k of ["tipoaviso", "naoconfirmada", "jeitos", "repetiraviso", "repetir"]) assert.ok(m.r(`AJUDA[${J(k)}][1].length`) > 20, k);
  assert.match(m.r("AJUDA.naoconfirmada[1]"), /Escolher horário abre a folha Quando/);
  assert.ok(m.r("AJUDA.mudarordem[1].length") > 20);
  assert.equal(m.r('Object.values(AJUDA).some(([, t]) => /mapa/.test(t) && /rumo/i.test(t))'), false);
  assert.ok(m.r("AJUDA.todas[0].length") > 2 && m.r("AJUDA.todas[1].length") > 20);
  assert.ok(m.r("AJUDA.maisdetalhes[1].length") > 20);
});

/* revisao final (4.3): a regra das milhas sem contradicao, igual na ajuda e no LEIA-ME; a Memoria cita o Progresso */
test("AJUDA e LEIA-ME: o valor marcado manda, sem marca 50 ou 250, e a tarefa com passos voa a soma (o marcado nela não conta)", () => {
  const m = carregar();
  const regra = "O valor marcado na tarefa (100, 250 ou 500) manda; sem marca, vale 50 fora de plano e 250 dentro. A tarefa com passos voa a soma dos passos: o valor marcado nela não conta.";
  const ajuda = m.r("AJUDA.milhas[1]");
  assert.ok(ajuda.includes(regra), ajuda);
  assert.doesNotMatch(ajuda, /vale sempre/);
  const leia = readFileSync(new URL("../LEIA-ME.md", import.meta.url), "utf8").replace(/\r?\n\s*/g, " ");
  assert.ok(leia.includes("**Milhas (4.3).** " + regra), "LEIA-ME");
  assert.doesNotMatch(leia, /sempre vale mais/);
});

test("AJUDA: a Memória cita o Progresso", () => {
  assert.match(carregar().r("AJUDA.memoria[1]"), /o Progresso \(as milhas da semana ou do mês/);
});

test("ICO: os icones novos sao SVG com aria-hidden, e as pecas novas nao tem emoji", () => {
  const m = carregar();
  for (const k of ["processo", "busca", "ajustes", "semana", "amanha", "gravar", "anexo", "copiar"])
    assert.match(m.r(`ICO[${J(k)}]`), /^<svg viewBox="0 0 24 24"[^>]*aria-hidden="true">[\s\S]+<\/svg>$/, k);
  for (const arq of ["nucleo.js", "componentes.js", "ajuda.js", "estilo.css", "pagina.html"]) {
    const texto = readFileSync(new URL("../src/" + arq, import.meta.url), "utf8");
    assert.ok(!/\p{Extended_Pictographic}/u.test(texto), arq + " sem emoji");
  }
});
