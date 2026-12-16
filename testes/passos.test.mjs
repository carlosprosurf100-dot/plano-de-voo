// Os passos nas telas (src/passos.js, 4.3, Task 2): concluir e reabrir mantendo "mae feita <=> todos os passos feitos",
// a ordem (as setas e o arrastar do Mudar ordem), a conta "1/2", o Vence hoje e a torre do passo da vez, e os links e
// timers do 4.2 que ainda apontam um passo antigo. Os testes das regras antigas (marcar, tirar, editar e mover passos
// dentro de item.subtarefas) vieram para ca no modelo novo; subtarefas.js ficou so para ler dados velhos, e as frases do
// registro dos passos antigos continuam aqui. A ficha e o Dividir sao das telas (ficha.test.mjs, folhas-tarefa.test.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { carregar } from "./apoio-telas.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10";
/* as regras, sem tela: relogio de 10/12/2026 12:00; os itens entram em PV.itens na ordem dada (criado 1, 2, 3...) */
function mundo(itens = []) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = ${AGORA}; const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "registro.js", "ajuda.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext("var acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);", ctx);  // o do nucleo.js, que precisa da tela
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((c, k) => r(`PV.itens.set(${J(c.id)}, novoItem(${J(Object.assign({ titulo: c.id, lista: "proximas", criado: k + 1 }, c))}))`));
  return r;
}
const passo = (id, ordem, mais = {}) => Object.assign({ id, pai: "m", ordem }, mais);
/* com o banco de mentira da tela (o que concluir e reabrir gravam) */
const t = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const comBanco = itens => carregar({ agoraEm: AGORA, itens });
const gravou = m => m.r("__gravou.map(g => [g[1].id, g[1].feitoEm])");

/* ---------- concluir e reabrir: mae feita <=> todos os passos feitos (era o marcarSubtarefa) ---------- */
test("concluirComPassos: a mãe conclui antes os passos abertos, com a mesma hora; o feito fica como estava; sem passos, só ela", () => {
  const m = comBanco([t("m"), t("a", { pai: "m", ordem: 0, feitoEm: 5 }), t("b", { pai: "m", ordem: 1 }), t("c", { pai: "m", ordem: 2 }),
    t("lixo", { pai: "m", ordem: 3, lista: "lixo" }), t("solta")]);
  assert.deepEqual(m.r('concluirComPassos(PV.itens.get("m"), 900)'), ["b", "c"]);
  assert.deepEqual(gravou(m), [["b", 900], ["c", 900], ["m", 900]], "os passos antes, a mae por ultimo");
  assert.deepEqual([m.it("a").feitoEm, m.it("lixo").feitoEm], [5, null], "o feito e o do lixo ficam como estavam");
  m.r("__gravou.length = 0");
  assert.deepEqual(m.r('concluirComPassos(PV.itens.get("solta"), 901)'), []);
  assert.deepEqual(gravou(m), [["solta", 901]]);
});

test("reabrirComPassos: a mãe sem passo aberto reabre o último concluído (os da mesma hora, juntos); com passo aberto ou sem passos, só ela", () => {
  const m = comBanco([t("m", { feitoEm: 300 }), t("a", { pai: "m", ordem: 0, feitoEm: 100 }), t("b", { pai: "m", ordem: 1, feitoEm: 300 }),
    t("c", { pai: "m", ordem: 2, feitoEm: 300 }), t("m2", { feitoEm: 50 }), t("x", { pai: "m2", ordem: 0 }), t("solta", { feitoEm: 7 })]);
  assert.deepEqual(m.r('reabrirComPassos(PV.itens.get("m"))'), ["b", "c"], "concluidos juntos (o Concluir da mae), voltam juntos");
  assert.deepEqual([m.it("m").feitoEm, m.it("a").feitoEm, m.it("b").feitoEm, m.it("c").feitoEm], [null, 100, null, null]);
  m.r('for (const [id, ms] of [["b", 200], ["c", 300], ["m", 300]]) PV.itens.get(id).feitoEm = ms');  // agora um so e o ultimo
  assert.deepEqual(m.r('reabrirComPassos(PV.itens.get("m"))'), ["c"]);
  assert.deepEqual(m.r('reabrirComPassos(PV.itens.get("m2"))'), [], "com passo aberto, nenhum passo muda");
  assert.deepEqual(m.r('reabrirComPassos(PV.itens.get("solta"))'), []);
  assert.deepEqual([m.it("m2").feitoEm, m.it("solta").feitoEm], [null, null]);
});

