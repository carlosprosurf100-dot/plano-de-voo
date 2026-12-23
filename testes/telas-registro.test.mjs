// O Registro (src/telas-registro.js), a quarta parte da aba Memoria: o que o banco anotou de cada criacao, mudanca e
// exclusao, dia a dia, com quem, de onde e o que mudou; Ver mais; Como era (o item apagado, so para ler). E o Historico
// da ficha (ficha.js), que usa as mesmas frases. Veio do 3.0 (testes/registro.test.mjs, parte de tela); as regras
// (registro.js) continuam testadas em registro.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const SUBS = [{ id: "exames", nome: "Exames" }];
const CFG = { "rota.saude": { id: "saude", nome: "Saúde", peso: 2, subs: SUBS }, "rota.pessoal": { id: "pessoal", nome: "Pessoal", peso: 2, subs: [] } };
const DESK = "Mozilla/5.0 (Windows NT 10.0)";
const MSG_SEM = "O histórico aparece com internet.";
const NEGOU = "O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.";
const iso = ms => new Date(ms).toISOString();
const log = (id, mais = {}) => Object.assign({ id, tabela: "itens", alvo: "x", acao: "mudou", em: iso(Date.now()), feito_em: null, aparelho: "aaaa",
  titulo: "Tarefa x", campos: { prazo: [null, "2026-12-06"] }, origem: "site", agente: DESK, via: null, lugar: null }, mais);
/* a pagina na aba Memoria, parte Registro, com rotas, um plano e itens (fora de plano, a nao ser que digam) */
function tela(itens = []) {
  const t = carregar({ planos: [{ id: "p", destino: "Paris", escalas: [] }], itens: itens.map(i => Object.assign({ lista: "proximas", plano: null, escala: null }, i)) });
  t.r(`PV.cfg = ${JSON.stringify(CFG)}; T.rota = "memoria"; T.subs.memoria = "registro"; T.busca = ""`);
  return t;
}
const comLinhas = (t, linhas) => t.r(`R.estado = "ok"; R.fim = true; R.linhas = ${JSON.stringify(linhas)}`);
const emOrdem = (h, ...ts) => { let p = -1; for (const x of ts) { const k = h.indexOf(x, p + 1); assert.ok(k > p, `"${x}" fora de ordem ou ausente`); p = k; } };
const blocoHist = t => t.el("e-hist").innerHTML;
const gravados = t => t.r(`__gravou`).filter(x => x[0] === "item").map(x => x[1]);
/* o Historico da ficha aberta, buscado de novo (o botao Ver o historico) */
const historico = async (t, id = "x") => { t.semTrava(); await t.r(`ACOES["ficha-hist"]({ id: ${JSON.stringify(id)} })`); return blocoHist(t); };

test("Registro agrupa por dia e mostra hora, rotulo, ver no mapa e frases, com esc", () => {
  const t = tela();
  const agoraMs = Date.now(), ontem = new Date(new Date().setHours(0, 0, 0, 0) - 12 * 3600000).getTime();
  comLinhas(t, [
    log(3, { titulo: RUIM, campos: { titulo: [RUIM, "novo"], prazo: [null, "2026-12-06"] }, em: iso(agoraMs), feito_em: agoraMs - 10 * 60000,
      lugar: { lat: -23.5, lon: -46.6, precisao: 30 } }),
    log(2, { tabela: "config", alvo: "rota.saude", acao: "criou", titulo: null, em: iso(ontem), origem: "app", agente: null, aparelho: "cel1",
      campos: { "rota.saude": [null, { id: "saude", nome: RUIM, peso: 2, subs: [] }] } }),
  ]);
  const h = t.r(`telaRegistro()`), e = t.r(`esc(${JSON.stringify(RUIM)})`);
  const hora = t.r(`horaCurta(${JSON.stringify(iso(agoraMs))})`), horaFora = t.r(`horaCurta(${agoraMs - 10 * 60000})`);
  emOrdem(h, "Hoje", hora + " · PC · site · ", "ver no mapa", e, "Mudou o título: " + e + " → novo", "Pôs prazo",
    "feita sem internet às " + horaFora, "Ontem", "Celular · app", "Criou a rota " + e);
  assert.ok(!h.includes("<img src=x"), "nada do banco entra sem esc");
  assert.ok(h.includes('<a class="log-mapa" href="https://www.google.com/maps?q=-23.5,-46.6" target="_blank" rel="noopener">ver no mapa</a>'));
  assert.ok(h.indexOf("Hoje") < h.indexOf("Ontem"));
  assert.ok(h.includes('data-acao="reg-abrir" data-k="0"'), "linha de item abre");
  assert.ok(!h.includes('data-k="1"'), "linha de configuracao nao abre nada");
  assert.ok(!h.includes("Ver mais"), "fim: sem Ver mais");
  assert.match(h, /<div class="ficha log">/);
  assert.ok(!h.includes("style="), "sem estilo solto: a linha e a .ficha.log do estilo.css");
  comLinhas(t, [log(1, { lugar: { lat: -23.5, lon: -46.6, precisao: 1500 } })]);
  assert.ok(t.r(`telaRegistro()`).includes(">lugar aproximado</a>"));
});

