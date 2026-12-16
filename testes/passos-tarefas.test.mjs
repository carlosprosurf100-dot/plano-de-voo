// Os passos que viram tarefas (src/passos.js, 4.3): pai e ordem, o passo da vez, o "de hoje" com passos (deHoje e
// ehDeHojeEm, dados.js), o acerto das maes e a conversao dos passos antigos (item.subtarefas). As regras dos passos
// antigos continuam em passos.test.mjs; o Hoje com passos, na tela, em hoje.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { carregar } from "./apoio-telas.mjs";
import { assentar, carregar as comNuvem } from "./apoio-integracao.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10";
/* relogio de mentira: 10/12/2026, 12:00. Os itens entram em PV.itens na ordem dada (criado 1, 2, 3...). */
function mundo(itens = []) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = ${AGORA}; const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext("var acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);", ctx);  // o do nucleo.js, que precisa da tela
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((c, k) => r(`PV.itens.set(${J(c.id)}, novoItem(${J(Object.assign({ titulo: c.id, lista: "proximas", criado: k + 1 }, c))}))`));
  return r;
}
const passo = (id, ordem, mais = {}) => Object.assign({ id, pai: "m", ordem }, mais);
/* os ids que a regra diz que sao de hoje, na ordem de PV.itens */
const deHoje = (r, extra = "") => r(`[...PV.itens.values()].filter(i => deHoje(i, ${J(HOJE)}, Date.now()${extra})).map(i => i.id)`);
const ehDeHojeEm = r => r(`[...PV.itens.values()].filter(i => ehDeHojeEm(i, ${J(HOJE)})).map(i => i.id)`);

/* ---------- pai e ordem ---------- */
test("filhosDe: pela ordem (no empate, o mais antigo; sem ordem, no fim); o do lixo e o de outra mãe ficam de fora", () => {
  const r = mundo([{ id: "m" }, passo("c", 2), passo("a", 0), passo("b", 1), passo("lixo", 0, { lista: "lixo" }),
    { id: "outro", pai: "x", ordem: 0 }, passo("semOrdem"), passo("b2", 1)]);
  const certo = ["a", "b", "b2", "c", "semOrdem"];
  assert.deepEqual(r(`filhosDe("m").map(i => i.id)`), certo);
  assert.deepEqual(r(`filhosDe("m", [...PV.itens.values()].reverse()).map(i => i.id)`), certo);  // a ordem de entrada nao importa
  assert.deepEqual(r("filhosDe(null)"), []);
  assert.equal(r(`ehMae(PV.itens.get("m"))`), true);
  assert.equal(r(`ehMae(PV.itens.get("a"))`), false);
});

test("passoDaVez: o primeiro aberto pela ordem; com todos feitos, null (e a mãe continua mãe)", () => {
  const r = mundo([{ id: "m" }, passo("c", 2), passo("a", 0, { feitoEm: 100 }), passo("b", 1)]);
  assert.equal(r(`passoDaVez("m").id`), "b");
  assert.deepEqual(r(`passosAbertosDe("m").map(i => i.id)`), ["b", "c"]);
  assert.equal(r(`temPassoAberto(PV.itens.get("m"))`), true);
  r(`for (const id of ["b", "c"]) PV.itens.get(id).feitoEm = 200`);
  assert.equal(r(`passoDaVez("m")`), null);
  assert.equal(r(`temPassoAberto(PV.itens.get("m"))`), false);
  assert.equal(r(`ehMae(PV.itens.get("m"))`), true);
});

test("maeDe: a mãe viva, também a do arquivo; sem pai, com a mãe sumida ou no lixo, null", () => {
  const r = mundo([{ id: "m" }, passo("a", 0), { id: "solto" }, { id: "orfao", pai: "sumiu", ordem: 0 }, { id: "noLixo", lista: "lixo" }, { id: "x", pai: "noLixo", ordem: 0 }]);
  r(`PV.arquivo = [novoItem({ id: "arq", lista: "feito", feitoEm: 1 })]; PV.itens.set("y", novoItem({ id: "y", pai: "arq", ordem: 0 }))`);
  assert.equal(r(`maeDe(PV.itens.get("a")).id`), "m");
  assert.equal(r(`maeDe(PV.itens.get("y")).id`), "arq");
  for (const id of ["solto", "orfao", "x"]) assert.equal(r(`maeDe(PV.itens.get(${J(id)}))`), null, id);
});

