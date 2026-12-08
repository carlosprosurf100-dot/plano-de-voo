// Tarefas para agente de IA, acompanhadas na mao (src/agente-ia.js): regras, aba Com IA, ficha, etiquetas, registro e copiar.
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
  m.r(`alternarConclusao("a", "feita")`);
  assert.deepEqual(m.r("(g => [g.mandar.length, g.com.length, g.revisar.length])(iaGrupos(Date.now()))"), [1, 0, 0]);
  const it = m.it("a");
  assert.deepEqual([it.prazo, it.hoje, !!it.feitoEm, it.ia.estado], ["2030-01-01", "2030-01-01", true, "com"]);
});

/* ---------- a aba ---------- */
test("Acoes: a aba Com IA fica entre Aguardando e Com data, com os tres grupos e seus botoes", () => {
  const m = com([
    { id: "a", ia: IA("mandar") },
    { id: "b", lista: "aguardando", quem: "Claude", ia: IA("com", { link: "https://chat.test/1", desde: Date.now() - 3 * 864e5, ajustes: [{ em: 1, texto: "mais curto" }] }) },
    { id: "c", ia: IA("revisar") },
  ]);
  m.r(`T.sub = "comia"`);
  const h = m.r("telaAcoes()");
  assert.ok(h.indexOf("Aguardando") < h.indexOf(">Com IA<") && h.indexOf(">Com IA<") < h.indexOf("Com data"));
  assert.ok(h.indexOf("Para mandar · ") < h.indexOf("Com o agente · ") && h.indexOf("Com o agente · ") < h.indexOf("Para revisar · "));
  for (const t of ["Copiar pedido", ">Mandei<", "há 3 dias", "Abrir conversa", "Copiar ajustes", "Ficou pronto", ">Aprovar<", "Pedir ajustes"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-ajuda="comia"') && h.includes('href="https://chat.test/1"'));
  for (const [acao, id] of [["ia-mandei", "a"], ["ia-pronto", "b"], ["ia-aprovar", "c"]]) assert.ok(h.includes(`data-acao="${acao}" data-id="${id}"`), acao);
});

test("Acoes: so os grupos com tarefa aparecem; sem nenhuma, a aba explica", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  m.r(`T.sub = "comia"`);
  let h = m.r("telaAcoes()");
  assert.ok(h.includes("Para mandar · 1") && !h.includes("Com o agente · ") && !h.includes("Para revisar · "));
  const v = com([]); v.r(`T.sub = "comia"`);
  assert.ok(v.r("telaAcoes()").includes("Nenhuma tarefa com agente"));
});

test("o link so abre se for http ou https; o resto aparece como texto; todo texto passa por esc", () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IA("com", { agente: RUIM, link: "javascript:alert(1)" }), titulo: RUIM }, { id: "b", lista: "aguardando", ia: IA("com", { link: "HTTP://ok.test/x" }) }]);
  m.r(`T.sub = "comia"`);
  const h = m.r("telaAcoes()");
  assert.ok(!h.includes("javascript:") && !h.includes("<img src=x"));
  assert.ok(h.includes('href="HTTP://ok.test/x"'));
  assert.equal(m.r(`iaLinkSeguro("javascript:x")`), ""); assert.equal(m.r(`iaLinkSeguro("ftp://x")`), "");
  m.r(`abrirEdicao("a")`);
  const f = m.html();
  assert.ok(!f.includes('href="javascript') && f.includes("não é http nem https") && !f.includes("<img src=x"));
});

/* ---------- etiquetas ---------- */
test("etiquetas: IA mandar, IA com agente, IA revisar, em qualquer lista; concluida nao leva", () => {
  const m = com([{ id: "a", ia: IA("mandar") }, { id: "b", lista: "aguardando", ia: IA("com", { agente: RUIM }) }, { id: "c", ia: IA("revisar") }, { id: "d", ia: IA("revisar"), feitoEm: 5 }]);
  const e = id => m.r(`etiquetas(PV.itens.get(${J(id)}))`);
  assert.ok(e("a").includes("IA · mandar") && e("c").includes("IA · revisar") && e("b").includes("IA · com ") && !e("b").includes("<img") && !e("d").includes("IA ·"));
  m.r(`T.sub = "aguardando"`);
  assert.ok(m.r("telaAcoes()").includes("IA · com "));
});

/* ---------- ficha ---------- */
test("ficha: tarefa sem IA oferece marcar; marcar poe o pedido padrao e fecha", async () => {
  const m = com([{ id: "a", titulo: "Resumir a ata" }]);
  m.r(`abrirEdicao("a")`);
  assert.ok(m.html().includes("Marcar para um agente de IA") && m.html().includes('data-ajuda="ia"'));
  m.preencher({ "e-titulo": "Resumir a ata", "e-nota": "", "e-lista": "proximas", "e-ctx": "", "e-min": "", "e-quem": "", "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" });
  await toque(m, "ia-marcar", { id: "a" });
  assert.deepEqual([m.it("a").ia.estado, m.it("a").ia.pedido], ["mandar", "Resumir a ata"]);
});

