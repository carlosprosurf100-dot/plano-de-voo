// A Ficha da tarefa (src/ficha.js): folha cheia com 6 secoes recolhiveis, rodape Salvar · Concluir · ⋯, salvar so o
// que mudou (a ficha aberta e velha), os passos (Dividir), concluir com um brinde so, repetir e excluir da serie.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10", AMANHA = "2026-12-11";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null }, mais);
const comTarefas = (...its) => carregar({ agoraEm: AGORA, itens: its });
const gravados = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).map(g => g[1])`);
const ultimo = (m, id) => gravados(m, id).pop();
/* um passo da tarefa `pai` (passos.js): uma tarefa em Proximas com pai e ordem */
const passo = (id, pai, ordem, mais = {}) => tarefa(id, Object.assign({ titulo: id, pai, ordem }, mais));
const espiar = m => m.r(`var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, (o && o.texto) || "", __gravou.length]); };
  var __pousou = 0; pousarAviao = () => { __pousou++; };`);
/* os dados de exemplo, como a previa mostra */
function comExemplos() {
  const m = carregar({ agoraEm: AGORA });
  m.r("{ const X = EXEMPLOS(); for (const i of X.itens) PV.itens.set(i.id, i); for (const p of X.planos) PV.planos.set(p.id, p); PV.cfg = Object.assign({}, PV.cfg, X.cfg); }");
  return m;
}

/* ---------- o desenho ---------- */
test("a ficha abre em folha cheia, com as 6 secoes recolhiveis e o rodape Salvar · Concluir · ⋯", () => {
  const m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a")');
  assert.equal(m.r("folhaAtual.cheia"), true);
  assert.equal(m.r("folhaAtual.id"), "a");
  const h = m.html();
  for (const t of ["Quando", "Onde e quanto", "Passos", "Ligações", "Fotos e anexos", "Histórico"]) assert.match(h, new RegExp(`<span class="dobra-titulo">${t}`), t);
  assert.equal((h.match(/<details class="dobra"/g) || []).length, 6);
  assert.doesNotMatch(h, /<details class="dobra"[^>]* open>/, "sem conteudo, todas fechadas");
  assert.match(h, /<div class="rodape entre"><button type="button" class="bt-icone" data-acao="ficha-mais" data-id="a" aria-label="Mais opções">/);
  assert.match(h, /data-acao="concluir" data-id="a" data-para="feita" data-fecha="1">Concluir</);
  assert.match(h, /data-acao="salvar-item" data-id="a">Salvar</);
  for (const id of ["e-titulo", "e-nota", "e-lista", "e-dia", "e-quando", "e-prazo", "e-prazo-hora", "e-min", "e-quem", "e-plano", "e-sub-novo"]) assert.match(h, new RegExp(`id="${id}"`), id);
  assert.match(h, /<label class="rotulo" for="e-lista">Lista<\/label>/, "select com rotulo visivel");
  assert.ok(!/\p{Extended_Pictographic}/u.test(h), "sem emoji");
  for (const [, k] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}]) && AJUDA[${J(k)}][1].length > 40`), "o ? " + k);
});

test("so abre a secao que tem conteudo: com dia e plano, Quando e Ligacoes", () => {
  const m = comExemplos();
  m.r('abrirEdicao("ex-8")');
  const h = m.html();
  assert.match(h, /id="fx-quando-ex-8" open>/);
  assert.match(h, /id="fx-ligacoes-ex-8" open>/);
  for (const s of ["onde", "passos", "anexos", "hist"]) assert.doesNotMatch(h, new RegExp(`id="fx-${s}-ex-8" open>`), s);
  assert.match(h, /<option value="ex-plano\|ex-e1" selected>/, "plano e escala num campo so");
  // o exemplo ex-4 e mae de dois passos (passos.js), um feito: a secao Passos abre, com feitos/total
  m.r('fecharFolha(); abrirEdicao("ex-4")');
  assert.match(m.html(), /id="fx-passos-ex-4" open><summary><span class="dobra-titulo">Passos <span class="conta" id="e-passos-conta">1\/2<\/span>/);
});

test("o texto do usuario e escapado no titulo, na nota, no passo e no Passo de", () => {
  const m = comTarefas(tarefa("a", { titulo: RUIM, nota: "nota " + RUIM, quem: RUIM }), passo("f", "a", 0, { titulo: RUIM }));
  m.r('abrirEdicao("a")');
  const h = m.html();
  assert.ok(!h.includes("<img src=x"), "nada de tag do usuario");
  assert.ok((h.match(/&quot;&gt;&lt;img src=x onerror=1&gt;/g) || []).length >= 4, "titulo, nota, quem e passo");
  m.semTrava();
  m.r('ACOES.editar({ id: "f" })');  // o titulo do passo abre a ficha dele, com a mae em Passo de
  assert.match(m.html(), /<span class="rotulo">Passo de<\/span>/);
  assert.ok(!m.html().includes("<img src=x"));
  assert.ok((m.html().match(/&quot;&gt;&lt;img src=x onerror=1&gt;/g) || []).length >= 2, "o titulo do passo e o da mae");
});

/* ---------- salvar: so o que mudou ---------- */
test("ficha aberta e velha: mudar so o titulo guarda a nota e o prazo que outro aparelho mudou", async () => {
  const m = comExemplos();
  const dia = m.it("ex-8").dia;
  m.r('abrirEdicao("ex-8")');
  // o outro aparelho grava enquanto a ficha esta aberta: chega um objeto novo
  m.r('PV.itens.set("ex-8", Object.assign(copia(PV.itens.get("ex-8")), { nota: "medidas no WhatsApp", prazo: "2026-12-20" }))');
  m.preencher({ "e-titulo": "Exemplo: enviar as medidas hoje", "e-nota": "" });
  assert.equal(await m.r('salvarItem("ex-8")'), true);
  const g = ultimo(m, "ex-8");
  assert.deepEqual([g.titulo, g.nota, g.prazo], ["Exemplo: enviar as medidas hoje", "medidas no WhatsApp", "2026-12-20"]);
  assert.deepEqual([g.plano, g.escala, g.dia, g.lista], ["ex-plano", "ex-e1", dia, "proximas"]);
  assert.equal(m.r("folhaAtual"), null, "salvar fecha a ficha");
});

test("salvar com Fazer no dia futuro desmarca Hoje; sem mexer no dia, a estrela fica", async () => {
  let m = comTarefas(tarefa("a", { hoje: HOJE }));
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /data-acao="ficha-hoje" aria-pressed="true"/);
  m.preencher({ "e-dia": "2026-12-15" });
  await m.r('salvarItem("a")');
  let g = ultimo(m, "a");
  assert.deepEqual([g.hoje, g.dia], [null, "2026-12-15"]);
  // a estrela de hoje com um dia futuro que ja estava la: salvar outra coisa nao a tira
  m = comTarefas(tarefa("b", { hoje: HOJE, dia: "2026-12-15" }));
  m.r('abrirEdicao("b")');
  m.preencher({ "e-dia": "2026-12-15", "e-titulo": "Pagar o boleto" });
  await m.r('salvarItem("b")');
  g = ultimo(m, "b");
  assert.deepEqual([g.titulo, g.hoje, g.dia], ["Pagar o boleto", HOJE, "2026-12-15"]);
});

test("Bloco: Amanha e um bloco gravam { bloco: { dia, id }, hoje: dia, dia }; escolher o dia nao grava", async () => {
  const m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a")');
  let h = m.html();
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="hoje" aria-pressed="true">Hoje</);
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="amanha" aria-pressed="false">Amanhã</);
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="outro" aria-pressed="false">Outro dia</);
  assert.match(h, /data-acao="ficha-bloco" data-v="" aria-pressed="true">Qualquer hora</);
  m.r('ACOES["ficha-bloco-dia"]({ v: "amanha" })');
  assert.equal(m.r("__gravou.length"), 0, "trocar o dia do bloco nao grava nada");
  m.r('ACOES["ficha-bloco"]({ v: "h0900" })');
  h = m.html();
  assert.match(h, /data-acao="ficha-bloco" data-v="h0900" aria-pressed="true">09:00 Rotina e agenda do trabalho</);
  assert.match(h, /id="e-dia" value="2026-12-11"/, "o bloco de amanha poe o dia");
  assert.match(h, /data-acao="ficha-hoje" aria-pressed="false"/, "e tira a estrela de hoje");
  await m.r('salvarItem("a")');
  const g = ultimo(m, "a");
  assert.deepEqual([g.bloco, g.hoje, g.dia], [{ dia: AMANHA, id: "h0900" }, AMANHA, AMANHA]);
});

test("Bloco de hoje poe a estrela; Qualquer hora tira; sem mexer, nada de bloco", async () => {
  let m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a"); ACOES["ficha-bloco"]({ v: "h1430" })');
  assert.match(m.html(), /data-acao="ficha-hoje" aria-pressed="true"/);
  await m.r('salvarItem("a")');
  assert.deepEqual([ultimo(m, "a").bloco, ultimo(m, "a").hoje], [{ dia: HOJE, id: "h1430" }, HOJE]);
  m = comTarefas(tarefa("a", { hoje: HOJE, bloco: { dia: HOJE, id: "h1430" } }));
  m.r('abrirEdicao("a"); ACOES["ficha-bloco"]({ v: "" })');
  await m.r('salvarItem("a")');
  assert.equal(ultimo(m, "a").bloco, null);
  m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a")');
  await m.r('salvarItem("a")');
  assert.equal("bloco" in ultimo(m, "a"), false);
});

/* No PC, o Chromium manda um change a cada tecla num campo de data. Se a folha fosse refeita a cada uma, o campo seria
   trocado por outro (com o foco em lugar nenhum) e a tecla seguinte se perderia: "1","5" no dia virava "01". A tecla so
   cai no campo se ele ainda e o mesmo (a folha nao foi refeita desde a anterior). */
function digitarNaFicha(m) {
  m.r("var __refez = 0; { const real = redesenharFolha; redesenharFolha = function () { __refez++; return real.apply(this, arguments); }; }");
  return (id, valor) => {
    if (m.r("__refez") === 0) m.campos["#" + id] = { value: valor, checked: false };
    m.noDocumento("change", { target: { id, value: valor } });
  };
}
test("digitar a data no PC (um change por tecla): a folha nao e refeita, a segunda tecla cai no campo e os trechos acompanham", () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE }));
  m.r('abrirEdicao("a")');
  const antes = m.html(), tecla = digitarNaFicha(m);
  m.preencher({});
  tecla("e-dia", "2026-12-01");
  tecla("e-dia", "2026-12-15");
  assert.equal(m.r("folhaAtual.E.dia"), "2026-12-15", "a segunda tecla valeu");
  assert.equal(m.r("__refez"), 0, "o campo em que ele digita nunca e refeito");
  assert.equal(m.html(), antes);
  assert.match(m.el("e-hoje-linha").innerHTML, /data-acao="ficha-hoje" aria-pressed="false"/, "dia futuro tira a estrela, na hora");
  assert.match(antes, /<div class="trecho" id="e-hoje-linha"><div class="trilho" role="group" aria-label="Hoje">/);
  // o lembrete: o tipo de aviso e a dica da grade aparecem sem refazer a folha
  tecla("e-quando", "2026-12-10T09:00");
  tecla("e-quando", "2026-12-10T14:30");
  assert.deepEqual([m.r("folhaAtual.E.quando"), m.r("__refez")], ["2026-12-10T14:30", 0]);
  assert.match(m.el("e-lembrete-extra").innerHTML, /id="e-alarme"/);
  assert.match(m.el("e-bloco-trecho").innerHTML, /No bloco do horário/, "com horario, o Bloco so diz onde ele cai");
  // o seletor do celular: um change so, pelo mesmo caminho
  tecla("e-quando", "");
  assert.equal(m.r("folhaAtual.E.quando"), "");
  assert.doesNotMatch(m.el("e-lembrete-extra").innerHTML, /e-alarme/);
});

