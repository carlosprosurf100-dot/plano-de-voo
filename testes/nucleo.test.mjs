// O nucleo da cabine nova (src/nucleo.js): a pilha de folhas presa ao historico (o voltar do Android fecha a
// folha de cima), a navegacao, o desenho com a transicao de tela, a trava do toque duplo e o confirmar.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, ORDEM, RUIM } from "./apoio-telas.mjs";

const abrir = (m, texto = "folha", mais = "") => m.r(`abrirFolha({ desenhar: () => "<p>${texto}</p>"${mais ? ", " + mais : ""} })`);

test("a ORDEM do montar.py tem o nucleo e os componentes antes das telas, e a partida no fim", () => {
  assert.ok(ORDEM.indexOf("ajuda.js") < ORDEM.indexOf("nucleo.js") && ORDEM.indexOf("nucleo.js") < ORDEM.indexOf("componentes.js"));
  assert.ok(ORDEM.indexOf("componentes.js") < ORDEM.indexOf("telas-hoje.js"));
  assert.equal(ORDEM.at(-1), "acoes.js");
  assert.equal(new Set(ORDEM).size, ORDEM.length);
});

test("abrirFolha empilha, desenha a folha e marca o historico uma vez", () => {
  const m = carregar();
  abrir(m, "primeira");
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.equal(m.r("folhaAtual === pilhaDeFolhas[0]"), true);
  assert.match(m.html(), /primeira/);
  assert.equal(m.r('document.getElementById("folha").scrollTop = 300; folhaNoTopo(); document.getElementById("folha").scrollTop'), 0, "folhaNoTopo rola a folha para o comeco");
  assert.deepEqual(m.historia(), [["push", { pv: 1 }]]);
});

test("fecharFolha desempilha, chama aoFechar e volta o historico que ela marcou", () => {
  const m = carregar();
  m.r("var __fechou = 0");
  abrir(m, "primeira", "aoFechar() { __fechou++; }");
  m.r("fecharFolha()");
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual"), m.r("__fechou")], [0, null, 1]);
  assert.deepEqual(m.historia(), [["push", { pv: 1 }], ["back"]]);
  m.r("fecharFolha()");  // sem folha: nada
  assert.deepEqual(m.historia(), [["push", { pv: 1 }], ["back"]]);
});

test("duas folhas: a de baixo guarda o que tinha escrito e volta quando a de cima fecha", () => {
  const m = carregar();
  m.r(`var __texto = "", __guardou = 0;
    abrirFolha({ desenhar: () => "<p>ficha " + __texto + "</p>", guardar() { __guardou++; __texto = "digitado"; } })`);
  abrir(m, "confirmar");
  assert.equal(m.r("__guardou"), 1, "abrir outra por cima guarda o que estava escrito");
  assert.deepEqual(m.historia(), [["push", { pv: 1 }], ["push", { pv: 2 }]]);
  m.r("fecharFolha()");
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /ficha digitado/, "a de baixo volta a aparecer, com o que tinha");
  m.r("guardarDigitado()");
  assert.equal(m.r("__guardou"), 2, "fechar a de cima nao chama o guardar da de baixo; guardarDigitado sim");
});

test("voltar do Android com folha aberta: fecha a folha de cima, sem chamar history.back de novo", async () => {
  const m = carregar();
  abrir(m, "baixo"); abrir(m, "cima");
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /baixo/);
  m.voltar();
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual")], [0, null]);
  await m.esperar();
  assert.deepEqual(m.historia().filter(h => h[0] === "back" || h[0] === "go"), [], "o navegador ja voltou");
  assert.equal(m.entradas().atual, 0);
});

test("o eco do proprio history.back chega depois e nao fecha a folha de baixo", async () => {
  const m = carregar();
  abrir(m, "baixo"); abrir(m, "cima");
  m.r("fecharFolha()");
  assert.deepEqual(m.historia().at(-1), ["back"]);
  await m.esperar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /baixo/);
  assert.equal(m.entradas().atual, 1, "a entrada da folha de baixo");
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
});