test("ficha: a secao Agente de IA mostra agente, link, pedido, ajustes e estado, e Nao e mais com IA", async () => {
  const m = com([{ id: "a", lista: "aguardando", quem: "Claude", ia: IA("com", { link: "https://c.test/1", ajustes: [{ em: 1, texto: "mais curto" }] }) }]);
  m.r(`abrirEdicao("a")`);
  const h = m.html();
  for (const t of ["Agente de IA", "Com o agente", 'id="e-ia-agente"', 'id="e-ia-link"', "Faça isto", "mais curto", "Não é mais com IA", 'href="https://c.test/1"']) assert.ok(h.includes(t), t);
  m.preencher({ "e-titulo": "Tarefa a", "e-nota": "", "e-lista": "aguardando", "e-ctx": "", "e-min": "", "e-quem": "Claude", "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "", "e-ia-agente": "Claude", "e-ia-link": "https://c.test/1", "e-ia-pedido": "Faça isto" });
  await toque(m, "ia-tirar", { id: "a" });
  assert.deepEqual([m.it("a").ia == null, m.it("a").lista, m.it("a").quem], [true, "proximas", ""]);
});

test("ficha: salvar grava so o que ele mexeu na secao e mantem o resto do ia", async () => {
  const m = com([{ id: "a", lista: "aguardando", quem: "Claude", ia: IA("com", { ajustes: [{ em: 1, texto: "x" }] }) }]);
  m.r(`abrirEdicao("a")`);
  m.preencher({ "e-titulo": "Tarefa a", "e-nota": "", "e-lista": "aguardando", "e-ctx": "", "e-min": "", "e-quem": "Claude", "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "",
    "e-ia-agente": "Gemini", "e-ia-link": "https://c.test/2", "e-ia-pedido": "Faça isto" });
  assert.equal(await m.r(`salvarItem("a")`), true);
  const it = m.it("a");
  assert.deepEqual([it.ia.agente, it.ia.link, it.ia.pedido, it.ia.estado, it.ia.ajustes.length, it.quem], ["Gemini", "https://c.test/2", "Faça isto", "com", 1, "Gemini"]);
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

/* ---------- revisao e ajuda ---------- */
test("revisao semanal: conta os trabalhos de agente para revisar junto do Aguardando", () => {
  const m = com([{ id: "a", ia: IA("revisar") }, { id: "b", ia: IA("revisar") }, { id: "c", lista: "aguardando", ia: IA("com") }]);
  m.r("abrirRevisao()");
  const h = m.html();
  assert.ok(h.includes("1 pendência com outra pessoa") && h.includes("2 trabalhos de agente para revisar"));
  const n = com([{ id: "a", ia: IA("mandar") }]); n.r("abrirRevisao()");
  assert.ok(!n.html().includes("para revisar"));
});
test("todo controle novo tem o seu ?", () => {
  const m = com([{ id: "a", ia: IA("mandar") }]);
  for (const k of ["ia", "comia", "importante"]) assert.ok(m.r(`AJUDA.${k}[1].length > 40`), k);
});

/* ---------- correcoes da revisao final ---------- */
const CAMPOS = (m, mais = {}) => m.preencher({ "e-titulo": "Tarefa a", "e-nota": "", "e-lista": "proximas", "e-ctx": "", "e-min": "", "e-quem": "", "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "", ...mais });
test("ficha: Marcar para um agente salva antes o que foi digitado", async () => {
  const m = com([{ id: "a", titulo: "Resumir" }]);
  m.r(`abrirEdicao("a")`);
  CAMPOS(m, { "e-titulo": "Resumir a ata inteira", "e-nota": "urgente" });
  await toque(m, "ia-marcar", { id: "a" });
  const it = m.it("a");
  assert.deepEqual([it.titulo, it.nota, it.ia && it.ia.estado], ["Resumir a ata inteira", "urgente", "mandar"]);
});
test("ficha: Nao e mais com IA salva antes o que foi digitado", async () => {
  const m = com([{ id: "a", lista: "aguardando", quem: "Claude", ia: IA("com") }]);
  m.r(`abrirEdicao("a")`);
  CAMPOS(m, { "e-titulo": "Outro titulo", "e-lista": "aguardando", "e-quem": "Claude", "e-ia-agente": "Claude", "e-ia-link": "", "e-ia-pedido": "Faça isto" });
  await toque(m, "ia-tirar", { id: "a" });
  const it = m.it("a");
  assert.deepEqual([it.titulo, it.ia == null, it.lista], ["Outro titulo", true, "proximas"]);
});
test("ficha: a secao Agente de IA abre recolhida", () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IA("com") }]);
  m.r(`abrirEdicao("a")`);
  assert.ok(m.html().includes('<details class="ia-ficha">') && !m.html().includes('class="ia-ficha" open'));
});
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