/* Um bloco num dia que ainda nao chegou: mudar o Fazer no dia leva o bloco para o dia novo (se ele existir la). No PC o dia
   chega tecla a tecla, e o valor do meio ("01/12", que ja passou) tirava o bloco; o resultado tem de ser o do seletor do
   celular, que manda um change so. (A cena e a do revisor, re-review/bloco-tecla.test.mjs.) */
test("digitar o dia no PC da o mesmo resultado que o seletor do celular: o bloco de outro dia vai junto", () => {
  const abrirComBloco = () => {
    const m = comTarefas();
    const seg = m.r('blocosDoDia("2026-12-14").map(b => b.id)'), ter = m.r('blocosDoDia("2026-12-15").map(b => b.id)'), id = seg.find(x => ter.includes(x));
    assert.ok(id, "um bloco que existe na segunda e na terca");
    m.r(`PV.itens.set("a", novoItem(${J(tarefa("a", { hoje: "2026-12-14", dia: "2026-12-14", bloco: { dia: "2026-12-14", id } }))}))`);
    m.r('abrirEdicao("a")');
    m.preencher({});
    return { m, id, tecla: v => { m.campos["#e-dia"] = { value: v, checked: false }; m.noDocumento("change", { target: { id: "e-dia", value: v } }); } };
  };
  const estado = m => m.r("[folhaAtual.E.dia, folhaAtual.E.bloco, folhaAtual.E.blocoEm, folhaAtual.E.hoje]");
  const seletor = abrirComBloco();
  seletor.tecla("2026-12-15");
  const esperado = estado(seletor.m);
  assert.deepEqual(esperado, ["2026-12-15", seletor.id, "2026-12-15", false], "o seletor leva o bloco para a terca");
  const teclado = abrirComBloco();
  teclado.tecla("2026-12-01");
  teclado.tecla("2026-12-15");
  assert.deepEqual(estado(teclado.m), esperado, "digitando, o mesmo resultado");
  // perder o foco fecha a edicao: a proxima comeca de onde as coisas estao agora
  teclado.m.noDocumento("focusout", { target: { id: "e-dia" } });
  assert.equal(teclado.m.r("folhaAtual.E.antesDoDia"), null);
  // uma pilula no meio (Fazer hoje) tambem: a estrela que ele ligou nao volta atras na tecla seguinte
  teclado.tecla("2026-12-14");
  teclado.m.semTrava();
  teclado.m.r('ACOES["ficha-hoje"]({})');
  assert.equal(teclado.m.r("folhaAtual.E.antesDoDia"), null);
});

/* Pedido de 15/12/2026: tocar Amanha no Bloco ja muda o Fazer no dia, sem precisar escolher um bloco; o prazo fica
   como esta, mesmo vencido. A fileira passa a ser o "quando": Hoje, Amanha ou Outro dia vao para o Fazer no dia. */
test("Bloco: tocar Amanha poe amanha em Fazer no dia e tira a estrela; o prazo vencido fica como esta", async () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE, prazo: "2026-12-08" }));
  m.r('abrirEdicao("a")');
  m.r('ACOES["ficha-bloco-dia"]({ v: "amanha" })');
  assert.equal(m.r("__gravou.length"), 0, "so grava ao salvar");
  const h = m.html();
  assert.match(h, /id="e-dia" value="2026-12-11"/, "Fazer no dia = amanha");
  assert.match(h, /data-acao="ficha-hoje" aria-pressed="false"/, "a estrela de hoje sai");
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="amanha" aria-pressed="true">Amanhã</);
  assert.match(h, /data-acao="ficha-bloco" data-v="" aria-pressed="true">Qualquer hora</, "sem bloco escolhido");
  assert.match(h, /id="e-prazo" value="2026-12-08"/, "o prazo nao muda");
  await m.r('salvarItem("a")');
  const g = ultimo(m, "a");
  assert.equal(g.dia, AMANHA);
  assert.ok(!g.hoje || g.hoje > HOJE, "sem a estrela de hoje");
  assert.equal(g.prazo, "2026-12-08");
  assert.equal(g.bloco || null, null);
});

test("Bloco: Hoje depois de Amanha volta o Fazer no dia para hoje; um bloco de amanha que nao existe hoje sai", () => {
  const m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a"); ACOES["ficha-bloco-dia"]({ v: "amanha" }); ACOES["ficha-bloco"]({ v: "h0900" })');
  assert.match(m.html(), /id="e-dia" value="2026-12-11"/);
  m.r('ACOES["ficha-bloco-dia"]({ v: "hoje" })');
  const h = m.html();
  assert.match(h, /id="e-dia" value="2026-12-10"/, "Fazer no dia = hoje");
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="hoje" aria-pressed="true">Hoje</);
  assert.deepEqual(m.r("[folhaAtual.E.bloco, folhaAtual.E.blocoEm]"), ["", ""], "o bloco de amanha nao fica para hoje");
});

test("a ficha de uma tarefa marcada para amanha abre com Amanha escolhido no Bloco", () => {
  const m = comTarefas(tarefa("a", { dia: AMANHA }));
  m.r('abrirEdicao("a")');
  const h = m.html();
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="amanha" aria-pressed="true">Amanhã</);
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="hoje" aria-pressed="false">Hoje</);
});

test("digitar o Outro dia do Bloco: so a lista de blocos acompanha; o campo da data fica", () => {
  const m = comTarefas(tarefa("a"));
  m.r('abrirEdicao("a"); ACOES["ficha-bloco-dia"]({ v: "outro" })');
  assert.match(m.html(), /id="e-bloco-dia"/);
  const tecla = digitarNaFicha(m), segunda = m.r('blocosDoDia("2026-12-14").map(b => b.id)');
  assert.ok(segunda.length, "segunda-feira tem blocos na grade de fabrica");
  m.preencher({ "e-dia": "" });  // a folha de verdade tem o Fazer no dia
  tecla("e-bloco-dia", "2026-12-13");
  tecla("e-bloco-dia", "2026-12-14");
  assert.deepEqual([m.r("folhaAtual.E.blocoDia"), m.r("folhaAtual.E.blocoOutro"), m.r("__refez")], ["2026-12-14", true, 0]);
  const lista = m.el("e-bloco-lista").innerHTML;
  for (const id of segunda) assert.match(lista, new RegExp(`data-acao="ficha-bloco" data-v="${id}"`));
  assert.doesNotMatch(lista, /e-bloco-dia/, "a lista refeita nao leva o campo da data");
  assert.equal((m.el("e-bloco-trecho") || {}).innerHTML || "", "", "o Bloco inteiro (com o campo) nao foi refeito");
  // o dia digitado tambem vai para o Fazer no dia (o campo e a estrela acompanham); o valor do meio, que ja passou, nao
  assert.equal(m.r("folhaAtual.E.dia"), "2026-12-14");
  assert.equal(m.campos["#e-dia"].value, "2026-12-14", "o campo Fazer no dia mostra a data");
  assert.match(m.el("e-hoje-linha").innerHTML, /data-acao="ficha-hoje" aria-pressed="false"/);
});

test("digitar o Outro dia no PC: um dia do meio que ja passou nao mexe no Fazer no dia nem tira o bloco", () => {
  const m = comTarefas();
  const seg = m.r('blocosDoDia("2026-12-14").map(b => b.id)'), ter = m.r('blocosDoDia("2026-12-15").map(b => b.id)'), id = seg.find(x => ter.includes(x));
  m.r(`PV.itens.set("a", novoItem(${J(tarefa("a", { hoje: "2026-12-14", dia: "2026-12-14", bloco: { dia: "2026-12-14", id } }))}))`);
  m.r('abrirEdicao("a")');
  assert.equal(m.r("folhaAtual.E.blocoOutro"), true, "abre no Outro dia, com a data do bloco");
  const tecla = digitarNaFicha(m);
  m.preencher({ "e-dia": "2026-12-14" });
  tecla("e-bloco-dia", "2026-12-01");
  tecla("e-bloco-dia", "2026-12-15");
  assert.deepEqual(m.r("[folhaAtual.E.dia, folhaAtual.E.bloco, folhaAtual.E.blocoEm, folhaAtual.E.blocoOutro]"), ["2026-12-15", id, "2026-12-15", true]);
  m.noDocumento("focusout", { target: { id: "e-bloco-dia" } });
  assert.equal(m.r("folhaAtual.E.antesDoDia"), null, "perder o foco fecha a edicao");
});

test("Onde e quanto: lugares, milhas, rota, subcategoria nova e sapo vao pelo estado da ficha", async () => {
  const m = comTarefas(tarefa("a"), tarefa("velho", { sapo: true, hoje: HOJE }));
  m.r('abrirEdicao("a")');
  m.r('ACOES["ficha-ctx"]({ v: "pc" }); ACOES["ficha-ctx"]({ v: "celular" }); ACOES["ficha-milhas"]({ v: "500" }); ACOES["ficha-rota"]({ v: "saude" })');
  let h = m.html();
  assert.match(h, /data-acao="ficha-milhas" data-v="500" aria-pressed="true">500</);
  assert.match(h, /data-acao="ficha-rota" data-v="saude" aria-pressed="true">Saúde</);
  m.r('ACOES["ficha-sub"]({ v: "__nova" })');
  assert.match(m.html(), /id="e-sub-nome"/);
  m.preencher({ "e-sub-nome": "Exames" });
  m.semTrava();
  m.r('ACOES["ficha-sub-nova"]({})');
  const sub = m.r('PV.cfg["rota.saude"].subs[0]');
  assert.equal(sub.nome, "Exames");
  m.r('ACOES["ficha-sapo"]({})');
  await m.r('salvarItem("a")');
  const g = ultimo(m, "a");
  assert.deepEqual([g.contexto, g.contextos, g.milhas, g.rota, g.sub, g.sapo, g.hoje], ["pc", ["pc", "celular"], 500, "saude", sub.id, true, HOJE]);
  assert.equal(ultimo(m, "velho").sapo, false, "um sapo so");
});

test("ficha da mãe: no lugar das milhas, uma linha diz que ela voa a soma dos passos; o valor guardado fica; sem passos, o controle volta", async () => {
  const m = comTarefas(tarefa("a", { milhas: 500 }), passo("f1", "a", 0, { milhas: 100 }));
  m.r('abrirEdicao("a")');
  let h = m.html();
  assert.doesNotMatch(h, /data-acao="ficha-milhas"/);
  assert.match(h, /<span class="rotulo">Milhas<\/span><button type="button" class="ajuda" data-ajuda="milhas"[^>]*>\?<\/button><\/div><p class="sub">Esta tarefa voa a soma das milhas dos passos\.<\/p>/);
  m.preencher({ "e-titulo": "Pagar boleto e guardar o recibo" });
  await m.r('salvarItem("a")');
  assert.deepEqual([ultimo(m, "a").titulo, ultimo(m, "a").milhas], ["Pagar boleto e guardar o recibo", 500], "o valor guardado fica");
  m.r('fecharTodasAsFolhas(); abrirEdicao("f1")');
  assert.match(m.html(), /data-acao="ficha-milhas" data-v="100" aria-pressed="true">100</, "o passo continua com o controle");
  m.r('PV.itens.delete("f1"); fecharTodasAsFolhas(); abrirEdicao("a")');
  h = m.html();
  assert.match(h, /data-acao="ficha-milhas" data-v="500" aria-pressed="true">500</, "sem passos, o controle volta com o valor dela");
  assert.doesNotMatch(h, /soma das milhas dos passos/);
});

