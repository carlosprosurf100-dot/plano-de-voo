// A triagem em cartoes (src/triagem.js): um item por vez, "N de M", a pergunta "E uma acao?", o passo 2 minimo
// de cada escolha, Mais detalhes, e a celebracao quando a caixa esvazia.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 10, 0).getTime();  // 11/12/2026
const entrada = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "entrada", plano: null, escala: null }, mais);
const caixa = (...ids) => carregar({ agoraEm: AGORA, itens: ids.map(id => entrada(id)) });
const espiar = m => m.r(`var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, o && o.texto, __gravou.length]); };
  var __timer = []; var iniciarTimer = (...a) => { __timer.push(a); };`);

test("abrirTriagem: cartao do mais antigo, N de M, a pergunta e as duas colunas; o titulo passa por esc", () => {
  const m = carregar({ agoraEm: AGORA, itens: [entrada("velho", { titulo: RUIM, nota: "nota " + RUIM, fotos: ["dono/f.png"], origem: "voz", criado: AGORA - 864e5 }), entrada("novo", { criado: AGORA })] });
  m.r("procTriar = undefined; abrirTriagem()");  // como antes de a parte de processos existir (telas-processos.js)
  const h = m.html();
  assert.equal(m.r("folhaAtual.cheia"), true);
  assert.match(h, /1 de 2/);
  assert.match(h, /id="t-titulo"/);
  assert.ok(!h.includes("<img src=x") && h.includes("&quot;&gt;&lt;img src=x"), "titulo e nota escapados no cartao");
  assert.match(h, /data-foto="dono\/f.png"/, "a foto grande");
  assert.match(h, /voz · há 1 dia/);
  assert.match(h, /É uma ação\?/);
  for (const o of ["anotacao", "lista", "lixo", "ja", "proxima", "esperar", "agendar", "importante", "plano", "ia"]) assert.match(h, new RegExp(`data-acao="tri" data-o="${o}"`), o);
  assert.ok(!h.includes('data-o="processo"'), "sem a parte de processos, sem a opcao");
  assert.ok(!h.includes('data-o="umdia"'), "Um dia mora dentro de Numa lista");
  assert.match(h, /data-acao="tri-mais"/);
  assert.match(h, /data-acao="tri-pular"/);
  assert.ok(!/\p{Extended_Pictographic}/u.test(h));
});

test("a opcao Processo aparece quando procTriar existe e passa o item para ele", () => {
  const m = caixa("a", "b");
  m.r("var __proc = []; var procTriar = id => __proc.push(id); abrirTriagem()");
  assert.match(m.html(), /data-acao="tri" data-o="processo"/);
  m.r('triar("processo", "a")');
  assert.deepEqual(m.r("__proc"), ["a"]);
  assert.match(m.html(), /Item b/, "a triagem segue para o proximo");
});

test("abrirTriagem(id) comeca pelo item pedido; o toque na ficha da Entrada faz o mesmo", () => {
  const m = caixa("a", "b", "c");
  m.r('ACOES.triar({ id: "b" })');
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  assert.match(m.html(), /1 de 3/);
});

test("esperar: o passo 2 pede de quem; confirmar grava aguardando com quem", () => {
  const m = caixa("a", "b");
  espiar(m);
  m.r('abrirTriagem(); triar("esperar", "a")');
  assert.match(m.html(), /id="t-quem"/);
  assert.match(m.html(), /data-acao="tri-ok"/);
  assert.match(m.html(), /data-acao="tri-voltar"/);
  m.preencher({ "t-quem": "Contador" });
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  assert.deepEqual([m.it("a").lista, m.it("a").quem], ["aguardando", "Contador"]);
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  assert.match(m.html(), /2 de 2/);
  assert.deepEqual(m.r("__celebrou"), [], "ainda ha item na caixa");
});

test("importante: 500 milhas, prazo de hoje + 3 e proximas, na hora", () => {
  const m = caixa("a", "b");
  m.r('triar("importante", "a")');
  assert.deepEqual([m.it("a").milhas, m.it("a").prazo, m.it("a").lista], [500, "2026-12-14", "proximas"]);
});

test("faço já: liga o timer de 2 minutos e poe o item no hoje (o titulo editado, numa linha so)", () => {
  const m = caixa("a", "b");
  espiar(m);
  m.r("abrirTriagem()");
  m.preencher({ "t-titulo": "Responder\n  o Pedro " });
  m.r('triar("ja", "a")');
  assert.deepEqual(m.r("__timer"), [[2, "Responder o Pedro", "a"]]);
  assert.deepEqual([m.it("a").lista, m.it("a").hoje, m.it("a").titulo], ["proximas", "2026-12-11", "Responder o Pedro"]);
});

