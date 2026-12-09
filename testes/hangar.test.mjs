// Testes do Hangar (src/hangar.js): a arvore por rota, a folha da rota e as subcategorias, sem navegador.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIM, carregar, esc } from "./apoio-telas.mjs";

const emOrdemNaTela = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };
const acao = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES_HANGAR["${nome}"](${JSON.stringify(dados)})`); };
const solto = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "proximas", plano: null, escala: null }, mais);

test("hangar agrupa por rota, destino final, subcategoria e sem rota", () => {
  const m = carregar({
    planos: [
      { id: "f", destino: "Final Saude", final: true, rota: "saude", escalas: [esc("e1")] },
      { id: "v", destino: "Voo de saude", rota: "saude", chega: [{ plano: "f", escala: "e1" }], escalas: [esc("v1")] },
      { id: "sf", destino: "Voo sem final", rota: "saude" },
      { id: "orf", destino: "Final orfao", final: true },
    ],
    itens: [solto("a", { rota: "saude", sub: "exames" }), solto("b", { rota: "saude" }), solto("c"), solto("d", { rota: "trabalho", lista: "umdia" }),
      { id: "p1", titulo: "Passo do voo", plano: "v", escala: "v1" }],
  });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }; T.planosSub = "hangar"; T.planoAberto = null');
  const h = m.r("telaPlanos()");
  emOrdemNaTela(h, ["Trabalho", "Item d", "Família", "Saúde", "Destinos finais", "Final Saude", "Voo de saude", "Escala v1", "Voos sem destino final", "Voo sem final", "Exames", "Item a", "Sem subcategoria", "Item b", "Pessoal", "Sem rota", "Destinos finais", "Final orfao", "Item c"]);
  assert.equal(h.split("Final Saude").length, 2);
  assert.ok(!h.includes("Passo do voo"), "passo de plano nao e item solto");
  assert.match(h, /data-acao="hangar-rota" data-id="saude"/);
  assert.match(h, /data-acao="hangar-recolher"/);
  assert.match(h, /data-acao="editar" data-id="a"/);
  assert.match(m.r('T.planosSub = "voos"; T.planosSub = "hangar"; telaPlanos()'), /Hangar/);
});

test("hangar: recolher esconde o conteudo e nao persiste", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  m.r('T.planosSub = "hangar"');
  assert.ok(m.r("telaHangar()").includes("Item a"));
  const k = m.r("T.hangarFechado = new Set(); telaHangar()").match(/data-acao="hangar-recolher" data-k="(r:saude)"/)[1];
  acao(m, "hangar-recolher", { k });
  assert.ok(!m.r("telaHangar()").includes("Item a"));
  acao(m, "hangar-recolher", { k });
  assert.ok(m.r("telaHangar()").includes("Item a"));
});

test("item com sub apagada aparece em Sem subcategoria", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "velha" }), solto("b", { rota: "familia", sub: "exames" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  const h = m.r("telaHangar()");
  emOrdemNaTela(h, ["Saúde", "Sem subcategoria", "Item a"]);
  assert.ok(!h.includes(">Exames<") || h.indexOf("Item a") > h.indexOf("Sem subcategoria"));
  assert.deepEqual(m.r('[PV.itens.get("a").sub, PV.itens.get("b").sub, __gravou.length]'), ["velha", "exames", 0]);
  // rota apagada: o item vai para Sem rota
  m.r('PV.cfg = { "rota.saude": null }');
  const h2 = m.r("telaHangar()");
  emOrdemNaTela(h2, ["Sem rota", "Item a"]);
});

test("apagar subcategoria so mexe no cfg", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "exames" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }, { id: "dentista", nome: "Dentista" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-apagar" data-id="saude" data-sub="exames"/);
  acao(m, "hangar-sub-apagar", { id: "saude", sub: "exames" });
  assert.match(m.html(), /Apagar a subcategoria “Exames”\? Os itens dela vão para “Sem subcategoria”\./);
  m.r("confirmarSim()");
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "dentista", nome: "Dentista" }] } }]);
  assert.equal(m.r("__gravou.length"), 0, "Banco.item nunca e chamado");
  assert.equal(m.it("a").sub, "exames");
});

test("folha da rota: so grava o que mudou; apagar rota pede confirmacao e grava null", () => {
  const m = carregar();
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  m.preencher({ "hr-nome": "Saúde", "hr-peso": "2", "hr-sub-exames": "Exames" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  m.r('abrirRotaDoHangar("saude")');
  m.preencher({ "hr-nome": "Saúde e corpo", "hr-peso": "3", "hr-sub-exames": "Exames de rotina" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde e corpo", peso: 3, ordem: 3, subs: [{ id: "exames", nome: "Exames de rotina" }] } }]);
  m.r("__cfg.length = 0");
  m.r('abrirRotaDoHangar("trabalho")');
  acao(m, "hangar-rota-apagar", { id: "trabalho" });
  assert.deepEqual(m.r("__cfg"), []);
  m.r("confirmarSim()");
  assert.deepEqual(m.r("__cfg"), [{ "rota.trabalho": null }]);
  assert.ok(!m.r("rotas().map(r => r.id)").includes("trabalho"));
});

test("nova rota: peso 2 e ordem depois da ultima; nome vazio nao cria", () => {
  const m = carregar();
  m.semTrava(); m.r('FORMS_HANGAR["hangar-nova-rota"]({ n: { value: "  " } })');
  assert.deepEqual(m.r("__cfg"), []);
  m.semTrava(); m.r('FORMS_HANGAR["hangar-nova-rota"]({ n: { value: "Estudos" } })');
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const [chave, obj] = Object.entries(g[0])[0];
  assert.match(chave, /^rota\./);
  assert.deepEqual([obj.nome, obj.peso, obj.ordem, obj.subs], ["Estudos", 2, 5, []]);
});

test("hangar: nomes com HTML aparecem como texto", () => {
  const m = carregar({ planos: [{ id: "f", destino: RUIM, final: true, rota: "saude" }], itens: [solto("a", { titulo: RUIM, rota: "saude", sub: "x" })] });
  m.r(`PV.cfg = { "rota.saude": { nome: ${JSON.stringify(RUIM)}, peso: 2, ordem: 3, subs: [{ id: "x", nome: ${JSON.stringify(RUIM)} }] } }; T.planosSub = "hangar"`);
  for (const h of [m.r("telaPlanos()"), (m.r('abrirRotaDoHangar("saude")'), m.html())]) assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
});

test("pousados continua com os planos pousados", () => {
  const m = carregar({ planos: [{ id: "ok", destino: "Ja pousou", estado: "pousou" }, { id: "voa", destino: "Em voo agora" }] });
  m.r('T.planosSub = "pousados"; T.planoAberto = null');
  const h = m.r("telaPlanos()");
  assert.ok(h.includes("Ja pousou") && !h.includes("Em voo agora"));
  assert.match(h, /data-psub="pousados"[^>]*aria-selected="true"/);
  assert.match(h, /data-psub="hangar"[^>]*aria-selected="false">Hangar/);
});

test("nova subcategoria na folha da rota: um cfg so, sem tocar em item; vazio e repetido nao gravam", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-nova" data-id="saude"/);
  m.preencher({ "hr-nova-sub": "  " }); acao(m, "hangar-sub-nova", { id: "saude" });
  m.preencher({ "hr-nova-sub": "éxames" }); acao(m, "hangar-sub-nova", { id: "saude" });
  assert.deepEqual(m.r("__cfg"), []);
  m.preencher({ "hr-nova-sub": "Dentista" }); acao(m, "hangar-sub-nova", { id: "saude" });
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const subs = g[0]["rota.saude"].subs;
  assert.deepEqual(subs.map(s => s.nome), ["Exames", "Dentista"]);
  assert.deepEqual([g[0]["rota.saude"].nome, g[0]["rota.saude"].peso, g[0]["rota.saude"].ordem], ["Saúde", 2, 3]);
  assert.equal(m.r("__gravou.length"), 0);
});

/* ---------- grade de slots e congestionamento ---------- */
/* relogio de mentira: 10/12/2026, 12:00 (quinta, dia 4 da semana) */
function comRelogio(m) {
  m.r(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`);
  return m;
}
const FABRICA = [["07:00", "09:00", "Rotina pessoal", "rotina"], ["09:00", "12:00", "Rotina e agenda do trabalho", "agenda"], ["12:00", "14:30", "Escola e almoço", "tarefas"], ["14:30", "16:30", "Agenda e tarefas", "tarefas"], ["16:30", "17:00", "Rotina", "rotina"]];
/* o que a folha mostra para a grade de fabrica, com alteracoes por bloco: { k: { campo: valor } } */
function camposDaGrade(mudancas = {}, livre = "2") {
  const c = { "gr-livre": livre };
  FABRICA.forEach(([i, f, n, t], k) => Object.assign(c, { ["gr-i-" + k]: i, ["gr-f-" + k]: f, ["gr-n-" + k]: n, ["gr-t-" + k]: t }, Object.fromEntries(Object.entries(mudancas[k] || {}).map(([a, v]) => ["gr-" + a + "-" + k, v]))));
  return c;
}
const salvarGrade = m => { m.semTrava(); m.r('FORMS_HANGAR["grade-salvar"]({})'); };
const abrirAGrade = () => { const m = comRelogio(carregar()); m.r("abrirGrade()"); return m; };