test("novoPasso: em Próximas, com a mãe e a rota dela, no fim da fila, sem plano e sem escala; não grava", () => {
  const r = mundo([{ id: "m", rota: "saude", plano: "p", escala: "e1" }, passo("a", 0), passo("b", 4), passo("velho", 9, { lista: "lixo" })]);
  const p = r(`novoPasso(PV.itens.get("m"), "  Ligar para o banco  ")`);
  assert.deepEqual([p.titulo, p.lista, p.pai, p.ordem, p.rota, p.plano, p.escala], ["Ligar para o banco", "proximas", "m", 5, "saude", null, null]);
  assert.equal(r("PV.itens.size"), 4);
  assert.equal(r(`novoPasso(novoItem({ id: "sem" }), "x").ordem`), 0);
});

/* ---------- o "de hoje" com passos ---------- */
test("deHoje: mãe com a estrela de hoje e 3 passos sem data: só o passo da vez é de hoje, e a mãe não", () => {
  const r = mundo([{ id: "m", hoje: HOJE }, passo("a", 0), passo("b", 1), passo("c", 2), { id: "solta", hoje: HOJE }]);
  assert.deepEqual(deHoje(r), ["a", "solta"]);
  assert.deepEqual(ehDeHojeEm(r), ["a", "solta"]);  // a mesma regra, a da celebracao
  // concluido o da vez, o seguinte entra no lugar
  r(`PV.itens.get("a").feitoEm = Date.now()`);
  assert.deepEqual(r(`[...PV.itens.values()].filter(i => !i.feitoEm && deHoje(i, ${J(HOJE)}, Date.now())).map(i => i.id)`), ["b", "solta"]);
  // os itens podem vir num iteravel que so se le uma vez
  assert.deepEqual(r(`[...PV.itens.values()].filter(i => !i.feitoEm && deHoje(i, ${J(HOJE)}, Date.now(), PV.itens.values())).map(i => i.id)`), ["b", "solta"]);
  // sem passo aberto, a mae volta a valer por si (ate o acerto a concluir)
  r(`for (const id of ["b", "c"]) PV.itens.get(id).feitoEm = Date.now()`);
  assert.deepEqual(r(`[...PV.itens.values()].filter(i => !i.feitoEm && deHoje(i, ${J(HOJE)}, Date.now())).map(i => i.id)`), ["m", "solta"]);
});

test("deHoje: um passo que não é o da vez, com o dia marcado para hoje, também é de hoje", () => {
  const r = mundo([{ id: "m", hoje: HOJE }, passo("a", 0), passo("b", 1, { dia: HOJE }), passo("c", 2)]);
  assert.deepEqual(deHoje(r), ["a", "b"]);
  assert.deepEqual(ehDeHojeEm(r), ["a", "b"]);
});

test("deHoje: mãe sem data: nenhum passo sem data é de hoje; o passo com data própria é. Mãe concluída: o passo não herda", () => {
  const r = mundo([{ id: "m" }, passo("a", 0), passo("b", 1), passo("c", 2, { quando: HOJE + "T09:00" })]);
  assert.deepEqual(deHoje(r), ["c"]);
  // a mae com prazo vencido e passo aberto sai; o passo da vez entra no lugar dela
  r(`PV.itens.get("m").prazo = "2026-12-09"`);
  assert.deepEqual(deHoje(r), ["a", "c"]);
  assert.deepEqual(ehDeHojeEm(r), ["a"]);  // ehDeHojeEm nao olha o lembrete (como antes)
  // mae concluida (com passo aberto, antes do acerto): o passo vale so por si
  r(`Object.assign(PV.itens.get("m"), { hoje: ${J(HOJE)}, feitoEm: 5 })`);
  assert.deepEqual(deHoje(r), ["c"]);
});

