// Tarefas para agente de IA, acompanhadas na mao (src/agente-ia.js): regras, etiquetas, folhas de acao, registro e copiar.
// A aba Com IA e a secao da ficha sao das telas (telas-acoes.js e ficha.js) e sao testadas la.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const T = (id, mais = {}) => ({ id, titulo: "Tarefa " + id, nota: "", lista: "proximas", quando: null, feitoEm: null, fotos: [], ...mais });
const IA = (estado, mais = {}) => ({ estado, agente: "Claude", link: "", pedido: "Faça isto", ajustes: [], desde: 1000, ...mais });
function com(itens) { const m = carregar({ itens: itens.map(i => T(i.id, i)) }); return m; }
const toque = (m, acao, d) => { m.semTrava(); return m.r(`ACOES_IA[${J(acao)}](${J(d)})`); };
const brindes = m => m.r("__brindes");
const gravados = m => m.r("__gravou.filter(c => c[0] === 'item').length");

/* ---------- regras ---------- */
test("regras: marcar, mandei, ficou pronto e aprovar andam pelos estados e pelas listas", () => {
  const m = com([{ id: "a", titulo: "Escrever o texto", nota: "com tom leve" }]);
  m.r(`iaMarcar(PV.itens.get("a"), {}, 100)`);
  let it = m.it("a");
  assert.deepEqual([it.lista, it.ia.estado, it.ia.pedido, it.ia.ajustes, it.ia.desde], ["proximas", "mandar", "Escrever o texto\n\ncom tom leve", [], 100]);
  assert.equal(m.r(`iaMandei(PV.itens.get("a"), "", "", 200)`), false, "sem agente nao vai");
  m.r(`iaMandei(PV.itens.get("a"), "Claude", "https://x.test/c", 200)`);
  it = m.it("a");
  assert.deepEqual([it.lista, it.quem, it.ia.estado, it.ia.agente, it.ia.link, it.ia.desde], ["aguardando", "Claude", "com", "Claude", "https://x.test/c", 200]);
  m.r(`iaPronto(PV.itens.get("a"), 300)`);
  it = m.it("a");
  assert.deepEqual([it.lista, it.quem, it.ia.estado, it.ia.desde], ["proximas", "", "revisar", 300]);
  m.r(`iaAprovar(PV.itens.get("a"), 400)`);
  it = m.it("a");
  assert.deepEqual([it.feitoEm, it.ia.aprovadoEm, it.ia.estado], [400, 400, "revisar"]);
});

test("regras: um passo fora de ordem nao faz nada", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  assert.equal(m.r(`iaPronto(PV.itens.get("a"), 5)`), false);
  assert.equal(m.r(`iaAprovar(PV.itens.get("a"), 5)`), false);
  assert.equal(m.r(`iaPedirAjustes(PV.itens.get("a"), "x", 5)`), false);
  assert.equal(m.it("a").ia.estado, "mandar");
});

test("ajustes: texto vazio nao grava; os pedidos se acumulam em ordem, mesmo seguidos", () => {
  const m = com([{ id: "a", ia: IA("revisar") }]);
  assert.equal(m.r(`iaPedirAjustes(PV.itens.get("a"), "   ", 10)`), false);
  assert.deepEqual(m.it("a").ia.ajustes, []);
  m.r(`iaPedirAjustes(PV.itens.get("a"), "mais curto", 10)`);
  assert.equal(m.it("a").ia.estado, "com");
  m.r(`iaPedirAjustes(PV.itens.get("a"), "sem emoji", 20)`);  // outro aparelho ja tinha pedido o primeiro
  assert.deepEqual(m.it("a").ia.ajustes.map(a => a.texto), ["mais curto", "sem emoji"]);
  assert.equal(m.it("a").lista, "aguardando");
  m.r(`iaPronto(PV.itens.get("a"), 30)`); m.r(`iaPedirAjustes(PV.itens.get("a"), "terceiro", 40)`);
  assert.deepEqual(m.it("a").ia.ajustes.map(a => a.texto), ["mais curto", "sem emoji", "terceiro"]);
});

test("Nao e mais com IA: tira o campo e devolve a proximas, mesmo vinda de aguardando", () => {
  const m = com([{ id: "a", lista: "aguardando", quem: "Claude", ia: IA("com") }, { id: "b", ia: IA("mandar") }]);
  m.r(`iaTirar(PV.itens.get("a"))`); m.r(`iaTirar(PV.itens.get("b"))`);
  for (const id of ["a", "b"]) { const it = m.it(id); assert.deepEqual([it.ia == null, it.lista], [true, "proximas"], id); }
  assert.equal(m.it("a").quem, "");
});