test("grade salva so o dia que mudou", () => {
  const m = abrirAGrade();
  assert.match(m.html(), /Grade de slots/);
  assert.match(m.html(), /data-d="4" aria-selected="true"/, "abre no dia de hoje (quinta)");
  m.preencher(camposDaGrade());
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  m.r("abrirGrade()");
  m.preencher(camposDaGrade({ 0: { n: "Rotina da manhã" } }, "3"));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.4", "livreSemGrade"]);
  assert.equal(g[0]["grade.4"].length, 5);
  assert.deepEqual(g[0]["grade.4"][0], { inicio: "07:00", fim: "09:00", nome: "Rotina da manhã", tipo: "rotina", contextos: [] });
  assert.deepEqual(g[0]["grade.4"][2].contextos, ["carro"]);
  assert.equal(g[0].livreSemGrade, 3);
  assert.equal(m.r("folhaAtual"), null, "salvar fecha a folha");
  assert.ok(m.r("gradeDoDia('2026-12-10')").some(b => b.nome === "Rotina da manhã"));
  assert.equal(m.r("GRADE_DE_FABRICA[0].nome"), "Rotina pessoal", "a fabrica nunca e mexida");
});

test("copiar para os outros dias grava os dias escolhidos", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade({ 1: { n: "Trabalho de quinta" } }));
  acao(m, "grade-copia-dia", { d: "5" });   // tira a sexta
  acao(m, "grade-copia-dia", { d: "6" });   // poe o sabado
  acao(m, "grade-copiar");
  assert.deepEqual(m.r("__cfg"), [], "copiar nao grava: so o Salvar grava");
  assert.match(m.r("__brindes[__brindes.length - 1]"), /Copiado para Seg, Ter, Qua, Sáb/);
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.1", "grade.2", "grade.3", "grade.4", "grade.6"]);
  for (const k of Object.keys(g[0])) assert.equal(g[0][k][1].nome, "Trabalho de quinta");
  assert.equal(g[0]["grade.6"].length, 5);
});

test("bloco invalido nao salva", () => {
  let m = abrirAGrade();
  m.preencher(camposDaGrade({ 3: { i: "15:00", f: "14:00" } }));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "O bloco precisa terminar depois de começar.");
  assert.ok(m.r("folhaAtual"), "a folha continua aberta");
  m = abrirAGrade();
  m.preencher(camposDaGrade({ 1: { i: "08:00" } }));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Dois blocos se sobrepõem às 08:00.");
  m.preencher(camposDaGrade({}, "abc"));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
});

test("bloco sem inicio ou sem fim nao salva", () => {
  for (const mud of [{ i: "" }, { f: "" }]) {
    const m = abrirAGrade();
    m.preencher(camposDaGrade({ 1: mud }));
    salvarGrade(m);
    assert.deepEqual(m.r("__cfg"), []);
    assert.equal(m.r("__brindes[__brindes.length - 1]"), "Preencha o início e o fim de cada bloco.");
    assert.ok(m.r("folhaAtual"));
  }
});

