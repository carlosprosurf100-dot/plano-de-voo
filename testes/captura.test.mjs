// A captura (src/captura.js) e a aba Entrada (src/telas-entrada.js): o estado C, a folha do +, o despejo mental
// (varias linhas: N itens ou 1?), os anexos que sobem para C.fotos / C.anexos e a tela com o campo grande.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const entrada = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "entrada", plano: null, escala: null }, mais);
const gravados = m => m.r("__gravou.filter(g => g[0] === 'item').map(g => g[1])");

test("C nasce com o formato combinado; abrirCaptura volta a ele e abre a folha do tipo pedido", () => {
  const m = carregar();
  assert.deepEqual(m.r("C"), { tipo: "entrada", texto: "", fotos: [], anexos: [], vira: "entrada", pasta: { rota: "", sub: "" }, lembrete: "", alarme: "", lista: "" });
  m.r('C.texto = "sobra"; C.fotos.push("x.png"); abrirCaptura("tarefa")');
  assert.deepEqual([m.r("C.tipo"), m.r("C.texto"), m.r("C.fotos")], ["tarefa", "", []]);
  assert.match(m.html(), /id="c-texto"/);
  assert.match(m.html(), /data-acao="cap-tipo" data-v="tarefa" aria-pressed="true"/);
  for (const t of ["entrada", "lista", "tarefa", "hoje", "lembrete", "timer", "plano", "torre", "despejo"]) assert.match(m.html(), new RegExp(`data-v="${t}"`), t);
  assert.ok(!/\p{Extended_Pictographic}/u.test(m.html()), "icones so em SVG");
  assert.deepEqual(m.r("TIPOS_DE_CAPTURA.map(t => t[0])"), ["entrada", "lista", "tarefa", "hoje", "lembrete", "timer", "plano", "torre", "despejo"]);
});

test("capturar com 3 linhas na entrada pergunta N itens ou 1, sem gravar nada ainda", () => {
  const m = carregar();
  m.r('C.tipo = "entrada"; C.texto = "comprar pão\\n\\nligar para a Ana\\n  pagar o DAS  "; capturar()');
  assert.equal(gravados(m).length, 0);
  assert.match(m.html(), /data-acao="despejo-n"/);
  assert.match(m.html(), /data-acao="despejo-1"/);
  assert.match(m.html(), />3 itens</, "conta as linhas com texto");
  assert.match(m.html(), /data-ajuda="varias"/);
});

test("despejo-n: um item por linha, na entrada, com origem pagina; fecha a pergunta e limpa o C", () => {
  const m = carregar();
  m.r('C.tipo = "entrada"; C.texto = "comprar pão\\nligar para a Ana\\npagar o DAS"; capturar()');
  m.semTrava();
  m.r('ACOES["despejo-n"]({})');
  const g = gravados(m);
  assert.deepEqual(g.map(i => [i.titulo, i.lista, i.origem]), [["comprar pão", "entrada", "pagina"], ["ligar para a Ana", "entrada", "pagina"], ["pagar o DAS", "entrada", "pagina"]]);
  assert.ok(g[0].criado < g[1].criado && g[1].criado < g[2].criado, "a ordem das linhas fica na ordem de criacao");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("C.texto"), "");
  assert.match(m.r("__brindes.at(-1)"), /3 itens/);
  m.r("__desfazer()");
  assert.equal(m.r("[...PV.itens.values()].filter(i => i.lista === 'entrada').length"), 0, "desfazer apaga os tres");
});

test("despejo-1: um item so, a primeira linha e o titulo e o resto vira nota", () => {
  const m = carregar();
  m.r('C.tipo = "entrada"; C.texto = "Reforma da cozinha\\nmedir a parede\\norçar o piso"; capturar()');
  m.semTrava();
  m.r('ACOES["despejo-1"]({})');
  const g = gravados(m);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].titulo, g[0].nota, g[0].lista, g[0].origem], ["Reforma da cozinha", "medir a parede\norçar o piso", "entrada", "pagina"]);
  assert.equal(m.r("folhaAtual"), null);
});