test("a tarefa concluida pelo check comum sai da aba; prazo e estrela seguem valendo", () => {
  const m = com([{ id: "a", ia: IA("com"), lista: "aguardando", prazo: "2030-01-01", hoje: "2030-01-01" }, { id: "b", ia: IA("mandar") }]);
  assert.deepEqual(m.r("(g => [g.mandar.length, g.com.length, g.revisar.length])(iaGrupos(Date.now()))"), [1, 1, 0]);
  m.r('{ const x = PV.itens.get("a"); x.feitoEm = agora(); Banco.item(x); }');  // o check comum: so feitoEm
  assert.deepEqual(m.r("(g => [g.mandar.length, g.com.length, g.revisar.length])(iaGrupos(Date.now()))"), [1, 0, 0]);
  const it = m.it("a");
  assert.deepEqual([it.prazo, it.hoje, !!it.feitoEm, it.ia.estado], ["2030-01-01", "2030-01-01", true, "com"]);
});

test("o link so vale se for http ou https", () => {
  const m = com([]);
  assert.equal(m.r(`iaLinkSeguro("javascript:x")`), ""); assert.equal(m.r(`iaLinkSeguro("ftp://x")`), "");
  assert.equal(m.r(`iaLinkSeguro(" HTTP://ok.test/x ")`), "HTTP://ok.test/x");
});

/* ---------- etiquetas ---------- */
test("etiquetas: IA mandar, IA com agente, IA revisar, em qualquer lista; concluida nao leva", () => {
  const m = com([{ id: "a", ia: IA("mandar") }, { id: "b", lista: "aguardando", ia: IA("com", { agente: RUIM }) }, { id: "c", ia: IA("revisar") }, { id: "d", ia: IA("revisar"), feitoEm: 5 }]);
  const e = id => m.r(`etiquetas(PV.itens.get(${J(id)}))`);
  assert.ok(e("a").includes("IA · mandar") && e("c").includes("IA · revisar") && e("b").includes("IA · com ") && !e("b").includes("<img") && !e("d").includes("IA ·"));
});

/* ---------- acoes com folha ---------- */
test("Mandei: pede o agente so se estiver vazio e o link; vai para Com o agente", () => {
  const m = com([{ id: "a", ia: IA("mandar", { agente: "" }) }, { id: "b", ia: IA("mandar") }]);
  toque(m, "ia-mandei", { id: "b" });
  assert.ok(!m.html().includes('id="ia-agente"') && m.html().includes('id="ia-link"'));
  m.preencher({ "ia-link": "https://c.test/9" }); toque(m, "ia-mandei-ok", {});
  assert.deepEqual([m.it("b").ia.estado, m.it("b").lista, m.it("b").ia.link, m.it("b").quem], ["com", "aguardando", "https://c.test/9", "Claude"]);
  toque(m, "ia-mandei", { id: "a" });
  assert.ok(m.html().includes('id="ia-agente"'));
  m.preencher({ "ia-agente": "  ", "ia-link": "" }); toque(m, "ia-mandei-ok", {});
  assert.equal(m.it("a").ia.estado, "mandar", "agente vazio nao vai");
  m.preencher({ "ia-agente": "Claude", "ia-link": "" }); toque(m, "ia-mandei-ok", {});
  assert.deepEqual([m.it("a").ia.estado, m.it("a").ia.agente], ["com", "Claude"]);
});

test("Pedir ajustes: texto vazio nao grava e a folha fica; com texto volta para Com o agente", () => {
  const m = com([{ id: "a", ia: IA("revisar") }]);
  toque(m, "ia-ajustes", { id: "a" });
  assert.ok(m.html().includes("O que mudar?"));
  m.preencher({ "ia-texto": "   " }); const antes = gravados(m); toque(m, "ia-ajustes-ok", {});
  assert.equal(gravados(m), antes); assert.equal(m.it("a").ia.estado, "revisar");
  m.preencher({ "ia-texto": "refaça o fim" }); toque(m, "ia-ajustes-ok", {});
  assert.deepEqual([m.it("a").ia.estado, m.it("a").lista, m.it("a").ia.ajustes.map(x => x.texto)], ["com", "aguardando", ["refaça o fim"]]);
  assert.equal(m.r("iaUltimoAjuste(PV.itens.get('a'))"), "refaça o fim");
});

test("Ficou pronto e Aprovar gravam; uma carta velha (outro estado agora) avisa e nao grava", () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IA("com") }, { id: "b", ia: IA("revisar") }, { id: "c", ia: IA("com"), lista: "aguardando" }]);
  toque(m, "ia-pronto", { id: "a" }); assert.equal(m.it("a").ia.estado, "revisar");
  toque(m, "ia-aprovar", { id: "b" }); assert.ok(m.it("b").feitoEm && m.it("b").ia.aprovadoEm);
  const n = gravados(m); toque(m, "ia-aprovar", { id: "c" });  // c ainda esta com o agente
  assert.equal(gravados(m), n); assert.ok(brindes(m).some(t => t.includes("mudou em outro aparelho")));
  const d = gravados(m); toque(m, "ia-pronto", { id: "a" });  // a ja esta em revisar
  assert.equal(gravados(m), d);
});