/* ---------- o acerto das maes ---------- */
test("maesParaAcertar: todos os passos feitos fecham a mãe na hora do último; passo aberto reabre a concluída; sem passos, nada", () => {
  const r = mundo([
    { id: "m" }, passo("a", 0, { feitoEm: 100 }), passo("b", 1, { feitoEm: 200 }),
    { id: "m2", feitoEm: 50 }, { id: "a2", pai: "m2", ordem: 0, feitoEm: 40 }, { id: "b2", pai: "m2", ordem: 1 },
    { id: "solta" }, { id: "feitaSolta", feitoEm: 10 },
    { id: "m3" }, { id: "a3", pai: "m3", ordem: 0 },                                   // aberta, passo aberto: fica
    { id: "m4", feitoEm: 300 }, { id: "a4", pai: "m4", ordem: 0, feitoEm: 250 },       // feita, tudo feito: fica
    { id: "m5" }, { id: "a5", pai: "m5", ordem: 0, feitoEm: 70 }, { id: "b5", pai: "m5", ordem: 1, lista: "lixo" },  // o do lixo nao conta
    { id: "m6", lista: "lixo" }, { id: "a6", pai: "m6", ordem: 0, feitoEm: 9 },       // mae no lixo: fica
  ]);
  const a = r("maesParaAcertar(PV.itens.values(), Date.now())");
  assert.deepEqual(a.fechar.map(m => [m.id, m.feitoEm]), [["m", 200], ["m5", 70]]);
  assert.deepEqual(a.reabrir.map(m => [m.id, m.feitoEm]), [["m2", null]]);
  assert.equal(a.fechar[0].titulo, "m");
  // copias: nada mudou em PV.itens
  assert.equal(r(`PV.itens.get("m").feitoEm`), null);
  assert.equal(r(`PV.itens.get("m2").feitoEm`), 50);
  assert.deepEqual(r("maesParaAcertar([], Date.now())"), { fechar: [], reabrir: [], concluir: [] });
});

test("acertarMaes: grava só as mães que mudam, sem brinde; de novo, nada", () => {
  const t = (id, mais = {}) => Object.assign({ id, lista: "proximas", plano: null, escala: null }, mais);
  const m = carregar({ agoraEm: AGORA, itens: [
    t("m1"), t("a1", { pai: "m1", ordem: 0, feitoEm: 100 }), t("b1", { pai: "m1", ordem: 1, feitoEm: 200 }),
    t("m2", { feitoEm: 50 }), t("a2", { pai: "m2", ordem: 0 }),
    t("m3"), t("a3", { pai: "m3", ordem: 0 }),
  ] });
  assert.equal(m.r("acertarMaes()"), 2);
  assert.deepEqual(m.r("__gravou.map(g => [g[0], g[1].id, g[1].feitoEm])"), [["item", "m1", 200], ["item", "m2", null]]);
  assert.deepEqual(m.r("__brindes"), []);
  assert.equal(m.it("m1").feitoEm, 200);
  assert.equal(m.r("acertarMaes()"), 0);
  assert.equal(m.r("__gravou.length"), 2);
});