test("o visor marca o historico do jeito dele: voltar do visor nao fecha a folha; estado sem pv vale como a pagina", async () => {
  const m = carregar();
  abrir(m, "ficha");
  m.r('history.pushState({ visor: 1 }, "")');  // o visor.js abre por cima da ficha
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "fechou so o visor");
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
  abrir(m, "outra");
  m.disparar("popstate", { state: { visor: 1 } });
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
});

test("fecharTodasAsFolhas fecha a pilha e volta o historico de uma vez; o eco nao fecha nada", async () => {
  const m = carregar();
  abrir(m, "a"); abrir(m, "b"); abrir(m, "c");
  m.r("fecharTodasAsFolhas()");
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual")], [0, null]);
  assert.deepEqual(m.historia().at(-1), ["go", -3]);
  await m.esperar();
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.entradas().atual], [0, 0]);
});

/* ---------- a volta e assincrona: o que vem logo depois de fechar nao pode ser desfeito pelo eco dela ---------- */
const telas = m => m.r('registrarTela("acoes", () => "<p>acoes</p>"); registrarTela("hoje", () => "<p>hoje</p>"); navegar("acoes")');

test("fechar e abrir outra na mesma hora: a nova fica, e o pushState dela sai depois do eco", async () => {
  const m = carregar();
  abrir(m, "a");
  m.r('fecharFolha(); abrirFolha({ desenhar: () => "<p>b</p>" })');
  assert.deepEqual(m.historia(), [["push", { pv: 1 }], ["back"]], "o pushState da nova espera a volta chegar");
  await m.esperar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /<p>b<\/p>/);
  assert.deepEqual(m.historia().filter(h => h[0] !== "replace"), [["push", { pv: 1 }], ["back"], ["push", { pv: 1 }]], "(o replace e o endereco acertado para a aba)");
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }]);
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0, "e o voltar do Android fecha a nova");
});

test("fechar duas de uma vez e abrir outra: as duas voltas sao engolidas e a nova fica na altura certa", async () => {
  const m = carregar();
  abrir(m, "a"); abrir(m, "b");
  m.r('fecharFolha(); fecharFolha(); abrirFolha({ desenhar: () => "<p>c</p>" })');
  await m.esperar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /<p>c<\/p>/);
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }]);
});

test("fechar, abrir e fechar de novo antes do eco: o pushState que esperava e esquecido, sem volta a mais", async () => {
  const m = carregar();
  abrir(m, "a");
  m.r('fecharFolha(); abrirFolha({ desenhar: () => "<p>b</p>" }); fecharFolha()');
  assert.equal(m.historia().filter(h => h[0] === "back").length, 1);
  await m.esperar();
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.entradas().atual], [0, 0]);
  assert.equal(m.historia().filter(h => h[0] === "push").length, 1);
});

test("fechar e trocar de aba na mesma hora: a aba nova fica e o endereco acompanha", async () => {
  const m = carregar();
  telas(m);
  abrir(m, "ficha");
  m.r('fecharFolha(); navegar("hoje")');
  await m.esperar();
  assert.deepEqual([m.r("T.rota"), m.r("location.hash"), m.r("pilhaDeFolhas.length")], ["hoje", "#hoje", 0]);
  assert.match(m.r('document.getElementById("palco").innerHTML'), /<p>hoje<\/p>/);
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[0].hash], [0, "#hoje"]);
});

test("trocar de aba com a folha aberta e depois fechar: o hashchange da volta e engolido e o endereco fica na aba", async () => {
  const m = carregar();
  telas(m);
  abrir(m, "ficha");
  m.r('navegar("hoje")');  // a entrada da ficha passa a dizer #hoje; a de baixo ainda diz #acoes
  m.r("fecharFolha()");
  m.r('location.hash = "#acoes"');  // um hashchange que chega antes do popstate da volta: e da volta, nao troca de aba
  m.disparar("hashchange", {});
  assert.equal(m.r("T.rota"), "hoje");
  await m.esperar();
  assert.deepEqual([m.r("T.rota"), m.r("location.hash"), m.entradas().lista[0].hash], ["hoje", "#hoje", "#hoje"]);
});