test("grade: dia vazio grava [], bloco novo e remover, contexto liga e desliga", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade());
  acao(m, "grade-ctx", { k: "0", c: "casa" });
  assert.match(m.html(), /data-k="0" data-c="casa" aria-pressed="true"/);
  acao(m, "grade-ctx", { k: "2", c: "carro" });
  assert.match(m.html(), /data-k="2" data-c="carro" aria-pressed="false"/);
  acao(m, "grade-bloco");
  assert.match(m.html(), /id="gr-i-5" value="17:00"/);
  acao(m, "grade-remover", { k: "5" });
  acao(m, "grade-dia", { d: "6" });
  assert.match(m.html(), /data-d="6" aria-selected="true"/);
  assert.match(m.html(), /Sem grade neste dia/);
  acao(m, "grade-dia", { d: "4" });
  assert.match(m.html(), /id="gr-n-4" value="Rotina"/, "voltar ao dia mostra o que ja estava la");
  assert.equal(m.r("GRADE_DE_FABRICA[0].contextos.length"), 0, "a fabrica nunca e mexida");
  m.preencher(camposDaGrade());
  salvarGrade(m);
  const g = m.r("__cfg")[0];
  assert.deepEqual(g["grade.4"][0].contextos, ["casa"]);
  assert.deepEqual(g["grade.4"][2].contextos, [], "o bloco do carro perdeu o contexto");
  assert.equal(g["grade.4"].length, 5);
  assert.deepEqual(Object.keys(g), ["grade.4"]);
});

test("grade: nomes com HTML aparecem como texto", () => {
  const m = comRelogio(carregar());
  m.r(`PV.cfg = { "grade.4": [{ inicio: "09:00", fim: "10:00", nome: ${JSON.stringify(RUIM)}, tipo: "tarefas", contextos: [] }] }; abrirGrade()`);
  assert.ok(!m.html().includes("<img src=x") && m.html().includes("&lt;img"));
});

/* tres tarefas pesadas com prazo hoje: a conta estoura (so ha 2h livres hoje depois das 14:30) */
const pesada = (id, mais = {}) => solto(id, Object.assign({ minutos: 600, prazo: "2026-12-10", criado: 1 }, mais));
const abrirACongest = itens => { const m = comRelogio(carregar({ itens })); m.r("abrirCongestionamento()"); return m; };

test("congestionamento: a lista mostra titulo, esforco e prazo; sem minutos diz sem estimativa", () => {
  const m = abrirACongest([pesada("a"), pesada("b", { titulo: RUIM, minutos: null })]);
  const h = m.html();
  assert.match(h, /Congestionamento/);
  assert.match(h, /Congestionamento: .* de tarefas com prazo até hoje/);
  assert.match(h, /Item a/);
  assert.match(h, /10h · prazo hoje/);
  assert.match(h, /sem estimativa · prazo hoje/);
  assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
  assert.match(m.r("ACOES_HANGAR.congestionamento.toString()"), /abrirCongestionamento/);
});

test("adiar o prazo grava so o prazo e guarda a hora", () => {
  const m = abrirACongest([pesada("a", { prazo: "2026-12-10T09:00" }), pesada("b")]);
  acao(m, "congest-painel", { id: "a", modo: "adiar" });
  assert.match(m.html(), /type="date" id="cg-data" value="2026-12-10"/);
  m.preencher({ "cg-data": "" });
  acao(m, "congest-adiar", { id: "a" });
  assert.equal(m.r("__gravou.length"), 0);
  m.preencher({ "cg-data": "2027-01-20" });
  acao(m, "congest-adiar", { id: "a" });
  assert.equal(m.r("__gravou.length"), 1);
  assert.equal(m.it("a").prazo, "2027-01-20T09:00");
  assert.equal(m.it("a").lista, "proximas");
  assert.ok(!m.html().includes("Item a"), "sai da lista que estoura");
  assert.ok(m.r("folhaAtual"), "ainda congestionado: a folha segue aberta");
});

test("delegar manda para aguardando com quem", () => {
  const m = abrirACongest([pesada("a"), pesada("b")]);
  acao(m, "congest-painel", { id: "a", modo: "delegar" });
  assert.match(m.html(), /placeholder="De quem\?"/);
  m.preencher({ "cg-quem": "  " });
  acao(m, "congest-delegar", { id: "a" });
  assert.equal(m.it("a").lista, "proximas", "sem nome nao delega");
  m.preencher({ "cg-quem": "Ana" });
  acao(m, "congest-delegar", { id: "a" });
  assert.deepEqual([m.it("a").lista, m.it("a").quem], ["aguardando", "Ana"]);
  assert.ok(m.r("folhaAtual") && !m.html().includes("Item a") && m.html().includes("Item b"), "a folha se redesenha sem o item");
});

test("desistir manda para um dia ou para o lixo", () => {
  const m = abrirACongest([pesada("a"), pesada("b"), pesada("c")]);
  acao(m, "congest-painel", { id: "a", modo: "desistir" });
  assert.match(m.html(), /data-acao="congest-um-dia" data-id="a">Um dia/);
  assert.match(m.html(), /data-acao="congest-lixo" data-id="a">Lixo/);
  acao(m, "congest-um-dia", { id: "a" });
  assert.equal(m.it("a").lista, "umdia");
  assert.deepEqual([m.it("a").prazo, m.r('paraHoje().some(i => i.id === "a")'), m.r('ehDeHoje(PV.itens.get("a"))')], ["2026-12-10", false, false],
    "no Um dia o prazo fica guardado, mas nao puxa mais para Hoje");
  acao(m, "congest-lixo", { id: "b" });
  assert.deepEqual(m.r("__gravou.filter(g => g[1].id === 'b').map(g => g[1].lista)"), ["lixo"], "o Lixo e o mesmo caminho do resto do app");
  assert.ok(m.r("folhaAtual"));
});

test("a folha fecha quando o congestionamento acaba", () => {
  const m = abrirACongest([pesada("a")]);
  acao(m, "congest-painel", { id: "a", modo: "delegar" });
  m.preencher({ "cg-quem": "Ana" });
  acao(m, "congest-delegar", { id: "a" });
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Pista livre.");
});

test("o aviso do Hoje, o Hangar e o Montar o dia abrem a grade e o congestionamento", () => {
  const m = comRelogio(carregar());
  assert.match(m.r("telaHangar()"), /data-acao="grade-abrir">Grade de slots/);
  m.r("abrirDia135()");
  assert.match(m.html(), /data-acao="grade-abrir">Editar a grade/);
  acao(m, "grade-abrir");
  assert.match(m.html(), /Grade de slots/);
  assert.ok(m.r("typeof ACOES_HANGAR.congestionamento") === "function");
  assert.ok(m.r('AJUDA.grade[1].includes("Só avisa, nunca trava")') && m.r("!!AJUDA.livregrade"));
});

