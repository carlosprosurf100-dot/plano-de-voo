// Percepcoes do mes (pedido de 28/12/2026): no fim de cada mes ele anota o que aconteceu e o que aprendeu (Pessoal e
// Empresa); 15 dias antes do mesmo mes no ano seguinte, o Hoje mostra essas anotacoes para ele se preparar. Cada mes
// de cada ano mora numa chave so da configuracao (percepcao.AAAA-MM). Regras em percepcoes.js; tela, folha, faixas e
// toques em telas-percepcoes.js.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const em = (a, m, d, h = 12) => new Date(a, m - 1, d, h, 0).getTime();
const AGORA = em(2026, 12, 10);  // quinta, 10/12/2026, meio-dia
const ANIV = { nome: "Aniversários", peso: 2, ordem: 5, subs: [], acoes: "nodia" };
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
function com({ cfg = {}, itens = [], agoraEm = AGORA, globais = {} } = {}) {
  const m = carregar({ agoraEm, itens: itens.map(i => tarefa(i.id, i)), globais });
  m.r(`PV.cfg = ${J(Object.assign({ "rota.aniv": ANIV }, cfg))}`);
  return m;
}
const nota = (pessoal, empresa = "", mudado = 1) => ({ pessoal, empresa, mudado });

/* ---------- percepcoes.js ---------- */
test("pcLer: so o objeto com algum texto vale; parte que nao e texto vira vazio", () => {
  const m = com({ cfg: {
    "percepcao.2026-12": nota("presentes", "caixa apertado"), "percepcao.2025-12": "x", "percepcao.2024-12": { pessoal: 5, empresa: "vendas" },
    "percepcao.2023-12": { pessoal: " ", empresa: "" },
  } });
  assert.deepEqual(m.r("pcLer(2026, 12)"), nota("presentes", "caixa apertado"));
  assert.equal(m.r("pcLer(2025, 12)"), null);
  assert.deepEqual(m.r("pcLer(2024, 12)"), { pessoal: "", empresa: "vendas", mudado: 0 });
  assert.equal(m.r("pcLer(2023, 12)"), null);
  assert.equal(m.r("pcLer(2022, 12)"), null);
  assert.equal(m.r("pcChave(2026, 3)"), "percepcao.2026-03");
  assert.equal(m.r("pcRotulo(2026, 3)"), "março de 2026");
});

test("pcAnosDoMes: do ano mais novo ao mais velho, so as chaves de mes", () => {
  const m = com({ cfg: {
    "percepcao.2024-12": nota("a"), "percepcao.2026-12": nota("b"), "percepcao.2026-11": nota("c"),
    "percepcao.visto": "2026-12", "percepcao.2026-13": nota("d"), "percepcao.pulado": "2026-12",
  } });
  assert.deepEqual(m.r("pcAnosDoMes(12).map(x => x.ano)"), [2026, 2024]);
  assert.deepEqual(m.r("pcAnosDoMes(12)[0]"), { ano: 2026, pessoal: "b", empresa: "", mudado: 1 });
  assert.deepEqual(m.r("pcAnosDoMes(1)"), []);
});

test("pcValor: apara, corta em 5000 e as duas vazias viram null", () => {
  const m = com();
  assert.deepEqual(m.r(`pcValor("  a ", "", ${AGORA})`), { pessoal: "a", empresa: "", mudado: AGORA });
  assert.equal(m.r('pcValor("", " ", 1)'), null);
  assert.equal(m.r('pcValor("x".repeat(6000), "", 1).pessoal.length'), 5000);
});

test("pcLinhas: linhas com texto, sem o marcador do comeco", () => {
  const m = com();
  assert.deepEqual(m.r(`pcLinhas(${J("- a\n\n• b\n  c \n* d\n")})`), ["a", "b", "c", "d"]);
  assert.deepEqual(m.r("pcLinhas(null)"), []);
});

test("pcPrazo: a vespera da proxima vez que o mes comeca", () => {
  const m = com();
  assert.equal(m.r(`pcPrazo(1, ${AGORA})`), "2026-12-31");
  assert.equal(m.r(`pcPrazo(12, ${AGORA})`), "2027-11-30");
  assert.equal(m.r(`pcPrazo(3, ${AGORA})`), "2027-02-28");
  assert.equal(m.r(`pcPrazo(1, ${em(2027, 1, 1)})`), "2027-12-31");
});