test("concluir pela tela: o passo com outro aberto não conclui a mãe; o último conclui; reabrir um passo reabre a mãe; reabrir a mãe reabre o último passo", async () => {
  const m = comBanco([t("m"), t("a", { pai: "m", ordem: 0 }), t("b", { pai: "m", ordem: 1 }), t("outra", { hoje: HOJE })]);
  const concluir = async id => { m.semTrava(); await m.r(`ACOES.concluir({ id: ${J(id)} })`); };
  await concluir("a");
  assert.deepEqual([m.it("a").feitoEm, m.it("m").feitoEm], [AGORA, null]);
  m.r("__agora += 60000");  // um minuto depois
  await concluir("b");
  assert.deepEqual([m.it("b").feitoEm, m.it("m").feitoEm], [AGORA + 60000, AGORA + 60000], "o ultimo conclui a mae na hora");
  await concluir("b");  // reabre o passo
  assert.deepEqual([m.it("b").feitoEm, m.it("m").feitoEm], [null, null], "reabrir o passo reabre a mae");
  await concluir("b");
  await concluir("m");  // reabre a mae
  assert.deepEqual([m.it("m").feitoEm, m.it("a").feitoEm, m.it("b").feitoEm], [null, AGORA, null], "reabrir a mae reabre o ultimo passo, e so ele");
});

test("acertarMae: acerta só a mãe pedida; a outra mãe por acertar espera o acerto da página (com o banco lido agora há pouco)", async () => {
  const m = comBanco([t("m"), t("a", { pai: "m", ordem: 0, feitoEm: 100 }), t("m2"), t("x", { pai: "m2", ordem: 0, feitoEm: 50 }),
    t("m3"), t("y", { pai: "m3", ordem: 0 })]);
  assert.equal(m.r('acertarMae("m")'), 1);
  assert.deepEqual(gravou(m), [["m", 100]]);
  assert.equal(m.it("m2").feitoEm, null, "a mae de outra tarefa fica como esta");
  for (const id of ["m", "sumiu", null]) assert.equal(m.r(`acertarMae(${J(id)})`), 0, String(id));
  // concluir um passo pela tela acerta a mae dele, e so ela
  m.r("__gravou.length = 0");
  m.semTrava(); await m.r('ACOES.concluir({ id: "y" })');
  assert.deepEqual(gravou(m), [["y", AGORA], ["m3", AGORA]]);
  assert.equal(m.it("m2").feitoEm, null);
});