test("congestionamento: folha velha nao mexe em tarefa concluida ou sumida em outro aparelho, e se redesenha", () => {
  const m = abrirACongest([pesada("a"), pesada("b"), pesada("c")]);
  m.r('PV.itens.get("a").feitoEm = Date.now()');  // concluida em outro aparelho, com a folha aberta
  for (const [nome, campos] of [["congest-um-dia"], ["congest-lixo"], ["congest-delegar", { "cg-quem": "Ana" }], ["congest-adiar", { "cg-data": "2027-01-20" }]]) {
    if (campos) m.preencher(campos);
    acao(m, nome, { id: "a" });
    assert.equal(m.r("__brindes[__brindes.length - 1]"), "Essa tarefa já foi concluída.", nome);
  }
  assert.equal(m.r("__gravou.length"), 0);
  assert.deepEqual([m.it("a").lista, m.it("a").prazo, m.it("a").quem], ["proximas", "2026-12-10", ""]);
  assert.ok(!m.html().includes("Item a"), "a folha se redesenha sem a tarefa concluida");
  m.r('PV.itens.delete("b")');
  acao(m, "congest-lixo", { id: "b" });
  acao(m, "congest-um-dia", { id: "b" });
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Essa tarefa não existe mais.");
  assert.ok(!m.html().includes("Item b") && m.html().includes("Item c"));
});

/* os campos como a folha redesenhada os mostra agora (o que esta no estado G) */
const camposDoEstado = m => {
  const c = { "gr-livre": "2" };
  m.r("folhaAtual.G.dias[folhaAtual.G.dia]").forEach((b, k) => Object.assign(c, { ["gr-i-" + k]: b.inicio, ["gr-f-" + k]: b.fim, ["gr-n-" + k]: b.nome, ["gr-t-" + k]: b.tipo }));
  return c;
};
test("grade: dois toques rapidos em Remover tiram um bloco so; em + Bloco, criam um so", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade());
  acao(m, "grade-remover", { k: "1" });
  m.preencher(camposDoEstado(m));
  m.r('ACOES_HANGAR["grade-remover"]({ k: "1" })');  // o segundo toque de um toque duplo cai no bloco que subiu para a linha
  assert.deepEqual(m.r("folhaAtual.G.dias[4].map(b => b.nome)"), ["Rotina pessoal", "Escola e almoço", "Agenda e tarefas", "Rotina"]);
  acao(m, "grade-bloco");
  m.preencher(camposDoEstado(m));
  m.r('ACOES_HANGAR["grade-bloco"]({})');
  assert.equal(m.r("folhaAtual.G.dias[4].length"), 5);
  acao(m, "grade-remover", { k: "4" });
  assert.equal(m.r("folhaAtual.G.dias[4].length"), 4, "depois da espera, o toque vale de novo");
});

/* ---------- locais ---------- */
const CHAVES = m => m.r("__cfg").flatMap(o => Object.keys(o));

test("hangar: botao Locais ao lado da Grade de slots", () => {
  const m = carregar();
  const h = m.r("telaHangar()");
  assert.match(h, /data-acao="grade-abrir">Grade de slots<\/button>\s*<button class="bt" data-acao="locais-abrir">Locais<\/button>/);
});

test("folha Locais: lista os vivos com o nome editavel, Remover, Novo local e Salvar", () => {
  const m = carregar();
  m.r('PV.cfg = { "local.carro": null, "local.rua": { nome: "Na estrada", ordem: 4 } }');
  m.semTrava(); acao(m, "locais-abrir");
  const h = m.html();
  assert.match(h, /<h2>Locais<\/h2>/);
  assert.match(h, /id="hl-pc" value="No PC"/);
  assert.match(h, /id="hl-rua" value="Na estrada"/);
  assert.ok(!h.includes('id="hl-carro"'));
  assert.equal((h.match(/data-acao="locais-remover"/g) || []).length, 5);
  assert.match(h, /placeholder="Novo local"/);
  assert.match(h, /\+ Adicionar/);
  assert.match(h, />Remover</);
  assert.match(h, />Salvar</);
});

test("folha Locais: Salvar grava so os nomes que mudaram, com a ordem", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher({ "hl-pc": "No PC", "hl-celular": "No celular", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro" });
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher({ "hl-pc": "No computador", "hl-celular": "No celular", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro" });
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "local.pc": { nome: "No computador", ordem: 1 } }]);
  assert.equal(m.r('locais()[0][1]'), "No computador");
  assert.equal(m.r("__gravou.length"), 0, "nenhum item e tocado");
});

test("folha Locais: nome vazio nao grava nada", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher({ "hl-pc": "   ", "hl-celular": "Outro", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro" });
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("__brindes").includes("Escreva o nome do local."));
});

test("+ Adicionar: local.<id novo> com a ordem depois do ultimo; vazio nao cria", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher({ "hl-novo": "  " });
  m.semTrava(); acao(m, "locais-novo");
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("__brindes").includes("Escreva o nome do local."));
  m.preencher({ "hl-pc": "No PC", "hl-celular": "No celular", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro", "hl-novo": "No sítio" });
  m.semTrava(); acao(m, "locais-novo");
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const [chave, obj] = Object.entries(g[0])[0];
  assert.match(chave, /^local\./);
  assert.deepEqual(obj, { nome: "No sítio", ordem: 7 });
  assert.equal(m.r("locais().length"), 7);
  assert.equal(m.r("locais()[6][1]"), "No sítio");
});