test("uma linha estranha do banco some sozinha e o resto aparece, no Registro e na ficha", () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  const ruins = [null, log(8, { campos: { titulo: 5 } }), log(7, { tabela: "planos", alvo: "p", campos: { estado: null } }), log(6, { em: "nao e data", campos: null })];
  comLinhas(t, [log(9, { campos: { prazo: [null, "2026-12-06"] } }), ...ruins, log(5, { campos: { nota: ["a", "b"] } })]);
  const h = t.r(`telaRegistro()`);
  assert.ok(h.includes("Pôs prazo") && h.includes("Mudou os detalhes"));
  assert.ok(!h.includes("NaN"));
  t.r(`abrirEdicao("x"); folhaAtual.E.hist = { estado: "ok", linhas: R.linhas }; redesenharFolha()`);
  const f = t.html();
  assert.ok(f.includes("Pôs prazo") && f.includes("Mudou os detalhes") && f.includes('id="e-titulo"'));
  assert.ok(!f.includes("NaN"), "a linha sem data de verdade fica de fora tambem na ficha");
});

test("sem banco o registro avisa, tenta de novo pelo botao, e a ficha salva", async () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  assert.equal(t.r(`R.estado`), "nada");
  const nada = t.r(`telaRegistro()`);
  assert.ok(nada.includes('data-acao="reg-carregar"') && !nada.includes("Buscando o histórico…"), "sem pedido no ar, nada de 'buscando' para sempre");
  assert.equal(t.r("__hist.length"), 0, "desenhar nao busca nada");
  const carregando = t.r(`carregarRegistro()`);
  assert.equal(t.r(`R.estado`), "carregando");
  assert.ok(t.r(`telaRegistro()`).includes("Buscando o histórico…"));
  await carregando;
  assert.deepEqual(t.r(`__hist[0]`), { limite: 100 });
  assert.equal(t.r(`R.estado`), "sem");
  assert.ok(t.r(`telaMemoria()`).includes(MSG_SEM));
  assert.ok(!t.r(`telaRegistro()`).includes("Ver mais"));
  assert.match(t.r(`telaRegistro()`), /<button type="button" class="bt" data-acao="reg-carregar">Tentar de novo<\/button>/);
  t.semTrava();
  await t.r(`ACOES["reg-carregar"]()`);
  assert.equal(t.r("__hist.length"), 2);
  t.r(`abrirEdicao("x")`);
  assert.ok((await historico(t)).includes("internet"));
  t.preencher({ "e-titulo": "Tarefa salva", "e-lista": "proximas" });
  assert.equal(await t.r(`salvarItem("x")`), true);
  assert.equal(gravados(t).pop().titulo, "Tarefa salva");
});