/* ---------- a arrumacao do dia (fix round 1): o passo concluido espera a mae aberta ---------- */
test("arrumação do dia: o passo concluído de uma mãe aberta fica com ela (a conta e o reabrir valem no dia seguinte) e vai para o arquivo junto com ela", async () => {
  const DIA = 864e5;
  const m = comBanco([t("m", { hoje: HOJE }), t("a", { pai: "m", ordem: 0 }), t("b", { pai: "m", ordem: 1 }), t("c", { pai: "m", ordem: 2 }),
    t("lx", { lista: "lixo" }), t("orfa", { pai: "lx", ordem: 0, feitoEm: AGORA - DIA }), t("solta", { feitoEm: AGORA - DIA })]);
  const concluir = async id => { m.semTrava(); await m.r(`ACOES.concluir({ id: ${J(id)} })`); };
  const lista = id => m.r(`__gravou.filter(g => g[1].id === ${J(id)}).map(g => g[1].lista).pop() || PV.itens.get(${J(id)}).lista`);
  await concluir("a");                       // dia 1
  m.r(`__agora = ${AGORA + DIA}`);            // dia 2: a arrumacao do dia
  m.r("guardarConcluidas()");
  assert.equal(lista("a"), "proximas", "o passo concluido espera a mae aberta");
  assert.deepEqual([lista("solta"), lista("orfa")], ["feito", "feito"], "a solta e o passo de uma mae no lixo vao para o arquivo");
  assert.equal(m.r('contagemDePassos(PV.itens.get("m"))'), "1/3", "a conta continua inteira no dia seguinte");
  await concluir("b");
  m.r(`__agora = ${AGORA + DIA + 60000}`);
  await concluir("c");                       // o ultimo: a mae se conclui
  assert.equal(m.it("m").feitoEm, AGORA + DIA + 60000);
  await concluir("m");                       // reabrir a mae no dia 2 reabre o ultimo passo, e so ele
  assert.deepEqual(["m", "a", "b", "c"].map(id => m.it(id).feitoEm), [null, AGORA, AGORA + DIA, null]);
  await concluir("c");
  m.r(`__agora = ${AGORA + 2 * DIA}`);        // dia 3: a mae concluida leva os passos para o arquivo
  m.r("guardarConcluidas()");
  assert.deepEqual(["m", "a", "b", "c"].map(lista), ["feito", "feito", "feito", "feito"]);
});

/* ---------- revisao final (4.3) ---------- */
test("arrumação do dia: a mãe concluída que ainda tem passo aberto fica onde está (o acerto a resolve antes); sem passo aberto, vai para o arquivo", () => {
  const DIA = 864e5;
  const m = comBanco([t("m", { feitoEm: AGORA - DIA }), t("a", { pai: "m", ordem: 0 }), t("ok", { feitoEm: AGORA - DIA }), t("x", { pai: "ok", ordem: 0, feitoEm: AGORA - DIA })]);
  const lista = id => m.r(`__gravou.filter(g => g[1].id === ${J(id)}).map(g => g[1].lista).pop() || PV.itens.get(${J(id)}).lista`);
  m.r("guardarConcluidas()");
  assert.deepEqual(["m", "a"].map(lista), ["proximas", "proximas"], "a mae com passo aberto nao vai para o arquivo; o passo nao fica solto");
  assert.equal(m.r(`maeDe(PV.itens.get("a")).id`), "m");
  assert.deepEqual(["ok", "x"].map(lista), ["feito", "feito"], "a concluida com tudo feito vai, com os passos");
});

test("Desfazer do concluir da mãe: os passos reabrem antes dela (como no reabrirComPassos)", async () => {
  const m = comBanco([t("m"), t("a", { pai: "m", ordem: 0 }), t("b", { pai: "m", ordem: 1 }), t("c", { pai: "m", ordem: 2, feitoEm: 5 })]);
  m.semTrava(); await m.r('ACOES.concluir({ id: "m" })');
  assert.deepEqual(gravou(m), [["a", AGORA], ["b", AGORA], ["m", AGORA]]);
  m.r("__gravou.length = 0");
  m.r("__desfazer()");
  assert.deepEqual(gravou(m), [["a", null], ["b", null], ["m", null]]);
  assert.deepEqual(["m", "a", "b", "c"].map(id => m.it(id).feitoEm), [null, null, null, 5]);
});