test("o despejo aberto pela folha do + fecha as duas folhas", () => {
  const m = carregar();
  m.r('abrirCaptura("entrada")');
  m.preencher({ "c-texto": "um\ndois" });
  m.r("capturar()");
  assert.equal(m.r("pilhaDeFolhas.length"), 2);
  m.semTrava();
  m.r('ACOES["despejo-n"]({})');
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
  assert.equal(gravados(m).length, 2);
});

test("uma linha so: guarda direto na entrada, com a origem; vazio pede texto", () => {
  const m = carregar();
  m.r('C.tipo = "entrada"; C.texto = "   "; capturar()');
  assert.equal(gravados(m).length, 0);
  assert.match(m.r("__brindes.at(-1)"), /Escreva/);
  m.r('C.texto = "ideia solta"; capturar()');
  const g = gravados(m);
  assert.deepEqual([g[0].titulo, g[0].lista, g[0].origem], ["ideia solta", "entrada", "pagina"]);
  assert.equal(m.r("folhaAtual"), null);
});

test("tipos da folha: tarefa vira proxima, hoje ganha a estrela de hoje, lembrete pede a hora", () => {
  const m = carregar({ agoraEm: new Date(2026, 11, 11, 9, 0).getTime() });
  m.r('abrirCaptura("tarefa")'); m.preencher({ "c-texto": "Ligar" }); m.r("capturar()");
  m.r('abrirCaptura("hoje")'); m.preencher({ "c-texto": "Pagar" }); m.r("capturar()");
  m.r('abrirCaptura("lembrete")'); m.preencher({ "c-texto": "Remédio", "c-quando": "" }); m.r("capturar()");
  assert.match(m.r("__brindes.at(-1)"), /dia e a hora/);
  m.preencher({ "c-texto": "Remédio", "c-quando": "2026-12-12T08:00", "c-alarme": "urgente" }); m.r("capturar()");
  const g = gravados(m);
  assert.deepEqual(g.map(i => [i.titulo, i.lista]), [["Ligar", "proximas"], ["Pagar", "proximas"], ["Remédio", "proximas"]]);
  assert.equal(g[1].hoje, "2026-12-11");
  assert.deepEqual([g[2].quando, g[2].alarme], ["2026-12-12T08:00", "urgente"]);
});

test("despejo mental como anotacoes: cada linha vira anotacao na pasta escolhida", () => {
  const m = carregar();
  m.r('abrirCaptura("despejo")');
  m.preencher({ "c-texto": "colesterol 180\nglicose 90" });
  m.r('ACOES["despejo-vira"]({ v: "anotacao" })');
  assert.match(m.html(), /data-acao="cap-pasta" data-rota="saude"/);
  m.r('ACOES["cap-pasta"]({ rota: "saude", sub: "" })');
  m.r("capturar()");
  const g = gravados(m);
  assert.deepEqual(g.map(i => [i.titulo, i.lista, i.rota]), [["colesterol 180", "referencia", "saude"], ["glicose 90", "referencia", "saude"]]);
});

test("timer, torre e plano chamam as telas de outras partes so quando elas existem", () => {
  const m = carregar();
  m.r('abrirCaptura("timer")');
  assert.match(m.html(), /data-acao="cap-timer" data-min="2"/);
  m.r('ACOES["cap-timer"]({ min: "25" })');
  assert.match(m.r("__brindes.at(-1)"), /timer/i, "sem o timer ainda: avisa, sem erro");
  m.r('var __timer = []; var iniciarTimer = (...a) => __timer.push(a); var __torre = 0; var abrirTorre = () => { __torre++; };');
  m.r('abrirCaptura("timer")'); m.preencher({ "c-texto": "Foco no relatório" });
  m.r('ACOES["cap-timer"]({ min: "25" })');
  assert.deepEqual(m.r("__timer"), [[25, "Foco no relatório"]]);
  m.r('abrirCaptura("entrada"); ACOES["cap-tipo"]({ v: "torre" })');
  assert.equal(m.r("__torre"), 1);
  m.r('abrirCaptura("torre")');
  assert.equal(m.r("__torre"), 2, "o link da torre abre a torre, sem folha de captura");
  m.r('abrirTorre = undefined; fecharTodasAsFolhas(); abrirCaptura("torre")');
  assert.equal(m.r("C.tipo"), "entrada", "sem a torre ainda: a captura abre como Entrada");
  assert.match(m.r("__brindes.at(-1)"), /torre/i);
  m.r('abrirCaptura("plano")'); m.preencher({ "c-texto": "Abrir a loja física" }); m.r("botoesMudaramEm = 0; capturar()");
  assert.equal(m.r("folhaAtual.W.p.destino"), "Abrir a loja física", "com a tela de planos, o Plano abre o assistente");
  m.r('fecharTodasAsFolhas(); capturarPlano = undefined');  // sem a tela de planos: vira proxima acao e avisa
  m.r('abrirCaptura("plano")'); m.preencher({ "c-texto": "Abrir a loja física" }); m.r("capturar()");
  const g = gravados(m).at(-1);
  assert.deepEqual([g.titulo, g.lista], ["Abrir a loja física", "proximas"]);
  assert.match(m.r("__brindes.at(-1)"), /plano/i);
});