test("lista, minutos, quem e plano: so quando mudam; passo sem plano vira proxima acao", async () => {
  const m = comExemplos();
  m.r('abrirEdicao("ex-8")');
  m.preencher({ "e-min": "30", "e-quem": "Ana", "e-plano": "ex-plano|ex-e2", "e-lista": "aguardando" });
  await m.r('salvarItem("ex-8")');
  let g = ultimo(m, "ex-8");
  assert.deepEqual([g.minutos, g.quem, g.plano, g.escala, g.lista], [30, "Ana", "ex-plano", "ex-e2", "aguardando"]);
  m.r('abrirEdicao("ex-9")');  // um passo
  assert.doesNotMatch(m.html(), /id="fx-quando-ex-9"|id="fx-passos-ex-9"/, "passo nao tem datas nem passos");
  m.preencher({ "e-plano": "" });
  await m.r('salvarItem("ex-9")');
  g = ultimo(m, "ex-9");
  assert.deepEqual([g.lista, g.plano], ["proximas", null]);
  assert.equal(m.r("__brindes").pop(), "Sem plano, o passo virou próxima ação.");
});

/* ---------- Passos (Dividir): cada passo e uma tarefa (passos.js) ---------- */
test("Passos da mãe: os filhos pela ordem, cada um com a caixa de concluir e o título que abre a ficha dele, sem o ↳; a conta é feitos/total", () => {
  const m = comTarefas(tarefa("a"), passo("f2", "a", 1), passo("f1", "a", 0, { feitoEm: 5 }), passo("f3", "a", 2, { prazo: AMANHA }), passo("lixo", "a", 3, { lista: "lixo" }));
  m.r('abrirEdicao("a")');
  const h = m.html(), lista = h.slice(h.indexOf('class="passos-lista"'), h.indexOf('data-form="passo-novo"'));
  assert.match(h, /id="fx-passos-a" open><summary><span class="dobra-titulo">Passos <span class="conta" id="e-passos-conta">1\/3<\/span>/);
  assert.deepEqual([...lista.matchAll(/<div class="ficha[^"]*" data-id="([^"]+)"/g)].map(x => x[1]), ["f1", "f2", "f3"], "pela ordem; o do lixo fica de fora");
  for (const id of ["f1", "f2", "f3"]) {
    assert.match(lista, new RegExp(`class="caixa" data-acao="concluir" data-id="${id}"`), id + ": a caixa conclui");
    assert.match(lista, new RegExp(`class="corpo" data-acao="editar" data-id="${id}"`), id + ": o titulo abre a ficha dele");
  }
  assert.match(lista, /<div class="ficha feita" data-id="f1"/);
  assert.match(lista, />prazo amanhã</, "o passo tem as etiquetas de uma tarefa");
  assert.doesNotMatch(lista, /class="de-mae"|data-acao="hoje"|data-deslizar/, "sem o ↳ (a mae e esta), sem estrela, sem gesto");
  m.semTrava(); m.r('ACOES.editar({ id: "f2" })');
  assert.deepEqual([m.r("folhaAtual.id"), m.r("pilhaDeFolhas.length")], ["f2", 2], "a ficha do passo abre por cima da mae");
});

test("+ passo: Enter cria um passo (tarefa em Próximas, com pai e ordem = n), o campo fica pronto e a lista acompanha; a mãe concluída reabre", () => {
  const m = comTarefas(tarefa("a", { rota: "saude" }), passo("f0", "a", 0), passo("f1", "a", 1));
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /<form class="rapido passo-novo" data-form="passo-novo"/);
  m.preencher({ "e-sub-novo": "  ligar no banco  " });
  m.r('var __foco = 0; Object.assign(document.querySelector("#folha #e-sub-novo"), { focus() { __foco++; } })');
  assert.equal(m.r('FORMS["passo-novo"]({})'), "folha", "nao redesenha a pagina inteira");
  const novo = m.r('[...PV.itens.values()].find(i => i.titulo === "ligar no banco")');
  assert.deepEqual([novo.lista, novo.pai, novo.ordem, novo.rota, novo.plano, novo.escala, novo.feitoEm], ["proximas", "a", 2, "saude", null, null, null]);
  assert.deepEqual([m.campos["#e-sub-novo"].value, m.r("__foco")], ["", 1]);
  assert.match(m.el("e-passos").innerHTML, /ligar no banco/, "a lista acompanha sem refazer a folha");
  assert.equal(m.el("e-passos-conta").textContent, "0/3");
  const n = m.r("PV.itens.size");
  m.preencher({ "e-sub-novo": "   " });
  m.r('FORMS["passo-novo"]({})');
  assert.equal(m.r("PV.itens.size"), n, "sem texto, nada");
  // a mae concluida com todos os passos feitos: um passo aberto novo a reabre na hora (mae feita <=> passos feitos)
  m.r("for (const i of PV.itens.values()) i.feitoEm = 7");  // a mae e os tres passos
  m.preencher({ "e-sub-novo": "mais um" });
  m.r('FORMS["passo-novo"]({})');
  assert.equal(m.it("a").feitoEm, null);
});

test("Mudar ordem: as setas e o arrastar gravam a ordem nos filhos (0, 1, 2), só nos que mudaram; na ponta nada muda", () => {
  const m = comTarefas(tarefa("a"), passo("x", "a", 0), passo("y", "a", 1), passo("z", "a", 2));
  const ordem = () => m.r('filhosDe("a").map(i => i.id + ":" + i.ordem)');
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /data-acao="passos-ordem" data-id="a"[^>]*>Mudar ordem</);
  assert.doesNotMatch(m.html(), /data-acao="passo-mover"|data-solta="passos:a"/, "as setas so com o Mudar ordem");
  m.semTrava(); m.r('ACOES["passos-ordem"]({ id: "a" })');
  const h = m.el("e-passos").innerHTML;
  assert.match(h, /data-solta="passos:a"/);
  for (const id of ["x", "y", "z"]) assert.match(h, new RegExp(`<div class="passo-linha" data-arrasta="${id}">`), id);
  assert.match(h, /data-acao="passo-mover" data-id="x" data-dir="-1" aria-label="Subir “x”" disabled>/);
  assert.match(h, /data-acao="passo-mover" data-id="z" data-dir="1" aria-label="Descer “z”" disabled>/);
  assert.match(h, />Pronto</);
  m.r("__gravou.length = 0");
  m.semTrava(); m.r('ACOES["passo-mover"]({ id: "z", dir: "-1" })');
  assert.deepEqual(ordem(), ["x:0", "z:1", "y:2"]);
  assert.deepEqual(m.r("__gravou.map(g => g[1].id)").sort(), ["y", "z"], "so os que mudaram");
  m.semTrava(); m.r('ACOES["passo-mover"]({ id: "x", dir: "-1" })');
  assert.equal(m.r("__gravou.length"), 2, "o primeiro nao sobe mais");
  // o arrastar: antesDeId = o passo logo abaixo de onde caiu; null = o fim
  m.semTrava(); m.r('soltarPasso("passos:a", "x", null)');
  assert.deepEqual(ordem(), ["z:0", "y:1", "x:2"]);
  m.semTrava(); m.r('soltarPasso("passos:a", "x", "z")');
  assert.deepEqual(ordem(), ["x:0", "z:1", "y:2"]);
  m.semTrava(); m.r('soltarPasso("passos:a", "y", "sumiu")');
  assert.deepEqual(ordem(), ["x:0", "z:1", "y:2"], "o passo de baixo sumiu: nada muda");
});

test("a ficha do passo: Passo de, com o botão que salva o que ele escreveu e abre a ficha da mãe; o passo não se divide", async () => {
  const m = comTarefas(tarefa("a", { titulo: "Pagar boleto" }), passo("f", "a", 0, { titulo: "Achar o código" }));
  m.r('abrirEdicao("f")');
  const h = m.html();
  assert.match(h, /<span class="rotulo">Passo de<\/span><button type="button" class="ajuda" data-ajuda="passo"/);
  assert.match(h, /<button type="button" class="bt leve proc-link" data-acao="ficha-abrir-mae" data-id="f" aria-label="Abrir a tarefa-mãe: Pagar boleto"><span>↳ Pagar boleto<\/span>/);
  assert.doesNotMatch(h, /id="fx-passos-f"|data-form="passo-novo"/, "o passo nao se divide: a vez dele e a da mae");
  assert.equal((h.match(/<details class="dobra"/g) || []).length, 5);
  m.preencher({ "e-titulo": "Achar o código de barras" });
  m.semTrava();
  await m.r('ACOES["ficha-abrir-mae"]({ id: "f" })');
  assert.equal(m.it("f").titulo, "Achar o código de barras", "salvou o que ele escreveu");
  assert.deepEqual([m.r("folhaAtual.id"), m.r("pilhaDeFolhas.length")], ["a", 1]);
  // aberta pela lista da mae (por cima dela): volta para a ficha da mae que ja estava aberta, sem empilhar outra
  m.semTrava(); m.r('ACOES.editar({ id: "f" })');
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["ficha-abrir-mae"]({ id: "f" })');
  assert.deepEqual([m.r("folhaAtual.id"), m.r("pilhaDeFolhas.length")], ["a", 1]);
});

test("concluir um passo pela caixa na ficha da mãe: a ficha acompanha; o último conclui a mãe na hora, com o brinde e a celebração do passo; Desfazer reabre os dois", async () => {
  const m = comTarefas(tarefa("a"), passo("f1", "a", 0), passo("f2", "a", 1), tarefa("b", { hoje: HOJE }));  // b aberta hoje: nao e a ultima do dia
  espiar(m);
  m.r('abrirEdicao("a")');
  m.semTrava(); await m.r('ACOES.concluir({ id: "f1" })');
  assert.deepEqual([m.it("f1").feitoEm, m.it("a").feitoEm, m.r("folhaAtual.id")], [AGORA, null, "a"]);
  assert.match(m.html(), /<div class="ficha feita" data-id="f1"/, "a ficha da mae se refaz");
  assert.match(m.html(), /id="e-passos-conta">1\/2</);
  m.semTrava(); await m.r('ACOES.concluir({ id: "f2" })');
  assert.deepEqual([m.it("f2").feitoEm, m.it("a").feitoEm], [AGORA, AGORA], "o ultimo passo conclui a mae");
  assert.deepEqual(m.r("__brindes"), ["Feito · +50 milhas", "Feito · +50 milhas"], "um brinde por passo, nada a mais pela mae");
  assert.deepEqual(m.r("__celebrou").map(c => c[0]), [2, 2]);
  assert.match(m.html(), /data-acao="concluir" data-id="a" data-para="aberta" data-fecha="1">Reabrir</, "o rodape da mae acompanha");
  m.r("__desfazer()");
  assert.deepEqual([m.it("f2").feitoEm, m.it("a").feitoEm, m.it("f1").feitoEm], [null, null, AGORA], "Desfazer reabre o passo e a mae");
});

test("a ficha do passo é a de uma tarefa: título e detalhes salvam, o link dos detalhes vira botão; Concluir no último passo conclui a mãe", async () => {
  const m = comTarefas(tarefa("a"), passo("f1", "a", 0, { feitoEm: 5 }), passo("f2", "a", 1), tarefa("b", { hoje: HOJE }));
  espiar(m);
  m.r('abrirEdicao("f2")');
  m.preencher({ "e-titulo": "ligar no banco", "e-nota": "0800 https://banco.exemplo/x" });
  await m.r('salvarItem("f2")');
  assert.deepEqual([m.it("f2").titulo, m.it("f2").nota], ["ligar no banco", "0800 https://banco.exemplo/x"]);
  m.r('abrirEdicao("f2")');
  assert.match(m.html(), /href="https:\/\/banco.exemplo\/x"/, "o link dos detalhes vira botao");
  m.preencher({});
  m.semTrava();
  await m.r('ACOES.concluir({ id: "f2", para: "feita", fecha: "1" })');
  assert.deepEqual([m.it("f2").feitoEm, m.it("a").feitoEm, m.r("folhaAtual")], [AGORA, AGORA, null]);
  assert.deepEqual(m.r("__celebrou").map(c => c[0]), [2]);
});