test("trocar de aba com a folha aberta e voltar pelo Android: a folha fecha e a aba fica", async () => {
  const m = carregar();
  telas(m);
  abrir(m, "ficha");
  m.r('navegar("hoje")');
  m.voltar();  // a entrada de baixo ainda diz #acoes
  await m.esperar();
  assert.deepEqual([m.r("T.rota"), m.r("location.hash"), m.r("pilhaDeFolhas.length")], ["hoje", "#hoje", 0]);
});

test("fecharTodasAsFolhas e trocar de aba (o data-fecha): a aba nova fica", async () => {
  const m = carregar();
  telas(m);
  abrir(m, "a"); abrir(m, "b");
  m.r('fecharTodasAsFolhas(); navegar("hoje")');
  await m.esperar();
  assert.deepEqual([m.r("T.rota"), m.r("location.hash"), m.r("pilhaDeFolhas.length"), m.entradas().atual], ["hoje", "#hoje", 0, 0]);
});

test("confirmar com uma funcao que abre outra folha: a folha nova fica aberta", async () => {
  const m = carregar();
  m.r('confirmar("Seguir?", "Sim", () => abrirFolha({ desenhar: () => "<p>depois</p>" }))');
  m.semTrava();
  m.r('ACOES["confirmar-ok"]({})');
  await m.esperar();
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /depois/);
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }]);
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
});

test("o endereco trocado a mao (ou um link) troca de aba; o #item= abre a tarefa", async () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas" }] });
  telas(m);
  m.r('location.hash = "#hoje"');
  m.disparar("hashchange", {});
  assert.equal(m.r("T.rota"), "hoje");
  m.r('var __abriu = []; abrirEdicao = id => __abriu.push(id); location.hash = "#item=a"');
  m.disparar("hashchange", {});
  assert.deepEqual([m.r("__abriu"), m.r("location.hash")], [["a"], "#hoje"]);
});

/* um link #item= com a pagina aberta: o navegador empilha a entrada do link e avisa o popstate antes do hashchange */
test("link #item= por cima de uma folha: abre a tarefa no lugar dela, e cada voltar fecha uma folha (nenhum voltar morto)", async () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas" }, { id: "b", lista: "proximas" }] });
  telas(m);
  m.r('abrirEdicao("b")');
  await m.esperar();
  m.seguirLink("#item=a");
  assert.equal(m.r("folhaAtual && folhaAtual.id"), "b", "o popstate do link nao e o voltar: a folha fica ate o link ser lido");
  /* dois tiques em cadeia (o hashchange do link, depois o go(-2) que ele manda): esperar um tempo fixo falhava com o
     processo ocupado, entre um tique e outro */
  await m.assentar();
  assert.deepEqual([m.r("folhaAtual && folhaAtual.id"), m.r("pilhaDeFolhas.length"), m.r("location.hash")], ["a", 1, "#acoes"]);
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }], "a entrada do link saiu junto com a folha de baixo");
  /* um passo so: o Chromium (Edge, WebView do Android) junta dois history.back() seguidos numa volta de uma entrada */
  assert.deepEqual(m.historia().filter(h => h[0] === "back" || h[0] === "go"), [["go", -2]]);
  assert.equal(m.r("voltasNoAr"), 0, "a volta chegou: nada esperando o resgate de 1,5 s");
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0, "o primeiro voltar ja fecha a tarefa");
  assert.equal(m.entradas().atual, 0);
});

test("link do app (planodevoo://item) por cima de uma folha: volta so a entrada da folha, nenhuma a mais", async () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas" }, { id: "b", lista: "proximas" }] });
  telas(m);
  m.r('abrirEdicao("b")');
  await m.esperar();
  m.r('abrirLinkDoApp("planodevoo://item?id=a")');
  await m.esperar(20);
  assert.deepEqual([m.r("folhaAtual && folhaAtual.id"), m.r("pilhaDeFolhas.length"), m.entradas().atual], ["a", 1, 1]);
  assert.equal(m.historia().filter(h => h[0] === "back" || h[0] === "go").length, 1);
});