test("pcAvisoPreparar: de 15 dias antes ate a vespera, so com o que mostrar e ate o Ja vi", () => {
  const comJan = { "percepcao.2025-01": nota("ferias") };
  assert.equal(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 16)})`), null);
  assert.deepEqual(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 17, 0)})`), { ano: 2027, mes: 1 });
  assert.deepEqual(com({ cfg: comJan }).r(`pcAvisoPreparar(${em(2026, 12, 31, 23)})`), { ano: 2027, mes: 1 });
  assert.equal(com().r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  assert.equal(com({ cfg: Object.assign({ "percepcao.visto": "2027-01" }, comJan) }).r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  assert.equal(com({ cfg: { "percepcao.2027-01": nota("deste ano") } }).r(`pcAvisoPreparar(${em(2026, 12, 20)})`), null);
  const soAniv = com({ itens: [{ id: "ana", titulo: "Aniversário da Ana", rota: "aniv", dia: "2027-01-05" }] });
  assert.deepEqual(soAniv.r(`pcAvisoPreparar(${em(2026, 12, 20)})`), { ano: 2027, mes: 1 });
});

test("pcAvisoBalanco: do ultimo dia do mes ate o dia 5 do seguinte, enquanto o mes nao tem anotacao", () => {
  assert.equal(com().r(`pcAvisoBalanco(${em(2026, 12, 30)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2026, 12, 31, 0)})`), { ano: 2026, mes: 12 });
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2027, 1, 5, 23)})`), { ano: 2026, mes: 12 });
  assert.equal(com().r(`pcAvisoBalanco(${em(2027, 1, 6)})`), null);
  assert.equal(com({ cfg: { "percepcao.2026-12": nota("feito") } }).r(`pcAvisoBalanco(${em(2026, 12, 31)})`), null);
  assert.equal(com({ cfg: { "percepcao.pulado": "2026-12" } }).r(`pcAvisoBalanco(${em(2027, 1, 2)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2028, 2, 29)})`), { ano: 2028, mes: 2 });
  assert.equal(com().r(`pcAvisoBalanco(${em(2028, 2, 28)})`), null);
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2027, 2, 28)})`), { ano: 2027, mes: 2 });
  assert.deepEqual(com().r(`pcAvisoBalanco(${em(2026, 11, 30)})`), { ano: 2026, mes: 11 });
});

test("pcAniversarios: abertas da categoria de aniversarios com data no mes, pelo dia", () => {
  const m = com({ cfg: { "rota.outra": { nome: "Outra", peso: 2, ordem: 6, subs: [] } }, itens: [
    { id: "ana", titulo: "Ana", rota: "aniv", dia: "2027-01-05" },
    { id: "bia", titulo: "Bia", rota: "aniv", quando: "2027-01-02T09:00" },
    { id: "feita", rota: "aniv", dia: "2027-01-03", feitoEm: 1, lista: "feito" },
    { id: "anot", rota: "aniv", dia: "2027-01-04", lista: "referencia" },
    { id: "fora", rota: "outra", dia: "2027-01-04" },
    { id: "fev", rota: "aniv", dia: "2027-02-04" },
  ] });
  assert.deepEqual(m.r("pcAniversarios(1).map(i => i.id)"), ["bia", "ana"]);
  assert.deepEqual(m.r("pcAniversarios(3)"), []);
});

/* ---------- o Registro e o ditado ---------- */
test("Registro: as chaves das percepcoes em portugues", () => {
  const m = com();
  const linha = (alvo, depois) => `frasesDaLinha(${J({ tabela: "config", acao: "mudou", alvo, campos: { [alvo]: [null, depois] } })})`;
  assert.deepEqual(m.r(linha("percepcao.2026-12", { pessoal: "a" })), ["Anotou as percepções de dezembro de 2026"]);
  assert.deepEqual(m.r(linha("percepcao.2026-12", null)), ["Apagou as percepções de dezembro de 2026"]);
  assert.deepEqual(m.r(linha("percepcao.visto", "2027-01")), ["Dispensou o aviso para se preparar"]);
  assert.deepEqual(m.r(linha("percepcao.pulado", "2026-12")), ["Pulou o balanço do mês"]);
});

test("Ditar num campo das percepcoes nao mexe no rascunho da captura", () => {
  const m = com();
  m.r(`window.SpeechRecognition = class { start() { globalThis.__rec = this; } stop() {} };
    document.getElementById("pc-pessoal").value = ""; C.texto = "rascunho da entrada"; capDitar("pc-pessoal");
    __rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "presente da Ana" }], { isFinal: true })] });`);
  assert.equal(m.r('document.getElementById("pc-pessoal").value'), "presente da Ana");
  assert.equal(m.r("C.texto"), "rascunho da entrada");
});