test("Remover: confirma com o numero de tarefas abertas e grava null; nao mexe em tarefa", () => {
  const m = carregar({ itens: [solto("a", { contexto: "rua" }), solto("b", { contexto: "rua" }), solto("c", { contexto: "rua", feitoEm: 5 }), solto("d", { contexto: "casa" })] });
  m.semTrava(); acao(m, "locais-abrir");
  m.semTrava(); acao(m, "locais-remover", { id: "rua" });
  assert.match(m.html(), /Remover o local “Na rua”\? 2 tarefas abertas estavam nele e passam a valer como “Qualquer lugar”\./);
  assert.deepEqual(m.r("__cfg"), []);
  m.r("confirmarSim()");
  assert.deepEqual(m.r("__cfg"), [{ "local.rua": null }]);
  assert.equal(m.r('localVivo("rua")'), false);
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.it("a").contexto, "rua", "a tarefa continua com o id velho");
  // uma tarefa so, e nenhuma
  m.semTrava(); acao(m, "locais-remover", { id: "casa" });
  assert.match(m.html(), /1 tarefa aberta estava nele e passa a valer como “Qualquer lugar”\./);
  m.semTrava(); acao(m, "locais-remover", { id: "pc" });
  assert.match(m.html(), /Nenhuma tarefa aberta estava nele\./);
});

test("sem nenhum local, a folha mostra so o campo novo", () => {
  const m = carregar();
  m.r('PV.cfg = Object.fromEntries(LOCAIS_DE_FABRICA.map(l => ["local." + l.id, null]))');
  m.semTrava(); acao(m, "locais-abrir");
  assert.ok(!m.html().includes("locais-remover"));
  assert.match(m.html(), /placeholder="Novo local"/);
});

test("tarefa de local apagado: aparece em Tudo, em nenhum chip; ficha em Qualquer lugar; nome vazio", () => {
  const m = carregar({ itens: [solto("a", { contexto: "rua" }), solto("b", { contexto: "casa" }), solto("c")] });
  m.r('PV.cfg = { "local.rua": null }; T.rota = "acoes"; T.sub = "proximas"; T.ctx = ""');
  const tudo = m.r("telaAcoes()");
  for (const t of ["Item a", "Item b", "Item c"]) assert.ok(tudo.includes(t), t);
  assert.ok(!tudo.includes('data-ctx="rua"'), "sem chip do local apagado");
  assert.equal(m.r('nomeCtx("rua")'), "");
  assert.ok(!/<span class="etq"><\/span>/.test(tudo), "nada de etiqueta vazia");
  m.r('T.ctx = "casa"');
  const casa = m.r("telaAcoes()");
  assert.ok(casa.includes("Item b") && !casa.includes("Item a") && !casa.includes("Item c"));
  m.r('T.ctx = "rua"');
  const velho = m.r("telaAcoes()");
  for (const t of ["Item a", "Item b", "Item c"]) assert.ok(velho.includes(t), "filtro preso a um local apagado vale como Tudo: " + t);
  m.r('abrirEdicao("a")');
  const ficha = m.html();
  const trilho = ficha.match(/<div class="trilho lugares" id="e-ctx".*?<\/div>/)[0];
  assert.ok(!trilho.includes('data-c="rua"'));
  assert.equal((trilho.match(/aria-pressed="true"/g) || []).length, 0, "nenhum lugar vivo marcado = Qualquer lugar");
});

/* ---------- rotinas com periodo no editor da grade ---------- */
const blocoR = (inicio, fim, nome, tipo = "tarefas") => ({ inicio, fim, nome, tipo, contextos: [] });
const semanaR = porDia => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), porDia[d] || []]));
const FERIAS = { nome: "Férias", de: "2026-12-08", ate: "2027-01-31", dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia")] }) };
const PASCOA = { nome: "Páscoa", de: "2027-03-28", ate: "2027-04-04", dias: semanaR({}) };
const abrirComRotinas = cfg => { const m = comRelogio(carregar()); m.r(`PV.cfg = ${JSON.stringify(cfg)}; abrirGrade()`); return m; };
/* os campos como a folha os mostra agora, na rotina escolhida (o que esta no estado G) */
const camposAtuais = (m, mud = {}) => {
  const G = m.r("folhaAtual.G"), R = G.rotina === "normal" ? null : G.rotinas[G.rotina];
  const c = { "gr-livre": String(G.livre) };
  (R ? R.dias[G.dia] : G.dias[G.dia] || []).forEach((b, k) => Object.assign(c, { ["gr-i-" + k]: b.inicio, ["gr-f-" + k]: b.fim, ["gr-n-" + k]: b.nome, ["gr-t-" + k]: b.tipo }));
  if (R) Object.assign(c, { "gr-rot-nome": R.nome, "gr-rot-de": R.de, "gr-rot-ate": R.ate });
  return Object.assign(c, mud);
};
const rotinaEscolhida = m => m.r("folhaAtual.G.rotina");

test("rotinas: abre na rotina que vale hoje; a fileira Rotina tem Normal, cada rotina com o periodo curto e + Nova rotina", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  const h = m.html();
  assert.match(h, /<span class="rotulo">Rotina <button type="button" class="ajuda" data-ajuda="rotinas"/);
  assert.match(h, /data-acao="grade-rotina" data-r="normal" aria-selected="false">Normal</);
  assert.match(h, /data-acao="grade-rotina" data-r="f" aria-selected="true">Férias · 08\/12–31\/01</);
  assert.match(h, /data-acao="grade-rotina" data-r="p" aria-selected="false">Páscoa · 28\/03–04\/04</);
  assert.match(h, /data-acao="grade-rotina-nova">\+ Nova rotina</);
  emOrdemNaTela(h, [">Normal<", ">Férias · ", ">Páscoa · ", "+ Nova rotina", 'id="gr-rot-nome"', 'data-d="4" aria-selected="true"']);
  assert.match(h, /<span class="rotulo">Nome<\/span><input type="text" id="gr-rot-nome" value="Férias">/);
  assert.match(h, /<span class="rotulo">De<\/span><input type="date" id="gr-rot-de" value="2026-12-08">/);
  assert.match(h, /<span class="rotulo">Até<\/span><input type="date" id="gr-rot-ate" value="2027-01-31">/);
  assert.match(h, /data-acao="grade-rotina-apagar">Apagar rotina</);
  assert.match(h, /id="gr-n-0" value="Praia"/, "os blocos de quinta da rotina");
  assert.ok(!h.includes('id="gr-n-1"'));
  const n = abrirComRotinas({ "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(n), "normal", "nenhuma rotina vale hoje: abre na Normal");
  assert.match(n.html(), /data-r="normal" aria-selected="true">Normal</);
  assert.ok(!n.html().includes('id="gr-rot-nome"') && !n.html().includes("Apagar rotina"), "a Normal nao tem nome, periodo nem Apagar");
  assert.match(n.html(), /id="gr-n-0" value="Rotina pessoal"/);
  acao(n, "grade-rotina", { r: "p" });
  assert.equal(rotinaEscolhida(n), "p");
  assert.match(n.html(), /Sem grade neste dia/, "dia sem blocos na rotina");
  assert.ok(n.r("!!AJUDA.rotinas && AJUDA.rotinas[1].length > 40"));
});

test("rotinas: a Normal do editor nao e a rotina que vale nos proximos dias", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS });
  acao(m, "grade-rotina", { r: "normal" });
  assert.match(m.html(), /id="gr-n-0" value="Rotina pessoal"/, "a quinta da Normal e a de fabrica, nao a das Ferias");
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [], "abrir e salvar sem mexer nao grava nada");
});