test("passos de antes do 4.3 que ficaram (tarefa arquivada, passo de plano): a ficha os mostra só para ler, sem caixa e sem + passo", () => {
  const antigos = [{ id: "s1", texto: RUIM, feito: 3 }, { id: "s2", texto: "Comparar", feito: null }];
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("v", { lista: "feito", feitoEm: 5, subtarefas: antigos }), { id: "pp", subtarefas: antigos }] });
  for (const id of ["v", "pp"]) {
    m.r(`fecharTodasAsFolhas(); abrirEdicao(${J(id)})`);
    const h = m.html();
    assert.match(h, new RegExp(`id="fx-passos-${id}" open><summary><span class="dobra-titulo">Passos <span class="conta" id="e-passos-conta">1/2</span>`), id);
    assert.match(h, /<ul class="passos-antigos"><li class="feito">&quot;&gt;&lt;img src=x onerror=1&gt;<\/li><li>Comparar<\/li><\/ul>/, id);
    assert.doesNotMatch(h, /data-form="passo-novo"|data-acao="sub-|passos-ordem/, id + ": so para ler");
  }
});

/* ---------- os passos e o lixo (fix round 1) ---------- */
test("lixo no último passo aberto, com os outros feitos: a mãe se conclui agora, à vista (o brinde e a celebração dela); Desfazer tira o passo do lixo e reabre a mãe", () => {
  const ontem = AGORA - 864e5;
  const m = comTarefas(tarefa("a", { hoje: HOJE }), passo("f1", "a", 0, { feitoEm: ontem }), passo("f2", "a", 1), tarefa("b", { hoje: HOJE }));
  espiar(m);
  m.r('abrirEdicao("f2")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "f2" })');
  assert.equal(ultimo(m, "f2").lista, "lixo");
  assert.equal(m.it("a").feitoEm, AGORA, "agora, e nao na hora do passo de ontem");
  assert.deepEqual(m.r("__brindes"), ["Feito"], "o brinde do concluir da mae, sem linha de milhas (ela voa 0 e nenhum passo foi concluido junto)");
  assert.deepEqual(m.r("__celebrou").map(c => c[0]), [2]);
  assert.equal(m.r("acertarMaes()"), 0, "o acerto da pagina nao tem o que mudar");
  m.r("__desfazer()");
  assert.deepEqual([m.it("f2").lista, m.it("a").feitoEm, m.it("f1").feitoEm], ["proximas", null, ontem]);
  assert.equal(m.r("acertarMaes()"), 0);
});

test("lixo no último passo aberto: a mãe concluída é gravada antes de o passo ir para o lixo (outro aparelho não a fecha antes, com a data velha)", () => {
  const m = comTarefas(tarefa("a"), passo("f1", "a", 0, { feitoEm: AGORA - 864e5 }), passo("f2", "a", 1));
  m.semTrava(); m.r('ACOES["rapido-lixo"]({ id: "f2" })');
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "item").map(g => [g[1].id, g[1].lista, g[1].feitoEm])'), [["a", "proximas", AGORA], ["f2", "lixo", null]]);
});

test("lixo num passo: sem outro passo, a mãe volta a ser uma tarefa comum; com outro passo aberto, ela continua esperando", () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE }), passo("so", "a", 0), tarefa("c", { hoje: HOJE }), passo("c1", "c", 0), passo("c2", "c", 1));
  m.semTrava(); m.r('ACOES["rapido-lixo"]({ id: "so" })');
  assert.deepEqual([m.it("a").feitoEm, m.r("__brindes").pop()], [null, "Foi para o lixo."]);
  assert.deepEqual([m.r('filhosDe("a")'), m.r('contagemDePassos(PV.itens.get("a"))')], [[], ""]);
  assert.ok(m.r("paraHoje().map(i => i.id)").includes("a"), "de volta ao Hoje, por si");
  m.semTrava(); m.r('ACOES["rapido-lixo"]({ id: "c2" })');
  assert.deepEqual([m.it("c").feitoEm, m.r("__brindes").pop()], [null, "Foi para o lixo."]);
});

test("a mãe vai para o lixo com os passos abertos (lixoCom), num brinde só; os concluídos ficam; Desfazer devolve todos", () => {
  const m = comTarefas(tarefa("a", { titulo: "Pagar boleto", hoje: HOJE }), passo("f1", "a", 0, { feitoEm: 5 }), passo("f2", "a", 1),
    passo("f3", "a", 2, { lista: "aguardando" }), tarefa("b"));
  m.r('abrirEdicao("a")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "a" })');
  assert.deepEqual(["a", "f2", "f3"].map(id => [ultimo(m, id).lista, ultimo(m, id).lixoCom || null]), [["lixo", null], ["lixo", "a"], ["lixo", "a"]]);
  assert.deepEqual([m.it("f1").lista, m.it("f1").feitoEm], ["proximas", 5], "o concluido fica como estava");
  assert.deepEqual(m.r("__brindes"), ["Foi para o lixo, com 2 passos abertos."]);
  assert.deepEqual(m.r('acAbertasDa("todas").map(i => i.id)'), ["b"], "os passos nao ficam soltos nas listas");
  assert.ok(!m.r("paraHoje().map(i => i.id)").includes("f2"));
  m.r("__desfazer()");
  assert.deepEqual(["a", "f2", "f3"].map(id => [m.it(id).lista, m.it(id).lixoCom || null]), [["proximas", null], ["proximas", null], ["aguardando", null]]);
});

test("Restaurar a mãe do lixo traz os passos que foram com ela, sem a marca; o passo jogado fora sozinho antes fica no lixo", () => {
  const m = comTarefas(tarefa("a"), passo("sozinho", "a", 0), passo("f2", "a", 1), passo("f3", "a", 2));
  m.semTrava(); m.r('ACOES["rapido-lixo"]({ id: "sozinho" })');
  m.semTrava(); m.r('ACOES["rapido-lixo"]({ id: "a" })');
  // a Memoria › Lixo: o que esta no lixo vem do arquivo (o banco de verdade nao guarda o lixo em PV.itens)
  m.r('PV.arquivo = [...new Map(__gravou.filter(g => g[0] === "item" && g[1].lista === "lixo").map(g => [g[1].id, g[1]])).values()]');
  assert.deepEqual(m.r('memDaLista("lixo").map(i => i.id)').sort(), ["a", "f2", "f3", "sozinho"]);
  m.semTrava(); m.r('ACOES.restaurar({ id: "a" })');
  assert.deepEqual(["a", "f2", "f3"].map(id => [m.it(id).lista, m.it(id).lixoCom || null]), [["proximas", null], ["proximas", null], ["proximas", null]]);
  assert.deepEqual([m.r('PV.itens.has("sozinho")'), m.r('memDaLista("lixo").map(i => i.id)')], [false, ["sozinho"]]);
  assert.equal(m.r("__brindes").pop(), "Voltou para as próximas ações, com 2 passos.");
  assert.equal(m.r('passoDaVez("a").id'), "f2");
});

test("a ocorrência que é mãe leva os passos abertos para o lixo (Só esta), e o Desfazer os devolve", () => {
  const m = comSerie();
  m.r('PV.itens.set("p1", novoItem({ id: "p1", titulo: "p1", lista: "proximas", pai: "r-s1-20261210", ordem: 0 }))');
  m.r('abrirEdicao("r-s1-20261210")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "r-s1-20261210" })');
  m.semTrava(); m.r('ACOES["serie-excluir"]({ id: "r-s1-20261210", v: "esta" })');
  assert.deepEqual([ultimo(m, "p1").lista, ultimo(m, "p1").lixoCom], ["lixo", "r-s1-20261210"]);
  m.r("__desfazer()");
  assert.deepEqual([m.it("p1").lista, m.it("p1").lixoCom, m.it("r-s1-20261210").lista], ["proximas", null, "proximas"]);
});

/* ---------- Restaurar com os passos (review 1): mae concluida <=> todos os passos concluidos ---------- */
/* o arquivo como a Memoria o tem: itens de PV.arquivo (no banco de verdade, o concluido e o lixo nao ficam em PV.itens) */
const noArquivo = (m, its) => m.r(`PV.arquivo = ${J(its)}.map(i => novoItem(i))`);
const restaurar = (m, id) => { m.semTrava(); m.r(`ACOES.restaurar({ id: ${J(id)} })`); };
const estado = (m, ids) => ids.map(id => m.r(`(x => x ? [x.lista, x.feitoEm] : null)(acharItem(${J(id)}))`));

test("Restaurar um passo arquivado com a mãe arquivada: o passo reabre e a mãe volta aberta, com os outros passos dela; o acerto não tem o que mudar", () => {
  const m = comTarefas(tarefa("outra"));
  noArquivo(m, [tarefa("m", { lista: "feito", feitoEm: 100 }), passo("a", "m", 0, { lista: "feito", feitoEm: 90 }), passo("b", "m", 1, { lista: "feito", feitoEm: 100 })]);
  restaurar(m, "b");
  assert.deepEqual(estado(m, ["b", "m", "a"]), [["proximas", null], ["proximas", null], ["proximas", 90]], "a mae volta aberta; o passo concluido dela volta para a lista, concluido");
  assert.deepEqual([m.r('filhosDe("m").map(f => f.id)'), m.r('contagemDePassos(acharItem("m"))')], [["a", "b"], "1/2"]);
  assert.equal(m.r('PV.arquivo.filter(i => ["m", "a", "b"].includes(i.id)).length'), 0, "saem do arquivo");
  assert.equal(m.r("acertarMaes()"), 0);
  assert.match(m.r('fichaItem(acharItem("b"))'), /<span class="de-mae">↳ Pagar boleto<\/span>/, "a mae ativa: o passo volta com o nome dela");
});

test("Restaurar um passo arquivado com a mãe concluída hoje (ainda na lista): a mãe reabre", () => {
  const m = comTarefas(tarefa("m", { feitoEm: 100 }), passo("a", "m", 0, { feitoEm: 90 }));
  noArquivo(m, [passo("b", "m", 1, { lista: "feito", feitoEm: 100 })]);
  restaurar(m, "b");
  assert.deepEqual(estado(m, ["b", "m", "a"]), [["proximas", null], ["proximas", null], ["proximas", 90]]);
  assert.equal(m.r("acertarMaes()"), 0);
});

test("Restaurar a mãe arquivada: os passos dela voltam do arquivo e o último concluído reabre (os da mesma hora, juntos)", () => {
  const m = comTarefas(tarefa("outra"));
  noArquivo(m, [tarefa("m", { lista: "feito", feitoEm: 100 }), passo("a", "m", 0, { lista: "feito", feitoEm: 90 }), passo("b", "m", 1, { lista: "feito", feitoEm: 100 }),
    passo("c", "m", 2, { lista: "feito", feitoEm: 100 }), passo("x", "m", 3, { lista: "lixo" })]);
  restaurar(m, "m");
  assert.deepEqual(estado(m, ["m", "a", "b", "c"]), [["proximas", null], ["proximas", 90], ["proximas", null], ["proximas", null]]);
  assert.deepEqual([m.r('filhosDe("m").map(f => f.id)'), m.r('passoDaVez("m").id')], [["a", "b", "c"], "b"]);
  assert.equal(m.r('acharItem("x").lista'), "lixo", "o passo jogado fora sozinho fica no lixo");
  assert.equal(m.r("acertarMaes()"), 0);
});

test("Restaurar a mãe concluída que estava no lixo, com os passos concluídos ainda nas listas: o último reabre, e o acerto não a fecha de novo", () => {
  const m = comTarefas(tarefa("m", { lista: "lixo", feitoEm: AGORA - 1000 }), passo("a", "m", 0, { feitoEm: AGORA - 2000 }), passo("b", "m", 1, { feitoEm: AGORA - 1000 }));
  restaurar(m, "m");
  assert.deepEqual(estado(m, ["m", "a", "b"]), [["proximas", null], ["proximas", AGORA - 2000], ["proximas", null]]);
  assert.equal(m.r("acertarMaes()"), 0, "Voltou para as proximas acoes, e fica");
  assert.equal(m.it("m").feitoEm, null);
});