/* revisao final (4.3): Aprovar e concluir (passos.js), mae feita <=> todos os passos feitos */
test("Aprovar uma mãe conclui os passos abertos dela na mesma hora (Desfazer reabre todos, os passos antes); aprovar o último passo aberto conclui a mãe", () => {
  const m = com([{ id: "m", ia: IA("revisar") }, { id: "a", pai: "m", ordem: 0 }, { id: "b", pai: "m", ordem: 1 }, { id: "c", pai: "m", ordem: 2, feitoEm: 5 }]);
  toque(m, "ia-aprovar", { id: "m" });
  const ms = m.it("m").feitoEm;
  assert.ok(ms > 5);
  assert.deepEqual([m.it("m").ia.aprovadoEm, ...["a", "b", "c"].map(id => m.it(id).feitoEm)], [ms, ms, ms, 5]);
  assert.deepEqual(m.r("__gravou.map(g => g[1].id)"), ["a", "b", "m"], "os passos antes, a mae por ultimo");
  assert.equal(m.r("acertarMaes()"), 0, "o acerto da pagina nao tem o que mudar");
  m.r("__gravou.length = 0");
  m.r("__desfazer()");
  assert.deepEqual(m.r("__gravou.map(g => [g[1].id, g[1].feitoEm])"), [["a", null], ["b", null], ["m", null]]);
  assert.deepEqual([m.it("m").ia.aprovadoEm, m.it("c").feitoEm], [undefined, 5]);
  const n = com([{ id: "n" }, { id: "x", pai: "n", ordem: 0, feitoEm: 5 }, { id: "y", pai: "n", ordem: 1, ia: IA("revisar") }]);
  toque(n, "ia-aprovar", { id: "y" });
  assert.ok(n.it("y").feitoEm > 5);
  assert.equal(n.it("n").feitoEm, n.it("y").feitoEm, "o ultimo passo aberto conclui a mae, na mesma hora");
  n.r("__desfazer()");
  assert.deepEqual([n.it("y").feitoEm, n.it("n").feitoEm, n.it("x").feitoEm], [null, null, 5], "Desfazer reabre o passo e a mae");
});

test("toque duplo nos botoes que gravam nao grava duas vezes", () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IA("com") }]);
  m.semTrava(); m.r(`ACOES_IA["ia-pronto"]({ id: "a" })`); const n = gravados(m);
  m.r(`ACOES_IA["ia-pronto"]({ id: "a" })`);  // o segundo toque do mesmo dedo
  assert.equal(gravados(m), n);
});

/* ---------- copiar ---------- */
const comAreaDeCopia = m => { m.r(`var __sel = 0; document.getElementById("ia-copia").select = () => { __sel++; }`); };
test("copiar: com permissao, copia e avisa", async () => {
  const m = com([{ id: "a", ia: IA("mandar", { pedido: "O pedido" }) }]);
  m.r(`var __copiou = []; var navigator = { clipboard: { writeText: t => { __copiou.push(t); return Promise.resolve(); } } };`);
  await toque(m, "ia-copiar", { id: "a" });
  assert.deepEqual(m.r("__copiou"), ["O pedido"]); assert.ok(brindes(m).includes("Copiado."));
});
test("copiar: sem permissao (recusa), o texto aparece selecionado numa folha", async () => {
  const m = com([{ id: "a", ia: IA("mandar", { pedido: "O <pedido> " + RUIM }) }]);
  comAreaDeCopia(m);
  m.r(`var navigator = { clipboard: { writeText: () => Promise.reject(new Error("negado")) } };`);
  await toque(m, "ia-copiar", { id: "a" });
  assert.ok(m.html().includes('id="ia-copia"') && m.html().includes("O &lt;pedido&gt;") && !m.html().includes("<img src=x"));
  assert.equal(m.r("__sel"), 1);
});
test("copiar: o recurso lanca erro ou nao existe, e nada quebra", async () => {
  const m = com([{ id: "a", ia: IA("mandar", { pedido: "O pedido" }) }]);
  comAreaDeCopia(m);
  m.r(`var navigator = { clipboard: { writeText: () => { throw new Error("sem permissao"); } } };`);
  await toque(m, "ia-copiar", { id: "a" });
  assert.ok(m.html().includes("O pedido") && m.r("__sel") === 1);
  const n = com([{ id: "b", ia: IA("mandar", { pedido: "Outro" }) }]);
  comAreaDeCopia(n);  // sem navigator no ambiente
  await toque(n, "ia-copiar", { id: "b" });
  assert.ok(n.html().includes("Outro") && n.r("__sel") === 1);
});
test("Copiar ajustes copia o ultimo ajuste pedido", async () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IA("com", { ajustes: [{ em: 1, texto: "um" }, { em: 2, texto: "dois" }] }) }]);
  m.r(`var __copiou = []; var navigator = { clipboard: { writeText: t => { __copiou.push(t); return Promise.resolve(); } } };`);
  await toque(m, "ia-copiar", { id: "a", o: "ajustes" });
  assert.deepEqual(m.r("__copiou"), ["dois"]);
});

