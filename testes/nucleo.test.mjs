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

test("voltar do Android com folha aberta: o popstate fecha a folha e nao chama history.back de novo", () => {
  const m = carregar();
  abrir(m);
  m.disparar("popstate", { state: { pv: 0 } });
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual")], [0, null]);
  assert.deepEqual(m.historia(), [["push", { pv: 1 }]], "sem back: o navegador ja voltou");
  // sem estado (a entrada da aba) tambem fecha
  abrir(m);
  m.disparar("popstate", { state: null });
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
});

test("o eco do proprio history.back nao fecha a folha de baixo", () => {
  const m = carregar();
  abrir(m, "baixo"); abrir(m, "cima");
  m.r("fecharFolha()");                         // chama history.back(); o navegador avisa com pv 1
  m.disparar("popstate", { state: { pv: 1 } });
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.match(m.html(), /baixo/);
  // o visor marca o historico do jeito dele: voltar dali nao fecha folha nenhuma
  m.disparar("popstate", { state: { visor: 1 } });
  assert.equal(m.r("pilhaDeFolhas.length"), 0, "estado sem pv vale como a pagina sem folha");
});

test("fecharTodasAsFolhas fecha a pilha e volta o historico de uma vez", () => {
  const m = carregar();
  abrir(m, "a"); abrir(m, "b"); abrir(m, "c");
  m.r("fecharTodasAsFolhas()");
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("folhaAtual")], [0, null]);
  assert.deepEqual(m.historia().at(-1), ["go", -3]);
  m.disparar("popstate", { state: null });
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