test("Ver mais pede as proximas 100 a partir da ultima", async () => {
  const t = tela();
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 100 }, (_, k) => log(300 - k)))}`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.fim`), t.r(`R.estado`)], [100, false, "ok"]);
  assert.ok(t.r(`telaRegistro()`).includes('data-acao="reg-mais"'));
  assert.ok(t.r(`telaRegistro()`).includes("Ver mais"));
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 30 }, (_, k) => log(200 - k)))}`);
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  const pedidos = t.r(`__hist`);
  assert.deepEqual(pedidos[0], { limite: 100 });
  assert.deepEqual(pedidos[1], { antesDe: 201, limite: 100 });
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.fim`), t.r(`R.linhas[100].id`)], [130, true, 200]);
  assert.ok(!t.r(`telaRegistro()`).includes("Ver mais"));
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  assert.equal(t.r(`__hist.length`), 2, "no fim, Ver mais nao pede nada");
  t.r(`__resposta = ${JSON.stringify([log(400)])}`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual(t.r(`__hist[2]`), { limite: 100 }, "entrar de novo recarrega a primeira pagina");
  assert.deepEqual(t.r(`R.linhas.map(l => l.id)`), [400]);
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 100 }, (_, k) => log(300 - k)))}`);
  await t.r(`carregarRegistro()`);
  t.r(`__resposta = null`);
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.estado`), t.r(`R.fim`)], [100, "ok", false], "sem internet no Ver mais: as linhas ficam");
  assert.equal(t.r(`__brindes`).pop(), MSG_SEM);
});

test("busca filtra o Registro pelo titulo, sem acento e sem maiuscula", () => {
  const t = tela();
  comLinhas(t, [log(3, { titulo: "Comprar pão", campos: { nota: ["a", "b"] } }), log(2, { titulo: "Ligar para Ana", campos: { prazo: [null, "2026-12-06"] } }),
    log(1, { tabela: "config", alvo: "revisao", titulo: null, campos: { revisao: [1, 2] } })]);
  assert.ok(t.r(`telaMemoria()`).includes('id="mem-busca"'), "a busca da Memoria tambem vale no Registro");
  t.r(`T.busca = "PÃO"`);
  let h = t.r(`telaRegistro()`);
  assert.ok(h.includes("Comprar pão") && !h.includes("Ligar para Ana") && !h.includes("Fez a revisão semanal"));
  t.r(`T.busca = "pao"`);
  assert.ok(t.r(`telaRegistro()`).includes("Comprar pão"));
  t.r(`T.busca = "ana"`);
  h = t.r(`telaRegistro()`);
  assert.ok(!h.includes("Comprar pão") && h.includes("Ligar para Ana"));
  t.r(`T.busca = "zzz"`);
  assert.ok(t.r(`telaRegistro()`).includes("Nenhum item com esse texto."));
});

test("o lugar: ver no mapa em cada linha e o aviso quando o aparelho negou; a chave mora nos Ajustes", () => {
  const t = tela();
  comLinhas(t, []);
  assert.ok(t.r(`telaRegistro()`).includes("Nada registrado ainda."));
  assert.ok(!t.r(`telaRegistro()`).includes(NEGOU));
  t.r(`Lugar.negado = true`);
  const h = t.r(`telaRegistro()`);
  assert.ok(h.includes(NEGOU) && h.includes('data-ajuda="lugar"'));
  t.r(`PV.cfg = Object.assign({}, PV.cfg, { "registro.lugar": false })`);
  assert.ok(!t.r(`telaRegistro()`).includes(NEGOU), "desligado: nada a avisar");
  assert.ok(t.r(`telaMemoria()`).includes('data-ajuda="registro"'));
  assert.deepEqual(t.r(`[AJUDA.lugar[0], AJUDA.registro[0], AJUDA.historico[0]]`), ["Lugar no registro", "Registro", "Histórico"]);
  // tudo o que grava por fora da pagina (Java e Ditado) nunca leva lugar, e a ajuda diz quais sao
  for (const sem of ["Ditado", "botões do aviso", "ícone Caixa de entrada", "Compartilhar"]) assert.ok(t.r(`AJUDA.lugar[1]`).includes(sem), sem);
  assert.equal(t.r("__cfg.length"), 0, "a tela do Registro nao grava nada");
});