test("anotacao: o passo 2 escolhe a pasta pelas rotas; confirmar grava referencia na pasta", () => {
  const m = carregar({ agoraEm: AGORA, itens: [entrada("a", { hoje: "2026-12-11", prazo: "2026-12-20" }), entrada("b")] });
  m.r('Banco.cfg({ "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex", nome: "Exames" }] } })');
  m.r('abrirTriagem(); triar("anotacao", "a")');
  assert.match(m.html(), /data-acao="tri-pasta" data-rota="saude"/);
  m.r('ACOES["tri-pasta"]({ rota: "saude", sub: "" })');
  assert.match(m.html(), /data-acao="tri-pasta" data-rota="saude" data-sub="ex"/, "as subcategorias da rota escolhida");
  m.r('ACOES["tri-pasta"]({ rota: "saude", sub: "ex" })');
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  const a = m.it("a");
  assert.deepEqual([a.lista, a.rota, a.sub, a.hoje, a.prazo], ["referencia", "saude", "ex", null, null]);
});

/* o item no lixo sai de PV.itens (fica so no arquivo): o que foi gravado por ultimo diz como ele ficou */
const gravado = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).at(-1)[1]`);

test("lixo, um dia e proxima ação (com lugares)", () => {
  const m = caixa("a", "b", "c", "d");
  m.r('triar("lixo", "a"); triar("umdia", "b")');
  assert.equal(gravado(m, "a").lista, "lixo");
  assert.equal(m.it("b").lista, "umdia");
  assert.equal(m.r("__brindes.at(-1)"), "Guardado em Um dia.", "Um dia (o atalho de Numa lista) tambem avisa, com Desfazer");
  m.r("__desfazer()");
  assert.equal(m.it("b").lista, "entrada");
  assert.equal(gravado(m, "a").lista, "lixo", "o Desfazer de b nao mexe no a");
  m.r('triar("proxima", "c")');
  assert.match(m.html(), /data-acao="tri-ctx" data-v="pc"/);
  m.r('ACOES["tri-ctx"]({ v: "pc" }); ACOES["tri-ctx"]({ v: "rua" }); ACOES["tri-ctx"]({ v: "pc" })');
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  assert.deepEqual([m.it("c").lista, m.it("c").contextos], ["proximas", ["rua"]]);
});

test("o lixo da triagem tem desfazer: o item volta para a entrada", () => {
  const m = caixa("a", "b");
  m.r('triar("lixo", "a")');
  m.r("__desfazer()");
  assert.equal(m.it("a").lista, "entrada");
});

test("agendar: so o dia vira dia; dia e hora viram lembrete; sem dia nao grava", () => {
  const m = caixa("a", "b", "c");
  m.r('triar("agendar", "a")');
  assert.match(m.html(), /id="t-dia"/);
  assert.match(m.html(), /id="t-hora"/);
  m.preencher({ "t-dia": "", "t-hora": "" });
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  assert.equal(m.it("a").lista, "entrada");
  assert.match(m.r("__brindes.at(-1)"), /dia/);
  m.preencher({ "t-dia": "2026-12-20", "t-hora": "" });
  m.r('ACOES["tri-ok"]({})');
  assert.deepEqual([m.it("a").lista, m.it("a").dia, m.it("a").quando], ["proximas", "2026-12-20", null]);
  m.r('triar("agendar", "b")');
  m.preencher({ "t-dia": "2026-12-21", "t-hora": "09:30" });
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  assert.deepEqual([m.it("b").lista, m.it("b").quando, m.it("b").dia], ["proximas", "2026-12-21T09:30", null]);
});

test("para um agente de IA: aguardando o Claude, ainda para mandar (a linha oferece Copiar pedido)", () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  assert.match(m.html(), /<textarea id="t-pedido"[^>]*>Item a<\/textarea>/);
  m.preencher({ "t-pedido": "Resumir o contrato" });
  m.semTrava();
  m.r('ACOES["tri-ok"]({})');
  const a = m.it("a");
  assert.deepEqual([a.lista, a.quem, a.ia.agente, a.ia.pedido, a.ia.estado], ["aguardando", "Claude", "Claude", "Resumir o contrato", "mandar"]);
  assert.ok(m.r('iaAberta(PV.itens.get("a"))'), "continua na aba Com IA");
  assert.match(m.r('iaBotoes(PV.itens.get("a"))'), /data-acao="ia-copiar"/, "o pedido pode sair do app");
});

test("triar com o id de outro item nao leva para ele o titulo do cartao que esta na tela", () => {
  const m = caixa("a", "b", "c");
  m.r("abrirTriagem()");
  m.preencher({ "t-titulo": "Ligar para a Ana" });  // o cartao de a, editado e nao gravado
  m.r('triar("umdia", "c")');
  assert.deepEqual([m.it("c").titulo, m.it("c").lista], ["Item c", "umdia"]);
  assert.equal(m.it("a").titulo, "Item a");
  m.preencher({ "t-titulo": "Ligar para a Ana" });
  m.r('triar("esperar", "b")');
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/, "o passo 2 mostra o titulo do item escolhido");
  m.preencher({ "t-quem": "Ana" });
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  assert.deepEqual([m.it("b").titulo, m.it("b").lista, m.it("b").quem], ["Item b", "aguardando", "Ana"]);
});

test("virar plano: sem a tela de planos ainda, guarda como proxima e avisa", () => {
  const m = caixa("a", "b");
  m.r("virarPlano = undefined; abrirAssistente = undefined");  // como antes da tela de planos (Task 9)
  m.r('triar("plano", "a")');
  assert.equal(m.it("a").lista, "proximas");
  assert.match(m.r("__brindes.at(-1)"), /plano/i);
  m.r('var __plano = []; var virarPlano = id => __plano.push(id); triar("plano", "b")');
  assert.deepEqual(m.r("__plano"), ["b"]);
  assert.equal(m.it("b").lista, "entrada", "com a tela de planos, o item so sai da entrada quando o plano decolar");
});

test("a ultima da fila celebra 'Caixa vazia, mente limpa', depois de gravar", () => {
  const m = caixa("a", "b");
  espiar(m);
  m.r('abrirTriagem(); triar("umdia", "a")');
  assert.deepEqual(m.r("__celebrou"), []);
  m.r('triar("lixo", "b")');
  const c = m.r("__celebrou");
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].slice(0, 2), [m.r("NIVEIS.entrada"), "Caixa vazia, mente limpa"]);
  assert.ok(c[0][2] >= 2, "a celebracao vem depois do Banco.item");
  assert.match(m.html(), /Caixa vazia, mente limpa/);
  assert.match(m.html(), /2 itens/);
});

test("pular passa para o proximo sem gravar; o pulado volta no fim da fila", () => {
  const m = caixa("a", "b");
  m.r("abrirTriagem()");
  m.semTrava();
  m.r('ACOES["tri-pular"]({})');
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  assert.equal(m.r("__gravou.length"), 0);
  m.semTrava();
  m.r('ACOES["tri-pular"]({})');
  assert.match(m.html(), /id="t-titulo"[^>]*>Item a<\/textarea>/);
});

test("Mais detalhes guarda a escolha, abre a ficha e, ao fechar, a triagem esta no proximo", () => {
  const m = caixa("a", "b");
  m.r('var __editou = []; var abrirEdicao = id => { __editou.push(id); abrirFolha({ desenhar: () => "<p>ficha " + id + "</p>" }); }');
  m.r('abrirTriagem(); triar("esperar", "a")');
  m.preencher({ "t-quem": "Ana" });
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  assert.deepEqual([m.it("a").lista, m.it("a").quem], ["aguardando", "Ana"]);
  assert.deepEqual(m.r("__editou"), ["a"]);
  assert.match(m.html(), /ficha a/);
  m.r("fecharFolha()");
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  assert.match(m.html(), /2 de 2/);
});

test("Mais detalhes no primeiro passo so abre a ficha; o item nao sai da entrada", () => {
  const m = caixa("a", "b");
  m.r('var __editou = []; var abrirEdicao = id => { __editou.push(id); }; abrirTriagem()');
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  assert.deepEqual(m.r("__editou"), ["a"]);
  assert.equal(m.it("a").lista, "entrada");
});

test("voltar do passo 2 mantem o titulo editado; item decidido em outro aparelho nao recebe a escolha", () => {
  const m = caixa("a", "b");
  m.r("abrirTriagem()");
  m.preencher({ "t-titulo": "Ligar para a Ana" });
  m.r('triar("esperar", "a")');
  m.semTrava();
  m.r('ACOES["tri-voltar"]({})');
  assert.match(m.html(), /id="t-titulo"[^>]*>Ligar para a Ana<\/textarea>/);
  assert.match(m.html(), /É uma ação\?/);
  m.r('var x = PV.itens.get("a"); x.lista = "proximas"');
  m.r('triar("lixo", "a")');
  assert.equal(m.it("a").lista, "proximas");
  assert.match(m.r("__brindes.at(-1)"), /outro aparelho/);
});

test("abrir a triagem com a caixa vazia mostra Pista livre; toda ajuda da triagem existe", () => {
  const m = carregar();
  m.r("abrirTriagem()");
  assert.match(m.html(), /Nada esperando decisão/);
  const m2 = caixa("a", "b", "c", "d", "e", "f");
  m2.r('var procTriar = () => {}; abrirTriagem()');
  const usadas = [...m2.html().matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]);
  for (const [o, id] of [["esperar", "a"], ["agendar", "b"], ["anotacao", "c"], ["proxima", "d"], ["ia", "e"], ["lista", "f"]]) {
    m2.r(`triar(${J(o)}, ${J(id)})`);
    usadas.push(...[...m2.html().matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]));
    m2.semTrava();
    m2.r('ACOES["tri-voltar"]({})');
  }
  for (const k of new Set(usadas)) assert.ok(m2.r(`Array.isArray(AJUDA[${J(k)}])`), k);
  assert.ok(usadas.includes("eacao") && usadas.includes("maisdetalhes") && usadas.includes("numalista"));
});

/* ---------- Numa lista (Listas): substitui o Um dia ---------- */
test("triagem: Numa lista substitui Um dia, abre as listas com Um dia primeiro, guarda e segue para o próximo, com Desfazer", () => {
  const m = caixa("a", "b", "c");
  espiar(m);
  m.r(`PV.cfg = { "lista.f": { nome: "Filmes", ordem: 1, criada: 1 }, "lista.r": { nome: ${J(RUIM)}, ordem: 2, criada: 1 }, "lista.umdia": { ordem: 9 } }`);
  m.r("abrirTriagem()");
  assert.match(m.html(), /data-acao="tri" data-o="lista"><svg[^]*?<b>Numa lista<\/b>/);
  m.r('triar("lista")');
  const h = m.html();
  assert.match(h, /<h3>Numa lista<\/h3>/);
  assert.match(h, /data-ajuda="numalista"/);
  const ordem = [...h.matchAll(/data-acao="tri-lista" data-lista="([^"]+)"/g)].map(x => x[1]);
  assert.deepEqual(ordem, ["umdia", "f", "r"], "Um dia primeiro, mesmo depois das outras na fileira");
  assert.ok(!h.includes("<img src=x") && h.includes("&quot;&gt;&lt;img src=x"), "o nome da lista passa por esc");
  assert.ok(!h.includes('data-acao="tri-ok"'), "tocar na lista ja guarda: sem Confirmar");
  assert.match(h, /data-acao="tri-voltar"/);
  m.preencher({ "t-titulo": "Interestelar (2014)" });  // o texto do cartao, mudado ali
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "f" })');
  const a = m.it("a");
  assert.deepEqual([a.lista, a.colecao, a.titulo], ["colecao", "f", "Interestelar (2014)"]);
  assert.equal(m.r("__brindes.at(-1)"), "Guardado em Filmes.");
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/, "segue para o proximo");
  assert.match(m.html(), /É uma ação\?/);
  m.r("__desfazer()");
  assert.deepEqual([m.it("a").lista, m.it("a").titulo, "colecao" in m.it("a")], ["entrada", "Item a", false], "o Desfazer devolve para a caixa, com o texto de antes");
  // Um dia pela lista
  m.preencher({});
  m.r('triar("lista", "b")');
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "umdia" })');
  assert.equal(m.it("b").lista, "umdia");
  assert.equal(m.r("__brindes.at(-1)"), "Guardado em Um dia.");
  // a lista apagada em outro aparelho enquanto a folha estava aberta: avisa e nada muda
  m.r('triar("lista", "c"); PV.cfg = Object.assign({}, PV.cfg, { "lista.f": null })');
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "f" })');
  assert.equal(m.it("c").lista, "entrada");
  assert.equal(m.r("__brindes.at(-1)"), "Essa lista não existe mais.");
  assert.ok(!m.html().includes('data-lista="f"'), "a folha mostra as listas de agora");
  // a ultima da caixa celebra, depois de gravar
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "umdia" })');
  assert.equal(m.r("__celebrou").length, 0, "ainda tem o a");
  m.r('triar("lista", "a")');
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "umdia" })');
  assert.equal(m.r("__celebrou").length, 1);
});

test("triagem: o item com data não vai para uma lista de itens (sem data); para Um dia, vai", () => {
  const m = carregar({ agoraEm: AGORA, itens: [entrada("a", { dia: "2026-12-20" }), entrada("b", { quando: "2026-12-20T09:00" })] });
  m.r('PV.cfg = { "lista.f": { nome: "Filmes", ordem: 1, criada: 1 } }');
  m.r('triar("lista", "a")');
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "f" })');
  assert.equal(m.it("a").lista, "entrada");
  assert.match(m.r("__brindes.at(-1)"), /Um item de lista não tem data/);
  m.semTrava();
  m.r('ACOES["tri-lista"]({ lista: "umdia" })');
  assert.deepEqual([m.it("a").lista, m.it("a").dia], ["umdia", "2026-12-20"], "Um dia, como antes");
});
