// Testes das regras dos planos (src/planos.js): so dados, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // 10/12/2026, meio-dia

/* planos e itens escritos curto: so o que o caso precisa */
function mundo({ planos = [], itens = [] } = {}) {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  planos.forEach((p, k) => r(`PV.planos.set(${JSON.stringify(p.id)}, ${JSON.stringify(Object.assign({ destino: p.id, escalas: [], chega: [], estado: "em_voo", criado: k }, p))})`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, ${JSON.stringify(Object.assign({ titulo: i.id, lista: "passo", plano: null, escala: null, feitoEm: null, criado: k }, i))})`));
  return { r, p: id => `PV.planos.get(${JSON.stringify(id)})`, i: id => `PV.itens.get(${JSON.stringify(id)})` };
}
const esc = (id, feita = false) => ({ id, nome: "Escala " + id, feita });
const ids = lista => lista.map(x => x.id);

/* ---------- progresso ---------- */
test("progresso: passos, tarefas e planos que chegam contam na escala da vez; rascunho, lixo e origem nao", () => {
  const { r, p } = mundo({
    planos: [{ id: "pai", escalas: [esc("e1", true), esc("e2")], origem: "o" }, { id: "voo", escalas: [esc("v1")], chega: [{ plano: "pai", escala: "e2" }] },
      { id: "rasc", estado: "rascunho", escalas: [esc("r1")], chega: [{ plano: "pai", escala: "e2" }] }],
    itens: [{ id: "a", plano: "pai", escala: "e2", lista: "feito", feitoEm: 1 }, { id: "b", plano: "pai", escala: "e2" },
      { id: "x", plano: "pai", escala: "e2", lista: "lixo" }, { id: "o", plano: "pai", escala: "e2", lista: "proximas" }, { id: "y", plano: "pai", escala: "e2", lista: "origem" }],
  });
  assert.equal(r(`progressoDoPlano(${p("pai")})`).toFixed(6), ((1 + (1 / 3) * 0.85) / 3).toFixed(6));
  r(`${p("voo")}.estado = "pousou"`);
  assert.equal(r(`progressoDoPlano(${p("pai")})`).toFixed(6), ((1 + (2 / 3) * 0.85) / 3).toFixed(6));
});

test("progresso: tarefas pesam as milhas", () => {
  const { r, p } = mundo({ planos: [{ id: "a", escalas: [esc("e1")] }],
    itens: [{ id: "g", plano: "a", escala: "e1", lista: "feito", feitoEm: 1, milhas: 500 }, { id: "m", plano: "a", escala: "e1", milhas: 100 }] });
  assert.equal(r(`progressoDoPlano(${p("a")})`).toFixed(6), (((500 / 600) * 0.85) / 2).toFixed(6));
});

test("progresso: voo que chega pesa a soma das milhas dele, no minimo 250", () => {
  const { r, p } = mundo({ planos: [{ id: "pai" }, { id: "voo", chega: [{ plano: "pai", escala: null }], escalas: [esc("v1", true)] }, { id: "vazio", chega: [{ plano: "pai", escala: null }] }],
    itens: [{ id: "t1", plano: "voo", milhas: 500 }, { id: "t2", plano: "voo", milhas: 500 }, { id: "x", plano: "pai" }] });
  /* voo pesa 1000 (progresso 1/2), o voo vazio pesa 250 (progresso 0), a tarefa 250 (aberta) */
  const total = 1000 + 250 + 250, feito = 1000 * 0.5;
  assert.equal(r(`progressoDoPlano(${p("pai")})`).toFixed(6), (((feito / total) * 0.85) / 1).toFixed(6));
});

test("progresso: funciona sem escalas, depois da ultima escala e pousado", () => {
  const { r, p } = mundo({
    planos: [{ id: "so-voos" }, { id: "v", estado: "pousou", chega: [{ plano: "so-voos", escala: null }] }, { id: "vazio" }, { id: "fim", escalas: [esc("f1", true)] }, { id: "ok", estado: "pousou" }],
    itens: [{ id: "s", plano: "fim", escala: "apagada", feitoEm: 5 }, { id: "t", plano: "fim", escala: null }],
  });
  assert.equal(r(`progressoDoPlano(${p("so-voos")})`), 0.85);
  assert.equal(r(`progressoDoPlano(${p("vazio")})`), 0);
  assert.equal(r(`progressoDoPlano(${p("fim")})`).toFixed(6), ((1 + 0.5 * 0.85) / 2).toFixed(6));
  assert.equal(r(`progressoDoPlano(${p("ok")})`), 1);
});

/* ---------- circulos ---------- */
test("circulo ja gravado: os calculos terminam, e emCirculo avisa", () => {
  const { r, p } = mundo({ planos: [{ id: "a", chega: [{ plano: "b", escala: null }] }, { id: "b", chega: [{ plano: "a", escala: null }] }, { id: "c", chega: [{ plano: "a", escala: null }] }] });
  for (const id of ["a", "b", "c"]) { const n = r(`progressoDoPlano(${p(id)})`); assert.ok(n >= 0 && n <= 1); }
  assert.deepEqual(["a", "b", "c"].map(id => r(`emCirculo(${p(id)})`)), [true, true, false]);
  assert.ok(r("planosPrincipais()").length >= 1);
  assert.equal(r(`prontoParaDecolar(${p("a")})`), true);
  assert.ok(r(`decolamJunto(${p("a")})`));
  assert.equal(r(`semAndamento(${p("b")})`), true, "um esperando o outro nao e andamento");
});

test("nao deixa formar circulo: com ele mesmo, direto ou indireto; irmaos podem", () => {
  const { r } = mundo({ planos: [{ id: "a", chega: [{ plano: "b", escala: null }] }, { id: "b", chega: [{ plano: "c", escala: null }] }, { id: "c" }, { id: "d", chega: [{ plano: "c", escala: null }] }] });
  assert.equal(r(`formariaCirculo("a", "a")`), true);
  assert.equal(r(`formariaCirculo("b", "a")`), true);
  assert.equal(r(`formariaCirculo("c", "a")`), true);
  assert.equal(r(`formariaCirculo("d", "a")`), false);
  assert.equal(r(`formariaCirculo("a", "d")`), false);
});

/* ---------- ligacoes ---------- */
test("ligacoes: plano inexistente e ignorado, escala inexistente vira destino, repetida aparece uma vez", () => {
  const { r, p } = mundo({ planos: [{ id: "pai", escalas: [esc("e1")] },
    { id: "v", chega: [{ plano: "sumiu", escala: "x" }, { plano: "pai", escala: "apagada" }, { plano: "pai", escala: null }, { plano: "pai", escala: "e1" }] }] });
  assert.deepEqual(r(`ondeChega(${p("v")})`).map(o => [o.plano.id, o.escala && o.escala.id]), [["pai", null], ["pai", "e1"]]);
  assert.deepEqual(ids(r(`planosQueChegam("pai", null)`)), ["v"]);
  assert.deepEqual(ids(r(`planosQueChegam("pai", "e1")`)), ["v"]);
  assert.deepEqual(r(`planosQueChegam("sumiu", null)`), []);
});

test("plano antigo, sem o campo chega, nao quebra nada", () => {
  const { r, p } = mundo({ planos: [{ id: "a" }, { id: "b" }] });
  r(`delete ${p("a")}.chega`);
  assert.deepEqual(r(`ondeChega(${p("a")})`), []);
  assert.deepEqual(r(`planosQueChegam("b", null)`), []);
  assert.deepEqual(ids(r("planosPrincipais()")).sort(), ["a", "b"]);
});

/* ---------- a vez ---------- */
test("vez: so passos abertos da escala da vez, sem 'depois', e nada enquanto espera um plano", () => {
  const { r, p, i } = mundo({
    planos: [{ id: "pai", escalas: [esc("e1", true), esc("e2"), esc("e3")] }, { id: "voo", estado: "pousou", chega: [{ plano: "pai", escala: "e2" }] }],
    itens: [{ id: "a", plano: "pai", escala: "e2" }, { id: "b", plano: "pai", escala: "e2", feitoEm: 1 }, { id: "c", plano: "pai", escala: "e3" }, { id: "t", plano: "pai", escala: "e2", lista: "proximas" }],
  });
  assert.deepEqual(r(`vezPendente(${p("pai")})`), { escala: "e2", nome: "Escala e2", passos: [r(i("a"))] });
  r(`${p("voo")}.estado = "em_voo"`);
  assert.equal(r(`vezPendente(${p("pai")})`), null);
  assert.deepEqual(ids(r(`planosEsperados(${p("pai")})`)), ["voo"]);
  r(`${p("voo")}.estado = "rascunho"`);
  assert.equal(r(`vezPendente(${p("pai")})`), null, "rascunho tambem segura");
  r(`${p("voo")}.estado = "pousou"; ${i("a")}.depois = true`);
  assert.equal(r(`vezPendente(${p("pai")})`), null);
  r(`PV.itens.set("novo", Object.assign(copia(${i("a")}), { id: "novo", depois: undefined }))`);
  assert.deepEqual(ids(r(`vezPendente(${p("pai")})`).passos), ["novo"], "um passo novo volta a chamar");
  for (const estado of ["rascunho", "pousou"]) { r(`${p("pai")}.estado = "${estado}"`); assert.equal(r(`vezPendente(${p("pai")})`), null); }
});

test("vez do destino: sem escalas ou depois da ultima, valem os passos sem escala ou de escala apagada", () => {
  const { r, p } = mundo({ planos: [{ id: "a" }, { id: "b", escalas: [esc("e1", true)] }, { id: "c", escalas: [esc("e1")] }],
    itens: [{ id: "a1", plano: "a" }, { id: "b1", plano: "b", escala: "apagada" }, { id: "b2", plano: "b", escala: "e1" }, { id: "c1", plano: "c" }] });
  assert.deepEqual([r(`vezPendente(${p("a")})`).escala, r(`vezPendente(${p("a")})`).nome], [null, "a"]);
  assert.deepEqual(ids(r(`vezPendente(${p("b")})`).passos), ["b1"]);
  assert.equal(r(`vezPendente(${p("c")})`), null);
});

/* ---------- decolar ---------- */
test("pronto para decolar: escala, ou um plano que chega e esteja em voo, pousado ou pronto", () => {
  const chega = id => [{ plano: id, escala: null }];
  const { r, p } = mundo({ planos: [
    { id: "vazio", estado: "rascunho" }, { id: "esc", estado: "rascunho", escalas: [esc("e")] },
    { id: "c-voo", estado: "rascunho" }, { id: "v1", chega: chega("c-voo") },
    { id: "c-pouso", estado: "rascunho" }, { id: "v2", estado: "pousou", chega: chega("c-pouso") },
    { id: "avo", estado: "rascunho" }, { id: "meio", estado: "rascunho", chega: chega("avo") }, { id: "neto", estado: "rascunho", escalas: [esc("n")], chega: chega("meio") },
    { id: "so-vazio", estado: "rascunho" }, { id: "v3", estado: "rascunho", chega: chega("so-vazio") },
    { id: "r1", estado: "rascunho", chega: chega("r2") }, { id: "r2", estado: "rascunho", chega: chega("r1") }] });
  const pronto = id => r(`prontoParaDecolar(${p(id)})`);
  assert.deepEqual(["esc", "c-voo", "c-pouso", "avo", "meio"].map(pronto), [true, true, true, true, true]);
  assert.deepEqual(["vazio", "so-vazio", "r1", "r2"].map(pronto), [false, false, false, false]);
});

test("decolam junto: todos os niveis prontos, sem repetir; o incompleto fica", () => {
  const { r, p } = mundo({ planos: [
    { id: "avo", estado: "rascunho", escalas: [esc("a1")] },
    { id: "pai", estado: "rascunho", chega: [{ plano: "avo", escala: "a1" }, { plano: "avo", escala: null }] },
    { id: "neto", estado: "rascunho", escalas: [esc("n")], chega: [{ plano: "pai", escala: null }, { plano: "avo", escala: null }] },
    { id: "incompleto", estado: "rascunho", chega: [{ plano: "avo", escala: "a1" }] },
    { id: "voando", chega: [{ plano: "avo", escala: null }] }] });
  const j = r(`decolamJunto(${p("avo")})`);
  assert.deepEqual([ids(j.vao).sort(), ids(j.ficam)], [["neto", "pai"], ["incompleto"]]);
});

/* ---------- listas e revisao ---------- */
test("principais: so os que nao chegam em outro plano em voo; num circulo, sai ao menos um", () => {
  const { r } = mundo({ planos: [
    { id: "pai" }, { id: "filho", chega: [{ plano: "pai", escala: null }] }, { id: "de-rascunho", chega: [{ plano: "rasc", escala: null }] }, { id: "rasc", estado: "rascunho" },
    { id: "de-pousado", chega: [{ plano: "ok", escala: null }] }, { id: "ok", estado: "pousou" }, { id: "orfao", chega: [{ plano: "sumiu", escala: null }] },
    { id: "x", chega: [{ plano: "y", escala: null }] }, { id: "y", chega: [{ plano: "x", escala: null }] }] });
  const l = ids(r("planosPrincipais()"));
  assert.deepEqual(l.filter(id => !["x", "y"].includes(id)).sort(), ["de-pousado", "de-rascunho", "orfao", "pai"]);
  assert.equal(l.filter(id => ["x", "y"].includes(id)).length, 1);
});

test("passos parados: adiados, em escala ja feita ou sem escala antes da hora; so em planos em voo", () => {
  const itens = id => [{ id: id + "-adiado", plano: id, escala: "e2", depois: true }, { id: id + "-feita", plano: id, escala: "e1" }, { id: id + "-solto", plano: id },
    { id: id + "-normal", plano: id, escala: "e2" }, { id: id + "-ok", plano: id, escala: "e1", feitoEm: 1 }, { id: id + "-tarefa", plano: id, escala: "e1", lista: "proximas" }];
  const escalas = [esc("e1", true), esc("e2")];
  const { r, p } = mundo({ planos: [{ id: "v", escalas }, { id: "p", estado: "pousou", escalas }, { id: "r", estado: "rascunho", escalas }], itens: [...itens("v"), ...itens("p"), ...itens("r")] });
  const l = r("passosParados()");
  assert.deepEqual(l.map(x => [x.plano.id, ids(x.itens).sort()]), [["v", ["v-adiado", "v-feita", "v-solto"]]]);
  r(`${p("v")}.escalas[1].feita = true`);
  assert.deepEqual(ids(r("passosParados()")[0].itens).sort(), ["v-adiado", "v-feita", "v-normal"], "agora a vez e do destino: o solto e o da vez");
});

test("sem andamento: passo, rascunho e item de origem nao contam; tarefa aberta e plano em voo contam", () => {
  const { r, p, i } = mundo({ planos: [{ id: "a", origem: "o" }, { id: "v", estado: "rascunho", chega: [{ plano: "a", escala: null }] }],
    itens: [{ id: "s", plano: "a" }, { id: "o", plano: "a", lista: "proximas" }, { id: "t", plano: "a", lista: "feito", feitoEm: 1 }] });
  const parado = () => r(`semAndamento(${p("a")})`);
  assert.equal(parado(), true);
  r(`${p("v")}.estado = "em_voo"`); assert.equal(parado(), false);
  r(`${p("v")}.estado = "pousou"`); assert.equal(parado(), true);
  r(`${i("s")}.lista = "aguardando"`); assert.equal(parado(), false);
  r(`${i("s")}.lista = "umdia"`); assert.equal(parado(), true, "Um dia e Referencia nao fazem o plano andar");
  r(`${i("s")}.lista = "passo"; ${p("a")}.estado = "pousou"`); assert.equal(parado(), false, "plano pousado nao e cobrado");
});

test("itens sem plano: so passo e origem de plano que nao existe", () => {
  const { r } = mundo({ planos: [{ id: "a" }], itens: [{ id: "1", plano: "a" }, { id: "2", plano: "sumiu" }, { id: "3", plano: "sumiu", lista: "origem" }, { id: "4", plano: "sumiu", lista: "proximas" }, { id: "5", plano: null }] });
  assert.deepEqual(ids(r("itensSemPlano()")).sort(), ["2", "3", "5"]);
});

test("o que falta: na escala, so o dela; no plano, tudo; vazio e vazio mesmo", () => {
  const { r, p } = mundo({ planos: [{ id: "a", escalas: [esc("e1"), esc("e2")], origem: "o" }, { id: "v", chega: [{ plano: "a", escala: "e1" }] },
    { id: "w", estado: "rascunho", chega: [{ plano: "a", escala: null }] }, { id: "z", estado: "pousou", chega: [{ plano: "a", escala: "e1" }] }, { id: "nada" }],
  itens: [{ id: "1", plano: "a", escala: "e1" }, { id: "2", plano: "a", escala: "e1", feitoEm: 1 }, { id: "3", plano: "a", escala: "e2", lista: "proximas" }, { id: "4", plano: "a" }, { id: "o", plano: "a", lista: "proximas" }] });
  const f = codigo => { const x = r(codigo); return [ids(x.planos), x.abertos, x.vazio]; };
  assert.deepEqual(f(`faltaNaEscala(${p("a")}, "e1")`), [["v"], 1, false]);
  assert.deepEqual(f(`faltaNoPlano(${p("a")})`), [["v", "w"], 3, false]);
  assert.deepEqual(f(`faltaNoPlano(${p("nada")})`), [[], 0, true]);
});

/* ---------- virar tarefa e voltar ---------- */
const passo = (mais = {}) => Object.assign({ id: "s", plano: "a", escala: "e1", nota: "n", fotos: ["f"], hoje: null, dia: null, quando: null, depois: true }, mais);
function virar(escolha, mais) {
  const { r, i } = mundo({ itens: [passo(mais)] });
  const antes = JSON.stringify(r(i("s")));
  const erro = r(`virarTarefa(${i("s")}, ${JSON.stringify(escolha)}, ${AGORA})`);
  return { erro, it: r(i("s")), igual: JSON.stringify(r(i("s"))) === antes };
}
test("virar tarefa: sem data, hoje, so o dia e dia com hora", () => {
  for (const [escolha, esperado] of [
    [{ modo: "sem" }, { hoje: null, dia: null, quando: null }],
    [{ modo: "hoje" }, { hoje: "2026-12-10", dia: null, quando: null }],
    [{ modo: "data", dia: "2027-01-12", hora: "" }, { hoje: null, dia: "2027-01-12", quando: null }],
    [{ modo: "data", dia: "2026-12-10", hora: "" }, { hoje: null, dia: "2026-12-10", quando: null }],
    [{ modo: "data", dia: "2026-12-10", hora: "12:01", alarme: "urgente" }, { hoje: null, dia: null, quando: "2026-12-10T12:01" }],
  ]) {
    const { erro, it } = virar(escolha);
    assert.equal(erro, "");
    assert.deepEqual({ hoje: it.hoje, dia: it.dia, quando: it.quando }, esperado);
    assert.deepEqual([it.lista, it.plano, it.escala, it.nota, it.fotos, it.depois], ["proximas", "a", "e1", "n", ["f"], undefined]);
    assert.equal(it.alarme, esperado.quando ? "urgente" : undefined);
  }
});

test("virar tarefa: data errada ou passo que ja mudou nao mexe em nada", () => {
  for (const [escolha, mais, texto] of [
    [{ modo: "data", dia: "" }, {}, "Escolha o dia."],
    [{ modo: "data", dia: "2026-12-09" }, {}, "Escolha um dia que ainda não passou."],
    [{ modo: "data", dia: "2026-12-10", hora: "12:00" }, {}, "Escolha um horário que ainda não passou."],
    [{ modo: "sem" }, { lista: "proximas" }, "Este passo já mudou em outro lugar."],
    [{ modo: "sem" }, { feitoEm: 5 }, "Este passo já mudou em outro lugar."],
  ]) {
    const { erro, igual } = virar(escolha, mais);
    assert.deepEqual([erro, igual], [texto, true]);
  }
  assert.equal(mundo().r(`virarTarefa(undefined, { modo: "sem" }, ${AGORA})`), "Este passo já mudou em outro lugar.");
});

test("voltar a ser passo tira todas as datas e mantem o resto", () => {
  const { r, i } = mundo({ itens: [passo({ lista: "proximas", hoje: "2026-12-10", dia: "2026-12-11", quando: "2026-12-12T10:00", sapo: true, alarme: "urgente" })] });
  r(`voltarAPasso(${i("s")})`);
  const it = r(i("s"));
  assert.deepEqual([it.lista, it.hoje, it.dia, it.quando, it.sapo, "alarme" in it], ["passo", null, null, null, false, false]);
  assert.deepEqual([it.plano, it.escala, it.nota, it.fotos], ["a", "e1", "n", ["f"]]);
});

/* ---------- virar plano e voltar ---------- */
test("fica na lista: data real no futuro, Aguardando e Referencia", () => {
  const { r } = mundo();
  const fica = it => r(`ficaNaLista(${JSON.stringify(Object.assign({ lista: "proximas", hoje: null, dia: null, quando: null }, it))}, ${AGORA})`);
  for (const it of [{ quando: "2026-12-10T12:01" }, { dia: "2026-12-11" }, { lista: "aguardando" }, { lista: "referencia" }, { lista: "umdia", dia: "2026-12-11" }]) assert.equal(fica(it), true, JSON.stringify(it));
  for (const it of [{}, { hoje: "2026-12-10" }, { dia: "2026-12-10" }, { quando: "2026-12-10T12:00" }, { lista: "entrada" }, { lista: "umdia" }, { lista: "passo" }]) assert.equal(fica(it), false, JSON.stringify(it));
});

test("levar para o plano e devolver: cada lista volta para o lugar, com plano e escala", () => {
  for (const lista of ["entrada", "proximas", "umdia", "passo"]) {
    const { r, i } = mundo({ planos: [{ id: "velho", escalas: [esc("e1")] }, { id: "novo" }], itens: [{ id: "o", lista, plano: "velho", escala: "e1", nota: "n", fotos: ["f"] }] });
    r(`levarParaOPlano(${i("o")}, "novo", ${AGORA})`);
    let it = r(i("o"));
    assert.deepEqual([it.lista, it.plano, it.escala, it.antes, it.nota, it.fotos], ["origem", "novo", null, { lista, plano: "velho", escala: "e1" }, "n", ["f"]]);
    r(`devolverDoPlano(${i("o")}, "novo")`);
    it = r(i("o"));
    assert.deepEqual([it.lista, it.plano, it.escala, "antes" in it], [lista, "velho", "e1", false]);
  }
});

test("devolver quando o plano antigo nao existe mais: sem plano, e o passo vai para a entrada", () => {
  for (const [lista, esperada] of [["passo", "entrada"], ["umdia", "umdia"]]) {
    const { r, i } = mundo({ planos: [{ id: "novo" }], itens: [{ id: "o", lista: "origem", plano: "novo", antes: { lista, plano: "sumiu", escala: "e1" } }] });
    r(`devolverDoPlano(${i("o")}, "novo")`);
    const it = r(i("o"));
    assert.deepEqual([it.lista, it.plano, it.escala], [esperada, null, null]);
  }
});

test("item que ficou na lista: levar e devolver so mexem em plano e escala, e so se ainda estiver ligado", () => {
  const base = { id: "o", lista: "aguardando", plano: "velho", escala: "e1", quando: "2026-12-20T09:00" };
  const { r, i } = mundo({ planos: [{ id: "velho", escalas: [esc("e1")] }, { id: "novo" }], itens: [base] });
  r(`levarParaOPlano(${i("o")}, "novo", ${AGORA})`);
  assert.deepEqual([r(i("o")).lista, r(i("o")).plano, r(i("o")).escala, r(i("o")).quando], ["aguardando", "novo", null, base.quando]);
  r(`${i("o")}.lista = "proximas"`);  // ele mudou a lista depois
  r(`devolverDoPlano(${i("o")}, "novo")`);
  assert.deepEqual([r(i("o")).lista, r(i("o")).plano, r(i("o")).escala], ["proximas", "velho", "e1"]);
  r(`levarParaOPlano(${i("o")}, "novo", ${AGORA}); ${i("o")}.plano = "velho"`);  // desligado a mao
  const antes = JSON.stringify(r(i("o")));
  assert.equal(r(`devolverDoPlano(${i("o")}, "novo")`), false);
  assert.equal(JSON.stringify(r(i("o"))), antes);
});

test("item e plano novos nascem com os campos novos", () => {
  const { r } = mundo();
  assert.deepEqual([r("novoItem({})").dia, r("novoPlano({})").chega], [null, []]);
});

/* ---------- ordem dentro do plano ---------- */
test("ordem: a lista do plano segue `ordem` e, sem ela, a criação; mover dá a nova posição ou nada", () => {
  const { r } = mundo({
    planos: [{ id: "p", escalas: [esc("e1")] }],
    itens: [{ id: "a", plano: "p", escala: "e1", criado: 1 }, { id: "b", plano: "p", escala: "e1", criado: 2 }, { id: "c", plano: "p", escala: "e1", criado: 3 }],
  });
  assert.deepEqual(ids(r('acoesDoPlano("p", "e1")')), ["a", "b", "c"]);
  const mover = (id, dir) => r(`ordemAoMover(acoesDoPlano("p", "e1"), ${JSON.stringify(id)}, ${dir})`);
  assert.equal(mover("c", -1), 1.5);
  assert.equal(mover("b", -1), 0);
  assert.equal(mover("b", 1), 4);
  assert.equal(mover("a", -1), null);
  assert.equal(mover("c", 1), null);
  assert.equal(mover("zz", 1), null);
  assert.equal(mover("a", 2), null);
  r('PV.itens.get("c").ordem = 1.5');
  assert.deepEqual(ids(r('acoesDoPlano("p", "e1")')), ["a", "c", "b"]);
  r('PV.itens.get("a").ordem = "x"');  // lixo no campo: vale a criacao
  assert.deepEqual(ids(r('acoesDoPlano("p", "e1")')), ["a", "c", "b"]);
  assert.equal(r('chaveDeOrdem(PV.itens.get("a"))'), 1);
});

test("milhas voadas soma em todos os niveis e termina em circulo", () => {
  const { r, p } = mundo({ planos: [{ id: "a" }, { id: "b", chega: [{ plano: "a", escala: null }] }, { id: "c", chega: [{ plano: "b", escala: null }] },
    { id: "d", estado: "rascunho", chega: [{ plano: "a", escala: null }] }],
    itens: [{ id: "1", plano: "a", lista: "feito", feitoEm: 1, milhas: 500 }, { id: "2", plano: "a" }, { id: "3", plano: "b", lista: "feito", feitoEm: 1 },
      { id: "4", plano: "c", lista: "feito", feitoEm: 1, milhas: 100 }, { id: "5", plano: "d", lista: "feito", feitoEm: 1, milhas: 500 }] });
  assert.equal(r(`milhasVoadasDoPlano(${p("a")})`), 500 + 250 + 100);
  r(`${p("a")}.chega = [{ plano: "c", escala: null }]`);
  assert.equal(r(`milhasVoadasDoPlano(${p("a")})`), 500 + 250 + 100);
});

test("destino final decola sem escala e sem voo", () => {
  const { r } = mundo();
  assert.equal(r(`prontoParaDecolar({ id: "f", final: true, escalas: [], chega: [], estado: "rascunho" })`), true);
  assert.equal(r(`prontoParaDecolar({ id: "g", escalas: [], chega: [], estado: "rascunho" })`), false);
});

test("milhas voadas: em losango, o voo que chega por dois caminhos conta uma vez so", () => {
  const { r, p } = mundo({ planos: [{ id: "a" }, { id: "b", chega: [{ plano: "a", escala: null }] }, { id: "c", chega: [{ plano: "a", escala: null }] },
    { id: "d", chega: [{ plano: "b", escala: null }, { plano: "c", escala: null }] }],
    itens: [{ id: "1", plano: "a", lista: "feito", feitoEm: 1, milhas: 100 }, { id: "2", plano: "b", lista: "feito", feitoEm: 1, milhas: 100 },
      { id: "3", plano: "c", lista: "feito", feitoEm: 1, milhas: 100 }, { id: "4", plano: "d", lista: "feito", feitoEm: 1, milhas: 500 }] });
  assert.equal(r(`milhasVoadasDoPlano(${p("a")})`), 100 + 100 + 100 + 500);
});

test("milhas voadas: plano ligado em duas escalas, ou direto e por outro voo, conta uma vez so", () => {
  const { r, p } = mundo({ planos: [{ id: "a", escalas: [esc("e1"), esc("e2")] }, { id: "b", chega: [{ plano: "a", escala: "e2" }] },
    { id: "q", chega: [{ plano: "a", escala: "e1" }, { plano: "a", escala: "e2" }, { plano: "b", escala: null }] }],
    itens: [{ id: "1", plano: "q", lista: "feito", feitoEm: 1, milhas: 500 }, { id: "2", plano: "b", lista: "feito", feitoEm: 1, milhas: 100 }] });
  assert.equal(r(`milhasVoadasDoPlano(${p("a")})`), 500 + 100);
});

/* ---------- vindos dos testes de tela do 3.0 (ficha, hoje e telas-planos), que sairam na 4.0 ---------- */
test("voltar a passo limpa o bloco e o prazo: passo nunca tem prazo", () => {
  const { r, i } = mundo({ itens: [{ id: "a", lista: "proximas", prazo: "2026-12-11", bloco: { dia: "2026-12-11", id: "h0900" }, hoje: "2026-12-11" }] });
  r(`voltarAPasso(${i("a")})`);
  assert.equal(r(`${i("a")}.lista`), "passo");
  assert.ok(!r(`${i("a")}.prazo`));
  assert.equal(r(`${i("a")}.bloco`), null);
});

test("os exemplos da previa mostram uma convergencia, um rascunho, passos e um dia sem hora, sem ligacoes quebradas", () => {
  const { r } = mundo();
  r("var ex = EXEMPLOS(); PV.planos = new Map(ex.planos.map(p => [p.id, p])); PV.itens = new Map(ex.itens.map(i => [i.id, i]))");
  assert.deepEqual(r("[ex.planos.some(p => p.estado === 'rascunho'), ex.planos.some(p => p.estado === 'em_voo' && ondeChega(p).some(o => o.escala)), ex.itens.some(i => i.lista === 'passo'), ex.itens.some(i => i.dia)]"), [true, true, true, true]);
  assert.deepEqual(r("[itensSemPlano().length, ex.planos.some(emCirculo), ex.itens.concat(ex.planos).every(x => x.exemplo)]"), [0, false, true]);
});