/* ---------- a conversao dos passos antigos ---------- */
test("passosParaTarefas: cada passo antigo vira um item de id fixo, com ordem, nota, fotos e feito; a mãe sai sem passos", () => {
  const r = mundo();
  const mae = { id: "m", titulo: "Pagar boleto", lista: "proximas", rota: "casa", criado: 5, feitoEm: null, plano: "p", escala: "e1",
    subtarefas: [{ id: "s1", texto: "Achar o boleto", feito: 100, nota: "na gaveta", fotos: ["f1", "f2"] },
      { id: "s2", texto: "Abrir o banco", feito: null }, { id: "s3", texto: "Pagar", feito: null }] };
  r(`var mae0 = ${J(mae)}, antes = JSON.stringify(mae0), conv = passosParaTarefas(mae0, 777)`);
  const f = r("conv.filhos");
  assert.deepEqual(f.map(x => x.id), ["p-m-s1", "p-m-s2", "p-m-s3"]);
  assert.deepEqual(f.map(x => [x.ordem, x.titulo, x.feitoEm, x.nota, x.fotos]),
    [[0, "Achar o boleto", 100, "na gaveta", ["f1", "f2"]], [1, "Abrir o banco", null, "", []], [2, "Pagar", null, "", []]]);
  for (const x of f) assert.deepEqual([x.lista, x.pai, x.rota, x.criado, x.mudado, x.plano, x.escala], ["proximas", "m", "casa", 5, 777, null, null], x.id);
  assert.deepEqual(r("conv.mae.subtarefas"), []);
  assert.equal(r("conv.mae.titulo"), "Pagar boleto");
  // pura: a mae recebida nao muda, e as fotos do passo novo sao outra lista
  assert.equal(r("JSON.stringify(mae0) === antes"), true);
  assert.equal(r("conv.filhos[0].fotos !== mae0.subtarefas[0].fotos"), true);
  // de novo, os mesmos ids
  assert.deepEqual(r("passosParaTarefas(mae0, 1).filhos.map(x => x.id)"), ["p-m-s1", "p-m-s2", "p-m-s3"]);
});

test("migrarPassos: converte as abertas das listas ativas; de novo, 0 mães e o número de itens não muda", () => {
  const sub = (id, mais = {}) => Object.assign({ id, texto: "passo " + id, feito: null }, mais);
  const t = (id, mais = {}) => Object.assign({ id, lista: "proximas", plano: null, escala: null }, mais);
  const m = carregar({ agoraEm: AGORA, itens: [
    t("m1", { subtarefas: [sub("s1", { feito: 100, nota: "n" }), sub("s2")] }),
    t("m2", { lista: "aguardando", subtarefas: [sub("s1")] }),
    t("noLixo", { lista: "lixo", subtarefas: [sub("s1")] }),
    t("feitaHoje", { feitoEm: AGORA - 1000, subtarefas: [sub("s1")] }),
    t("arquivada", { lista: "feito", feitoEm: 5, subtarefas: [sub("s1")] }),
    t("doPlano", { lista: "passo", plano: "p", escala: "e1", subtarefas: [sub("s1")] }),
    t("semPassos"),
  ] });
  const n0 = m.r("PV.itens.size");
  assert.equal(m.r("migrarPassos()"), 2);
  assert.equal(m.r("PV.itens.size"), n0 + 3);
  assert.deepEqual(m.r(`filhosDe("m1").map(i => [i.id, i.ordem, i.feitoEm, i.nota])`), [["p-m1-s1", 0, 100, "n"], ["p-m1-s2", 1, null, ""]]);
  assert.deepEqual(m.r(`filhosDe("m2").map(i => i.id)`), ["p-m2-s1"]);
  assert.deepEqual([m.it("m1").subtarefas, m.it("m2").subtarefas], [[], []]);
  for (const id of ["noLixo", "feitaHoje", "arquivada", "doPlano"]) assert.equal(m.it(id).subtarefas.length, 1, id);
  const gravou = m.r("__gravou.length");
  assert.equal(m.r("migrarPassos()"), 0);
  assert.equal(m.r("PV.itens.size"), n0 + 3);
  assert.equal(m.r("__gravou.length"), gravou);
  // a mae voltou com passos antigos (um aparelho ainda no 4.2): so o que falta e criado; o passo ja convertido fica como esta
  m.r(`PV.itens.get("m1").subtarefas = [{ id: "s1", texto: "mudado no 4.2", feito: null }, { id: "s3", texto: "novo", feito: null }]`);
  assert.equal(m.r("migrarPassos()"), 1);
  assert.deepEqual([m.it("p-m1-s1").titulo, m.it("p-m1-s1").feitoEm], ["passo s1", 100]);
  assert.equal(m.it("p-m1-s3").titulo, "novo");
  assert.equal(m.r("PV.itens.size"), n0 + 4);
});