test("linha de outra pessoa chega sem lugar, aparelho e programa: so o nome e a origem, sem ver no mapa", () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  t.r(`PV.pessoas = new Map([["u2", { nome: "Bia", email: "bia@exemplo.com" }]])`);
  const em = iso(Date.now()), hora = t.r(`horaCurta(${JSON.stringify(em)})`);
  const dela = { quem: "u2", aparelho: null, agente: null, lugar: null, em };
  comLinhas(t, [log(2, Object.assign({ origem: "app" }, dela)), log(1, Object.assign({ origem: "site" }, dela))]);
  const h = t.r(`telaRegistro()`);
  assert.ok(h.includes(hora + " · Bia · Celular · app</span>"), "o app e sempre o celular");
  assert.ok(h.includes(hora + " · Bia · site</span>"), "pelo site sem o programa: nao se sabe se foi PC ou celular");
  assert.ok(!h.includes("log-mapa") && !h.includes("ver no mapa") && !h.includes("Bia · PC"));
  assert.ok(h.includes("Pôs prazo"), "as frases continuam");
  t.r(`abrirEdicao("x"); folhaAtual.E.hist = { estado: "ok", linhas: R.linhas }; redesenharFolha()`);
  const f = t.html();
  assert.ok(f.includes("Bia · Celular · app") && f.includes("Bia · site") && !f.includes("Bia · PC"), "o Historico da ficha tambem");
});