/* ---------- a ordem (era o moverSubtarefa / moverSubtarefaPara) ---------- */
test("ordemNovaDosPassos: as setas e o arrastar põem o passo no lugar e numeram 0, 1, 2; na ponta, fora do intervalo ou sem o passo, nada", () => {
  const r = mundo([{ id: "m" }, passo("a", 0), passo("b", 1, { nota: "n" }), passo("c", 2)]);
  const nova = (id, pos) => r(`ordemNovaDosPassos("m", ${J(id)}, ${J(pos)})`).map(f => f.id + ":" + f.ordem).join(",");
  assert.equal(nova("b", 0), "b:0,a:1", "sobe: so os dois que trocaram");
  assert.equal(nova("b", 2), "c:1,b:2");
  assert.equal(nova("a", 2), "b:0,c:1,a:2", "o arrastar para o fim");
  assert.equal(nova("c", 0), "c:0,a:1,b:2");
  assert.equal(nova("c", 99), "", "fora do intervalo vai para a ponta: o ultimo fica onde esta");
  assert.equal(nova("a", -5), "");
  assert.equal(nova("a", "x"), "", "posicao que nao e numero: nada");
  assert.equal(nova("zz", 0), "", "passo que nao e desta mae: nada");
  assert.equal(r(`ordemNovaDosPassos("m", "b", 0)`)[0].nota, "n", "leva o que e dele");
  assert.deepEqual(r(`filhosDe("m").map(f => f.ordem)`), [0, 1, 2], "copias: PV.itens nao muda");
  // ordem com buraco ou empate: a primeira mudanca renumera todos
  const r2 = mundo([{ id: "m" }, passo("a", 5), passo("b", 5), passo("c")]);
  assert.equal(r2(`ordemNovaDosPassos("m", "c", 0)`).map(f => f.id + ":" + f.ordem).join(","), "c:0,a:1,b:2");
});

/* ---------- o que as telas mostram ---------- */
test("contagemDePassos: feitos/total dos passos (o do lixo não conta); sem passos, a dos passos antigos; sem nada, vazio", () => {
  const r = mundo([{ id: "m" }, passo("a", 0, { feitoEm: 1 }), passo("b", 1), passo("lixo", 2, { lista: "lixo", feitoEm: 1 }),
    { id: "velha", subtarefas: [{ id: "s1", texto: "x", feito: 3 }, { id: "s2", texto: "y", feito: null }] }, { id: "solta" }]);
  assert.equal(r(`contagemDePassos(PV.itens.get("m"))`), "1/2");
  assert.equal(r(`contagemDePassos(PV.itens.get("velha"))`), "1/2");
  assert.equal(r(`contagemDePassos(PV.itens.get("solta"))`), "");
  assert.equal(r(`contagemDePassos(PV.itens.get("a"))`), "", "o passo nao tem passos");
});

test("maesComPassoAberto: as mães com algum passo aberto fora do lixo, numa passada", () => {
  const r = mundo([{ id: "m" }, passo("a", 0, { feitoEm: 1 }), passo("b", 1), { id: "m2" }, { id: "x", pai: "m2", ordem: 0, feitoEm: 1 },
    { id: "m3" }, { id: "y", pai: "m3", ordem: 0, lista: "lixo" }]);
  assert.deepEqual(r("[...maesComPassoAberto()]"), ["m"]);
});

test("venceHojeComPassos: o passo da vez leva o Vence hoje da mãe (o prazo é dela); os outros passos não; o prazo próprio vale", () => {
  const r = mundo([{ id: "m", prazo: HOJE }, passo("a", 0), passo("b", 1), passo("c", 2, { prazo: "2026-12-09" }), { id: "solta", prazo: HOJE }, { id: "sem" }]);
  const vence = () => r(`[...PV.itens.values()].filter(i => !i.feitoEm && venceHojeComPassos(i, Date.now())).map(i => i.id)`);
  assert.deepEqual(vence(), ["m", "a", "c", "solta"]);
  r(`PV.itens.get("a").feitoEm = 5`);
  assert.deepEqual(vence(), ["m", "b", "c", "solta"], "concluido o da vez, o seguinte herda");
  r(`PV.itens.get("m").prazo = "2026-12-20"`);
  assert.deepEqual(vence(), ["c", "solta"], "prazo da mae que nao chegou: nada a herdar");
  r(`Object.assign(PV.itens.get("m"), { prazo: "2026-12-09", dia: "2026-12-12" })`);
  assert.deepEqual(vence(), ["c", "solta"], "a mae planejada para depois espera em Vencidos, e o passo dela tambem");
});