test("anexos: imagem vai para C.fotos, o resto para C.anexos; o que chega depois de guardar entra no item", async () => {
  const m = carregar();
  m.r('var __sobe = []; Cap.fotos = { upload: b => new Promise(ok => __sobe.push(() => ok({ id: "dono/" + b.name }))) }');
  m.r('abrirCaptura("entrada")');
  assert.match(m.html(), /data-acao="cap-anexar"/);
  m.r('capAnexar({ name: "print.png", type: "image/png", size: 100 }); capAnexar({ name: "boleto.pdf", type: "application/pdf", size: 100 })');
  assert.match(m.html(), /Enviando 2 arquivos/);
  m.r("__sobe.shift()(); __sobe.shift()()");
  await m.esperar();
  assert.deepEqual(m.r("C.fotos"), ["dono/print.png"]);
  assert.deepEqual(m.r("C.anexos"), [{ caminho: "dono/boleto.pdf", tipo: "application/pdf", nome: "boleto.pdf" }]);
  m.preencher({ "c-texto": "conta de luz" });
  m.r('capAnexar({ name: "audio.m4a", type: "audio/mp4", size: 100 }); capturar()');
  const id = gravados(m).at(-1).id;
  assert.deepEqual(m.it(id).fotos, ["dono/print.png"]);
  assert.deepEqual(m.it(id).anexos, [{ caminho: "dono/boleto.pdf", tipo: "application/pdf", nome: "boleto.pdf" }]);
  m.r("__sobe.shift()()");
  await m.esperar();
  assert.deepEqual(m.it(id).anexos.map(a => a.nome), ["boleto.pdf", "audio.m4a"], "o audio que ainda subia entrou no item salvo");
  assert.deepEqual(m.r("C.anexos"), []);
  m.r('capAnexar({ name: "grande.mp4", type: "video/mp4", size: 60 * 1024 * 1024 })');
  assert.match(m.r("__brindes.at(-1)"), /50 MB/);
});

test("colar: so o print sozinho vira anexo; texto que vem com imagem (Excel, Word) cola como texto", () => {
  const m = carregar();
  m.r('var __sobe = []; Cap.fotos = { upload: async b => { __sobe.push(b.name); return { id: "dono/" + b.name }; } }; navegar("entrada")');
  const colar = tipos => m.r(`(() => { let barrou = 0; capColou({ clipboardData: { types: ${J(tipos)}, files: [{ name: "copia.png", type: "image/png", size: 10 }] },
    preventDefault() { barrou++; } }); return barrou; })()`);
  assert.equal(colar(["text/plain", "text/html", "Files"]), 0, "a celula copiada do Excel traz uma imagem junto: o texto passa");
  assert.deepEqual(m.r("__sobe"), []);
  assert.equal(colar(["Files"]), 1, "o print sozinho vira anexo");
  assert.deepEqual(m.r("__sobe"), ["copia.png"]);
  m.r('T.rota = "hoje"');
  assert.equal(colar(["Files"]), 0, "fora da captura, colar nao anexa nada");
});

