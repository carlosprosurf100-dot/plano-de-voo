// A triagem em cartoes (src/triagem.js): um item por vez, "N de M", a pergunta "E uma acao?", o passo 2 minimo
// de anotacao e lista, a ficha inteira dentro da triagem, e a celebracao quando a caixa esvazia.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 10, 0).getTime();  // 11/12/2026
const entrada = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "entrada", plano: null, escala: null }, mais);
const caixa = (...ids) => carregar({ agoraEm: AGORA, itens: ids.map(id => entrada(id)) });
const espiar = m => m.r(`var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, o && o.texto, __gravou.length]); };
  var __timer = []; var iniciarTimer = (...a) => { __timer.push(a); };`);
/* o Salvar e proximo da ficha que a triagem hospeda */
const salvar = async m => { m.semTrava(); assert.equal(await m.r("salvarItem(folhaAtual.id)"), true); };
/* as gravacoes do item `id` */
const gravacoes = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).length`);
const folha = m => m.r("({ E: folhaAtual.E ? { lista: folhaAtual.E.comoLista, quem: folhaAtual.E.quem, milhas: folhaAtual.E.milhas, prazo: folhaAtual.E.prazo } : null, id: folhaAtual.id || null, passo: folhaAtual.Tr.passo, atual: folhaAtual.Tr.atual, n: pilhaDeFolhas.length })");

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

test("esperar: a ficha pede de quem; salvar grava aguardando com quem", async () => {
  const m = caixa("a", "b");
  espiar(m);
  m.r('abrirTriagem(); triar("esperar", "a")');
  m.preencher({ "e-quem": "Contador" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").quem], ["aguardando", "Contador"]);
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  assert.match(m.html(), /2 de 2/);
  assert.deepEqual(m.r("__celebrou"), [], "ainda ha item na caixa");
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

test("lixo, um dia e proxima ação (com lugares)", async () => {
  const m = caixa("a", "b", "c", "d");
  m.r('triar("lixo", "a"); triar("umdia", "b")');
  assert.equal(gravado(m, "a").lista, "lixo");
  assert.equal(m.it("b").lista, "umdia");
  assert.equal(m.r("__brindes.at(-1)"), "Guardado em Um dia.", "Um dia (o atalho de Numa lista) tambem avisa, com Desfazer");
  m.r("__desfazer()");
  assert.equal(m.it("b").lista, "entrada");
  assert.equal(gravado(m, "a").lista, "lixo", "o Desfazer de b nao mexe no a");
  m.r('triar("proxima", "c")');
  assert.match(m.html(), /data-acao="ficha-ctx" data-v="pc"/);
  m.r('ACOES["ficha-ctx"]({ v: "pc" }); ACOES["ficha-ctx"]({ v: "rua" }); ACOES["ficha-ctx"]({ v: "pc" })');
  await salvar(m);
  assert.deepEqual([m.it("c").lista, m.it("c").contextos], ["proximas", ["rua"]]);
});

test("o lixo da triagem tem desfazer: o item volta para a entrada", () => {
  const m = caixa("a", "b");
  m.r('triar("lixo", "a")');
  m.r("__desfazer()");
  assert.equal(m.it("a").lista, "entrada");
});

test("agendar: so o dia vira dia; o lembrete vira quando", async () => {
  const m = caixa("a", "b", "c");
  m.r('triar("agendar", "a")');
  m.preencher({ "e-dia": "2026-12-20" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").dia, m.it("a").quando || null], ["proximas", "2026-12-20", null]);
  m.r('triar("agendar", "b")');
  m.preencher({ "e-quando": "2026-12-21T09:30" });
  await salvar(m);
  assert.deepEqual([m.it("b").lista, m.it("b").quando], ["proximas", "2026-12-21T09:30"]);
});

test("para um agente de IA: aguardando o Claude, ainda para mandar (a linha oferece Copiar pedido)", async () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  m.preencher({ "e-ia-agente": "Claude", "e-ia-link": "", "e-ia-pedido": "Resumir o contrato" });
  await salvar(m);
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
  assert.match(m.html(), /id="e-titulo"[^>]*>Item b<\/textarea>/, "a ficha mostra o titulo do item escolhido");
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



test("voltar do passo 2 mantem o titulo editado; item decidido em outro aparelho nao recebe a escolha", () => {
  const m = caixa("a", "b");
  m.r("abrirTriagem()");
  m.preencher({ "t-titulo": "Ligar para a Ana" });
  m.r('triar("anotacao", "a")');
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
    m2.r('ACOES[folhaAtual.E ? "tri-ficha-voltar" : "tri-voltar"]({})');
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

/* ---------- a ficha inteira dentro da triagem ---------- */
test("proxima abre a ficha pre-preenchida", () => {
  const m = caixa("a", "b");
  m.r("abrirTriagem()");
  m.preencher({ "t-titulo": "Ligar para a Ana" });
  m.r('ACOES.tri({ o: "proxima" })');  // sem a trava: abrir a ficha nao grava
  const f = folha(m);
  assert.deepEqual([f.E.lista, f.id, f.n], ["proximas", "a", 1]);
  assert.deepEqual([m.it("a").lista, m.it("a").titulo], ["entrada", "Item a"]);
  assert.equal(m.r("__gravou.length"), 0);
  const h = m.html();
  assert.match(h, /id="e-titulo"[^>]*>Ligar para a Ana<\/textarea>/);
  assert.match(h, /<h2>Triagem<\/h2>[^]*1 de 2/);
  assert.match(h, /<option value="proximas" selected>/);
  assert.match(h, /data-acao="tri-ficha-voltar"[^]*data-acao="ficha-mais"[^]*data-acao="concluir"[^]*data-acao="salvar-item"[^>]*>Salvar e próximo</);
});

test("agendar abre Quando com foco no dia", () => {
  const m = caixa("a");
  m.r('var __foco = []; { const real = redesenharFolha; redesenharFolha = s => { __foco.push(s); return real(s); }; } triar("agendar", "a")');
  assert.equal(m.r("__foco.at(-1)"), "#e-dia");
  assert.match(m.html(), /<details class="dobra" id="fx-quando-a" open>/);
});

test("esperar abre Ligacoes com Aguardando", () => {
  const m = caixa("a");
  m.r('var __foco = []; { const real = redesenharFolha; redesenharFolha = s => { __foco.push(s); return real(s); }; } triar("esperar", "a")');
  assert.equal(folha(m).E.lista, "aguardando");
  assert.equal(m.r("__foco.at(-1)"), "#e-quem");
  assert.match(m.html(), /<details class="dobra" id="fx-ligacoes-a" open>/);
});

test("importante abre a ficha com 500 milhas e prazo em 3 dias", async () => {
  const m = caixa("a", "b");
  m.r('abrirTriagem(); ACOES.tri({ o: "importante" })');
  const f = folha(m);
  assert.deepEqual([f.E.lista, f.E.milhas, f.E.prazo], ["proximas", 500, "2026-12-14"]);
  assert.equal(m.r("__gravou.length"), 0);
  await salvar(m);
  assert.deepEqual([m.it("a").milhas, m.it("a").prazo, m.it("a").lista, !!m.it("a").hoje, !!m.it("a").sapo], [500, "2026-12-14", "proximas", false, false]);
});

test("ia abre a ficha com o pedido do Claude", () => {
  const m = carregar({ agoraEm: AGORA, itens: [entrada("a", { nota: "o de 2026" })] });
  m.r('var __foco = []; { const real = redesenharFolha; redesenharFolha = s => { __foco.push(s); return real(s); }; } triar("ia", "a")');
  assert.equal(m.r("__foco.at(-1)"), "#e-ia-pedido");
  assert.match(m.html(), /<details class="ia-ficha" open>/, "o pedido a vista");
  assert.match(m.html(), /id="e-ia-agente" value="Claude"/);
  assert.match(m.html(), /<textarea id="e-ia-pedido"[^>]*>Item a\n\no de 2026<\/textarea>/);
  assert.deepEqual([folha(m).E.lista, folha(m).E.quem], ["aguardando", "Claude"]);
  assert.equal(m.r("__gravou.length"), 0);
});

test("salvar e proximo grava uma vez e passa ao proximo", () => {
  const m = caixa("a", "b", "c");
  m.r('triar("proxima", "a")');
  m.semTrava();
  m.r('ACOES["salvar-item"]({ id: "a" })');
  assert.equal(gravacoes(m, "a"), 1);
  assert.equal(m.r("__gravou.length"), 1);
  const f = folha(m);
  assert.deepEqual([f.atual, f.E, f.id, f.passo], ["b", null, null, "raiz"]);
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
});

test("salvar a ultima celebra", async () => {
  const m = caixa("a");
  espiar(m);
  m.r('triar("proxima", "a")');
  await salvar(m);
  const c = m.r("__celebrou");
  assert.equal(c.length, 1);
  assert.deepEqual(c[0], [m.r("NIVEIS.entrada"), "Caixa vazia, mente limpa", 1]);
  assert.match(m.html(), /Caixa vazia, mente limpa/);
});

test("voltar nao grava nada", () => {
  const m = caixa("a", "b");
  m.r('triar("importante", "a")');
  m.preencher({ "e-titulo": "Ligar para a Ana" });
  m.r('ACOES["tri-ficha-voltar"]({})');
  assert.equal(m.r("__gravou.length"), 0);
  const f = folha(m);
  assert.deepEqual([f.passo, f.atual, f.E], ["raiz", "a", null]);
  assert.match(m.html(), /id="t-titulo"[^>]*>Ligar para a Ana<\/textarea>/);
  assert.match(m.html(), /É uma ação\?/);
  assert.deepEqual([m.it("a").lista, m.it("a").titulo], ["entrada", "Item a"]);
});

test("fechar a triagem com a ficha aberta nao grava nada", () => {
  const m = caixa("a", "b");
  m.r('triar("proxima", "a")');
  m.preencher({ "e-titulo": "Outro" });
  m.r("fecharFolha()");
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.r("pilhaDeFolhas.length"), 0);
  assert.equal(m.it("a").titulo, "Item a");
});

test("item salvo ainda na Entrada nao volta na rodada", async () => {
  const m = caixa("a", "b", "c");
  m.r('abrirTriagem(); ACOES["tri-mais"]({})');
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  m.preencher({ "e-nota": "ver depois" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").nota], ["entrada", "ver depois"]);
  assert.equal(folha(m).atual, "b");
  m.r('triar("umdia", "b")');
  assert.equal(folha(m).atual, "c", "o a foi pulado nesta rodada");
  assert.match(m.html(), /id="t-titulo"[^>]*>Item c<\/textarea>/);
});

test("ia na triagem respeita a lista escolhida", async () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  m.preencher({ "e-lista": "entrada" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").ia || null], ["entrada", null]);
  assert.equal(folha(m).atual, "b");
});

test("ia some se a lista vira anotacao", async () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  m.preencher({ "e-lista": "referencia" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").ia || null], ["referencia", null]);
});

test("ia na triagem com a lista em Proximas acoes marca e fica nela", async () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  m.preencher({ "e-lista": "proximas" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").ia.estado], ["proximas", "mandar"]);
});

test("marcar e desmarcar a IA na ficha da triagem nao grava nem passa", async () => {
  const m = caixa("a", "b");
  m.r('triar("ia", "a")');
  m.semTrava();
  await m.r('ACOES_IA["ia-tirar"]({ id: "a" })');
  assert.deepEqual([folha(m).atual, folha(m).E.lista, folha(m).E.quem, m.r("__gravou.length")], ["a", "proximas", "", 0]);
  assert.match(m.html(), /data-acao="ia-marcar"/);
  m.semTrava();
  await m.r('ACOES_IA["ia-marcar"]({ id: "a" })');
  assert.match(m.html(), /id="e-ia-pedido"[^>]*>Item a<\/textarea>/);
  assert.equal(m.r("__gravou.length"), 0);
});

test("concluir pela ficha da triagem conclui e passa", async () => {
  const m = caixa("a", "b");
  m.r('triar("proxima", "a")');
  m.semTrava();
  await m.r('ACOES.concluir({ id: "a", para: "feita", fecha: "1" })');
  assert.ok(m.it("a") ? m.it("a").feitoEm : gravado(m, "a").feitoEm);
  assert.equal(folha(m).E, null);
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
});

test("concluir a ultima que ficou na Entrada celebra e o cartao sai", async () => {
  const m = caixa("a");
  espiar(m);
  m.r('abrirTriagem(); ACOES["tri-mais"]({})');
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  m.semTrava();
  await m.r('ACOES.concluir({ id: "a", para: "feita", fecha: "1" })');
  assert.ok(gravado(m, "a").feitoEm);
  assert.ok(m.r("__celebrou").some(c => c[1] === "Caixa vazia, mente limpa"));
  assert.ok(!m.html().includes('id="t-titulo"'));
  assert.match(m.html(), /Caixa vazia, mente limpa/);
});

test("lixo pela ficha da triagem leva ao lixo e passa", () => {
  const m = caixa("a", "b");
  m.r('triar("proxima", "a")');
  m.semTrava();
  m.r('ACOES["lixo-ficha"]({ id: "a" })');
  assert.equal(gravado(m, "a").lista, "lixo");
  assert.match(m.html(), /id="t-titulo"[^>]*>Item b<\/textarea>/);
  m.r('triar("proxima", "b")');
  m.semTrava();
  m.r('ACOES["lixo-ficha"]({ id: "b" })');
  assert.ok(!m.html().includes('id="t-titulo"'), "o que foi para o lixo nao fica no cartao");
  assert.match(m.html(), /Caixa vazia, mente limpa/);
});

test("mais detalhes abre a ficha dentro da triagem", () => {
  const m = caixa("a", "b");
  m.r("var __editou = []; abrirEdicao = id => { __editou.push(id); }; abrirTriagem()");
  m.preencher({ "t-titulo": "Ligar para a Ana" });
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  let f = folha(m);
  assert.deepEqual([f.E.lista, f.id, f.n, m.r("__editou"), m.r("__gravou.length")], ["entrada", "a", 1, [], 0]);
  assert.match(m.html(), /id="e-titulo"[^>]*>Ligar para a Ana<\/textarea>/);
  m.r('ACOES["tri-ficha-voltar"]({}); triar("anotacao", "a")');
  m.semTrava();
  m.r('ACOES["tri-mais"]({})');
  f = folha(m);
  assert.deepEqual([f.E.lista, m.r("__gravou.length"), m.it("a").lista], ["referencia", 0, "entrada"]);
});

test("um toque continua um toque", () => {
  const m = caixa("a", "b", "c", "d");
  espiar(m);
  for (const [o, id] of [["ja", "a"], ["lixo", "b"], ["umdia", "c"]]) {
    m.r(`triar(${J(o)}, ${J(id)})`);
    assert.equal(gravacoes(m, id), 1, o);
    assert.equal(folha(m).E, null, o);
  }
});

test("repetir na triagem cria a serie", async () => {
  const m = caixa("a", "b");
  m.r('triar("agendar", "a")');
  m.preencher({ "e-dia": "2026-12-20" });
  m.r('ACOES["ficha-repetir"]({ v: "dia" })');
  assert.equal(m.r("__gravou.length"), 0);
  await salvar(m);
  assert.ok(m.it("a").serie && m.it("a").serie.id);
  assert.equal(m.r(`PV.cfg["serie." + PV.itens.get("a").serie.id].regra.tipo`), "dia");
});

/* o item que ja tem IA e voltou para a Entrada (a ficha deixa trocar a Lista sem tirar o agente) */
const IA_ANTIGA = { estado: "revisar", agente: "Outro", link: "", pedido: "Pedido antigo", ajustes: [{ em: 1, texto: "de novo" }], desde: 1 };
const comIa = () => carregar({ agoraEm: AGORA, itens: [entrada("a", { ia: IA_ANTIGA }), entrada("b")] });

test("item que ja tem IA: desmarcar na ficha da triagem so grava no Salvar e proximo", async () => {
  const m = comIa();
  m.r('triar("proxima", "a")');
  m.semTrava();
  await m.r('ACOES_IA["ia-tirar"]({ id: "a" })');
  assert.deepEqual([m.r("__gravou.length"), folha(m).atual, m.it("a").lista], [0, "a", "entrada"]);
  assert.match(m.html(), /data-acao="ia-marcar"/);
  assert.ok(!m.html().includes('id="e-ia-agente"'), "a secao mostra o que vai ser gravado");
  await salvar(m);
  assert.equal(gravacoes(m, "a"), 1);
  assert.deepEqual([m.it("a").lista, m.it("a").ia || null], ["proximas", null]);
});

test("item que ja tem IA: Para a IA abre a secao, volta a para mandar e guarda o pedido", async () => {
  const m = comIa();
  m.r('var __foco = []; { const real = redesenharFolha; redesenharFolha = s => { __foco.push(s); return real(s); }; } triar("ia", "a")');
  assert.equal(m.r("__foco.at(-1)"), "#e-ia-pedido");
  assert.match(m.html(), /<details class="ia-ficha" open>/);
  assert.match(m.html(), /Estado: <b>Para mandar<\/b>/);
  assert.match(m.html(), /<textarea id="e-ia-pedido"[^>]*>Pedido antigo<\/textarea>/);
  await salvar(m);
  const a = m.it("a");
  assert.deepEqual([a.lista, a.quem, a.ia.estado, a.ia.agente, a.ia.pedido], ["aguardando", "Claude", "mandar", "Claude", "Pedido antigo"]);
});

test("item que ja tem IA: Para a IA com a lista de volta na Entrada deixa o agente como estava", async () => {
  const m = comIa();
  m.r('triar("ia", "a")');
  m.preencher({ "e-lista": "entrada", "e-ia-agente": "Claude", "e-ia-link": "", "e-ia-pedido": "Pedido antigo" });
  await salvar(m);
  assert.deepEqual([m.it("a").lista, m.it("a").ia.estado, m.it("a").ia.agente], ["entrada", "revisar", "Outro"]);
});

test("item que ja tem IA: Para a IA mantem o quem que a tela mostra", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [entrada("a", { quem: "Claude", ia: Object.assign({}, IA_ANTIGA, { agente: "Claude" }) })] });
  m.r('triar("ia", "a")');
  await salvar(m);
  assert.equal(m.it("a").quem, "Claude");
});

test("fora da triagem, desmarcar e marcar na ficha continuam gravando na hora", async () => {
  const m = comIa();
  m.r('abrirEdicao("a")');
  m.semTrava();
  await m.r('ACOES_IA["ia-tirar"]({ id: "a" })');
  assert.deepEqual([m.it("a").ia || null, m.r("pilhaDeFolhas.length")], [null, 0]);
  m.r('var x = PV.itens.get("a"); x.lista = "proximas"; abrirEdicao("a")');
  m.semTrava();
  await m.r('ACOES_IA["ia-marcar"]({ id: "a" })');
  assert.equal(m.it("a").ia.estado, "mandar");
});

test("desfazer o lixo da ficha na triagem volta o item para o cartao", () => {
  const m = caixa("a");
  m.r('triar("proxima", "a")');
  m.semTrava();
  m.r('ACOES["lixo-ficha"]({ id: "a" })');
  assert.match(m.html(), /Caixa vazia, mente limpa/);
  m.r("__desfazer()");
  assert.equal(m.it("a").lista, "entrada");
  assert.match(m.html(), /id="t-titulo"[^>]*>Item a<\/textarea>/);
  assert.ok(!m.html().includes("Caixa vazia"));
});
