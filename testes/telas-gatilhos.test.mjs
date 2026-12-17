// As telas dos gatilhos do Ditado (src/telas-gatilhos.js): o bloco dos Ajustes, a folha com a lista, o editor
// (criar, editar, validar ao lado do campo, Testar, apagar). Links de exemplo apenas (https://exemplo.com).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 17, 12, 0).getTime();
const g = (frase, atalho = "", link = "https://exemplo.com/busca?q={busca}") => ({ frase, atalho, link });
const com = lista => {
  const m = carregar({ agoraEm: AGORA });
  if (lista) m.r(`PV.cfg = { "ditado.gatilhos": ${J(lista)} }`);
  return m;
};
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const gravados = m => m.r('__cfg.filter(c => "ditado.gatilhos" in c).map(c => c["ditado.gatilhos"])');
const digitar = (m, frase, atalho, link) => m.preencher({ "gat-frase": frase, "gat-atalho": atalho, "gat-link": link });

test("Ajustes: o bloco Gatilhos do Ditado vem logo depois de Tipos de aviso, com a contagem e o botao", () => {
  const m = com();
  acao(m, "ajustes");
  let h = m.html();
  assert.ok(h.indexOf(">Gatilhos do Ditado<") > h.indexOf(">Tipos de aviso<"));
  assert.ok(h.indexOf(">Gatilhos do Ditado<") < h.indexOf(">Ajustes do celular<"));
  assert.match(h, /data-ajuda="gatilhos"/);
  assert.match(h, /Nenhum ainda/);
  assert.match(h, /data-acao="gat-lista"/);
  m.r(`PV.cfg = { "ditado.gatilhos": ${J([g("a"), g("b")])} }`);
  m.r('redesenharFolha("#nenhum")');
  assert.match(m.html(), /2 gatilhos/);
  m.r(`PV.cfg = { "ditado.gatilhos": ${J([g("a")])} }`);
  m.r('redesenharFolha("#nenhum")');
  assert.match(m.html(), /1 gatilho</);
  assert.ok(m.r("AJUDA.gatilhos[1]").includes("James, pesquisar produto GV2374"));
  assert.ok(m.r("AJUDA.gatilhos[1]").includes("Shift esquerdo duas vezes"));
  assert.ok(m.r("AJUDA.gatilhos[1]").includes("1 minuto"));
});

test("a lista: uma linha por gatilho, tudo escapado, com o Criar um gatilho no rodape", () => {
  const m = com([g("Pesquisar produto", "pp"), g("Abrir " + RUIM, "", "https://exemplo.com/" + RUIM)]);
  acao(m, "gat-lista");
  const h = m.html();
  assert.equal(m.r("folhaAtual.gatilhos"), true);
  assert.ok(!h.includes("<img") && h.includes("&lt;img"), "nada cru");
  assert.match(h, /<b>Pesquisar produto<\/b>/);
  assert.match(h, /class="etq mono">pp</);
  assert.match(h, /data-acao="gat-editar" data-id="0"/);
  assert.match(h, /data-acao="gat-editar" data-id="1"/);
  assert.match(h, /<div class="rodape"><button type="button" class="bt forte" data-acao="gat-novo">Criar um gatilho<\/button>/);
  m.r(`PV.cfg = { "ditado.gatilhos": [] }`);
  m.r('redesenharFolha("#nenhum")');
  assert.match(m.html(), /Nenhum gatilho ainda/, "a folha e viva e mostra o vazio");
});

test("criar: abre o editor com os tres campos rotulados; salvar acrescenta no fim e avisa", () => {
  const m = com([g("Primeiro")]);
  acao(m, "gat-lista");
  acao(m, "gat-novo");
  const h = m.html();
  assert.match(h, /<label class="rotulo" for="gat-frase">Frase<\/label>/);
  assert.match(h, /<label class="rotulo" for="gat-atalho">Atalho/);
  assert.match(h, /<label class="rotulo" for="gat-link">Link<\/label>/);
  assert.match(h, /id="gat-atalho"[^>]*maxlength="12"[^>]*autocapitalize="off"|id="gat-atalho"[^>]*autocapitalize="off"[^>]*maxlength="12"/);
  assert.match(h, /id="gat-link"[^>]*type="url"|type="url"[^>]*id="gat-link"/);
  assert.match(h, /inputmode="url"/);
  assert.ok(h.includes("Ponha {busca} onde entra a pesquisa. Sem {busca}, a página abre como está."));
  digitar(m, "  Pesquisar produto ", " PP ", " https://exemplo.com/busca?q={busca} ");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m), [[g("Primeiro"), g("Pesquisar produto", "pp")]]);
  assert.equal(m.r("__brindes").pop(), "Gatilho salvo. O Ditado pega em até 1 minuto.");
  assert.equal(m.r("folhaAtual.gatilhos"), true, "volta para a lista");
  assert.match(m.html(), /Pesquisar produto/);
});