/* ---------- na pagina: acertarPassos (o aoMudarDados chama) ---------- */
test("a aberta com todos os passos antigos feitos não é convertida e continua aberta, mesmo com o acerto", () => {
  const sub = (id, feito) => ({ id, texto: "passo " + id, feito });
  const m = carregar({ agoraEm: AGORA, itens: [
    { id: "tudoFeito", lista: "proximas", plano: null, escala: null, subtarefas: [sub("s1", 100), sub("s2", 200)] },
    { id: "meioFeito", lista: "proximas", plano: null, escala: null, subtarefas: [sub("s1", 100), sub("s2", null)] },
  ] });
  assert.equal(m.r("migrarPassos()"), 1);
  m.r("acertarPassos()");  // a conversao (ja feita) e o acerto, como na abertura da pagina
  assert.deepEqual([m.it("tudoFeito").feitoEm, m.it("tudoFeito").subtarefas.length], [null, 2]);
  assert.deepEqual(m.r(`filhosDe("tudoFeito")`), []);
  assert.deepEqual(m.r("__gravou.map(g => g[1].id).filter(id => id.includes('tudoFeito'))"), []);
  assert.deepEqual(m.r(`filhosDe("meioFeito").map(i => i.id)`), ["p-meioFeito-s1", "p-meioFeito-s2"]);
  assert.equal(m.it("meioFeito").feitoEm, null);
});

test("acertarPassos: com o banco lido há mais tempo que FRESCOR_PARA_GERAR, nem converte nem acerta; lido agora, faz os dois uma vez", () => {
  const t = (id, mais = {}) => Object.assign({ id, lista: "proximas", plano: null, escala: null }, mais);
  const m = carregar({ agoraEm: AGORA, itens: [
    t("m1"), t("a1", { pai: "m1", ordem: 0, feitoEm: 100 }),                                        // o acerto fecharia
    t("velha", { subtarefas: [{ id: "s1", texto: "x", feito: null }] }),                           // a conversao converteria
  ] });
  m.r("Banco.nuvem = true; PV.leuEm = agora() - FRESCOR_PARA_GERAR - 1");
  m.r("acertarPassos()");
  assert.deepEqual(m.r("__gravou"), []);
  assert.equal(m.it("m1").feitoEm, null);
  m.r("PV.leuEm = 0");  // nunca leu o banco (so o cache)
  m.r("acertarPassos()");
  assert.deepEqual(m.r("__gravou"), []);
  m.r("PV.leuEm = PV.frescoEm = agora()");  // a leitura inteira e de agora (recarregar)
  m.r("acertarPassos()");
  assert.equal(m.it("m1").feitoEm, 100);
  assert.deepEqual(m.r(`filhosDe("velha").map(i => i.id)`), ["p-velha-s1"]);
  const n = m.r("__gravou.length");
  m.r(`PV.itens.get("velha").subtarefas = [{ id: "s2", texto: "y", feito: null }]; acertarPassos()`);  // a conversao e uma vez por pagina
  assert.equal(m.r("__gravou.length"), n);
});

/* ---------- revisao final (4.3): o que roda sozinho nos dados de verdade ---------- */
const tf = (id, mais = {}) => Object.assign({ id, lista: "proximas", plano: null, escala: null }, mais);
const sub = (id, feito = null) => ({ id, texto: "passo " + id, feito });
const MARCA = AGORA - 60000;  // o Feito da notificacao, um minuto antes do acerto
/* a mae concluida como o Feito da notificacao do Android a conclui (o mesmo que o banco aplica): so ela, com a marca */
const feitoPelaNotificacao = m => m.r(`PV.itens.set("m", aplicarRespostaLocal(PV.itens.get("m"), { aplicar: true, resposta: "feito", em: ${MARCA}, item: "m" }))`);