test("anexar sem conta avisa; tirar um anexo da captura", () => {
  const m = carregar();
  m.r('capAnexar({ name: "a.png", type: "image/png", size: 1 })');
  assert.match(m.r("__brindes.at(-1)"), /Entre na sua conta/);
  m.r('Cap.fotos = { upload: async () => ({ id: "x" }) }; C.fotos = ["f1.png", "f2.png"]; C.anexos = [{ caminho: "d.pdf", tipo: "application/pdf", nome: "d.pdf" }]');
  m.semTrava();
  m.r('ACOES["cap-tirar"]({ k: "2" })');
  m.semTrava();
  m.r('ACOES["cap-tirar"]({ k: "0" })');
  assert.deepEqual([m.r("C.fotos"), m.r("C.anexos")], [["f2.png"], []]);
  m.r('ACOES["cap-tirar"]({ k: "0" })');  // o segundo toque do mesmo dedo cairia na foto que andou para o lugar
  assert.deepEqual(m.r("C.fotos"), ["f2.png"], "o toque duplo tira um so");
});

/* ---------- a aba Entrada ---------- */
test("a aba Entrada: segunda na barra, com o contador da caixa", () => {
  const m = carregar({ itens: [entrada("a"), entrada("b"), entrada("c", { feitoEm: 5 })] });
  assert.deepEqual(m.r('ABAS.find(a => a.rota === "entrada")').ordem, 2);
  m.r('navegar("entrada")');
  assert.match(m.el("abas").innerHTML, /data-ir="entrada"[^]*?<span class="conta">2<\/span>/);
  assert.equal(m.r("T.rota"), "entrada");
});

test("a tela Entrada: campo grande, Fazer a triagem, a lista com origem e idade; o titulo passa por esc", () => {
  const agora = new Date(2026, 11, 11, 12, 0).getTime();
  const m = carregar({ agoraEm: agora, itens: [entrada("v", { titulo: RUIM, origem: "voz", criado: agora - 2 * 864e5 }), entrada("c", { origem: "compartilhado", criado: agora - 3 * 36e5 })] });
  m.r('navegar("entrada")');
  const h = m.el("palco").innerHTML;
  assert.match(h, /<textarea id="entrada-texto"/);
  assert.match(h, /data-form="ent-capturar"/);
  assert.match(h, /data-acao="triar"[^>]*>[^]*?Fazer a triagem/);
  assert.match(h, /class="caixa triar" data-acao="triar" data-id="v"/);
  assert.match(h, /voz · há 2 dias/);
  assert.match(h, /compartilhado · há 3 h/);
  assert.ok(!h.includes("<img src=x") && h.includes("&quot;&gt;&lt;img src=x"), "titulo escapado na tela");
  assert.ok(!h.includes("data-acao=\"cap-mic\""), "sem reconhecimento de voz no navegador: sem microfone");
  assert.ok(!h.includes("autofocus"), "no celular nao rouba o foco");
  assert.ok(!/\p{Extended_Pictographic}/u.test(h));
});

test("o que veio do atalho do iPhone leva a origem no cartao, como o compartilhado", () => {
  const agora = new Date(2026, 11, 11, 12, 0).getTime();
  const m = carregar({ agoraEm: agora, itens: [entrada("a", { origem: "atalho", criado: agora - 2 * 36e5 })] });
  m.r('navegar("entrada")');
  assert.match(m.el("palco").innerHTML, /<span class="etq">atalho do iPhone · há 2 h<\/span>/);
});

test("a tela Entrada vazia diz Caixa vazia; o microfone aparece so com SpeechRecognition", () => {
  const m = carregar();
  m.r('navegar("entrada")');
  assert.match(m.el("palco").innerHTML, /Caixa vazia, mente limpa/);
  assert.ok(!m.el("palco").innerHTML.includes('data-acao="triar"'));
  m.r("window.webkitSpeechRecognition = function () {}; desenhar()");
  assert.match(m.el("palco").innerHTML, /data-acao="cap-mic" data-alvo="entrada-texto"[^>]*aria-label="Ditar"/);
});