test("modo local (o concluído fica no aparelho): restaurar a mãe arquivada reabre o último passo e o acerto não a fecha de novo", () => {
  const m = comTarefas(tarefa("m", { lista: "feito", feitoEm: 100 }), passo("a", "m", 0, { lista: "feito", feitoEm: 90 }), passo("b", "m", 1, { lista: "feito", feitoEm: 100 }));
  m.r('Banco.item = it => { it.mudado = agora(); __gravou.push(["item", copia(it)]); PV.itens.set(it.id, it); }');  // o banco local guarda tudo
  restaurar(m, "m");
  assert.deepEqual(estado(m, ["m", "a", "b"]), [["proximas", null], ["proximas", 90], ["proximas", null]]);
  assert.equal(m.r("acertarMaes()"), 0);
  assert.equal(m.it("m").feitoEm, null);
  // e o passo arquivado restaurado sozinho, com a mae arquivada no aparelho
  const n = comTarefas(tarefa("m", { lista: "feito", feitoEm: 100 }), passo("a", "m", 0, { lista: "feito", feitoEm: 90 }), passo("b", "m", 1, { lista: "feito", feitoEm: 100 }));
  n.r('Banco.item = it => { it.mudado = agora(); __gravou.push(["item", copia(it)]); PV.itens.set(it.id, it); }');
  restaurar(n, "a");
  assert.deepEqual(estado(n, ["a", "m", "b"]), [["proximas", null], ["proximas", null], ["proximas", 100]]);
  assert.equal(n.r("acertarMaes()"), 0);
});

test("Restaurar a mãe arquivada cujo único filho aberto foi para Anotações: o filho não é passo, e o último passo concluído reabre", () => {
  const m = comTarefas(passo("ref", "m", 1, { lista: "referencia" }));
  noArquivo(m, [tarefa("m", { lista: "feito", feitoEm: 100 }), passo("a", "m", 0, { lista: "feito", feitoEm: 100 })]);
  restaurar(m, "m");
  assert.deepEqual(estado(m, ["m", "a", "ref"]), [["proximas", null], ["proximas", null], ["referencia", null]]);
  assert.equal(m.r("acertarMaes()"), 0, "aberta com passo aberto: o acerto nao a fecha de novo");
});

test("Restaurar uma mãe traz os passos marcados lixoCom sempre que existirem, mesmo quando ela não vem do lixo (a segunda tentativa)", () => {
  const m = comTarefas(tarefa("outra"));
  noArquivo(m, [tarefa("m", { lista: "feito", feitoEm: 100 }), passo("s", "m", 0, { lista: "lixo", lixoCom: "m" }), passo("so", "m", 1, { lista: "lixo" })]);
  restaurar(m, "m");
  assert.deepEqual(estado(m, ["m", "s", "so"]), [["proximas", null], ["proximas", null], ["lixo", null]]);
  assert.equal(m.r('acharItem("s").lixoCom'), null);
  assert.equal(m.r("__brindes").pop(), "Voltou para as próximas ações, com 1 passo.");
});

/* ---------- concluir: um brinde so, celebracao depois de gravar ---------- */
test("concluir numa tarefa com lembrete passado grava feitoEm; um brinde com Desfazer; celebra 2 e conta a sequencia", () => {
  const m = comTarefas(tarefa("a", { quando: "2026-12-10T09:00" }), tarefa("b", { hoje: HOJE }));
  espiar(m);
  m.r('ACOES.concluir({ id: "a" })');
  assert.equal(ultimo(m, "a").feitoEm, AGORA);
  assert.deepEqual(m.r("__brindes"), ["Feito · +50 milhas"]);
  assert.deepEqual(m.r("__celebrou").map(c => [c[0], c[1]]), [[2, "+50 milhas"]]);
  assert.deepEqual(m.r("__cfg").pop(), { sequencia: { dia: HOJE, dias: 1 } });
  m.r("__desfazer()");
  assert.equal(m.it("a").feitoEm, null);
  // pelo gesto: um brinde so, e chaves desconhecidas nao atrapalham
  m.semTrava();  // o relogio do teste esta parado: a trava do toque duplo so sai assim
  m.r('__brindes.length = 0; ACOES.concluir({ id: "b", origem: "gesto", outra: 1 })');
  assert.equal(m.r("__brindes.length"), 1);
  assert.deepEqual(m.r("__celebrou").pop().slice(0, 2), [3, "Dia pousado"], "a ultima de hoje pousa o dia");
  assert.equal(m.r("__pousou"), 1);
});

test("toque duplo na caixa da lista: uma gravacao, a tarefa continua concluida, um brinde; o eco nao conclui a vizinha", () => {
  const m = comTarefas(tarefa("a"), tarefa("b"));
  espiar(m);
  m.semTrava();
  m.r('ACOES.concluir({ id: "a" }); ACOES.concluir({ id: "a" })');  // a lista nao manda data-para
  assert.equal(gravados(m, "a").length, 1);
  assert.equal(m.it("a").feitoEm, AGORA, "o segundo toque nao reabre");
  assert.deepEqual(m.r("__brindes"), ["Feito · +50 milhas"]);
  assert.equal(m.r("__celebrou").length, 1);
  m.r('ACOES.concluir({ id: "b" })');  // a lista se reordenou: o eco caiu na linha de baixo
  assert.deepEqual([gravados(m, "b"), m.r("__brindes").length], [[], 1], "nem conclui a vizinha, nem troca o Desfazer");
  m.semTrava();
  m.r('ACOES.concluir({ id: "b" })');
  assert.equal(m.it("b").feitoEm, AGORA, "passado o eco, o toque vale");
});

test("Concluir da ficha grava o que ele escreveu e fecha; a ficha velha nao reabre o que ja foi feito", async () => {
  const m = comTarefas(tarefa("a"), tarefa("b", { feitoEm: 5 }));
  m.r('abrirEdicao("a")');
  m.preencher({ "e-titulo": "Pagar o boleto da luz" });
  await m.r('ACOES.concluir({ id: "a", para: "feita", fecha: "1" })');
  assert.equal(m.it("a").feitoEm, null, "o segundo toque de quem abriu a ficha nao conclui");
  m.semTrava();
  await m.r('ACOES.concluir({ id: "a", para: "feita", fecha: "1" })');
  assert.deepEqual([m.it("a").titulo, m.it("a").feitoEm, m.r("folhaAtual")], ["Pagar o boleto da luz", AGORA, null]);
  m.semTrava();
  m.r('ACOES.concluir({ id: "b", para: "feita" })');
  assert.equal(m.r("__brindes").pop(), "Já estava concluída.");
  assert.equal(m.it("b").feitoEm, 5);
});

test("estrela e sapo: alternarHoje tira o dia de hoje junto; alternarSapo deixa um sapo so e poe em hoje", () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE, dia: HOJE, bloco: { dia: HOJE, id: "h0900" } }), tarefa("b"), tarefa("c", { sapo: true }));
  m.r('ACOES.hoje({ id: "a" })');
  assert.deepEqual([m.it("a").hoje, m.it("a").dia, m.it("a").bloco], [null, null, null]);
  assert.equal(m.r("__brindes").pop(), "Saiu de hoje, e o dia marcado foi tirado.");
  m.r('ACOES.hoje({ id: "b" })');
  assert.equal(m.it("b").hoje, HOJE);
  m.r('alternarSapo("b")');
  assert.deepEqual([m.it("b").sapo, m.it("c").sapo], [true, false]);
  m.r('var x = { hoje: null }; porEmHoje(x)');
  assert.equal(m.r("x.hoje"), HOJE);
});

/* ---------- o ⋯, o lixo e o virar ---------- */
test("⋯ mostra Virar anotacao e Lixo; Virar processo so com procVirar; Virar anotacao salva como anotacao", async () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE }));
  m.r("procVirar = undefined");  // como antes de a parte de processos existir (telas-processos.js)
  m.r('abrirEdicao("a")');
  m.semTrava(); m.r('ACOES["ficha-mais"]({ id: "a" })');
  let h = m.html();
  assert.match(h, /<h2>Mais opções<\/h2>/);
  assert.match(h, /data-acao="virar-anotacao" data-id="a"/);
  assert.match(h, /data-acao="lixo-ficha" data-id="a"/);
  assert.doesNotMatch(h, /virar-processo/, "sem a parte de processos, sem a opcao");
  m.r('fecharFolha(); var __proc = []; var procVirar = id => __proc.push(id)');
  m.semTrava(); m.r('ACOES["ficha-mais"]({ id: "a" })');
  assert.match(m.html(), /data-acao="virar-processo" data-id="a"/);
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["virar-anotacao"]({ id: "a" })');
  const g = ultimo(m, "a");
  assert.deepEqual([g.lista, g.hoje], ["referencia", null]);
  assert.equal(m.r("folhaAtual"), null);
});

/* do 3.0: o item de onde um plano em voo nasceu abre o plano, e nao vira outro plano */
test("⋯ do item que virou plano em voo: Abrir o plano de voo no lugar de Virar plano; o rascunho continua em Virar plano", async () => {
  const m = carregar({ agoraEm: AGORA,
    planos: [{ id: "p", destino: "Viagem", estado: "em_voo", origem: "o" }, { id: "q", destino: RUIM, estado: "em_voo", origem: "w" },
      { id: "r", destino: "Rascunho", estado: "rascunho", origem: "d" }],
    itens: [tarefa("o", { lista: "origem", plano: "p" }), tarefa("w", { lista: "aguardando", plano: "q", quem: "Ana" }),
      tarefa("n", { lista: "referencia", plano: "p" }), tarefa("d")] });
  const mais = id => { m.r(`fecharTodasAsFolhas(); abrirEdicao(${J(id)})`); m.semTrava(); m.r(`ACOES["ficha-mais"]({ id: ${J(id)} })`); return m.html(); };
  for (const id of ["o", "w"]) {
    const h = mais(id);
    assert.match(h, new RegExp(`data-acao="ficha-abrir-plano" data-id="${id}"`), id + ": abre o plano que nasceu dele");
    assert.match(h, /Abrir o plano de voo/);
    assert.doesNotMatch(h, /data-acao="virar-plano"/, id + ": nao nasce um segundo plano do mesmo item");
    assert.ok(!h.includes("<img"), "o nome do plano passa por esc");
  }
  assert.doesNotMatch(mais("n"), /ficha-abrir-plano/, "so o item de origem do plano");
  const h = mais("d");
  assert.match(h, /data-acao="virar-plano" data-id="d"/, "com o plano ainda em rascunho, Virar plano continua o rascunho");
  assert.doesNotMatch(h, /ficha-abrir-plano/);
  mais("w");
  m.preencher({});
  await m.r('ACOES["ficha-abrir-plano"]({ id: "w" })');
  assert.deepEqual([m.r("T.rota"), m.r("T.planoAberto"), m.r("pilhaDeFolhas.length")], ["planos", "q", 0]);
});

test("Lixo: sem serie vai direto, com Desfazer; na lixeira, apaga de vez", () => {
  const m = comTarefas(tarefa("a"), tarefa("z", { lista: "lixo" }));
  m.r('abrirEdicao("a")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "a" })');
  assert.deepEqual([ultimo(m, "a").lista, m.r("folhaAtual"), m.r("__brindes").pop()], ["lixo", null, "Foi para o lixo."]);
  m.r("__desfazer()");
  assert.equal(m.it("a").lista, "proximas");
  m.r('PV.arquivo = [{ id: "z", titulo: "Velho", lista: "lixo" }]; abrirEdicao("z")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "z" })');
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarItem").map(g => g[1])'), ["z"]);
  assert.equal(m.r("__brindes").pop(), "Apagado de vez.");
});