test("editar: a linha pelo indice, abre preenchida e salvar mantem a posicao", () => {
  const m = com([g("Um", "a"), g("Dois", "b"), g("Tres", "c")]);
  acao(m, "gat-lista");
  acao(m, "gat-editar", { id: "1" });
  const h = m.html();
  assert.match(h, /id="gat-frase"[^>]*value="Dois"/);
  assert.match(h, /id="gat-atalho"[^>]*value="b"/);
  assert.match(h, /data-acao="gat-apagar"/);
  digitar(m, "Dois novo", "b", "https://exemplo.com/novo");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m).pop().map(x => x.frase), ["Um", "Dois novo", "Tres"]);
  acao(m, "gat-editar", { id: "9" });
  assert.equal(m.r("folhaAtual.gatilhos"), true, "indice que nao existe: nada abre");
});

test("o editor de um gatilho novo nao oferece Apagar", () => {
  const m = com([]);
  acao(m, "gat-novo");
  assert.ok(!m.html().includes("gat-apagar"));
});

test("erro ao lado do campo: link invalido nao grava e a mensagem fica junto do link", () => {
  const m = com([g("Um")]);
  acao(m, "gat-novo");
  digitar(m, "Dois", "", "exemplo.com sem http");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m), [], "nada gravou");
  const h = m.html();
  const dentroDoLink = h.slice(h.indexOf('id="gat-link"'));
  assert.match(dentroDoLink, /role="alert"[^>]*>O link precisa começar com http:\/\/ ou https:\/\//);
  assert.ok(!h.slice(0, h.indexOf('id="gat-link"')).includes("O link precisa"), "o erro vem depois do campo, nao antes");
  assert.match(h, /id="gat-link"[^>]*aria-invalid="true"/);
  assert.ok(m.r("folhaAtual.gatilhos") === undefined && m.r("folhaAtual.Gat") !== undefined, "o editor continua aberto");
  assert.match(h, /value="Dois"/, "o digitado volta");
});

test("erro de frase repetida e de atalho aparecem nos campos delas, e a frase com HTML sai escapada", () => {
  const m = com([g("Pesquisar produto", "pp")]);
  acao(m, "gat-novo");
  digitar(m, "pesquisar, PRODUTO!", "pp", "https://exemplo.com/");
  acao(m, "gat-salvar");
  const h = m.html();
  assert.match(h, /role="alert"[^>]*>Essa frase já está na lista/);
  assert.match(h, /role="alert"[^>]*>Esse atalho já está na lista ou é igual a uma frase/);
  assert.deepEqual(gravados(m), []);
  digitar(m, RUIM, "", "https://exemplo.com/" + RUIM);
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m).pop().map(x => x.frase), ["Pesquisar produto", RUIM], "grava o texto como veio");
  acao(m, "gat-editar", { id: "1" });
  assert.ok(!m.html().includes("<img") && m.html().includes("&lt;img"), "o editor escapa");
});

test("editar a linha de CIMA para repetir a de baixo: a mensagem fica no campo da linha editada", () => {
  const m = com([g("Um", "a"), g("Dois", "b")]);
  acao(m, "gat-editar", { id: "0" });
  digitar(m, "dois", "a", "https://exemplo.com/");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m), [], "conflito: nao grava");
  let h = m.html();
  assert.match(h, /id="gat-frase"[^>]*aria-invalid="true"/);
  assert.match(h, /id="gat-erro-frase" role="alert">Já existe outro gatilho com essa frase</);
  assert.ok(!h.includes('class="aviso"'), "sem faixa quando o campo e conhecido");
  digitar(m, "Um", "B", "https://exemplo.com/");
  acao(m, "gat-salvar");
  h = m.html();
  assert.match(h, /id="gat-atalho"[^>]*aria-invalid="true"/);
  assert.match(h, /id="gat-erro-atalho" role="alert">Já existe outro gatilho com esse atalho</);
  assert.deepEqual(gravados(m), []);
});

test("uma linha velha invalida nao trava a gravacao das outras, e fica como estava", () => {
  const velha = { frase: "me lembra do time", atalho: "", link: "ftp://x" };
  const m = com([velha, g("Boa", "b")]);
  m.r(`PV.cfg = { "ditado.gatilhos": ${J([velha, g("Boa", "b")])} }`);
  assert.equal(m.r("gatLista().length"), 2);
  acao(m, "gat-editar", { id: "1" });
  digitar(m, "Boa nova", "b", "https://exemplo.com/novo");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m).pop(), [velha, g("Boa nova", "b", "https://exemplo.com/novo")]);
  assert.equal(m.r("__brindes").pop(), "Gatilho salvo. O Ditado pega em até 1 minuto.");
});