test("rotinas: + Nova rotina nasce como copia da Normal nos 7 dias, com nome e periodo vazios", () => {
  const m = comRelogio(carregar());
  m.r(`PV.cfg = { "grade.6": [${JSON.stringify(blocoR("10:00", "12:00", "Feira"))}] }; abrirGrade()`);
  m.preencher(camposDaGrade({ 0: { n: "Manhã" } }));
  acao(m, "grade-rotina-nova");
  const G = m.r("folhaAtual.G"), id = G.rotina;
  assert.notEqual(id, "normal");
  const R = G.rotinas[id];
  assert.deepEqual([R.nome, R.de, R.ate], ["", "", ""]);
  assert.deepEqual(R.dias[4].map(b => b.nome), ["Manhã", "Rotina e agenda do trabalho", "Escola e almoço", "Agenda e tarefas", "Rotina"], "copia do que esta na tela da Normal");
  assert.deepEqual(R.dias[6].map(b => b.nome), ["Feira"]);
  assert.deepEqual([R.dias[0], R.dias[1].length, R.dias[5].length], [[], 5, 5]);
  const h = m.html();
  assert.match(h, new RegExp(`data-r="${id}" aria-selected="true">Sem nome<`));
  assert.match(h, /id="gr-rot-nome" value=""/);
  assert.match(h, /id="gr-rot-de" value=""/);
  assert.match(h, /id="gr-rot-ate" value=""/);
  m.r(`folhaAtual.G.rotinas["${id}"].dias[4][0].nome = "mexi na copia"`);
  assert.equal(m.r("folhaAtual.G.dias[4][0].nome"), "Manhã", "a copia nao divide blocos com a Normal");
  assert.deepEqual(m.r("__cfg"), [], "criar nao grava: so o Salvar grava");
});

test("rotinas: Salvar sem nome ou sem periodo mostra os textos exatos e nao grava", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  const id = rotinaEscolhida(m);
  const tenta = (nome, de, ate) => { m.preencher(camposDaGrade({}, "2")); Object.assign(m.campos, { "#gr-rot-nome": { value: nome }, "#gr-rot-de": { value: de }, "#gr-rot-ate": { value: ate } }); salvarGrade(m); return m.r("__brindes[__brindes.length - 1]"); };
  assert.equal(tenta("  ", "2026-12-20", "2027-01-31"), "Escreva o nome da rotina.");
  assert.equal(tenta("Férias", "", "2027-01-31"), "Escolha o início e o fim do período.");
  assert.equal(tenta("Férias", "2026-12-20", ""), "Escolha o início e o fim do período.");
  assert.equal(tenta("Férias", "2026-12-20", "2026-12-19"), "O período precisa terminar depois de começar.");
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("folhaAtual"), "a folha continua aberta");
  tenta("Férias", "2026-12-20", "2026-12-20");
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "um dia so de periodo vale");
  assert.deepEqual(Object.keys(g[0]), ["rotina." + id]);
  assert.deepEqual([g[0]["rotina." + id].nome, g[0]["rotina." + id].de, g[0]["rotina." + id].ate], ["Férias", "2026-12-20", "2026-12-20"]);
});

test("rotinas: o erro leva o editor para a rotina e o dia com problema", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  const id = rotinaEscolhida(m);
  m.preencher(camposDaGrade());
  acao(m, "grade-rotina", { r: "normal" });
  m.preencher(camposDaGrade());
  salvarGrade(m);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Escreva o nome da rotina.");
  assert.equal(rotinaEscolhida(m), id, "foi para a rotina sem nome");
  assert.match(m.html(), new RegExp(`data-r="${id}" aria-selected="true"`));
  // bloco ruim num dia que nao esta na tela, numa rotina gravada que mudou
  const f = abrirComRotinas({ "rotina.f": Object.assign({}, FERIAS, { dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia")], 1: [blocoR("15:00", "14:00", "Ruim")] }) }) });
  f.preencher(camposAtuais(f, { "gr-rot-nome": "Férias das crianças" }));
  acao(f, "grade-rotina", { r: "normal" });
  f.preencher(camposAtuais(f));
  salvarGrade(f);
  assert.equal(f.r("__brindes[__brindes.length - 1]"), "O bloco precisa terminar depois de começar.");
  assert.deepEqual([rotinaEscolhida(f), f.r("folhaAtual.G.dia")], ["f", 1]);
  assert.match(f.html(), /data-d="1" aria-selected="true"/);
  assert.deepEqual(f.r("__cfg"), []);
  // a rotina que nao mudou nao e conferida nem gravada
  const s = abrirComRotinas({ "rotina.f": Object.assign({}, FERIAS, { dias: semanaR({ 1: [blocoR("15:00", "14:00", "Ruim")] }) }) });
  acao(s, "grade-rotina", { r: "normal" });
  s.preencher(camposAtuais(s, { "gr-livre": "3" }));
  salvarGrade(s);
  assert.deepEqual(s.r("__cfg"), [{ livreSemGrade: 3 }]);
});

test("rotinas: Normal e rotina mudadas gravam grade.<dia> so dos dias mudados e a rotina inteira, num Banco.cfg so", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(m), "f");
  m.preencher(camposAtuais(m, { "gr-rot-nome": " Férias das crianças ", "gr-n-0": "Praia e sol" }));
  acao(m, "grade-dia", { d: "6" });
  acao(m, "grade-bloco");
  m.preencher(camposAtuais(m, { "gr-n-0": "" }));
  acao(m, "grade-rotina", { r: "normal" });
  assert.ok(!m.html().includes('id="gr-rot-nome"'));
  acao(m, "grade-dia", { d: "4" });
  m.preencher(camposDaGrade({ 0: { n: "Manhã" } }));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "um Banco.cfg so");
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.4", "rotina.f"], "a Pascoa, sem mudanca, nao e gravada");
  assert.equal(g[0]["grade.4"][0].nome, "Manhã");
  assert.deepEqual(g[0]["rotina.f"], {
    nome: "Férias das crianças", de: "2026-12-08", ate: "2027-01-31",
    dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia e sol")], 6: [blocoR("09:00", "10:00", "Tarefas")] }),
  }, "os 7 dias, com o nome padrao no bloco sem nome");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r('gradeDoDia("2026-12-12")[0].nome'), "Tarefas", "o sabado das ferias ja vale");
  // abrir de novo e salvar sem mexer nao grava nada
  m.r("abrirGrade()");
  assert.equal(rotinaEscolhida(m), "f");
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.equal(m.r("__cfg").length, 1);
});