test("Virar tarefa: o passo abre a folha Virar tarefa; a anotacao vai para Proximas acoes", async () => {
  const m = comExemplos();
  m.r('abrirEdicao("ex-9")');
  m.semTrava(); m.r('ACOES["ficha-mais"]({ id: "ex-9" })');
  assert.match(m.html(), /data-acao="ficha-virar-tarefa" data-id="ex-9"/);
  m.semTrava(); await m.r('ACOES["ficha-virar-tarefa"]({ id: "ex-9" })');
  assert.match(m.html(), /<h2>Virar tarefa<\/h2>/);
  m.r('fecharTodasAsFolhas(); abrirEdicao("ex-anot")');
  assert.doesNotMatch(m.html(), /id="fx-quando-ex-anot"|data-acao="concluir"/, "anotacao: sem datas, sem concluir");
  m.semTrava(); await m.r('ACOES["ficha-virar-tarefa"]({ id: "ex-anot" })');
  assert.deepEqual([m.it("ex-anot").lista, m.it("ex-anot").rota], ["proximas", "saude"]);
});

/* ---------- Repetir na ficha ---------- */
const S1 = () => ({ regra: { tipo: "mes", diaDoMes: 10 }, modelo: { titulo: "Pagar boleto", nota: "", lista: "proximas", milhas: 250 },
  datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null }, inicio: "2026-11-10", ate: null, geradaAte: "2027-01-10" });
function comSerie() {
  const its = ["2026-11-10", "2026-12-10", "2027-01-10"].map(d => tarefa(`r-s1-${d.replace(/-/g, "")}`, { prazo: d, milhas: 250, serie: { id: "s1", data: d } }));
  const m = comTarefas(...its);
  m.r(`PV.cfg = { "serie.s1": ${J(S1())} }`);
  return m;
}
test("Repetir: so em Proximas e Aguardando; Todo mes comeca no dia da ancora e salvar cria a serie", async () => {
  const m = comTarefas(tarefa("a", { prazo: "2026-12-10" }), tarefa("b", { lista: "umdia" }), tarefa("c", { lista: "aguardando" }));
  for (const [id, tem] of [["a", true], ["b", false], ["c", true]]) { m.r(`abrirEdicao(${J(id)})`); assert.equal(/id="e-repetir"/.test(m.html()), tem, id); m.r("fecharFolha()"); }
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /data-acao="ficha-repetir" data-v="" aria-pressed="true">Não</);
  m.r('ACOES["ficha-repetir"]({ v: "mes" })');
  assert.match(m.html(), /id="e-rep-dia"[^>]*value="10"/);
  await m.r('salvarItem("a")');
  const a = m.it("a"), sid = a.serie.id;
  assert.deepEqual(a.serie, { id: sid, data: "2026-12-10" });
  assert.deepEqual(m.r(`PV.cfg["serie.${sid}"].regra`), { tipo: "mes", diaDoMes: 10 });
  assert.equal(m.it(`r-${sid}-20270110`).prazo, "2027-01-10", "a proxima ja nasce");
});

test("Toda semana sem dia recusa e nao grava nada", async () => {
  const m = comTarefas(tarefa("a", { dia: "2026-12-08" }));
  m.r('abrirEdicao("a"); ACOES["ficha-repetir"]({ v: "semana" })');
  assert.match(m.html(), /data-acao="ficha-repetir-dia" data-v="2" aria-pressed="true">Ter</);
  m.r('ACOES["ficha-repetir-dia"]({ v: "2" })');
  assert.equal(await m.r('salvarItem("a")'), false);
  assert.deepEqual([m.r("__brindes").pop(), gravados(m, "a")], ["Escolha pelo menos um dia da semana.", []]);
});

test("ocorrencia: mudar o titulo pergunta; Só esta muda so ela; Esta e as proximas muda o modelo e as seguintes", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  m.preencher({ "e-titulo": "Pagar boleto da luz" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  assert.deepEqual(gravados(m, "r-s1-20261210"), [], "nada antes da resposta");
  assert.match(m.html(), /Mudar só esta ou esta e as próximas\?/);
  assert.match(m.html(), /data-acao="serie-salvar" data-id="r-s1-20261210" data-v="esta"/);
  m.semTrava(); m.r('ACOES["serie-salvar"]({ id: "r-s1-20261210", v: "esta" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261210").titulo, m.it("r-s1-20270110").titulo, m.r('PV.cfg["serie.s1"].modelo.titulo')], ["Pagar boleto da luz", "Pagar boleto", "Pagar boleto"]);
  m.r('abrirEdicao("r-s1-20261210")');
  m.preencher({ "e-titulo": "Pagar a conta de luz" });
  await m.r('salvarItem("r-s1-20261210")');
  m.semTrava(); m.r('ACOES["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20270110").titulo, m.it("r-s1-20261110").titulo, m.r('PV.cfg["serie.s1"].modelo.titulo')], ["Pagar a conta de luz", "Pagar boleto", "Pagar a conta de luz"]);
});

test("Lixo de uma ocorrencia abre Excluir; Cancelar volta para a ficha; Todas tira as abertas e apaga a serie, com Desfazer", () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "r-s1-20261210" })');
  assert.match(m.html(), /<h2>Excluir uma ação que se repete<\/h2>/);
  for (const v of ["esta", "proximas", "todas"]) assert.match(m.html(), new RegExp(`data-acao="serie-excluir" data-id="r-s1-20261210" data-v="${v}"`), v);
  assert.equal(m.r('__gravou.filter(g => g[0] === "item").length'), 0);
  m.r("fecharFolha()");
  assert.equal(m.r("!!folhaAtual.E && folhaAtual.id"), "r-s1-20261210", "Cancelar: a ficha continua ali");
  m.semTrava(); m.r('ACOES["lixo-ficha"]({ id: "r-s1-20261210" })');
  m.r('ACOES["serie-excluir"]({ id: "r-s1-20261210", v: "todas" })');  // o mesmo dedo: nao escolhe
  assert.match(m.html(), /Excluir uma ação que se repete/);
  m.semTrava(); m.r('ACOES["serie-excluir"]({ id: "r-s1-20261210", v: "todas" })');
  assert.equal(m.r("folhaAtual"), null);
  assert.deepEqual([...["20261110", "20261210", "20270110"]].map(d => ultimo(m, "r-s1-" + d).lista), ["lixo", "lixo", "lixo"]);
  assert.equal(m.r('PV.cfg["serie.s1"]'), null);
  m.r("__desfazer()");
  assert.deepEqual(m.r('PV.cfg["serie.s1"].regra'), { tipo: "mes", diaDoMes: 10 });
  assert.equal(m.it("r-s1-20261210").lista, "proximas");
});

/* ---------- historico e anexos ---------- */
test("Historico: busca as linhas do item so quando ele pede, e mostra as frases do registro", async () => {
  const m = comTarefas(tarefa("a"));
  m.r(`__resposta = [{ id: 2, tabela: "itens", alvo: "a", acao: "mudou", em: new Date(${AGORA} - 600000).toISOString(), aparelho: "abc", titulo: "Pagar boleto",
    campos: { prazo: [null, "2026-12-20"] }, origem: "site" }]`);
  m.r('abrirEdicao("a")');
  assert.deepEqual(m.r("__hist"), [], "fechado nao busca nada");
  assert.match(m.html(), /data-acao="ficha-hist" data-id="a"/);
  await m.r('ACOES["ficha-hist"]({ id: "a" })');
  assert.deepEqual(m.r("__hist"), [{ tabela: "itens", alvo: "a", limite: 50 }]);
  assert.match(m.el("e-hist").innerHTML, /prazo/i);
  m.r("__resposta = null");
  m.r('fecharFolha(); abrirEdicao("a")');
  await m.r('ACOES["ficha-hist"]({ id: "a" })');
  assert.match(m.el("e-hist").innerHTML, /internet/);
});

test("Fotos e anexos: tirar so vale ao salvar e nao derruba a foto que chegou por outro aparelho", async () => {
  const m = comTarefas(tarefa("a", { fotos: ["u/f1.png", "u/f2.png"], anexos: [{ caminho: "u/doc.pdf", tipo: "application/pdf", nome: "doc.pdf" }] }));
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /id="fx-anexos-a" open>/);
  assert.match(m.html(), /Abrir doc.pdf/);
  m.semTrava();
  m.r('ACOES["ficha-tirar"]({ k: "0" })');  // a f1
  m.r('ACOES["ficha-tirar"]({ k: "0" })');  // o segundo toque do mesmo dedo cairia na f2, que andou para o lugar
  assert.match(m.html(), /data-acao="ficha-tirar" data-k="1"/, "o toque duplo tira um so");
  m.semTrava();
  m.r('ACOES["ficha-tirar"]({ k: "1" })');  // depois de andar, o pdf
  m.r('PV.itens.get("a").fotos.push("u/f3.png")');  // chegou de outro aparelho
  await m.r('salvarItem("a")');
  const g = ultimo(m, "a");
  assert.deepEqual([g.fotos, g.anexos], [["u/f2.png", "u/f3.png"], []]);
});

test("concluir a mãe com passos abertos: o brinde soma as milhas voadas dos passos (500 + 50), a mãe voa 0", async () => {
  const m = comTarefas(tarefa("a", { hoje: HOJE }), passo("f1", "a", 0, { milhas: 500 }), passo("f2", "a", 1), tarefa("b", { hoje: HOJE }));
  espiar(m);
  m.semTrava(); await m.r('ACOES.concluir({ id: "a", para: "feita" })');
  assert.deepEqual(m.r("__brindes"), ["Feito · +550 milhas"]);
  assert.deepEqual(m.r("__celebrou").map(c => c[1]), ["+550 milhas"]);
  assert.equal(m.r('milhasVoadas(PV.itens.get("a"))'), 0);
});

/* ---------- a data da estrela antiga (4.8.2, pedido de 18/12/2026) ---------- */
test("Fazer hoje com estrela de outro dia mostra quando ela foi marcada; a de hoje nao mostra nada", () => {
  let m = comTarefas(tarefa("a", { hoje: "2026-12-07" }));
  m.r('abrirEdicao("a")');
  const h = m.html();
  assert.match(h, /data-acao="ficha-hoje" aria-pressed="true"/);
  assert.match(h, /marcada em 07\/12/);
  m.r('ACOES["ficha-hoje"]({})');
  assert.match(m.html(), /data-acao="ficha-hoje" aria-pressed="false"/);
  assert.doesNotMatch(m.html(), /marcada/, "tirou a estrela: a data some");
  m = comTarefas(tarefa("b", { hoje: "2026-12-09" }));
  m.r('abrirEdicao("b")');
  assert.match(m.html(), /marcada ontem/);
  m = comTarefas(tarefa("c", { hoje: HOJE }));
  m.r('abrirEdicao("c")');
  assert.doesNotMatch(m.html(), /marcada/, "estrela de hoje: nada a dizer");
});

/* ---------- a ficha de um item de lista ---------- */
const FILMES = { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "Quero ver" }], criada: 1 } };
const doFilme = (id, mais = {}) => tarefa(id, Object.assign({ titulo: "Interestelar", lista: "colecao", colecao: "f", coluna: "a", ordemLista: 1 }, mais));
function comFilmes(...its) {
  const m = carregar({ agoraEm: AGORA, itens: its, planos: [{ id: "p", destino: "Maratona", estado: "em_voo", origem: "b", escalas: [] }] });
  m.r(`PV.cfg = ${J(FILMES)}`);
  return m;
}
test("ficha de um item de lista: título, detalhes, fotos e anexos e a lista; nada de data, estrela, sapo, bloco, milhas, plano ou concluir", () => {
  const m = comFilmes(doFilme("a", { nota: "No cinema", fotos: ["f1"] }));
  m.r('abrirEdicao("a")');
  const h = m.html();
  assert.match(h, /<h2>Item da lista<\/h2>/);
  for (const id of ["e-titulo", "e-nota", "e-lista"]) assert.match(h, new RegExp(`id="${id}"`), id);
  assert.match(h, /<span class="dobra-titulo">Fotos e anexos/);
  assert.match(h, /<option value="colecao" selected>Filmes<\/option>/, "a lista dele, pelo nome");
  assert.doesNotMatch(h, />Lixo<\/option>/);
  for (const id of ["e-dia", "e-quando", "e-prazo", "e-prazo-hora", "e-plano", "e-min", "e-quem", "e-sub-novo"]) assert.doesNotMatch(h, new RegExp(`id="${id}"`), id);
  for (const a of ["ficha-hoje", "ficha-sapo", "ficha-milhas", "ficha-bloco-dia", "concluir"]) assert.doesNotMatch(h, new RegExp(`data-acao="${a}"`), a);
  assert.match(h, /Item de uma lista: não toca/, "o aviso diz o que ele é");
  for (const [, k] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), "o ? " + k);
  /* o nome da lista e texto dele: escapado */
  m.r(`fecharTodasAsFolhas(); PV.cfg = { "lista.f": Object.assign({}, PV.cfg["lista.f"], { nome: ${J(RUIM)} }) }; abrirEdicao("a")`);
  assert.ok(!m.html().includes(RUIM) && m.html().includes(`<option value="colecao" selected>${m.r(`esc(${J(RUIM)})`)}</option>`));
});