test("no PC (pointer: fine) o campo ganha autofocus e a dica do Ditado; no celular, nada", () => {
  const m = carregar();
  assert.equal(m.r("blocoDicaDeVoz()"), "");
  m.r('window.matchMedia = q => ({ matches: q === "(pointer: fine)" }); navegar("entrada")');
  const h = m.el("palco").innerHTML;
  assert.match(h, /<textarea id="entrada-texto"[^>]*autofocus/);
  assert.match(m.r("blocoDicaDeVoz()"), /Ctrl direito \+ Shift direito/);
  assert.match(m.r("blocoDicaDeVoz()"), /data-ajuda="voz"/);
  assert.match(h, /Ctrl direito/);
});

test("o campo da Entrada guarda: uma linha vira item; varias perguntam", () => {
  const m = carregar();
  m.r('navegar("entrada")');
  m.preencher({ "entrada-texto": "ligar para o contador" });
  m.r('FORMS["ent-capturar"]()');
  const g = gravados(m);
  assert.deepEqual([g[0].titulo, g[0].lista, g[0].origem], ["ligar para o contador", "entrada", "pagina"]);
  assert.equal(m.r('document.getElementById("entrada-texto").value'), "", "o campo fica limpo");
  m.preencher({ "entrada-texto": "a\nb" });
  m.semTrava();  // ele escreveu de novo: passou o tempo do toque duplo
  m.r('FORMS["ent-capturar"]()');
  assert.match(m.html(), /data-acao="despejo-n"/);
  assert.equal(gravados(m).length, 1);
});

/* Toque duplo no Guardar da Entrada: o primeiro guarda (brinde com Desfazer); o segundo achava o campo vazio e trocava o
   brinde por "Escreva alguma coisa", e o Desfazer sumia. */
test("Guardar da Entrada: o segundo toque do toque duplo nao troca o brinde do Desfazer", () => {
  const m = carregar({ agoraEm: new Date(2026, 11, 11, 12, 0).getTime() });
  m.r('navegar("entrada")');
  m.preencher({ "entrada-texto": "ligar para o contador" });
  m.r('FORMS["ent-capturar"]()');
  m.preencher({ "entrada-texto": "" });
  m.r('FORMS["ent-capturar"]()');
  assert.equal(gravados(m).length, 1);
  assert.deepEqual([m.r("__brindes.at(-1)"), m.r("typeof __desfazer")], ["Guardado na caixa de entrada.", "function"], "o brinde com Desfazer continua");
  m.semTrava();
  m.r('FORMS["ent-capturar"]()');
  assert.equal(m.r("__brindes.at(-1)"), "Escreva alguma coisa primeiro.", "depois do toque duplo, o campo vazio avisa");
  // a folha do +: o mesmo
  m.semTrava();
  m.r('abrirCaptura("entrada"); C.texto = "pagar a luz"; botoesMudaramEm = 0; ACOES.capturar({}); ACOES.capturar({})');
  assert.deepEqual([gravados(m).length, m.r("__brindes.at(-1)")], [2, "Guardado na caixa de entrada."]);
});

test("a dica 'Shift+Enter quebra a linha' so aparece no PC", () => {
  const m = carregar();
  m.r('navegar("entrada")');
  const dica = () => /placeholder="([^"]*)"/.exec(m.el("palco").innerHTML.slice(m.el("palco").innerHTML.indexOf('id="entrada-texto"')))[1];
  assert.equal(dica(), "O que está na sua cabeça?", "no celular nao ha Shift");
  m.r('window.matchMedia = q => ({ matches: q === "(pointer: fine)" }); desenhar()');
  assert.equal(dica(), "O que está na sua cabeça? Enter guarda; Shift+Enter quebra a linha.");
});