test("fechar o visor pelo X e abrir uma folha na mesma hora: a volta do visor e contada e a folha nova fica", async () => {
  const m = carregar();
  m.r('history.pushState({ visor: 1 }, "", location.href)');  // o que abrirVisor faz
  await m.esperar();
  m.r('fecharVisor(); abrirFolha({ desenhar: () => "<p>nova</p>" })');
  await m.esperar(20);
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "o eco da volta do visor nao fecha a folha nova");
  const { lista, atual } = m.entradas();
  assert.deepEqual([atual, lista[atual].estado], [1, { pv: 1 }], "a folha nova no lugar da entrada do visor");
  m.voltar();
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
});

test("navegar muda a rota e o sub da aba; sem sub, o da aba fica", () => {
  const m = carregar();
  m.r('navegar("acoes", "proximas")');
  assert.deepEqual(m.r("[T.rota, T.subs.acoes, subAtual()]"), ["acoes", "proximas", "proximas"]);
  m.r('navegar("hoje")');
  assert.deepEqual(m.r("[T.rota, T.subs.acoes, subAtual()]"), ["hoje", "proximas", "hoje"]);
  m.r('navegar("hoje", "amanha")');
  assert.equal(m.r("T.subs.hoje"), "amanha", "o segmento do Hoje mora em T.subs.hoje");
  assert.deepEqual(m.historia().filter(h => h[0] !== "replace"), [], "trocar de aba nao empilha no historico");
});

test("registrarEntrada: o gancho da aba roda ao trocar de aba (barra ou endereco), nunca no mesmo navegar nem no desenhar", async () => {
  const m = carregar();
  m.r(`var __entrou = []; for (const r of ["t1", "t2", "t3"]) registrarTela(r, () => "<p>" + r + "</p>");
    registrarEntrada("t1", () => { __entrou.push([T.rota, T.subs.t1 || ""]); });
    registrarEntrada("t2", () => { throw new Error("quebrou"); });
    registrarEntrada("t3", () => Promise.reject(new Error("sem rede")));`);
  m.r('navegar("t1", "b")');
  assert.deepEqual(m.r("__entrou"), [["t1", "b"]], "roda com o estado da aba nova ja posto");
  m.r('navegar("t1"); navegar("t1", "c"); desenhar(); desenhar()');
  assert.equal(m.r("__entrou.length"), 1, "a mesma aba e o desenho nao entram de novo");
  assert.doesNotThrow(() => m.r('navegar("t2")'));
  assert.equal(m.r("T.rota"), "t2", "um gancho que quebra nao impede a troca");
  assert.match(m.r('document.getElementById("palco").innerHTML'), /<p>t2<\/p>/);
  m.r('navegar("t3")');
  await m.esperar();  // a promessa recusada pelo gancho nao vira erro solto
  m.r('location.hash = "#t1"');
  m.disparar("hashchange", {});
  assert.equal(m.r("__entrou.length"), 2, "o endereco trocado tambem entra na aba");
  m.r('navegar("hoje")');
  assert.equal(m.r("__entrou.length"), 2, "aba sem gancho: nada");
});

test("desenhar usa a transicao de tela quando existe e a rota mudou: o desenho roda uma vez", () => {
  const m = carregar();
  m.r(`var __transicoes = 0, __pintou = 0;
    registrarTela("acoes", () => { __pintou++; return "<p>acoes</p>"; });
    document.startViewTransition = cb => { __transicoes++; cb(); return {}; };`);
  m.r("desenhar()");  // o primeiro desenho nao anima
  assert.equal(m.r("__transicoes"), 0);
  m.r('T.rota = "acoes"; desenhar()');
  assert.deepEqual([m.r("__transicoes"), m.r("__pintou")], [1, 1]);
  assert.match(m.r('document.getElementById("palco").innerHTML'), /<p>acoes<\/p>/);
  m.r("desenhar()");  // a mesma rota: desenha direto
  assert.deepEqual([m.r("__transicoes"), m.r("__pintou")], [1, 2]);
  abrir(m);
  m.r("desenhar()");  // a pilha mudou desde o ultimo desenho: anima de novo
  assert.equal(m.r("__transicoes"), 2);
  m.r("fecharFolha()");  // fechar redesenha a pagina, e a pilha mudou outra vez
  assert.deepEqual([m.r("__transicoes"), m.r("__pintou")], [3, 4]);
});