test("rotinas: Apagar rotina marca, a pilula diz (apagar ao salvar) com Manter; Salvar grava null; Cancelar nao grava", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  acao(m, "grade-rotina-apagar");
  let h = m.html();
  assert.match(h, /data-r="f" aria-selected="true">Férias · 08\/12–31\/01 \(apagar ao salvar\)</);
  assert.match(h, /data-acao="grade-rotina-manter">Manter</);
  assert.ok(!h.includes("grade-rotina-apagar") && !h.includes('id="gr-n-0"'), "a rotina marcada nao mostra os blocos");
  assert.deepEqual(m.r("__cfg"), [], "marcar nao grava");
  acao(m, "grade-rotina-manter");
  h = m.html();
  assert.ok(!h.includes("(apagar ao salvar)") && h.includes(">Apagar rotina<") && h.includes('id="gr-n-0" value="Praia"'), "Manter desfaz");
  acao(m, "grade-rotina-apagar");
  m.preencher({ "gr-livre": "2" });
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [{ "rotina.f": null }]);
  assert.deepEqual(m.r("rotinas().map(r => r.id)"), ["p"]);
  // Cancelar: nada
  const c = abrirComRotinas({ "rotina.f": FERIAS });
  c.preencher(camposAtuais(c, { "gr-rot-nome": "Outro nome" }));
  acao(c, "grade-rotina-apagar");
  c.r("fecharFolha()");
  assert.deepEqual(c.r("__cfg"), []);
  // rotina nova marcada: some sem gravar nada e nao pede nome
  const n = abrirAGrade();
  acao(n, "grade-rotina-nova");
  acao(n, "grade-rotina-apagar");
  n.preencher({ "gr-livre": "2" });
  salvarGrade(n);
  assert.deepEqual(n.r("__cfg"), []);
  assert.equal(n.r("folhaAtual"), null);
});

test("rotinas: dois toques rapidos em + Nova rotina criam uma so; em Apagar rotina, nao caem no Manter", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  m.r('ACOES_HANGAR["grade-rotina-nova"]({})');
  assert.equal(m.r("Object.keys(folhaAtual.G.rotinas).length"), 1);
  const f = abrirComRotinas({ "rotina.f": FERIAS });
  acao(f, "grade-rotina-apagar");
  f.r('ACOES_HANGAR["grade-rotina-manter"]({})');
  assert.match(f.html(), /\(apagar ao salvar\)/, "o segundo toque nao desfaz");
  acao(f, "grade-rotina-manter");
  f.r('ACOES_HANGAR["grade-rotina-apagar"]({})');
  assert.ok(!f.html().includes("(apagar ao salvar)"));
});

test("rotinas: o aviso de cruzamento aparece, com quem vale no trecho em comum, e o salvar nao e recusado", () => {
  const NATAL = { nome: "Natal", de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) };
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.n": NATAL, "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(m), "f");
  assert.match(m.html(), /Cruza com “Natal”: no trecho em comum vale “Natal”\./);
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "n" });
  assert.match(m.html(), /Cruza com “Férias”: no trecho em comum vale “Natal”\./);
  m.preencher(camposAtuais(m, { "gr-rot-de": "2026-12-01" }));
  acao(m, "grade-rotina", { r: "f" });
  assert.match(m.html(), /Cruza com “Natal”: no trecho em comum vale “Férias”\./, "o aviso usa o que esta digitado");
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "p" });
  assert.ok(!m.html().includes("Cruza com"));
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "normal" });
  assert.ok(!m.html().includes("Cruza com"));
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.deepEqual(Object.keys(m.r("__cfg")[0]), ["rotina.n"]);
  assert.equal(m.r('__cfg[0]["rotina.n"].de'), "2026-12-01");
});

test("rotinas: as abas, + Bloco, Remover e Copiar agem dentro da rotina escolhida", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS });
  m.preencher(camposAtuais(m));
  acao(m, "grade-bloco");
  assert.match(m.html(), /id="gr-i-1" value="10:00"/);
  m.preencher(camposAtuais(m));
  acao(m, "grade-copiar");
  assert.match(m.r("__brindes[__brindes.length - 1]"), /Copiado para Seg, Ter, Qua, Sex/);
  const G = m.r("folhaAtual.G");
  for (const d of [1, 2, 3, 4, 5]) assert.deepEqual(G.rotinas.f.dias[d].map(b => b.nome), ["Praia", "Tarefas"], "dia " + d);
  assert.deepEqual(G.dias, {}, "a Normal nem foi carregada");
  acao(m, "grade-dia", { d: "1" });
  m.preencher(camposAtuais(m));
  acao(m, "grade-remover", { k: "0" });
  assert.deepEqual(m.r("folhaAtual.G.rotinas.f.dias[1].map(b => b.nome)"), ["Tarefas"]);
  m.preencher(camposAtuais(m));
  acao(m, "grade-ctx", { k: "0", c: "casa" });
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.deepEqual(Object.keys(g[0]), ["rotina.f"], "nenhuma grade.<dia> da Normal");
  assert.deepEqual(g[0]["rotina.f"].dias["1"], [Object.assign(blocoR("10:00", "11:00", "Tarefas"), { contextos: ["casa"] })]);
  assert.equal(g[0]["rotina.f"].dias["5"].length, 2);
  assert.deepEqual(g[0]["rotina.f"].dias["6"], []);
});