test("ficha de um item de lista: salvar muda só o que mudou e ele continua só item da lista", async () => {
  const m = comFilmes(doFilme("a", { nota: "No cinema", fotos: ["f1"] }));
  m.r('abrirEdicao("a")');
  m.preencher({ "e-titulo": "Interestelar (IMAX)", "e-nota": "No cinema", "e-lista": "colecao" });
  assert.equal(await m.r('salvarItem("a")'), true);
  const g = ultimo(m, "a");
  assert.deepEqual([g.titulo, g.nota, g.fotos, g.lista, g.colecao, g.coluna, g.ordemLista], ["Interestelar (IMAX)", "No cinema", ["f1"], "colecao", "f", "a", 1]);
  for (const k of ["hoje", "dia", "quando", "prazo", "sapo", "bloco", "plano", "serie"]) assert.ok(!g[k], k);
});

test("⋯ do item de lista: Virar tarefa abre a folha com o prazo; depois de voltar a ser só item, Virar plano volta no lugar de Abrir o plano", async () => {
  const m = comFilmes(doFilme("a"), doFilme("b", { titulo: "Maratona", lista: "origem", plano: "p", antes: { lista: "colecao", plano: null, escala: null }, ordemLista: 2 }));
  const mais = id => { m.r(`fecharTodasAsFolhas(); abrirEdicao(${J(id)})`); m.semTrava(); m.r(`ACOES["ficha-mais"]({ id: ${J(id)} })`); return m.html(); };
  let h = mais("a");
  assert.match(h, /data-acao="ficha-virar-tarefa" data-id="a"/);
  assert.match(h, /data-acao="virar-plano" data-id="a"/);
  m.preencher({});
  m.semTrava(); await m.r('ACOES["ficha-virar-tarefa"]({ id: "a" })');
  assert.match(m.html(), /<h2>Virar tarefa<\/h2>/);
  assert.match(m.html(), /id="vt-prazo"/);
  h = mais("b");
  assert.match(h, /data-acao="ficha-abrir-plano" data-id="b"/);
  m.r('fecharTodasAsFolhas(); voltarASoItem("b")');
  assert.equal(m.pl("p").estado, "em_voo", "o plano continua");
  h = mais("b");
  assert.doesNotMatch(h, /ficha-abrir-plano/, "o elo do item com o plano se cortou");
  assert.match(h, /data-acao="virar-plano" data-id="b"/);
});

test("mandar para Um dia pela Lista da ficha uma tarefa que veio de Filmes: volta para Filmes, com o aviso", async () => {
  const m = comFilmes(doFilme("t", { titulo: "Ver no cinema", lista: "proximas", hoje: HOJE }));
  m.r('abrirEdicao("t")');
  m.preencher({ "e-lista": "umdia" });
  assert.equal(await m.r('salvarItem("t")'), true);
  assert.deepEqual([m.it("t").lista, m.it("t").colecao, m.it("t").hoje], ["colecao", "f", null]);
  assert.equal(m.r("__brindes").pop(), "Voltou para Filmes.");
});

test("Lixo da ficha de um item de lista com itens dentro: a mesma pergunta e o mesmo resultado da folha do item; Cancelar volta para a ficha", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "pm", destino: "Maratona", estado: "em_voo", origem: "pl", escalas: [] }], itens: [
    doFilme("s", { titulo: "Breaking Bad" }),
    doFilme("t1", { titulo: "Temporada 1", dentroDe: "s", ordemLista: 1 }),
    doFilme("t2", { titulo: "Temporada 2", dentroDe: "s", ordemLista: 2 }),
    doFilme("e1", { titulo: "Episódio final", dentroDe: "t2", ordemLista: 1 }),
    doFilme("pl", { titulo: "Maratona", dentroDe: "s", ordemLista: 3, lista: "origem", plano: "pm", antes: { lista: "colecao", plano: null, escala: null } }),
    doFilme("u", { titulo: "Velejar", lista: "umdia", colecao: undefined, ordemLista: 1 }),
    doFilme("u1", { titulo: "Comprar o barco", lista: "umdia", colecao: undefined, dentroDe: "u", ordemLista: 1 }),
    doFilme("tf", { titulo: "Ver no cinema", lista: "proximas", ordemLista: 4 }),
    doFilme("tf1", { titulo: "Pipoca", dentroDe: "tf", ordemLista: 1 })] });
  m.r(`PV.cfg = ${J(FILMES)}`);
  const ach = id => ultimo(m, id);  // o que vai para o lixo sai de PV.itens: vale a ultima gravacao
  const lixo = id => { m.r(`fecharTodasAsFolhas(); abrirEdicao(${J(id)})`); m.semTrava(); m.r(`ACOES["ficha-mais"]({ id: ${J(id)} })`); m.semTrava(); m.r(`ACOES["lixo-ficha"]({ id: ${J(id)} })`); };
  lixo("s");
  assert.match(m.html(), /Mandar para o lixo “Breaking Bad” e 3 itens de dentro\? “Maratona” fica na lista: virou plano de voo\./);
  assert.equal(m.it("s").lista, "colecao", "só pergunta");
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual.id"), "s", "Cancelar volta para a ficha");
  lixo("s");
  m.semTrava(); m.r('ACOES["confirmar-ok"]({})');
  assert.deepEqual(["s", "t1", "t2", "e1"].map(id => ach(id).lista), ["lixo", "lixo", "lixo", "lixo"], "o item e os de dentro, em todos os níveis");
  assert.deepEqual(["t1", "t2", "e1"].map(id => ach(id).lixoCom), ["s", "s", "s"]);
  assert.deepEqual([m.it("pl").lista, m.r('listaArvore("f").pai.has("pl")'), m.r('itensDaLista("f").map(i => i.id)').includes("pl")], ["origem", false, true], "o plano fica na lista, na raiz");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").at(-1), "Foi para o lixo. O que virou plano ou processo ficou na lista.");
  m.r("__desfazer()");
  assert.deepEqual(m.r('dentroNaLista("s").map(i => i.id)'), ["t1", "t2", "e1", "pl"], "o Desfazer devolve a árvore");
  assert.equal(m.it("s").lista, "colecao");
  /* o item de Um dia com um item dentro: a mesma pergunta */
  lixo("u");
  assert.match(m.html(), /Mandar para o lixo “Velejar” e 1 item de dentro\?/);
  m.semTrava(); m.r('ACOES["confirmar-ok"]({})');
  assert.deepEqual([ach("u").lista, ach("u1").lista, ach("u1").lixoCom], ["lixo", "lixo", "u"]);
  /* a tarefa que veio da lista continua como sempre: só ela vai, sem pergunta, e o de dentro sobe para a raiz */
  lixo("tf");
  assert.equal(m.r("folhaAtual"), null, "sem pergunta");
  assert.deepEqual([ach("tf").lista, m.it("tf1").lista, m.r('listaArvore("f").pai.has("tf1")')], ["lixo", "colecao", false]);
});

test("ficha: item alheio sem botao de foto", () => {
  const m = comTarefas(tarefa("meu"), tarefa("alheio", { lista: "colecao", colecao: "l9" }));
  m.r('Cap.fotos = { upload: async () => ({ id: "x" }) }; PV.donoDe = new Map([["alheio", "u2"]])');
  m.r('abrirEdicao("meu")');
  assert.ok(m.html().includes('data-acao="ficha-anexar"'), "o meu tem o botao");
  m.r("fecharTodasAsFolhas()");
  m.r('abrirEdicao("alheio")');
  assert.ok(!m.html().includes('data-acao="ficha-anexar"'), "o alheio nao");
});

/* um item da lista Compras, de Bia, que eu aceitei (listas compartilhadas), e uma tarefa minha */
function comAlheio(mais = {}) {
  const m = comTarefas(tarefa("meu"), tarefa("alheio", Object.assign({ titulo: "Leite", lista: "colecao", colecao: "l9" }, mais)));
  m.r(`PV.compartilhamentos = [{ dono: "u2", lista: "l9", convidado: "u1", estado: "aceito", nome_lista: "Compras", ver: "tick", colunas: null, mudado: 1 }];
    PV.pessoas = new Map([["u2", { nome: "Bia", email: "bia@exemplo.com" }]]); PV.donoDe = new Map([["alheio", "u2"]])`);
  return m;
}
const acoesDoMais = (m, id) => { m.semTrava(); m.r(`ACOES["ficha-mais"]({ id: ${J(id)} })`); return [...m.html().matchAll(new RegExp(`data-acao="([^"]+)" data-id="${id}"`, "g"))].map(x => x[1]); };

test("ficha: item alheio mostra a lista como texto, sem o seletor, e o ⋯ so tem Virar tarefa e Lixo", () => {
  const m = comAlheio();
  m.r('abrirEdicao("alheio")');
  const h = m.html();
  assert.ok(!h.includes('id="e-lista"'), "sem o seletor de lista");
  assert.match(h, /<span class="rotulo">Lista<\/span>.*?<p>Compras · de Bia<\/p>/s);
  assert.deepEqual(acoesDoMais(m, "alheio"), ["ficha-virar-tarefa", "lixo-ficha"]);
  assert.match(m.html(), /Cria uma tarefa sua; o item continua na lista/);
  m.r('fecharTodasAsFolhas(); abrirEdicao("meu")');
  assert.ok(m.html().includes('id="e-lista"'), "a minha continua com o seletor");
  const minhas = acoesDoMais(m, "meu");
  for (const a of ["virar-plano", "virar-anotacao", "virar-processo", "lixo-ficha"]) assert.ok(minhas.includes(a), a);
  const n = comAlheio({ lista: "lixo", eraItem: true });
  n.r('abrirEdicao("alheio")');
  assert.deepEqual(acoesDoMais(n, "alheio"), ["restaurar"], "no lixo: volta para a lista; apagar de vez, so quem criou a lista");
});

test("ficha: o banco recusa o item alheio ao salvar: o item vivo volta a ser o que era e o recado aparece", async () => {
  const m = comAlheio();
  m.r(`{ const real = Banco.item; Banco.item = it => { if (PV.donoDe.has(it.id) && !itemComum(it)) throw new Error(CP_ITEM_ALHEIO); return real(it); }; }`);
  const antes = m.it("alheio");
  m.r('abrirEdicao("alheio")');
  m.preencher({ "e-titulo": "Leite desnatado" });
  assert.equal(await m.r('salvarItem("alheio", { lista: "proximas" })'), false);
  assert.deepEqual(m.it("alheio"), antes, "nada mudou no item vivo");
  assert.deepEqual(gravados(m, "alheio"), []);
  assert.deepEqual(m.r("__brindes"), ["Esse item é da lista de outra pessoa: ele não muda de lista."]);
  assert.equal(m.r("folhaAtual && folhaAtual.id"), "alheio", "a ficha continua aberta");
});