/* ---------- a parte Percepcoes na Memoria ---------- */
const naMemoria = (opts = {}, mes = "") => { const m = com(opts); m.r(`T.rota = "memoria"; T.subs.memoria = "percepcoes"; T.pcMes = ${J(mes)}`); return m; };
const conta = (h, s) => h.split(s).length - 1;
const ultimoItem = m => m.r('(__gravou.filter(g => g[0] === "item").pop() || [])[1] || null');
const itensGravados = m => m.r('__gravou.filter(g => g[0] === "item").length');

test("grade: os 12 meses, quantos anos cada um tem e sem a caixa de busca", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-12": nota("a"), "percepcao.2025-12": nota("b"), "percepcao.2026-03": nota("c") } });
  const h = m.r("telaMemoria()");
  assert.equal(conta(h, 'data-acao="pc-mes"'), 12);
  assert.ok(h.includes('data-v="12"') && h.includes("2 anos") && h.includes("1 ano"));
  assert.ok(h.includes('data-acao="memoria-sub"') && h.includes("Percepções"));
  assert.ok(!h.includes('id="mem-busca"'));
  m.r('ACOES["pc-mes"]({ v: "3" })');
  assert.equal(m.r("T.pcMes"), 3);
  m.r('ACOES["pc-meses"]({})');
  assert.equal(m.r("T.pcMes"), "");
});

test("mes aberto: os anos do mais novo ao mais velho, cada linha com Virar tarefa, texto escapado e os aniversarios", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-12": nota(`- presente da Ana\n- ${RUIM}`, "caixa apertado"), "percepcao.2024-12": nota("natal em casa") },
    itens: [{ id: "ana", titulo: "Aniversário da Ana", rota: "aniv", dia: "2026-12-20" }] }, 12);
  const h = m.r("telaMemoria()");
  assert.ok(h.indexOf('data-ano="2026"') < h.indexOf('data-ano="2024"'));
  assert.ok(h.includes('data-acao="pc-tarefa" data-ano="2026" data-mes="12" data-parte="pessoal" data-n="1"'));
  assert.ok(h.includes('data-acao="pc-tarefa" data-ano="2026" data-mes="12" data-parte="empresa" data-n="0"'));
  assert.ok(!h.includes(RUIM) && h.includes("&lt;img"));
  assert.ok(h.includes("Aniversários em dezembro") && h.includes('data-acao="editar" data-id="ana"'));
  assert.ok(h.includes('data-form="pc-nova-tarefa"'));
  assert.ok(!h.includes("Anotar 2026"));
  const nov = naMemoria({}, 11).r("telaMemoria()");
  assert.ok(nov.includes("Anotar 2026") && nov.includes('data-acao="pc-anotar-outro" data-mes="11"'));
});

test("configuracao estragada nao quebra a grade nem o mes", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-12": "x", "percepcao.2025-12": { pessoal: 5 } } }, 12);
  assert.ok(m.r("telaMemoria()").includes("Dezembro"));
  m.r('T.pcMes = ""');
  assert.ok(m.r("telaMemoria()").includes("nada ainda"));
});

test("folha do mes: abre com o texto, salva na chave do mes e as duas vazias gravam null", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-12": nota(RUIM, "vendas") } }, 12);
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  const h = m.html();
  assert.ok(h.includes('id="pc-pessoal"') && h.includes('id="pc-empresa"') && h.includes("Dezembro de 2026"));
  assert.ok(!h.includes(RUIM) && h.includes("vendas"));
  m.preencher({ "pc-pessoal": "  presentes  ", "pc-empresa": "caixa" });
  m.semTrava(); m.r('FORMS["pc-salvar"]()');
  assert.deepEqual(m.r('PV.cfg["percepcao.2026-12"]'), { pessoal: "presentes", empresa: "caixa", mudado: AGORA });
  assert.equal(m.r("folhaAtual"), null);
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  m.preencher({ "pc-pessoal": "", "pc-empresa": " " });
  m.semTrava(); m.r('FORMS["pc-salvar"]()');
  assert.deepEqual(m.r("__cfg.pop()"), { "percepcao.2026-12": null });
});

test("folha do mes: o rascunho sobrevive a outra folha por cima", () => {
  const m = naMemoria({}, 12);
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  m.preencher({ "pc-pessoal": "meio escrito", "pc-empresa": "" });
  m.r('abrirFolha({ desenhar: () => "outra" })');
  m.r("fecharFolha()");
  assert.ok(m.html().includes("meio escrito"));
});