/* Concluir pela Ficha desenha duas vezes: fechar a ficha muda a pilha (a transicao de tela adia o desenho para depois) e o
   concluir desenha de novo, na hora. O fantasma da linha que sai entra depois disso; o desenho adiado da transicao, que
   chegava por ultimo, o apagava. Ele agora nao refaz a tela que um desenho mais novo ja deixou certa. */
test("o desenho adiado da transicao de tela nao apaga o fantasma: um desenho mais novo ja deixou a tela certa", async () => {
  const m = carregar({ itens: [{ id: "a", titulo: "A", lista: "proximas", plano: null, escala: null, hoje: "x" }] });
  m.r(`var __transicoes = []; document.startViewTransition = fn => { __transicoes.push(fn); return {}; };
    hjFotoDaLinha = () => ({}); hjFantasma = () => { document.getElementById("palco").innerHTML += "<i class=fantasma></i>"; };
    PV.itens.get("a").hoje = diaISO(); desenhar();`);
  m.r('abrirEdicao("a"); desenhar()');  // um dado que chega com a ficha aberta: a pilha mudou, a transicao adia
  m.preencher({});
  m.semTrava();
  await m.r('ACOES.concluir({ id: "a", fecha: "1", para: "feita" })');
  assert.ok(m.it("a").feitoEm, "concluiu");
  assert.ok(m.r("__transicoes.length") >= 1, "fechar a ficha passou pela transicao");
  assert.match(m.el("palco").innerHTML, /fantasma/);
  m.r("for (const f of __transicoes.splice(0)) f()");
  assert.match(m.el("palco").innerHTML, /fantasma/, "a linha continua saindo deslizando");
  // sem desenho mais novo, o adiado desenha
  m.r('registrarTela("acoes", () => "<p>acoes</p>"); T.rota = "acoes"; desenhar()');
  assert.doesNotMatch(m.el("palco").innerHTML, /<p>acoes<\/p>/);
  m.r("for (const f of __transicoes.splice(0)) f()");
  assert.match(m.el("palco").innerHTML, /<p>acoes<\/p>/);
});

/* A gravacao na linha do tempo do processo: refazer a tela trocaria o <audio> e pararia o que ele esta ouvindo. Enquanto
   um audio da tela toca, o desenho da mesma tela espera ele pausar ou acabar e sai uma vez so. Trocar de tela nao espera;
   as folhas por cima desenham como sempre. */
test("um audio tocando na tela segura o desenho da mesma tela ate pausar; trocar de tela e as folhas nao esperam", () => {
  const m = carregar();
  m.r(`var __ouve = {}, __audio = { paused: false, ended: false, error: null, readyState: 4, addEventListener(t, fn) { (__ouve[t] = __ouve[t] || []).push(fn); },
      removeEventListener(t, fn) { __ouve[t] = (__ouve[t] || []).filter(g => g !== fn); } };
    var __pintou = 0; registrarTela("hoje", () => "<p>hoje " + (++__pintou) + "</p>"); registrarTela("acoes", () => "<p>acoes</p>");
    desenhar(); document.getElementById("palco").querySelectorAll = s => (/audio/.test(s) ? [__audio] : []);`);
  assert.equal(m.r("__pintou"), 1);
  m.r("desenhar(); desenhar(); desenhar()");
  assert.equal(m.r("__pintou"), 1, "tocando: a tela nao e refeita");
  abrir(m, "por cima");
  assert.match(m.html(), /por cima/, "a folha desenha normalmente");
  m.r("fecharFolha()");
  assert.equal(m.r("__pintou"), 1);
  m.r("__audio.paused = true; for (const f of (__ouve.pause || []).slice()) f()");
  assert.equal(m.r("__pintou"), 2, "pausou: desenha uma vez");
  m.r("for (const f of (__ouve.ended || []).slice()) f()");
  assert.equal(m.r("__pintou"), 2, "uma vez so");
  m.r("__audio.paused = false; desenhar()");
  assert.equal(m.r("__pintou"), 2);
  m.r('navegar("acoes")');
  assert.match(m.el("palco").innerHTML, /<p>acoes<\/p>/, "trocar de aba nao espera o audio");
});