/* ---------- registro ---------- */
test("registro: as cinco frases do agente, sem repetir Foi para Aguardando nem Concluiu", () => {
  const m = com([]);
  const f = campos => m.r(`frasesDaLinha(${J({ tabela: "itens", acao: "mudou", campos })}, { agoraMs: Date.now() })`);
  const a = IA("mandar"), c = IA("com"), v = IA("revisar");
  assert.deepEqual(f({ ia: [null, a] }), ["Marcou para um agente de IA"]);
  assert.deepEqual(f({ ia: [a, c], lista: ["proximas", "aguardando"], quem: ["", "Claude"] }), ["Mandou para o agente Claude"]);
  assert.deepEqual(f({ ia: [c, v], lista: ["aguardando", "proximas"] }), ["O agente terminou: para revisar"]);
  assert.deepEqual(f({ ia: [v, IA("com", { ajustes: [{ em: 1, texto: "x" }] })], lista: ["proximas", "aguardando"] }), ["Pediu ajustes ao agente"]);
  assert.deepEqual(f({ ia: [v, IA("revisar", { aprovadoEm: 9 })], feitoEm: [null, 9] }), ["Aprovou o trabalho do agente"]);
  assert.deepEqual(f({ ia: [c, null], lista: ["aguardando", "proximas"] }), ["Deixou de ser tarefa de agente de IA"]);
  assert.deepEqual(f({ ia: [null, c] }), ["Marcou para um agente de IA", "Mandou para o agente Claude"]);
});

/* ---------- ajuda ---------- */
test("todo controle novo tem o seu ?", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  for (const k of ["ia", "comia", "importante"]) assert.ok(m.r(`AJUDA.${k}[1].length > 40`), k);
});

/* ---------- correcoes da revisao final ---------- */
test("confirmar nao puxa de volta a tarefa que foi para Um dia em outro aparelho", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  m.r(`abrirFolha({ IA: { id: "a", tipo: "mandei" }, desenhar: () => "" })`);
  m.r(`PV.itens.get("a").lista = "umdia"`);
  m.preencher({ "ia-agente": "Claude", "ia-link": "" });
  toque(m, "ia-mandei-ok", {});
  assert.deepEqual([m.it("a").lista, m.it("a").ia.estado], ["umdia", "mandar"]);
});
test("as folhas Mandei, Pedir ajustes e Copiar tem o seu ?", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  m.r(`iaFolhaDePergunta({ id: "a" }, "mandei")`);
  assert.ok(m.html().includes('data-ajuda="iamandei"'));
  const n = com([{ id: "a", ia: IA("revisar") }]);
  n.r(`iaFolhaDePergunta({ id: "a" }, "ajustes")`);
  assert.ok(n.html().includes('data-ajuda="iaajustes"'));
  m.r(`iaMostrarParaCopiar("x")`);
  assert.ok(m.html().includes('data-ajuda="iacopiar"'));
  for (const k of ["iamandei", "iaajustes", "iacopiar", "iajamandei"]) assert.ok(m.r(`AJUDA.${k}[1].length > 40`), k);
});
test("registro: a frase de IA diz so o que mudou", () => {
  const m = com([]);
  const f = campos => m.r(`frasesDaLinha(${J({ tabela: "itens", acao: "mudou", campos })}, { agoraMs: Date.now() })`);
  const c = IA("com");
  assert.deepEqual(f({ ia: [c, { ...c, agente: "Gemini" }] }), ["Mudou o agente de IA"]);
  assert.deepEqual(f({ ia: [c, { ...c, pedido: "outro" }] }), ["Mudou o pedido ao agente"]);
  assert.deepEqual(f({ ia: [c, { ...c, link: "https://x.test" }] }), ["Mudou o pedido ao agente"]);
  assert.deepEqual(f({ ia: [IA("revisar", { aprovadoEm: 9 }), IA("revisar")], feitoEm: [9, null] }), ["Reabriu"]);  // so a frase de reabrir, nada do agente
});