test("tocar numa linha abre a ficha; item apagado abre Como era so para leitura", async () => {
  const t = tela([{ id: "x", titulo: "Viva" }]);
  t.r(`var __foi = []; abrirPlano = id => { __foi.push(id); }`);
  comLinhas(t, [
    log(4, { titulo: "Viva", campos: { titulo: ["Antes", "Viva"] } }),
    log(3, { alvo: "morto", acao: "apagou", titulo: RUIM, campos: { titulo: [RUIM, null], nota: ["Nota " + RUIM, null], lista: ["referencia", null], rota: ["saude", null], sub: ["exames", null] } }),
    log(2, { alvo: "sumiu", titulo: "Sumiu" }),
    log(1, { tabela: "planos", alvo: "p", titulo: "Paris", campos: { destino: ["Roma", "Paris"] } }),
  ]);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "0" })`);
  assert.ok(t.html().includes('id="e-titulo"') && t.html().includes("Viva"));
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "1" })`);
  const c = t.html(), e = t.r(`esc(${JSON.stringify(RUIM)})`);
  assert.ok(c.includes("Como era") && c.includes(e) && c.includes("Detalhes") && c.includes("Nota " + e) && c.includes("Anotações") && c.includes("Saúde › Exames"));
  assert.ok(!c.includes("<img src=x"), "o que era tambem passa por esc");
  assert.ok(!c.includes("Salvar") && !c.includes("<input") && !c.includes("<textarea") && !c.includes("<select"), "so para leitura");
  assert.ok(!c.includes("style="));
  assert.match(c, /data-acao="fechar-folha">Fechar<\/button>/);
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "2" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.");
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "3" })`);
  assert.deepEqual(t.r(`__foi`), ["p"]);
  /* o item que esta no arquivo (concluido ou lixo) e buscado antes; o erro do banco nao fica no topo das abas */
  t.r(`Banco.buscarArquivo = () => { PV.arquivo = [novoItem({ id: "sumiu", titulo: "Sumiu", lista: "lixo" })]; return Promise.resolve(); }`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "2" })`);
  assert.ok(t.html().includes('id="e-titulo"') && t.html().includes("Sumiu"));
  t.r(`fecharFolha(); PV.arquivo = []; PV.erro = ""; Banco.buscarArquivo = () => { PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return Promise.resolve(); }`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "2" })`);
  assert.equal(t.r("PV.erro"), "");
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.");
});

test("ficha: o Historico so busca quando ele pede, 50 linhas daquele item, e refaz so o bloco", async () => {
  const t = tela([{ id: "x", titulo: "Velho" }]);
  t.r(`abrirEdicao("x")`);
  const h = t.html();
  assert.ok(h.includes('<div id="e-hist">') && h.includes("Histórico") && h.includes('data-acao="ficha-hist"') && h.includes('data-ajuda="historico"'));
  assert.ok(!h.includes("Buscando o histórico…"));
  assert.equal(t.r(`__hist.length`), 0, "fechado nao busca nada");
  assert.ok(h.indexOf('<div id="e-hist">') > h.indexOf("Fotos e anexos"), "no fim da ficha");
  t.r(`document.getElementById("folha").innerHTML += "<!--marca-->"`);
  t.preencher({ "e-titulo": "Digitado agora", "e-lista": "proximas" });
  t.r(`__resposta = ${JSON.stringify([log(2, { campos: { prazo: [null, "2026-12-06"] } }), log(1, { acao: "criou", campos: { lista: [null, "entrada"] } })])}`);
  t.semTrava();
  const abrindo = t.r(`ACOES["ficha-hist"]({ id: "x" })`);
  assert.ok(blocoHist(t).includes("Buscando o histórico…"));
  await abrindo;
  assert.deepEqual(t.r(`__hist[0]`), { tabela: "itens", alvo: "x", limite: 50 });
  emOrdem(blocoHist(t), "PC · site", "Pôs prazo", "PC · site", "Criou na Caixa de entrada");
  assert.ok(t.html().includes("<!--marca-->"), "so o bloco foi refeito, nao a folha");
  /* a resposta que chega com outra folha aberta nao desenha nada nela */
  t.r(`folhaAtual.E.hist.estado = "nada"; __resposta = ${JSON.stringify([log(5)])}`);
  const tarde = t.r(`ACOES["ficha-hist"]({ id: "x" })`);
  t.r(`var outra = folhaAtual; folhaAtual = { desenhar: () => "" }; document.getElementById("e-hist").innerHTML = "OUTRA"`);
  await tarde;
  assert.equal(blocoHist(t), "OUTRA");
  t.r(`folhaAtual = outra`);
  assert.equal(await t.r(`salvarItem("x")`), true);
  assert.equal(gravados(t).pop().titulo, "Digitado agora", "o que ele digitou antes de abrir o Historico foi salvo");
});

test("item de antes do registro ganha a linha Criado em … (antes do registro comecar)", async () => {
  const criado = new Date(2026, 10, 1, 9, 10).getTime();
  const t = tela([{ id: "x", titulo: "Velho", criado }]);
  const ULTIMA = "Criado em 01/11 às 09:10 (antes do registro começar)";
  const ver = linhas => { t.r(`folhaAtual.E.hist.estado = "nada"; __resposta = ${JSON.stringify(linhas)}`); return historico(t); };
  t.r(`abrirEdicao("x")`);
  let b = await ver([log(3, { campos: { nota: ["a", "b"] } }), log(2, { campos: { prazo: [null, "2026-12-06"] } })]);
  assert.ok(b.includes(ULTIMA), "sem criou: a ultima linha vem do criado");
  assert.ok(b.indexOf(ULTIMA) > b.indexOf("Pôs prazo") && b.indexOf(ULTIMA) > b.indexOf("Mudou os detalhes"));
  b = await ver([log(3, { campos: { nota: ["a", "b"] } }), log(2, { acao: "criou", campos: { lista: [null, "proximas"] } })]);
  assert.ok(!b.includes("Criado em"), "com criou: nada a acrescentar");
  b = await ver(Array.from({ length: 50 }, (_, k) => log(100 - k, { campos: { nota: ["a", "b"] } })));
  assert.ok(!b.includes("Criado em"), "50 linhas: o criou pode estar mais para tras");
  /* nenhuma linha: item de antes do registro que ninguem mexeu desde entao */
  b = await ver([]);
  assert.ok(b.includes(ULTIMA) && !b.includes("Nada registrado ainda."), "0 linhas e nada na fila: quando foi criado");
  /* nenhuma linha, mas ainda na fila deste aparelho: o banco nem soube dele */
  t.r(`__pendentes = ["x"]`);
  b = await ver([]);
  assert.ok(b.includes("Nada registrado ainda.") && !b.includes("Criado em"), "na fila: nada registrado ainda");
  t.r(`__pendentes = []; PV.itens.get("x").criado = null`);
  b = await ver([]);
  assert.ok(b.includes("Nada registrado ainda.") && !b.includes("Criado em"), "sem criado valido: nada registrado ainda");
});

test("dois PCs viram PC 1 e PC 2", async () => {
  const t = tela();
  const linhas = [log(5, { aparelho: "bbbb", titulo: "B" }), log(4, { origem: "app", agente: null, aparelho: "cel1", titulo: "C" }), log(3, { aparelho: "aaaa", titulo: "A" })];
  comLinhas(t, linhas);
  let h = t.r(`telaRegistro()`);
  emOrdem(h, "PC 2 · site", ">B<", "Celular · app", ">C<", "PC 1 · site", ">A<");
  assert.ok(!h.includes("Celular 1"), "um celular so nao ganha numero");
  /* depois de ler, pergunta ao banco a primeira vez dos aparelhos que precisam de numero, e redesenha */
  t.r(`var __pv = []; Banco.primeiraVezDoAparelho = a => (__pv.push(a), Promise.resolve({ aaaa: 9, bbbb: 2 }[a])); __resposta = ${JSON.stringify(linhas)}`);
  const antes = t.r(`__desenhou`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual(t.r(`__pv.sort()`), ["aaaa", "bbbb"], "o celular sozinho nao precisa de numero");
  assert.deepEqual(t.r(`Object.fromEntries(R.primeiras)`), { aaaa: 9, bbbb: 2 });
  assert.ok(t.r(`__desenhou`) >= antes + 2, "desenha as linhas e de novo com os numeros");
  h = t.r(`telaRegistro()`);
  emOrdem(h, "PC 1 · site", ">B<", "PC 2 · site", ">A<");
  await t.r(`carregarRegistro()`);
  assert.equal(t.r(`__pv.length`), 2, "o que ja se sabe nao e perguntado de novo");
});

test("ordem em rajada vira uma linha no Registro e Mudou de posicao na ficha", async () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  const minuto = new Date().setSeconds(0, 0);
  const ordem = (id, alvo, s) => log(id, { alvo, titulo: "T" + id, em: iso(minuto + s * 1000), campos: { ordem: [1, 2], mudado: [1, 2] } });
  comLinhas(t, [ordem(4, "x", 3), ordem(3, "y", 2), ordem(2, "z", 1)]);
  const h = t.r(`telaRegistro()`);
  assert.equal(h.split("Mudou a ordem de 3 tarefas").length, 2);
  assert.ok(!h.includes("Mudou de posição") && !h.includes(">T4<"));
  t.r(`abrirEdicao("x"); __resposta = ${JSON.stringify([ordem(4, "x", 3)])}`);
  assert.ok((await historico(t)).includes("Mudou de posição"));
});

test("o Registro carrega ao entrar na parte Registro (e a cada toque nela), nunca ao desenhar", async () => {
  const t = tela();
  for (const s of ["anotacoes", "concluidos", "lixo", "registro"]) t.r(`T.subs.memoria = ${JSON.stringify(s)}; telaMemoria()`);
  assert.equal(t.r("__hist.length"), 0, "desenhar nao busca");
  t.r(`T.subs.memoria = "anotacoes"; __resposta = ${JSON.stringify([log(1)])}`);
  t.semTrava();
  t.r(`ACOES["memoria-sub"]({ v: "registro" })`);
  assert.equal(t.r("R.estado"), "carregando");
  assert.deepEqual(t.r("__hist"), [{ limite: 100 }]);
  assert.ok(t.r("telaMemoria()").includes("Buscando o histórico…"));
  await t.esperar();
  assert.equal(t.r("R.estado"), "ok");
  assert.ok(t.r("telaMemoria()").includes("Pôs prazo"));
  t.r(`ACOES["memoria-sub"]({ v: "registro" })`);
  assert.equal(t.r("__hist.length"), 2, "tocar de novo na parte recarrega");
  t.r(`ACOES["memoria-sub"]({ v: "lixo" })`);
  assert.equal(t.r("__hist.length"), 2, "as outras partes nao leem o registro");
});

test("entrar na aba Memoria (barra ou endereco) carrega a parte escolhida: o Registro le de novo, Concluidos e Lixo buscam o arquivo", async () => {
  const t = tela();
  t.r(`T.rota = "hoje"; var __arq = 0; Banco.buscarArquivo = () => { __arq++; PV.arquivo = []; return Promise.resolve(); };
    __resposta = ${JSON.stringify([log(1)])}`);
  t.r('navegar("memoria")');
  assert.equal(t.r("R.estado"), "carregando");
  assert.deepEqual(t.r("__hist"), [{ limite: 100 }]);
  await t.esperar();
  assert.ok(t.r("telaMemoria()").includes("Pôs prazo"));
  t.r('navegar("memoria"); desenhar()');
  assert.equal(t.r("__hist.length"), 1, "ja na aba (ou so desenhando): nada de novo");
  t.r('navegar("hoje"); navegar("memoria")');
  assert.equal(t.r("__hist.length"), 2, "voltar com o Registro escolhido le de novo");
  await t.esperar();
  t.r('navegar("hoje"); T.subs.memoria = "lixo"; navegar("memoria")');
  assert.deepEqual([t.r("__arq"), t.r("__hist.length")], [1, 2]);
  await t.esperar();
  /* o que ele jogou no lixo em outra aba aparece ao voltar, mesmo com o arquivo ja chegado */
  t.r('Banco.buscarArquivo = () => { __arq++; PV.arquivo = [novoItem({ id: "z", titulo: "Jogado agora", lista: "lixo" })]; return Promise.resolve(); }');
  t.r('navegar("hoje"); location.hash = "#memoria"');
  t.disparar("hashchange", {});
  assert.equal(t.r("__arq"), 2, "o endereco trocado tambem entra na aba");
  assert.match(t.r("telaMemoria()"), /Buscando os mais antigos…/);
  await t.esperar();
  assert.ok(t.r("telaMemoria()").includes("Jogado agora"));
  t.r('navegar("hoje"); T.subs.memoria = "concluidos"; navegar("memoria")');
  assert.equal(t.r("__arq"), 3);
  await t.esperar();
  t.r('navegar("hoje"); T.subs.memoria = "anotacoes"; navegar("memoria")');
  assert.deepEqual([t.r("__arq"), t.r("__hist.length")], [3, 2], "Anotacoes nao busca nada");
});

test("qualquer linha de um item apagado abre Como era, com o que ele era ao ser apagado", async () => {
  const t = tela();
  comLinhas(t, [
    log(5, { alvo: "morto", acao: "apagou", titulo: "Era assim", campos: { titulo: ["Era assim", null], nota: ["Nota de quando foi apagado", null], lista: ["proximas", null] } }),
    log(4, { alvo: "morto", titulo: "Era assim", campos: { prazo: [null, "2026-12-06"] } }),
    log(3, { tabela: "planos", alvo: "fantasma", acao: "apagou", titulo: "Plano", campos: { destino: ["Plano", null] } }),
    log(2, { alvo: "fantasma", titulo: "Mesmo id, outra tabela" }),
    log(1, { alvo: "sumiu", titulo: "Sumiu" }),
  ]);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "1" })`);
  const c = t.html();
  assert.ok(c.includes("Como era") && c.includes("Era assim") && c.includes("Nota de quando foi apagado") && c.includes("Próximas ações"));
  assert.ok(!c.includes("Salvar") && !c.includes("<input"));
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "3" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.", "o apagou de outra tabela nao vale");
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "4" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.");
});

test("o Registro nao mostra o avanco da geracao das repeticoes", () => {
  const t = tela();
  comLinhas(t, [log(2, { tabela: "config", alvo: "gerada.s1", titulo: null, acao: "mudou", campos: { "gerada.s1": ["2026-12-10", "2026-12-11"] } }),
    log(1, { tabela: "config", alvo: "serie.s1", titulo: null, acao: "criou", campos: { "serie.s1": [null, { regra: { tipo: "dia" }, modelo: { titulo: "Remédio" } }] } })]);
  const h = t.r("telaRegistro()");
  assert.ok(h.includes("Criou a repetição “Remédio”"));
  assert.ok(!h.includes("Mudou uma configuração"));
});