test("lista mudada em outro aparelho: apagar acha a linha pela frase; se sumiu, nao grava e avisa", () => {
  const m = com([g("Um", "a"), g("Dois", "b"), g("Tres", "c")]);
  acao(m, "gat-editar", { id: "2" });
  m.r(`PV.cfg = { "ditado.gatilhos": ${J([g("Tres", "c"), g("Um", "a")])} }`);
  acao(m, "gat-apagar");
  acao(m, "confirmar-ok");
  assert.deepEqual(gravados(m).pop().map(x => x.frase), ["Um"], "apagou a Tres, nao a que estava no indice");
  const n = gravados(m).length;
  acao(m, "gat-editar", { id: "0" });
  m.r(`PV.cfg = { "ditado.gatilhos": [] }`);
  acao(m, "gat-apagar");
  acao(m, "confirmar-ok");
  assert.equal(gravados(m).length, n, "nada gravou");
  assert.equal(m.r("__brindes").pop(), "Esse gatilho já tinha sido apagado.");
});

test("salvar uma linha cujo indice ficou velho edita a mesma frase, onde ela esta agora", () => {
  const m = com([g("Um", "a"), g("Dois", "b")]);
  acao(m, "gat-editar", { id: "1" });
  m.r(`PV.cfg = { "ditado.gatilhos": ${J([g("Dois", "b"), g("Um", "a")])} }`);
  digitar(m, "Dois novo", "b", "https://exemplo.com/");
  acao(m, "gat-salvar");
  assert.deepEqual(gravados(m).pop().map(x => x.frase), ["Dois novo", "Um"]);
});

test("Testar e um link: href e o link de teste do que esta digitado e acompanha o campo", () => {
  const m = com([]);
  acao(m, "gat-novo");
  let h = m.html();
  assert.match(h, /<a id="gat-testar" class="bt"[^>]*target="_blank" rel="noopener"[^>]*aria-disabled="true"[^>]*>Testar<\/a>/);
  assert.ok(!/id="gat-testar"[^>]*href=/.test(h), "sem link valido, sem href");
  m.r(`var __ts = {}; const __a = document.getElementById("gat-testar"); __a.setAttribute = (k, v) => { __ts[k] = v; }; __a.removeAttribute = k => { delete __ts[k]; };`);
  const digitou = v => m.noDocumento("input", { target: { id: "gat-link", value: v, closest: () => ({}) } });
  digitou("https://exemplo.com/busca?q={busca}");
  assert.equal(m.r("__ts.href"), "https://exemplo.com/busca?q=teste");
  assert.equal(m.r('"aria-disabled" in __ts'), false);
  digitou("https://exemplo.com/pagina");
  assert.equal(m.r("__ts.href"), "https://exemplo.com/pagina", "sem {busca}, como esta");
  digitou("exemplo.com");
  assert.equal(m.r('"href" in __ts'), false);
  assert.equal(m.r('__ts["aria-disabled"]'), "true");
  digitou("  https://exemplo.com/{busca}/{busca} ");
  assert.equal(m.r("__ts.href"), "https://exemplo.com/teste/teste");
  m.noDocumento("input", { target: { id: "outro", value: "x", closest: () => ({}) } });
  assert.equal(m.r("__ts.href"), "https://exemplo.com/teste/teste", "so o campo do link conta");
});

test("o Testar ja vem certo ao editar um gatilho que existe", () => {
  const m = com([g("Um", "a", "https://exemplo.com/busca?q={busca}")]);
  acao(m, "gat-editar", { id: "0" });
  const h = m.html();
  assert.match(h, /id="gat-testar" class="bt" href="https:\/\/exemplo\.com\/busca\?q=teste"/);
  assert.ok(!/id="gat-testar"[^>]*aria-disabled/.test(h));
});

test("apagar: pergunta antes, e so depois de confirmar tira a linha e fecha o editor", () => {
  const m = com([g("Um", "a"), g("Dois", "b"), g("Tres", "c")]);
  acao(m, "gat-lista");
  acao(m, "gat-editar", { id: "1" });
  acao(m, "gat-apagar");
  assert.match(m.html(), /Apagar este gatilho\?/);
  assert.match(m.html(), /data-acao="confirmar-ok">Apagar</);
  assert.deepEqual(gravados(m), [], "nada antes de confirmar");
  acao(m, "confirmar-ok");
  assert.deepEqual(gravados(m).pop().map(x => x.frase), ["Um", "Tres"]);
  assert.equal(m.r("folhaAtual.gatilhos"), true, "volta para a lista");
  assert.equal(m.r("__brindes").pop(), "Gatilho apagado. O Ditado pega em até 1 minuto.");
});

test("toque repetido: o segundo Salvar do mesmo dedo nao grava duas vezes", () => {
  const m = com([]);
  acao(m, "gat-novo");
  digitar(m, "Um", "", "https://exemplo.com/");
  m.semTrava();
  m.r('ACOES["gat-salvar"](); ACOES["gat-salvar"]()');
  assert.equal(gravados(m).length, 1);
});

test("toque repetido: criar e editar tambem respeitam a trava", () => {
  const m = com([g("Um")]);
  m.semTrava();
  m.r('ACOES["gat-novo"](); ACOES["gat-novo"]()');
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
});