test("toda ajuda usada pela captura e pela Entrada existe em AJUDA", () => {
  const m = carregar({ itens: [entrada("a")] });
  m.r('Cap.fotos = { upload: async () => ({ id: "x" }) }; window.webkitSpeechRecognition = function () {}; window.matchMedia = () => ({ matches: true }); navegar("entrada")');
  const chaves = h => [...h.matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]);
  const usadas = chaves(m.el("palco").innerHTML);
  for (const t of ["entrada", "lista", "tarefa", "hoje", "lembrete", "timer", "plano", "despejo"]) { m.r(`abrirCaptura(${J(t)})`); usadas.push(...chaves(m.html())); m.r("fecharFolha()"); }
  m.r('C.tipo = "entrada"; C.texto = "a\\nb"; capturar()'); usadas.push(...chaves(m.html()));
  m.r('fecharTodasAsFolhas(); abrirCaptura("lista"); C.texto = "a\\nb"; capturar()'); usadas.push(...chaves(m.html()));
  for (const k of new Set(usadas)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), k);
  assert.ok(usadas.includes("ditar") && usadas.includes("anexar"));
  assert.ok(usadas.includes("listamais") && usadas.includes("qualista") && usadas.includes("variaslista"));
});

/* ---------- guardar numa lista: o tipo Lista e o nome da lista na frente ---------- */
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();
const LISTAS = { "lista.f": { nome: "Filmes", ordem: 1, criada: 1 }, "lista.i": { nome: "Ideias", ordem: 2, criada: 1 } };
const comListas = (mais = {}) => { const m = carregar(Object.assign({ agoraEm: AGORA }, mais)); m.r(`PV.cfg = ${J(LISTAS)}`); return m; };
const guarda = () => { const g = new Map(); return { g, localStorage: { getItem: k => (g.has(k) ? g.get(k) : null), setItem: (k, v) => { g.set(k, String(v)); }, removeItem: k => { g.delete(k); } } }; };

test('"+" com nome: "lista filmes Interestelar" escrito na Entrada vai direto para a lista, mesmo sem internet, com Desfazer', () => {
  const m = comListas();
  m.r("Banco.nuvem = true; PV.leuEm = PV.frescoEm = 0");  // sem internet: o banco nao foi lido; o item vai para a fila
  m.r('navegar("entrada")');
  m.preencher({ "entrada-texto": "lista filmes, Interestelar" });
  m.r('C.fotos.push("dono/f.png")');
  m.r('FORMS["ent-capturar"]()');
  const g = gravados(m);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].titulo, g[0].lista, g[0].colecao, g[0].fotos], ["Interestelar", "colecao", "f", ["dono/f.png"]]);
  assert.deepEqual(m.r('itensDaLista("f").map(i => i.titulo)'), ["Interestelar"]);
  assert.equal(m.r("__brindes.at(-1)"), "Foi para Filmes.");
  assert.equal(m.r('document.getElementById("entrada-texto").value'), "", "o campo fica limpo");
  m.r("__desfazer()");
  assert.deepEqual(m.r('itensDaLista("f")'), [], "o Desfazer tira o item");
  // a folha do +, do tipo Entrada: o mesmo
  m.semTrava();
  m.r('abrirCaptura("entrada"); C.texto = "Lista Ideias: loja de bairro"; capturar()');
  assert.deepEqual(m.r('itensDaLista("i").map(i => i.titulo)'), ["loja de bairro"]);
  assert.equal(m.r("folhaAtual"), null);
  // nome desconhecido, ou nada depois dele: fica na Caixa de entrada, intacto
  for (const t of ["lista compras leite", "lista filmes"]) {
    m.semTrava();
    m.r(`abrirCaptura("entrada"); C.texto = ${J(t)}; capturar()`);
    assert.deepEqual([gravados(m).at(-1).titulo, gravados(m).at(-1).lista], [t, "entrada"], t);
  }
});