/* Um audio que deu erro ou travou sem dados continua com paused falso: contava como tocando para sempre, e a tela (e o
   aviso dos lembretes ao Android) nunca mais saia. So conta o que toca de verdade; erro, travada, desistencia e esvaziar
   soltam o desenho que esperava. Os lembretes do Android seguem mesmo com a tela esperando. */
test("audio com erro ou sem dados nao segura a tela; error, stalled, abort e emptied soltam a que esperava", () => {
  const m = carregar();
  m.r(`var __ouve = {}, __audio = { paused: false, ended: false, error: null, readyState: 4, addEventListener(t, fn) { (__ouve[t] = __ouve[t] || []).push(fn); },
      removeEventListener(t, fn) { __ouve[t] = (__ouve[t] || []).filter(g => g !== fn); } };
    var __pintou = 0, __avisou = 0; registrarTela("hoje", () => "<p>hoje " + (++__pintou) + "</p>"); avisarAndroid = () => { __avisou++; };
    desenhar(); document.getElementById("palco").querySelectorAll = s => (/audio/.test(s) ? [__audio] : []);`);
  const pintou = () => m.r("__pintou");
  m.r("desenhar()");
  assert.equal(pintou(), 1, "tocando: espera");
  assert.ok(m.r("__avisou") >= 2, "os lembretes do Android nao esperam a tela");
  for (const evento of ["error", "stalled", "abort", "emptied"]) {
    const antes = pintou();
    m.r(`for (const f of (__ouve[${JSON.stringify(evento)}] || []).slice()) f()`);
    assert.equal(pintou(), antes + 1, evento + " solta o desenho que esperava");
    m.r("desenhar()");
    assert.equal(pintou(), antes + 1, "e o audio, ainda tocando, segura de novo");
  }
  for (const [estado, porque] of [["__audio.error = { code: 2 }", "com erro"], ["__audio.error = null; __audio.readyState = 2", "sem dados adiante"]]) {
    const antes = pintou();
    m.r(`${estado}; desenhar()`);
    assert.equal(pintou(), antes + 1, porque + ": a tela sai");
  }
});

/* O desenho solto pela pausa troca o <audio preload="none">: tocar de novo comecava do 0:00. A posicao e guardada pelo
   caminho do anexo e volta no elemento novo quando ele carrega. Voltar ao comeco esquece a posicao. */
test("o audio pausado continua de onde parou depois do desenho", () => {
  const m = carregar();
  m.r(`var __criar = (pronto, t) => { const ouve = {}; return { dataset: { anexo: "u/g.webm" }, paused: true, ended: false, error: null, readyState: pronto, currentTime: t, ouve,
      addEventListener(tipo, fn) { ouve[tipo] = fn; }, removeEventListener() {} }; };
    var __naTela = [__criar(4, 42.5)], __proximos = [__criar(0, 0), __criar(0, 0), __criar(4, 0), __criar(0, 0)];
    { const palco = document.getElementById("palco"); let html = "";
      palco.querySelectorAll = s => (/audio/.test(s) ? __naTela : []);
      Object.defineProperty(palco, "innerHTML", { get: () => html, set: v => { html = v; __naTela = [__proximos.shift()]; } }); }`);
  m.r("desenhar()");
  assert.equal(m.r("__naTela[0].currentTime"), 0, "o elemento novo ainda nao carregou");
  m.r("desenhar()");  // outro desenho antes de ele tocar: a posicao continua guardada
  m.r("__naTela[0].readyState = 1; __naTela[0].ouve.loadedmetadata()");
  assert.equal(m.r("__naTela[0].currentTime"), 42.5, "tocou: continua de 0:42");
  m.r("__naTela[0].currentTime = 0; desenhar()");  // ele voltou ao comeco
  assert.equal(m.r("__naTela[0].currentTime"), 0, "carregado e no comeco: nada a voltar");
  m.r("desenhar()");
  assert.equal(m.r('"loadedmetadata" in __naTela[0].ouve'), false, "a posicao foi esquecida");
});