test("passoLiberado: na torre entra o passo da vez e o de hoje por si; os outros esperam a vez; quem não é passo, sempre", () => {
  const r = mundo([{ id: "m" }, passo("a", 0), passo("b", 1), passo("c", 2, { dia: HOJE }), passo("d", 3, { feitoEm: 4 }), { id: "solta" },
    { id: "orfao", pai: "sumiu", ordem: 0 }]);
  const liberados = () => r(`[...PV.itens.values()].filter(i => passoLiberado(i)).map(i => i.id)`);
  assert.deepEqual(liberados(), ["m", "a", "c", "d", "solta", "orfao"]);
  r(`PV.itens.get("m").feitoEm = 9`);
  assert.deepEqual(liberados(), ["m", "a", "b", "c", "d", "solta", "orfao"], "mae concluida: o passo vale sozinho");
});

test("tituloComMae e idDoPassoAntigo: o timer do passo leva Mãe › passo; o passo antigo vira o convertido, se existe", () => {
  const r = mundo([{ id: "m", titulo: "Pagar boleto" }, passo("p-m-s1", 0, { titulo: "Achar o código" }), { id: "solta", titulo: "Ligar" }]);
  assert.equal(r(`tituloComMae(PV.itens.get("p-m-s1"))`), "Pagar boleto › Achar o código");
  assert.equal(r(`tituloComMae(PV.itens.get("solta"))`), "Ligar");
  assert.equal(r(`idDoPassoAntigo("m", "s1")`), "p-m-s1");
  assert.equal(r(`idDoPassoAntigo("m", "s9")`), "m", "sem o convertido, a tarefa");
  assert.equal(r(`idDoPassoAntigo("m", null)`), "m");
});

/* ---------- os passos antigos: as frases do registro (dados velhos, registro.js) ---------- */
const S = (id, mais = {}) => Object.assign({ id, texto: id, feito: null }, mais);
test("registro: texto, detalhes e ordem tem frase propria; o resto continua 'Mudou os passos'", () => {
  const r = mundo();
  const f = (a, b) => r(`regFrasesItem({ acao: "mudou", campos: { subtarefas: [${J(a)}, ${J(b)}] } }, null, 0)`);
  const base = [S("a", { texto: "ligar" }), S("b", { texto: "pagar" })];
  assert.deepEqual(f(base, [S("a", { texto: "ligar pro banco" }), base[1]]), ["Mudou o passo: ligar → ligar pro banco"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { nota: "0800" }), base[1]]), ["Pôs detalhes no passo ligar"]);
  assert.deepEqual(f(base, [base[1], base[0]]), ["Mudou a ordem dos passos"]);
  assert.deepEqual(f(base, [...base, S("c")]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [base[0]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { feito: 5 }), base[1]]), ["Mudou os passos"]);
  assert.deepEqual(f(base, [Object.assign({}, base[0], { fotos: ["x"] }), base[1]]), ["Mudou os passos"]);
  // passo novo e movido: ordem dos que ja existiam nao mudou
  assert.deepEqual(f(base, [S("c"), ...base]), ["Mudou os passos"]);
  // o passo novo (uma tarefa) que mudou de lugar
  assert.deepEqual(r(`regFrasesItem({ acao: "mudou", campos: { ordem: [0, 1] } }, null, 0)`), ["Mudou de posição"]);
});

/* ---------- ajuda ---------- */
test("os controles dos passos tem ?, com o modelo novo", () => {
  const r = mundo();
  for (const k of ["passo", "ordempassos", "subtarefas", "verpasso"]) assert.ok(r(`AJUDA[${J(k)}][1].length`) > 40, k);
  assert.equal(r("AJUDA.passo[0]"), "Passo de");
  assert.match(r("AJUDA.subtarefas[1]"), /vira uma tarefa/);
  assert.match(r("AJUDA.ordempassos[1]"), /Hoje/, "a ordem diz qual passo aparece no Hoje");
});