test("Anotar outro ano: do ano atual ate 5 para tras", () => {
  const m = naMemoria({}, 12);
  m.r('document.getElementById("pc-ano").value = "2025"; ACOES["pc-anotar-outro"]({ mes: "12" })');
  assert.equal(m.r("folhaAtual && folhaAtual.P ? folhaAtual.P.ano : null"), 2025);
  assert.ok(m.html().includes("Dezembro de 2025"));
  m.r("fecharFolha()");
  m.r('document.getElementById("pc-ano").value = "2020"; ACOES["pc-anotar-outro"]({ mes: "12" })');
  assert.equal(m.r("folhaAtual"), null);
});

test("Virar tarefa: a linha vira proxima acao com prazo na vespera do mes; Empresa leva a rota trabalho", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-01": nota("presente da Ana", "- estoque de verão\n- caixa") } }, 1);
  m.semTrava(); m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "empresa", n: "0" })');
  const it = ultimoItem(m);
  assert.equal(it.titulo, "estoque de verão");
  assert.equal(it.lista, "proximas");
  assert.equal(it.prazo, "2026-12-31");
  assert.equal(it.rota, "trabalho");
  assert.equal(m.r("folhaAtual && folhaAtual.E ? folhaAtual.id : null"), it.id);
  m.r("fecharFolha()");
  m.semTrava(); m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "pessoal", n: "0" })');
  assert.ok(!ultimoItem(m).rota && ultimoItem(m).titulo === "presente da Ana");
});

test("Virar tarefa: toque repetido cria uma so; linha que nao existe nao cria", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-01": nota("a") } }, 1);
  m.semTrava();
  m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "pessoal", n: "0" })');
  m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "pessoal", n: "0" })');
  assert.equal(itensGravados(m), 1);
  m.r("fecharFolha()");
  m.semTrava(); m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "pessoal", n: "5" })');
  m.semTrava(); m.r('ACOES["pc-tarefa"]({ ano: "2026", mes: "1", parte: "outra", n: "0" })');
  assert.equal(itensGravados(m), 1);
});

test("Nova tarefa de preparacao: vazia so avisa; com texto vira proxima acao com o prazo do mes aberto", () => {
  const m = naMemoria({}, 1);
  m.r('var __campo = { value: "  " }, __form = { querySelector: () => __campo }');
  m.semTrava(); m.r('FORMS["pc-nova-tarefa"](__form)');
  assert.equal(itensGravados(m), 0);
  m.r('__campo.value = "Comprar presente"');
  m.semTrava(); m.r('FORMS["pc-nova-tarefa"](__form)');
  const it = ultimoItem(m);
  assert.equal(it.titulo, "Comprar presente");
  assert.equal(it.prazo, "2026-12-31");
  assert.equal(m.r("__campo.value"), "");
});

/* ---------- as faixas do Hoje ---------- */
const noHoje = (opts = {}) => { const m = com(opts); m.r('T.rota = "hoje"; T.subs.hoje = "hoje"'); return m; };

test("Prepare-se: faixa no Hoje com Ver e Ja vi, e Ja vi some com ela", () => {
  const m = noHoje({ agoraEm: em(2026, 12, 17), cfg: { "percepcao.2025-01": nota("férias da empresa") },
    itens: [{ id: "ana", titulo: "Aniversário da Ana", rota: "aniv", dia: "2027-01-05" }] });
  const h = m.r("telaHoje()");
  assert.ok(h.includes('class="aviso pc-aviso"') && h.includes("Prepare-se para janeiro"));
  assert.ok(h.includes("anotações de 1 ano") && h.includes("1 aniversário"));
  assert.ok(h.includes('data-acao="pc-abrir" data-mes="1"') && h.includes('data-acao="pc-visto" data-chave="2027-01"'));
  m.semTrava(); m.r('ACOES["pc-visto"]({ chave: "x" })');
  assert.equal(m.r("__cfg.length"), 0);
  m.semTrava(); m.r('ACOES["pc-visto"]({ chave: "2027-01" })');
  assert.deepEqual(m.r("__cfg.pop()"), { "percepcao.visto": "2027-01" });
  assert.ok(!m.r("telaHoje()").includes("Prepare-se"));
});