test('tipo Lista no "+": a fileira das listas, a última usada marcada (no aparelho); 3 linhas perguntam e dão 3 itens em ordem; a foto e o anexo vão junto', () => {
  const { g, localStorage } = guarda();
  const m = comListas({ globais: { localStorage } });
  m.r('abrirCaptura("lista")');
  let h = m.html();
  assert.match(h, /data-acao="cap-tipo" data-v="lista" aria-pressed="true"/);
  assert.match(h, /data-acao="cap-lista" data-v="umdia" aria-pressed="true">Um dia</, "sem uso ainda: Um dia");
  assert.match(h, /data-acao="cap-lista" data-v="f" aria-pressed="false">Filmes</);
  assert.ok(h.indexOf('data-acao="cap-lista"') < h.indexOf('id="c-texto"'), "a fileira vem antes do campo");
  m.preencher({ "c-texto": "Interestelar\nDuna\n\nTenet" });
  m.r('ACOES["cap-lista"]({ v: "f" })');
  assert.match(m.html(), /data-acao="cap-lista" data-v="f" aria-pressed="true"/);
  assert.equal(m.r("C.texto"), "Interestelar\nDuna\n\nTenet", "trocar de lista nao perde o que estava escrito");
  const anexo = { caminho: "dono/a.pdf", tipo: "application/pdf", nome: "a.pdf" };
  m.r(`C.fotos.push("dono/f.png"); C.anexos.push(${J(anexo)})`);
  m.r("capturar()");
  assert.equal(gravados(m).length, 0, "pergunta antes");
  h = m.html();
  assert.match(h, /3 itens ou 1\?/);
  assert.match(h, /Cada linha pode virar um item da lista/);
  assert.match(h, /data-ajuda="variaslista"/);
  m.semTrava();
  m.r('ACOES["despejo-n"]({})');
  const its = m.r('itensDaLista("f")');
  assert.deepEqual(its.map(i => i.titulo), ["Interestelar", "Duna", "Tenet"]);
  assert.deepEqual([its[0].fotos, its[0].anexos, its[1].fotos], [["dono/f.png"], [anexo], []]);
  assert.equal(m.r("pilhaDeFolhas.length"), 0, "a pergunta e a folha do + fecham");
  assert.equal(m.r("__brindes.at(-1)"), "3 itens guardados em Filmes.");
  assert.equal(g.get("pv:lista-do-mais"), "f");
  m.r("__desfazer()");
  assert.deepEqual(m.r('itensDaLista("f")'), []);
  // 1 item com nota
  m.semTrava();
  m.r('abrirCaptura("lista")');
  m.preencher({ "c-texto": "Séries\nThe Bear\nSeverance" });
  m.r("capturar()");
  m.semTrava();
  m.r('ACOES["despejo-1"]({})');
  assert.deepEqual(m.r('itensDaLista("f").map(i => [i.titulo, i.nota])'), [["Séries", "The Bear\nSeverance"]]);
  // uma linha: guarda direto; a pagina aberta de novo lembra da ultima usada; se ela sumiu, Um dia
  const n = comListas({ globais: { localStorage } });
  n.r('abrirCaptura("lista")');
  assert.match(n.html(), /data-acao="cap-lista" data-v="f" aria-pressed="true"/);
  n.r('C.texto = "A Chegada"; capturar()');
  assert.equal(n.r("__brindes.at(-1)"), "Guardado em Filmes.");
  n.r('PV.cfg = Object.assign({}, PV.cfg, { "lista.f": null }); abrirCaptura("lista")');
  assert.match(n.html(), /data-acao="cap-lista" data-v="umdia" aria-pressed="true"/);
  n.semTrava();
  n.r('C.texto = "Velejar"; capturar()');
  assert.deepEqual([gravados(n).at(-1).titulo, gravados(n).at(-1).lista], ["Velejar", "umdia"]);
  assert.equal(n.r("__brindes.at(-1)"), "Guardado em Um dia.");
  // so a foto, sem texto: o titulo e "Foto"
  n.semTrava();
  n.r('abrirCaptura("lista"); C.fotos.push("dono/g.png"); C.texto = ""; capturar()');
  assert.deepEqual([gravados(n).at(-1).titulo, gravados(n).at(-1).fotos], ["Foto", ["dono/g.png"]]);
});

test("a pergunta das várias linhas é uma só: a mesma da Entrada, do tipo Lista e da linha de uma lista", () => {
  const fonte = ["captura.js", "telas-listas.js"].map(a => readFileSync(new URL("../src/" + a, import.meta.url), "utf8")).join("\n");
  assert.equal(fonte.split("itens ou 1?").length - 1, 1, "o texto da pergunta mora num lugar so");
  const m = comListas();
  m.r('C.tipo = "entrada"; C.texto = "a\\nb"; capturar()');
  assert.match(m.html(), /Cada linha pode virar um item da caixa de entrada/);
  assert.match(m.html(), /data-ajuda="varias"/);
});