test("sem tela registrada para a rota, o palco explica; carregando, mostra o esqueleto", () => {
  const m = carregar();
  m.r('T.rota = "planos"; desenhar()');
  assert.match(m.r('document.getElementById("palco").innerHTML'), /class="vazio"/);
  m.r("PV.pronto = false; desenhar()");
  assert.match(m.r('document.getElementById("palco").innerHTML'), /class="esqueleto"/);
});

test("registrarAba monta a barra na ordem, marca a aba atual e conta a Entrada", () => {
  const m = carregar({ itens: [{ id: "x", lista: "entrada" }, { id: "y", lista: "entrada" }, { id: "z", lista: "proximas" }] });
  m.r('registrarAba("entrada", "Entrada", ICO.entrada, 2); registrarAba("hoje", "Hoje", ICO.hoje, 1); registrarAba("hoje", "Hoje", ICO.hoje, 1)');
  const h = m.r("abas()");
  assert.ok(h.indexOf('data-ir="hoje"') < h.indexOf('data-ir="entrada"'));
  assert.equal(h.split('data-ir="hoje"').length, 2, "registrar de novo nao repete a aba");
  assert.match(h, /data-ir="hoje" aria-current="page"/);
  assert.match(h, /data-ir="entrada" aria-current="false">[\s\S]*?<span class="conta">2<\/span>/);
  assert.match(h, /PLANO<br>DE VOO/);
});

test("registrarAcoes, registrarForms e registrarAjuda juntam ao que ja existe", () => {
  const m = carregar();
  m.r('registrarAcoes({ "teste-a"() { return 1; } }); registrarAcoes({ "teste-b"() { return 2; } }); registrarForms({ "teste-f"() { return "folha"; } })');
  assert.deepEqual(m.r('[ACOES["teste-a"](), ACOES["teste-b"](), FORMS["teste-f"](), typeof ACOES["fechar-folha"], typeof ACOES.desfazer]'), [1, 2, "folha", "function", "function"]);
  m.r('registrarAjuda({ "teste-ajuda": ["Teste", "Um texto de ajuda."] })');
  assert.deepEqual(m.r('AJUDA["teste-ajuda"]'), ["Teste", "Um texto de ajuda."]);
  assert.ok(m.r('AJUDA.entrada[1].length') > 40, "os textos de antes continuam");
});

test("toqueRepetido: verdadeiro ate 600 ms depois de botoesMudaram", () => {
  const m = carregar({ agoraEm: 1_000_000 });
  assert.equal(m.r("toqueRepetido()"), false);
  m.r("botoesMudaram()");
  assert.equal(m.r("toqueRepetido()"), true);
  m.r("__agora += 599");
  assert.equal(m.r("toqueRepetido()"), true);
  m.r("__agora += 1");
  assert.equal(m.r("toqueRepetido()"), false);
});