test("ficha: item alheio mostra fotos e anexos sem o tirar, e o toque em tirar e recusado", () => {
  const m = comAlheio({ fotos: ["u2/f1.png"], anexos: [{ caminho: "u2/doc.pdf", tipo: "application/pdf", nome: "doc.pdf" }] });
  m.r('abrirEdicao("alheio")');
  assert.match(m.html(), /Abrir doc.pdf/);
  assert.ok(!m.html().includes('data-acao="ficha-tirar"'), "sem o botao de tirar");
  m.semTrava(); m.r('ACOES["ficha-tirar"]({ k: "0" })');
  assert.deepEqual(m.r("[folhaAtual.E.fotos, folhaAtual.E.anexos.length]"), [["u2/f1.png"], 1]);
  assert.deepEqual(m.r("__brindes"), ["Só quem criou a lista muda isso."]);
});

/* ---------- Avisar antes (5.6) ---------- */
const SEG = "2027-01-18";  // segunda-feira; 10 dias antes = sexta, 08/01
const chip = (n, rotulo, ligado) => new RegExp(`data-acao="ficha-avisar" data-v="${n}" aria-pressed="${ligado}">${rotulo}<`);
const abrirComAvisos = (mais = {}) => { const m = comTarefas(tarefa("a", mais)); m.r('abrirEdicao("a")'); return m; };
const trechoDoAviso = h => h.slice(h.indexOf('id="e-avisar-trecho"'), h.indexOf('id="e-bloco-trecho"'));
function outroValor(m, v) {
  m.r('ACOES["ficha-avisar-outro"]({})');
  m.preencher({ "e-avisar-dias": v });
  m.r('ACOES["ficha-avisar-dias"]({})');
}

test("ficha abre igual com fxNovoEstado", () => {
  const m = abrirComAvisos({ dia: SEG, avisarAntes: [10] });
  const E = m.r('{ const x = fxNovoEstado(acharItem("a")); ({ lista: x.comoLista, ab: x.ab, avisar: x.avisar, blocoDia: x.blocoDia, blocoOutro: x.blocoOutro }) }');
  assert.deepEqual([E.lista, E.avisar, E.ab.avisar, E.blocoDia, E.blocoOutro], ["proximas", [10], [10], SEG, true]);
  assert.equal(m.r('fxDesenhar({ id: "a", E: fxNovoEstado(acharItem("a")) })'), m.html());
});

test("linha Avisar antes mostra 1 5 10", () => {
  const m = abrirComAvisos({ dia: SEG });
  const h = trechoDoAviso(m.html());
  assert.match(h, /<span class="rotulo">Avisar antes<\/span>.*?data-ajuda="avisarantes"/);
  assert.match(h, chip(1, "1 dia", false));
  assert.match(h, chip(5, "5 dias", false));
  assert.match(h, chip(10, "10 dias", false));
  assert.match(h, /data-acao="ficha-avisar-outro"[^>]*>\+ outro</);
  assert.doesNotMatch(h, /id="e-avisar-dias"| antes: | disabled/);
  assert.ok(m.r('AJUDA.avisarantes[1].length > 40'));
});

test("escolher 10 mostra quando toca", () => {
  const m = abrirComAvisos({ dia: SEG });
  m.r('ACOES["ficha-avisar"]({ v: "10" })');
  assert.match(m.html(), chip(10, "10 dias", true));
  assert.match(m.html(), />10 dias antes: sex, 08\/01 às 09:00</);
  m.r('ACOES["ficha-avisar"]({ v: "1" })');
  assert.match(m.html(), />10 dias antes: [^<]*<\/p><p class="sub">1 dia antes: dom, 17\/01 às 09:00</, "o maior primeiro");
  m.r('ACOES["ficha-avisar"]({ v: "10" })');
  assert.doesNotMatch(m.html(), /10 dias antes/);
  // um momento que ja passou
  const n = abrirComAvisos({ prazo: "2026-12-15T18:30" });
  n.r('ACOES["ficha-avisar"]({ v: "10" })');
  assert.match(n.html(), />10 dias antes: sáb, 05\/12 às 18:30 \(já passou: aparece no Hoje\)</);
});

test("outro valor vira chip escolhido", () => {
  const m = abrirComAvisos({ dia: SEG });
  m.r('ACOES["ficha-avisar-outro"]({})');
  assert.match(m.html(), /<form class="rapido" data-form="ficha-avisar-dias"[^>]*><input type="number" id="e-avisar-dias" min="1" max="365" inputmode="numeric"/);
  assert.match(m.html(), /data-acao="ficha-avisar-dias">OK</);
  m.preencher({ "e-avisar-dias": "17" });
  m.r('FORMS["ficha-avisar-dias"]()');  // o Enter
  assert.match(m.html(), chip(17, "17 dias", true));
  assert.match(m.html(), />17 dias antes: sex, 01\/01 às 09:00</);
  assert.doesNotMatch(m.html(), /id="e-avisar-dias"/, "o campo fecha");
  assert.ok(m.html().indexOf('data-v="10" aria-pressed') < m.html().indexOf('data-v="17" aria-pressed'), "em ordem");
});

test("sem data a linha fica desligada", () => {
  const m = abrirComAvisos();
  let h = trechoDoAviso(m.html());
  assert.equal((h.match(/class="pilula"[^>]* disabled>/g) || []).length, 4, "os tres e o + outro");
  assert.match(h, /Ponha um dia, um lembrete ou um prazo para avisar antes\./);
  // o prazo digitado liga a linha, sem refazer a folha
  m.preencher({ "e-prazo": SEG });
  m.noDocumento("change", { target: { id: "e-prazo", value: SEG } });
  h = m.el("e-avisar-trecho").innerHTML;
  assert.match(h, chip(10, "10 dias", false));
  assert.doesNotMatch(h, /disabled|Ponha um dia/);
  m.preencher({ "e-prazo": SEG, "e-prazo-hora": "15:00" });
  m.noDocumento("change", { target: { id: "e-prazo-hora", value: "15:00" } });
  assert.equal(m.r("folhaAtual.E.prazoHora"), "15:00");
});

test("sexto valor recusa", () => {
  const m = abrirComAvisos({ dia: SEG, avisarAntes: [20, 15, 10, 5, 1] });
  outroValor(m, "30");
  assert.equal(m.r("__brindes").pop(), "No máximo 5 avisos por tarefa.");
  assert.deepEqual(m.r("folhaAtual.E.avisar"), [20, 15, 10, 5, 1]);
  for (const v of ["0", "366", "1.5", ""]) {
    outroValor(m, v);
    assert.equal(m.r("__brindes").pop(), "Use de 1 a 365 dias.", v);
  }
  assert.deepEqual(m.r("folhaAtual.E.avisar"), [20, 15, 10, 5, 1]);
});

test("salvar grava avisarAntes ordenado", async () => {
  const m = abrirComAvisos({ dia: SEG });
  m.r('ACOES["ficha-avisar"]({ v: "1" }); ACOES["ficha-avisar"]({ v: "10" })');
  outroValor(m, "17");
  await m.r('salvarItem("a")');
  assert.deepEqual(ultimo(m, "a").avisarAntes, [17, 10, 1]);
  // tirar todos grava null; nao mexer deixa como esta
  m.r('abrirEdicao("a"); for (const v of ["17", "10", "1"]) ACOES["ficha-avisar"]({ v })');
  await m.r('salvarItem("a")');
  assert.equal(ultimo(m, "a").avisarAntes, null);
});

test("tirar a data no salvar tira os avisos", async () => {
  const m = abrirComAvisos({ dia: SEG, avisarAntes: [10] });
  m.preencher({ "e-dia": "" });
  await m.r('salvarItem("a")');
  assert.deepEqual([ultimo(m, "a").dia, ultimo(m, "a").avisarAntes], [null, null]);
});

test("mudar so o aviso numa repeticao pergunta esta ou proximas", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210"); ACOES["ficha-avisar"]({ v: "10" })');
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  assert.deepEqual(gravados(m, "r-s1-20261210"), []);
  assert.match(m.html(), /Mudar só esta ou esta e as próximas\?/);
  m.semTrava(); m.r('ACOES["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261210").avisarAntes, m.it("r-s1-20270110").avisarAntes, m.r('PV.cfg["serie.s1"].modelo.avisarAntes')], [[10], [10], [10]]);
  assert.ok(!m.it("r-s1-20261110").avisarAntes, "a anterior fica como estava");
});

test("dica da repeticao semanal", () => {
  const m = abrirComAvisos({ dia: SEG, avisarAntes: [10] });
  assert.doesNotMatch(m.html(), /Com esta repetição/);
  m.r('ACOES["ficha-repetir"]({ v: "semana" })');
  assert.match(trechoDoAviso(m.html()), /Com esta repetição, avisos de 7 dias ou mais só aparecem no Hoje, sem tocar\./);
});

test("comoLista desenha a ficha como a lista pre-escolhida", () => {
  const m = comTarefas(tarefa("a", { lista: "entrada", dia: SEG }));
  const h = m.r('{ const it = acharItem("a"); fxDesenhar({ id: "a", E: fxNovoEstado(it, Object.assign({}, it, { lista: "referencia" })) }) }');
  assert.match(h, /<span class="dobra-titulo">Pasta/);
  assert.doesNotMatch(h, /<span class="dobra-titulo">(Quando|Ligações|Onde e quanto)/);
  assert.match(h, /<option value="referencia" selected>/);
  assert.equal(m.r('{ const it = acharItem("a"); fxNovoEstado(it, Object.assign({}, it, { lista: "referencia" })).ab.lista }'), "entrada", "o salvar compara com o que a tarefa e");
});

test("texto passa por esc", () => {
  const m = abrirComAvisos({ titulo: RUIM, dia: SEG, avisarAntes: [10] });
  assert.match(trechoDoAviso(m.html()), />10 dias antes: sex, 08\/01 às 09:00</);
  assert.ok(!m.html().includes("<img src=x"));
  assert.match(m.html(), /&quot;&gt;&lt;img src=x onerror=1&gt;/);
});

test("agente de IA escolhido e ainda nao salvo: a secao aparece e o salvar marca", async () => {
  const m = comTarefas(tarefa("a", { lista: "entrada" }));
  m.r(`{ const it = acharItem("a"), E = fxNovoEstado(it, Object.assign({}, it, { lista: "proximas", ia: { estado: "mandar", agente: "Claude", link: "", pedido: "Fazer isso" } }));
    const f = { E, id: "a", cheia: true }; f.desenhar = () => fxDesenhar(f); abrirFolha(f); }`);
  assert.match(m.html(), /id="e-ia-agente" value="Claude"/);
  await m.r('salvarItem("a")');
  const g = ultimo(m, "a");
  assert.deepEqual([g.lista, g.ia.estado, g.ia.agente, g.ia.pedido], ["proximas", "mandar", "Claude", "Fazer isso"]);
});

test("aviso passado com a data a frente aparece no Hoje", () => {
  const m = abrirComAvisos({ dia: "2026-12-15", avisarAntes: [10] });
  assert.match(m.html(), />10 dias antes: sáb, 05\/12 às 09:00 \(já passou: aparece no Hoje\)</);
});

test("aviso passado com a data hoje so diz ja passou", () => {
  for (const [dia, linha] of [[HOJE, "qua, 09/12"], ["2026-12-08", "seg, 07/12"]]) {  // hoje e no passado
    const m = abrirComAvisos({ dia, avisarAntes: [1] });
    assert.match(m.html(), new RegExp(`>1 dia antes: ${linha} às 09:00 \\(já passou\\)<`), dia);
    assert.doesNotMatch(m.html(), /aparece no Hoje\)/, dia);
  }
});

test("tirar a data desta e valer para as proximas leva os avisos escolhidos", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210"); ACOES["ficha-avisar"]({ v: "10" }); ACOES["ficha-avisar"]({ v: "1" })');
  m.preencher({ "e-prazo": "" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  m.semTrava(); m.r('ACOES["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261210").prazo, m.it("r-s1-20261210").avisarAntes || null], [null, null], "esta, sem data, fica sem aviso");
  assert.deepEqual([m.it("r-s1-20270110").avisarAntes, m.r('PV.cfg["serie.s1"].modelo.avisarAntes')], [[10, 1], [10, 1]]);
});