test("acerto: a mãe concluída pelo Feito da notificação, com dois passos abertos, fica concluída; os passos se concluem com a hora dela", () => {
  const m = carregar({ agoraEm: AGORA, itens: [tf("m"), tf("a", { pai: "m", ordem: 0 }), tf("b", { pai: "m", ordem: 1 }), tf("c", { pai: "m", ordem: 2, feitoEm: 100 })] });
  feitoPelaNotificacao(m);
  assert.deepEqual([m.it("m").feitoEm, m.it("m").marcas.feito], [MARCA, MARCA]);
  const a = m.r("maesParaAcertar(PV.itens.values(), agora())");
  assert.deepEqual([a.fechar, a.reabrir], [[], []]);
  assert.deepEqual(a.concluir.map(p => [p.id, p.feitoEm]), [["a", MARCA], ["b", MARCA]]);
  assert.equal(m.it("a").feitoEm, null, "pura: quem grava e o acertarMaes");
  assert.equal(m.r("acertarMaes()"), 2);
  assert.deepEqual(m.r("__gravou.map(g => [g[1].id, g[1].feitoEm])"), [["a", MARCA], ["b", MARCA]], "so os passos; a mae fica como esta");
  assert.deepEqual(["m", "a", "b", "c"].map(id => m.it(id).feitoEm), [MARCA, MARCA, MARCA, 100]);
  assert.deepEqual(m.r("__brindes"), []);
  assert.equal(m.r("acertarMaes()"), 0, "de novo, nada");
  // o acerto da tela (acertarMae, uma mae so) faz a mesma conta
  const n = carregar({ agoraEm: AGORA, itens: [tf("m"), tf("a", { pai: "m", ordem: 0 })] });
  feitoPelaNotificacao(n);
  assert.equal(n.r('acertarMae("m")'), 1);
  assert.deepEqual([n.it("m").feitoEm, n.it("a").feitoEm], [MARCA, MARCA]);
});

test("acerto: o passo criado ou reaberto depois do Feito da mãe ganha (ela reabre); sem marca, ela reabre como antes", () => {
  const casos = [
    ["criado depois", tf("novo", { pai: "m", ordem: 1, criado: MARCA + 1000 })],
    ["reaberto depois", tf("novo", { pai: "m", ordem: 1, marcas: { quando: 0, feito: MARCA + 1000, quandoMao: 0 } })],
    ["criado na mesma hora (empate)", tf("novo", { pai: "m", ordem: 1, criado: MARCA })],
  ];
  for (const [nome, novo] of casos) {
    const m = carregar({ agoraEm: AGORA, itens: [tf("m"), tf("a", { pai: "m", ordem: 0 }), novo] });
    feitoPelaNotificacao(m);
    const a = m.r("maesParaAcertar(PV.itens.values(), agora())");
    assert.deepEqual([a.reabrir.map(x => [x.id, x.feitoEm]), a.concluir], [[["m", null]], []], nome);
    m.r("acertarMaes()");
    assert.deepEqual(["m", "a", "novo"].map(id => m.it(id).feitoEm), [null, null, null], nome);
  }
  // dados sem marca nenhuma (concluida antes das marcas): nao ha como saber quem veio depois; reabre, como sempre
  const m = carregar({ agoraEm: AGORA, itens: [tf("m", { feitoEm: 50 }), tf("a", { pai: "m", ordem: 0 })] });
  assert.equal(m.r("acertarMaes()"), 1);
  assert.deepEqual([m.it("m").feitoEm, m.it("a").feitoEm], [null, null]);
});