test("Ver do Prepare-se abre o mes nas Percepcoes", () => {
  const m = noHoje({ agoraEm: em(2026, 12, 17), cfg: { "percepcao.2025-01": nota("a") } });
  m.r('ACOES["pc-abrir"]({ mes: "1" })');
  assert.equal(m.r("T.rota"), "memoria");
  assert.equal(m.r("T.subs.memoria"), "percepcoes");
  assert.equal(m.r("T.pcMes"), 1);
});

test("Como foi: faixa no ultimo dia, Anotar abre a folha do mes e Pular some com ela", () => {
  const m = noHoje({ agoraEm: em(2026, 12, 31) });
  const h = m.r("telaHoje()");
  assert.ok(h.includes("Como foi dezembro?"));
  assert.ok(h.includes('data-acao="pc-balanco" data-ano="2026" data-mes="12"') && h.includes('data-acao="pc-pular" data-chave="2026-12"'));
  m.r('ACOES["pc-balanco"]({ ano: "2026", mes: "12" })');
  assert.deepEqual(m.r("[folhaAtual.P.ano, folhaAtual.P.mes]"), [2026, 12]);
  m.r("fecharFolha()");
  m.semTrava(); m.r('ACOES["pc-pular"]({ chave: "2026-12" })');
  assert.deepEqual(m.r("__cfg.pop()"), { "percepcao.pulado": "2026-12" });
  assert.ok(!m.r("telaHoje()").includes("Como foi"));
});

test("as faixas escapam o que nao e delas e nao aparecem fora da janela", () => {
  const m = noHoje({ agoraEm: em(2026, 12, 10), cfg: { "percepcao.2025-01": nota(RUIM) } });
  const h = m.r("telaHoje()");
  assert.ok(!h.includes("Prepare-se") && !h.includes("Como foi") && !h.includes(RUIM));
});

/* ---------- correcoes da revisao final ---------- */
test("Anotar: mes que ainda nao chegou neste ano vai para o ano passado, e o ano futuro e recusado", () => {
  const m = naMemoria({ agoraEm: em(2027, 1, 2) }, 12);
  const h = m.r("telaMemoria()");
  assert.ok(h.includes("Anotar 2026") && !h.includes("Anotar 2027") && !h.includes('<option value="2027">'));
  m.r('document.getElementById("pc-ano").value = "2027"; ACOES["pc-anotar-outro"]({ mes: "12" })');
  assert.equal(m.r("folhaAtual"), null);
  m.r('T.pcMes = 1');
  assert.ok(m.r("telaMemoria()").includes("Anotar 2027"));
});

test("folha do mes: o que foi digitado volta ao reabrir depois de fechar sem salvar; salvar limpa o rascunho", () => {
  const m = naMemoria({ cfg: { "percepcao.2026-12": nota("salvo") } }, 12);
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  m.preencher({ "pc-pessoal": "reflexão longa", "pc-empresa": "" });
  m.r("fecharFolha()");
  m.preencher({ "pc-pessoal": "", "pc-empresa": "" });
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  assert.ok(m.html().includes("reflexão longa"));
  m.preencher({ "pc-pessoal": "reflexão longa", "pc-empresa": "" });
  m.semTrava(); m.r('FORMS["pc-salvar"]()');
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  assert.ok(m.html().includes("reflexão longa"));
  m.r("fecharFolha()");
  m.r('Banco.cfg({ "percepcao.2026-12": { pessoal: "de outro aparelho", empresa: "", mudado: 2 } })');
  m.r('ACOES["pc-editar"]({ ano: "2026", mes: "12" })');
  assert.ok(m.html().includes("de outro aparelho"));
});

test("pcLinhas: sinal de menos e asterisco colados ao texto ficam", () => {
  const m = com();
  assert.deepEqual(m.r(`pcLinhas(${J("-30% nas vendas\n- item\n*frete* subiu\n•x")})`), ["-30% nas vendas", "item", "*frete* subiu", "x"]);
});

test("pcAniversarios: o dia do aniversario vale mais que o lembrete da vespera", () => {
  const m = com({ itens: [{ id: "ana", titulo: "Ana", rota: "aniv", dia: "2027-01-05", quando: "2026-12-29T09:00" }] });
  assert.deepEqual(m.r("pcAniversarios(1).map(i => i.id)"), ["ana"]);
  assert.deepEqual(m.r("pcAniversarios(12)"), []);
});

test("ajuda da Memoria diz que as Percepcoes avisam no Hoje", () => {
  const t = com().r("AJUDA.memoria[1]");
  assert.ok(t.includes("Percepções") && !t.endsWith("Nada aqui toca nem entra em Hoje."));
});