test("confirmar abre uma folha pequena com o botao e chama a funcao no toque", () => {
  const m = carregar();
  m.r(`var __sim = 0; confirmar(${JSON.stringify("Apagar " + RUIM + "?")}, "Apagar", () => { __sim++; })`);
  const h = m.html();
  assert.ok(!h.includes("<img src=x") && h.includes("&lt;img src=x"), "o texto passa por esc");
  assert.match(h, /data-acao="confirmar-ok"[^>]*>Apagar</);
  assert.match(h, /data-acao="fechar-folha"[^>]*>Cancelar</);
  assert.equal(m.r("folhaAtual.classe"), "pequena");
  m.r('ACOES["confirmar-ok"]({})');
  assert.equal(m.r("__sim"), 0, "o segundo toque do mesmo dedo, logo depois de abrir, nao confirma");
  m.semTrava();
  m.r('ACOES["confirmar-ok"]({})');
  assert.deepEqual([m.r("__sim"), m.r("folhaAtual")], [1, null]);
  m.r(`confirmar("De novo?", "Sim", () => { __sim++; })`);
  m.r("fecharFolha()");  // Cancelar
  assert.equal(m.r("__sim"), 1);
});

test("brinde com Desfazer: o desfazer roda uma vez e redesenha", () => {
  const m = carregar();
  m.r('var __voltou = 0; brinde("Concluída.", () => { __voltou++; })');
  assert.deepEqual(m.r("__brindes"), ["Concluída."]);
  const antes = m.r("__desenhou");
  m.r('ACOES.desfazer({}); ACOES.desfazer({})');
  assert.equal(m.r("__voltou"), 1);
  assert.ok(m.r("__desenhou") > antes);
});

test("valor, temCampo e marcado leem so os campos da folha; acharItem acha tambem no arquivo", () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas" }] });
  m.preencher({ "e-titulo": "Pagar", "e-hoje": true });
  assert.deepEqual(m.r('[valor("#e-titulo"), valor("#nao-existe"), temCampo("#e-titulo"), temCampo("#nao"), marcado("#e-hoje"), marcado("#e-titulo")]'), ["Pagar", "", true, false, true, false]);
  m.r('PV.arquivo = [novoItem({ id: "velho", titulo: "Velho", lista: "feito" })]');
  assert.deepEqual(m.r('[acharItem("a").id, acharItem("velho").id, acharItem("zz") || null]'), ["a", "velho", null]);
  assert.equal(m.r('plural(1, "item", "itens") + " · " + plural(3, "item", "itens")'), "1 item · 3 itens");
});

test("secao escapa nada (o titulo e do codigo) e poe o ? da chave", () => {
  const m = carregar();
  const h = m.r('secao("Para hoje", "hoje", "<p>corpo</p>", "<button>x</button>")');
  assert.match(h, /<h2>Para hoje<\/h2><button type="button" class="ajuda" data-ajuda="hoje"/);
  assert.match(h, /<p>corpo<\/p>/);
  assert.match(h, /<button>x<\/button>/);
});

test("mostrarEscolhidas rola o trilho ate a pilula escolhida que ficou escondida, e so quando precisa", () => {
  const m = carregar();
  m.r(`var __trilho = (pilula, largo) => { const t = { scrollWidth: largo ? 600 : 300, clientWidth: 300, scrollLeft: 0,
      getBoundingClientRect: () => ({ left: 16, right: 316 }), querySelector: () => pilula }; return t; };
    var __pilula = (left, right) => ({ getBoundingClientRect: () => ({ left, right }) });
    var __direita = __trilho(__pilula(400, 480), true), __visivel = __trilho(__pilula(100, 180), true), __curto = __trilho(__pilula(400, 480), false), __nenhuma = __trilho(null, true);
    mostrarEscolhidas({ querySelectorAll: () => [__direita, __visivel, __curto, __nenhuma] })`);
  assert.equal(m.r("__direita.scrollLeft"), 480 - 316 + 16, "a escolhida a direita aparece, com folga");
  assert.deepEqual(m.r("[__visivel.scrollLeft, __curto.scrollLeft, __nenhuma.scrollLeft]"), [0, 0, 0], "visivel, trilho que nao rola ou sem escolhida: nada muda");
  m.r("mostrarEscolhidas(null); mostrarEscolhidas({})");  // sem raiz ou sem querySelectorAll: nada quebra
});