test("acerto de verdade (nuvem.js): a mãe que o banco concluiu pelo Feito do Android, com passos abertos, fica concluída e leva os passos", async () => {
  const m = comNuvem(), t0 = Date.now() - 60000;
  const no = dados => m.sb.tabelas.itens.set(dados.id, { id: dados.id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
  const item = c => m.r(`novoItem(${JSON.stringify(Object.assign({ titulo: c.id, lista: "proximas", criado: t0 - 5000, mudado: t0 - 5000 }, c))})`);
  no(item({ id: "m", feitoEm: t0, mudado: t0, marcas: { quando: 0, feito: t0, quandoMao: 0 } }));
  no(item({ id: "a", pai: "m", ordem: 0 }));
  no(item({ id: "b", pai: "m", ordem: 1 }));
  await m.r("Banco.ligar(aoMudarDados)");
  assert.equal(m.r("Banco.dadosFrescos()"), true);
  m.r("acertarPassos()");
  await assentar(12);
  const banco = id => m.sb.tabelas.itens.get(id).dados;
  assert.deepEqual(["m", "a", "b"].map(id => banco(id).feitoEm), [t0, t0, t0]);
  assert.deepEqual(["m", "a", "b"].map(id => m.it(id).feitoEm), [t0, t0, t0]);
});

/* ---------- a leitura cortada (revisao final, Important 2) ---------- */
test("acertarPassos: com a leitura do banco cortada (frescoEm = 0, lida agora), nem converte nem acerta; com a leitura inteira, faz os dois", () => {
  const m = carregar({ agoraEm: AGORA, itens: [
    tf("m1"), tf("a1", { pai: "m1", ordem: 0, feitoEm: 100 }),     // o acerto fecharia (o passo aberto dela pode ter ficado de fora)
    tf("velha", { subtarefas: [sub("s1")] }),                     // a conversao converteria
  ] });
  m.r("Banco.nuvem = true; PV.leuEm = agora(); PV.frescoEm = 0");
  m.r("acertarPassos()");
  assert.deepEqual(m.r("__gravou"), []);
  assert.deepEqual([m.it("m1").feitoEm, m.r('filhosDe("velha")')], [null, []]);
  m.r("PV.frescoEm = agora()");
  m.r("acertarPassos()");
  assert.equal(m.it("m1").feitoEm, 100);
  assert.deepEqual(m.r(`filhosDe("velha").map(i => i.id)`), ["p-velha-s1"]);
});

test("acertarPassos de verdade (nuvem.js): mil tarefas ativas (a leitura vem cortada), e a mãe cujo passo aberto ficou de fora não é concluída", async () => {
  const m = comNuvem(), t0 = Date.now() - 60000;
  const no = dados => m.sb.tabelas.itens.set(dados.id, { id: dados.id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
  const item = c => Object.assign(m.r(`novoItem(${JSON.stringify({ id: c.id, titulo: c.id, lista: "proximas", criado: t0, mudado: t0 })})`), c);
  no(item({ id: "m" }));
  no(item({ id: "a", pai: "m", ordem: 0, feitoEm: t0 }));
  no(item({ id: "velha", subtarefas: [sub("s1"), sub("s2", t0)] }));
  for (let k = 0; k < 997; k++) no(item({ id: "f" + k, lista: "umdia" }));
  no(item({ id: "b", pai: "m", ordem: 1 }));  // a milesima primeira: fica fora da leitura
  await m.r("Banco.ligar(aoMudarDados)");
  assert.equal(m.r("PV.itens.has('b')"), false, "a leitura veio cortada");
  assert.deepEqual([m.r("PV.frescoEm"), m.r("Banco.dadosFrescos()")], [0, false]);
  m.r("acertarPassos()");
  await assentar(12);
  assert.deepEqual(m.sb.estado.chamadas.filter(c => c[0] === "upsert"), []);
  assert.deepEqual([m.it("m").feitoEm, m.it("velha").subtarefas.length, m.r(`filhosDe("velha")`)], [null, 2, []]);
});

/* ---------- anotacoes (revisao final, Important 3) ---------- */
test("anotação: a conversão não mexe nos passos antigos dela, e o acerto nunca a conclui nem a reabre", () => {
  const m = carregar({ agoraEm: AGORA, itens: [
    tf("anot", { lista: "referencia", subtarefas: [sub("s1"), sub("s2", 100)] }),        // checklist antigo de uma anotacao
    tf("anotMae", { lista: "referencia" }), tf("x", { pai: "anotMae", ordem: 0, feitoEm: 100 }),   // Virar anotacao numa mae: tudo feito
    tf("anotFeita", { lista: "referencia", feitoEm: 50 }), tf("y", { pai: "anotFeita", ordem: 0 }),  // concluida, com passo aberto
  ] });
  m.r("Banco.nuvem = true; PV.leuEm = PV.frescoEm = agora()");
  assert.equal(m.r("migrarPassos()"), 0);
  m.r("acertarPassos()");
  assert.deepEqual(m.r("__gravou"), []);
  assert.equal(m.it("anot").subtarefas.length, 2, "os passos antigos ficam, para ler na ficha");
  assert.deepEqual(m.r(`filhosDe("anot")`), []);
  assert.deepEqual([m.it("anotMae").feitoEm, m.it("anotFeita").feitoEm, m.it("y").feitoEm], [null, 50, null]);
  assert.deepEqual(m.r("maesParaAcertar(PV.itens.values(), agora())"), { fechar: [], reabrir: [], concluir: [] });
});

/* ---------- o filho fora das listas de tarefa (revisao final, Must-fix 4) ---------- */
test("o filho que foi para Anotações ou para um plano não é passo: não é o da vez, não conta e não segura nem esconde a mãe", () => {
  const r = mundo([{ id: "m", hoje: HOJE }, passo("ref", 0, { lista: "referencia" }), passo("b", 1), passo("org", 0, { lista: "origem" }),
    passo("pl", 0, { lista: "passo", plano: "p", escala: "e1" }), passo("f", 2, { feitoEm: 100 })]);
  assert.deepEqual(r(`filhosDe("m").map(i => i.id)`), ["b", "f"]);
  assert.equal(r(`passoDaVez("m").id`), "b");
  assert.deepEqual(deHoje(r), ["b"], "a mae sai; o da vez e o b");
  assert.deepEqual(ehDeHojeEm(r), ["b"]);
  assert.equal(r(`contagemDePassos(PV.itens.get("m"))`), "1/2");
  assert.deepEqual(r("[...maesComPassoAberto()]"), ["m"]);
  // concluido o b, os que nao sao passo nao seguram a mae: o acerto a conclui
  r(`PV.itens.get("b").feitoEm = 200`);
  assert.deepEqual(r("[...maesComPassoAberto()]"), []);
  assert.deepEqual(r("maesParaAcertar(PV.itens.values(), Date.now())").fechar.map(x => [x.id, x.feitoEm]), [["m", 200]]);
  // so com filhos fora das listas de tarefa, ela nem e mae: vale por si, no Hoje e nas milhas
  const r2 = mundo([{ id: "m", hoje: HOJE }, passo("ref", 0, { lista: "referencia" }), passo("org", 1, { lista: "origem" })]);
  assert.equal(r2(`ehMae(PV.itens.get("m"))`), false);
  assert.equal(r2(`passoDaVez("m")`), null);
  assert.deepEqual(deHoje(r2), ["m"]);
  assert.deepEqual(r2("[...idsDeMaes()]"), []);
  // de volta a uma lista de tarefa, volta a ser passo
  r2(`PV.itens.get("ref").lista = "aguardando"`);
  assert.deepEqual(deHoje(r2), ["ref"]);
});

/* ---------- a reconversao (revisao final, minor 9) ---------- */
test("reconversão (um aparelho 4.2 gravou de volta um passo antigo): o passo novo entra depois dos que já existem, com ordem própria", () => {
  const m = carregar({ agoraEm: AGORA, itens: [tf("m1", { subtarefas: [sub("s1"), sub("s2")] })] });
  assert.equal(m.r("migrarPassos()"), 1);
  m.r(`PV.itens.get("m1").subtarefas = [{ id: "s1", texto: "passo s1", feito: null }, { id: "s3", texto: "novo", feito: null }]`);
  assert.equal(m.r("migrarPassos()"), 1);
  assert.deepEqual(m.r(`filhosDe("m1").map(i => [i.id, i.ordem])`), [["p-m1-s1", 0], ["p-m1-s2", 1], ["p-m1-s3", 2]]);
  // a ordem nao empata: lidos em qualquer ordem (o Java recebe sem ordem), o da vez e o mesmo
  m.r(`PV.itens.get("p-m1-s1").feitoEm = 5`);
  assert.equal(m.r(`passoDaVez("m1", [...PV.itens.values()].reverse()).id`), "p-m1-s2");
  assert.equal(m.r(`passoDaVez("m1").id`), "p-m1-s2");
});