test("rotinas: nomes com HTML aparecem como texto no editor", () => {
  const m = abrirComRotinas({ "rotina.f": Object.assign({}, FERIAS, { nome: RUIM }), "rotina.n": { nome: RUIM, de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) } });
  const h = m.html();
  assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
});

/* ---------- correcoes da revisao: locais e grade ---------- */
const NOMES_FABRICA = { "hl-pc": "No PC", "hl-celular": "No celular", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro" };
const SEM_LOCAIS = 'PV.cfg = Object.fromEntries(LOCAIS_DE_FABRICA.map(l => ["local." + l.id, null]))';

test("Salvar com texto em Novo local cria o local no mesmo Banco.cfg, junto com os nomes mudados", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "No computador", "hl-novo": "  No sítio " }));
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "uma chamada so");
  assert.deepEqual(g[0]["local.pc"], { nome: "No computador", ordem: 1 });
  const novos = Object.entries(g[0]).filter(([k]) => k !== "local.pc");
  assert.equal(novos.length, 1);
  assert.match(novos[0][0], /^local\./);
  assert.deepEqual(novos[0][1], { nome: "No sítio", ordem: 7 });
});

test("Salvar com Novo local vazio nao cria nada", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-novo": "   " }));
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  assert.deepEqual(m.r("__cfg"), []);
});

test("frase do registro: primeiro nome novo de um local de fabrica e mudanca, nao criacao", () => {
  const m = carregar();
  const f = (alvo, a, b, acao) => m.r(`regFrasesLocal(${JSON.stringify({ alvo, acao, campos: { [alvo]: [a, b] } })})`);
  assert.deepEqual(f("local.pc", null, { nome: "No computador", ordem: 1 }, "criou"), ["Mudou o local: No PC → No computador"]);
  assert.deepEqual(f("local.zzz", null, { nome: "No sítio", ordem: 7 }, "criou"), ["Criou o local No sítio"]);
});

test("salvar a ficha de tarefa com local apagado nao regrava o contexto", async () => {
  const m = carregar({ itens: [solto("a", { contexto: "rua" })] });
  m.r('PV.cfg = { "local.rua": null }; abrirEdicao("a")');
  m.preencher({ "e-titulo": "Item a novo", "e-nota": "", "e-lista": "proximas", "e-min": "", "e-quem": "", "e-quando": "", "e-dia": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" });
  m.semTrava(); await m.r('salvarItem("a")');
  assert.equal(m.it("a").titulo, "Item a novo");
  assert.equal(m.it("a").contexto, "rua", "o id velho fica como estava");
  // trocar de verdade ainda grava
  m.r('abrirEdicao("a"); ACOES_TRIAGEM["ficha-ctx"]({ c: "casa" })');
  m.preencher({ "e-titulo": "Item a novo", "e-nota": "", "e-lista": "proximas", "e-min": "", "e-quem": "", "e-quando": "", "e-dia": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" });
  m.semTrava(); await m.r('salvarItem("a")');
  assert.deepEqual([m.it("a").contexto, m.it("a").contextos], ["casa", ["casa"]]);
});

test("Locais com dois aparelhos: Salvar compara com o que a folha mostrou ao abrir", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  // outro aparelho renomeia o PC e cria um local
  m.r('PV.cfg = Object.assign({}, PV.cfg, { "local.pc": { nome: "Outro nome", ordem: 1 }, "local.novo": { nome: "Criado fora", ordem: 9 } })');
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-casa": "Na casa" }));  // sem campo para "novo": a folha nunca o mostrou
  m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "local.casa": { nome: "Na casa", ordem: 5 } }], "so a linha que ele mexeu; o PC do outro aparelho fica");
  assert.ok(!m.r("__brindes").includes("Escreva o nome do local."));
});

test("Remover guarda os nomes digitados e a folha volta com eles, confirmando ou nao", () => {
  const m = carregar();
  m.semTrava(); acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "Meu computador", "hl-novo": "Rascunho" }));
  m.semTrava(); acao(m, "locais-remover", { id: "rua" });
  assert.match(m.html(), /Remover o local/);
  m.r("confirmarSim()");
  assert.match(m.html(), /id="hl-pc" value="Meu computador"/);
  assert.match(m.html(), /id="hl-novo"[^>]*value="Rascunho"/);
  assert.ok(!m.html().includes('id="hl-rua"'));
  m.semTrava(); acao(m, "locais-remover", { id: "casa" });
  m.r("fecharFolha()");  // Cancelar
  assert.match(m.html(), /id="hl-pc" value="Meu computador"/);
  assert.ok(m.html().includes('id="hl-casa"'));
});

test("mudar De ou Ate redesenha o aviso de cruzamento sem perder o digitado", () => {
  const NATAL = { nome: "Natal", de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) };
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.n": NATAL, "rotina.p": PASCOA });
  acao(m, "grade-rotina", { r: "p" });
  assert.ok(!m.html().includes("Cruza com"));
  m.preencher(camposAtuais(m, { "gr-rot-nome": "Páscoa nova", "gr-rot-de": "2026-12-21", "gr-rot-ate": "2026-12-24" }));
  m.r('mudouPeriodoDaRotina({ id: "gr-rot-de" })');
  assert.match(m.html(), /Cruza com “Natal”/);
  assert.match(m.html(), /id="gr-rot-nome" value="Páscoa nova"/);
});

test("sem nenhum local, o campo Onde some da ficha, da triagem, das Acoes e dos blocos da grade", () => {
  const m = carregar({ itens: [solto("a"), solto("t", { lista: "entrada" })] });
  m.r(SEM_LOCAIS);
  m.r('abrirEdicao("a")');
  assert.ok(!m.html().includes('id="e-ctx"'));
  m.r('abrirTriagem("t")');
  assert.ok(!m.html().includes("Onde:"));
  m.r('T.rota = "acoes"; T.sub = "proximas"');
  assert.ok(!m.r("telaAcoes()").includes("Filtrar por lugar"));
  m.r("abrirGrade()");
  assert.ok(!m.html().includes('data-acao="grade-ctx"'));
  const c = carregar({ itens: [solto("a")] });
  c.r('abrirEdicao("a")');
  assert.ok(c.html().includes('id="e-ctx"'), "com locais, continua");
});
