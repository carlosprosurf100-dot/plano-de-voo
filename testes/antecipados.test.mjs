// Testes dos avisos antes da tarefa (src/antecipados.js): dias, ids, respostas, adiar e textos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "recorrencia.js", "antecipados.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
}
const r = carregar();
const ms = texto => new Date(texto).getTime();
const j = v => JSON.stringify(v);

const T = { id: "t1", titulo: "Aniversário da Ana", lista: "proximas", quando: "2027-01-18T09:00", avisarAntes: [10, 5, 1] };
const AV10 = "t1:av10:2027-01-18T09:00", AV5 = "t1:av5:2027-01-18T09:00";
const linhas = pares => `new Map(${j(pares)})`;
const tocar = (it, agora, resp = "new Map()") => r(`avisosParaTocar([${j(it)}], ${resp}, new Map(), ${ms(agora)})`);
const hoje = (it, agora, resp = "new Map()") => r(`avisosDoHoje([${j(it)}], ${resp}, ${ms(agora)})`);

test("normaliza os dias", () => {
  assert.deepEqual(r('normalizarAvisarAntes([1, 10, 5, 10, "x", 0, 366, 2.5])'), [10, 5, 1]);
  assert.deepEqual(r("normalizarAvisarAntes([1,2,3,4,5,6])"), [6, 5, 4, 3, 2]);
  assert.deepEqual(r("normalizarAvisarAntes(null)"), []);
  assert.deepEqual(r("AVISAR_ANTES"), { min: 1, max: 365, quantos: 5 });
  assert.deepEqual(r("AVISAR_RAPIDOS"), [1, 5, 10]);
});

test("recusa dias invalidos", () => {
  for (const v of ["[0]", "[366]", "[1.5]", '"10"']) assert.equal(r(`erroDoAvisarAntes(${v})`), "Use de 1 a 365 dias.", v);
  assert.equal(r("erroDoAvisarAntes([1,2,3,4,5,6])"), "No máximo 5 avisos por tarefa.");
  for (const v of ["[10,10]", "[]", "null", "undefined", "[1,365]"]) assert.equal(r(`erroDoAvisarAntes(${v})`), "", v);
});

test("ancora e hora", () => {
  assert.equal(r(`ancoraDoAviso(${j(T)})`), "2027-01-18T09:00");
  assert.equal(r(`horaDoAviso(${j(T)})`), "09:00");
  assert.equal(r("ancoraDoAviso({})"), "");
  assert.equal(r('momentoDoAviso({ dia: "2027-02-10" }, 10)'), "2027-01-31T09:00");
  assert.equal(r('momentoDoAviso({ prazo: "2027-02-10T18:30" }, 1)'), "2027-02-09T18:30");
  assert.equal(r('horaDoAviso({ quando: "2027-01-18T07:15", prazo: "2027-01-20T18:00" })'), "07:15");
  assert.equal(r('horaDoAviso({ quando: "2027-01-18", prazo: "2027-01-20T18:00" })'), "18:00");
  assert.equal(r("momentoDoAviso({}, 1)"), "");
});

test("atravessa mes e ano", () => {
  assert.equal(r('momentoDoAviso({ dia: "2027-03-01" }, 1)'), "2027-02-28T09:00");
  assert.equal(r('momentoDoAviso({ dia: "2028-03-01" }, 1)'), "2028-02-29T09:00");
  assert.equal(r('momentoDoAviso({ dia: "2027-01-05" }, 10)'), "2026-12-26T09:00");
});

test("id do aviso vai e volta", () => {
  assert.equal(r('idDoAviso("t1", 10, "2027-01-18T09:00")'), AV10);
  assert.deepEqual(r(`lerIdDoAviso(${j(AV10)})`), { item: "t1", dias: 10, ancora: "2027-01-18T09:00" });
  assert.equal(r('lerIdDoAviso("t1")'), null);
  assert.equal(r(`ehIdDeAviso(${j(AV10)})`), true);
  assert.equal(r('ehIdDeAviso("t1")'), false);
  assert.equal(r('itemDaResposta("t1:av10:2027-01-18")'), "t1");
  assert.equal(r('itemDaResposta("t1")'), "t1");
});

test("segue os adiamentos ate o fim", () => {
  const m = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "adiado", ate: "2027-01-09T09:00" }], [`${AV10}@2027-01-09T09:00`, { resposta: "visto" }]]);
  assert.deepEqual(r(`momentoEfetivo(${j(AV10)}, "2027-01-08T09:00", ${m})`), { momento: "2027-01-09T09:00", visto: true });
  const semAte = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "adiado" }]]);
  assert.deepEqual(r(`momentoEfetivo(${j(AV10)}, "2027-01-08T09:00", ${semAte})`), { momento: "2027-01-08T09:00", visto: true });
  const roda = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "adiado", ate: "2027-01-08T09:00" }]]);
  assert.equal(r(`momentoEfetivo(${j(AV10)}, "2027-01-08T09:00", ${roda}).momento`), "2027-01-08T09:00");
});

test("marca o alcancado, o atual e o superado", () => {
  const avisos = r(`avisosDoItem(${j(T)}, new Map(), ${ms("2027-01-15T10:00")})`);
  assert.deepEqual(avisos.map(a => [a.dias, a.alcancado, a.atual, a.superado]), [[10, true, false, true], [5, true, true, false], [1, false, false, false]]);
  assert.deepEqual(avisos[0], { id: AV10, item: "t1", dias: 10, ancora: "2027-01-18T09:00", base: "2027-01-08T09:00", momento: "2027-01-08T09:00", visto: false, alcancado: true, atual: false, superado: true, proximo: "2027-01-13T09:00" });
});

test("tres avisos para tocar", () => {
  const l = tocar(T, "2027-01-08T08:00");
  assert.deepEqual(l.map(x => x.quandoTexto), ["2027-01-08T09:00", "2027-01-13T09:00", "2027-01-17T09:00"]);
  assert.deepEqual(l.map(x => x.titulo), ["Em 10 dias: Aniversário da Ana", "Em 5 dias: Aniversário da Ana", "Em 1 dia: Aniversário da Ana"]);
  assert.deepEqual(l[0], { id: AV10, tarefa: "t1", dias: 10, ancora: "2027-01-18T09:00", titulo: "Em 10 dias: Aniversário da Ana",
    quando: ms("2027-01-08T09:00"), quandoTexto: "2027-01-08T09:00", alarme: r('assinaturaDoAlarme("lembrete")'),
    plano: r('planoDoItem({ alarme: "lembrete" }, new Map())'), escolhido: 0 });
  assert.equal(r(`tituloDoAviso({ titulo: "${"a".repeat(200)}" }, 2)`).length, 120);
});

test("alcancado vai para o Hoje e nao toca", () => {
  const h = hoje(T, "2027-01-08T10:00");
  assert.equal(h.length, 1);
  assert.equal(h[0].item.id, "t1");
  assert.equal(h[0].aviso.dias, 10);
  assert.equal(h[0].faltam, 10);
  assert.deepEqual(tocar(T, "2027-01-08T10:00").map(x => x.dias), [5, 1]);
});

test("Hoje ordena pela data da tarefa", () => {
  const perto = { ...T, id: "t2", quando: "2027-01-12T09:00", avisarAntes: [5] };
  const h = r(`avisosDoHoje([${j(T)}, ${j(perto)}], new Map(), ${ms("2027-01-08T10:00")})`);
  assert.deepEqual(h.map(x => x.item.id), ["t2", "t1"]);
});

test("adiado toca de novo", () => {
  const m = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "adiado", ate: "2027-01-09T09:00" }]]);
  assert.deepEqual(hoje(T, "2027-01-08T10:00", m), []);
  const l = tocar(T, "2027-01-08T10:00", m);
  assert.equal(l.length, 3);
  assert.equal(l.find(x => x.dias === 10).quandoTexto, "2027-01-09T09:00");
});

test("adiado alem do proximo nao toca", () => {
  const m = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "adiado", ate: "2027-01-14T09:00" }]]);
  assert.deepEqual(tocar(T, "2027-01-08T10:00", m).map(x => x.dias), [5, 1]);
  assert.equal(hoje(T, "2027-01-13T10:00", m)[0].aviso.dias, 5);
});

test("ja vi para", () => {
  const m = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "visto" }]]);
  assert.deepEqual(hoje(T, "2027-01-08T10:00", m), []);
  assert.deepEqual(r(`respostasDoJaVi(${j(T)}, new Map(), ${ms("2027-01-15T10:00")})`), [
    { item: AV10, quando: "2027-01-08T09:00", resposta: "visto" }, { item: AV5, quando: "2027-01-13T09:00", resposta: "visto" }]);
});

test("momento que ja passou vai direto para o Hoje", () => {
  assert.equal(hoje(T, "2027-01-15T10:00")[0].aviso.dias, 5);
  assert.deepEqual(tocar(T, "2027-01-15T10:00").map(x => x.dias), [1]);
});

test("no dia da tarefa some", () => {
  assert.deepEqual(hoje(T, "2027-01-18T07:00"), []);
  assert.deepEqual(tocar(T, "2027-01-18T07:00"), []);
});

test("concluida, lixo, anotacao, passo e item de lista nao avisam", () => {
  for (const mudar of [{ feitoEm: 1 }, { lista: "lixo" }, { lista: "referencia" }, { lista: "passo" }, { lista: "colecao" }]) {
    assert.deepEqual(tocar({ ...T, ...mudar }, "2027-01-08T10:00"), [], j(mudar));
    assert.deepEqual(hoje({ ...T, ...mudar }, "2027-01-08T10:00"), [], j(mudar));
  }
});

test("data nova recomeca", () => {
  const m = linhas([[`${AV10}@2027-01-08T09:00`, { resposta: "visto" }]]);
  assert.equal(hoje({ ...T, quando: "2027-01-25T09:00" }, "2027-01-15T10:00", m)[0].aviso.dias, 10);
});

test("respostas em Set", () => {
  assert.deepEqual(hoje(T, "2027-01-08T10:00", `new Set([${j(AV10 + "@2027-01-08T09:00")}])`), []);
});

test("adiar respeita o dia da tarefa", () => {
  const aviso = { momento: "2027-01-08T09:00", ancora: "2027-01-18T09:00" };
  const adiar = (a, opcao, agora) => r(`adiarAvisoPara(${j(a)}, ${j(opcao)}, ${ms(agora)})`);
  assert.equal(adiar(aviso, "amanha", "2027-01-08T10:00"), "2027-01-09T09:00");
  assert.equal(adiar(aviso, "2027-01-17", "2027-01-08T10:00"), "2027-01-17T09:00");
  assert.equal(adiar(aviso, "2027-01-18", "2027-01-08T10:00"), null);
  assert.equal(adiar(aviso, "2027-01-07", "2027-01-08T10:00"), null);
  assert.equal(adiar(aviso, "", "2027-01-08T10:00"), null);
  const ultimo = { momento: "2027-01-17T09:00", ancora: "2027-01-18T09:00" };
  assert.equal(adiar(ultimo, "amanha", "2027-01-17T10:00"), null);
  assert.equal(r(`podeAdiarAviso(${j(ultimo)}, ${ms("2027-01-17T10:00")})`), false);
  assert.equal(r(`podeAdiarAviso(${j(aviso)}, ${ms("2027-01-08T10:00")})`), true);
  assert.equal(r(`ultimoDiaDoAdiar(${j(aviso)})`), "2027-01-17");
});

test("vigente", () => {
  const v = (it, hojeISO) => r(`avisoVigente(${j(it)}, 10, "2027-01-18T09:00", "${hojeISO}")`);
  assert.equal(v(T, "2027-01-10"), true);
  assert.equal(v({ ...T, quando: "2027-01-19T09:00" }, "2027-01-10"), false);
  assert.equal(v({ ...T, avisarAntes: [5] }, "2027-01-10"), false);
  assert.equal(v(T, "2027-01-18"), false);
  assert.equal(v({ ...T, feitoEm: 1 }, "2027-01-10"), false);
  assert.equal(v({ ...T, lista: "referencia" }, "2027-01-10"), false);
  assert.equal(r('avisoVigente(null, 10, "2027-01-18T09:00", "2027-01-10")'), false);
});

test("dica da serie", () => {
  const n = regra => r(`intervaloMinimoDaSerie(${j(regra)})`);
  assert.equal(n({ tipo: "semana", dias: [1, 3] }), 2);
  assert.equal(n({ tipo: "semana", dias: [1] }), 7);
  assert.equal(n({ tipo: "dia" }), 1);
  assert.equal(n({ tipo: "mes", diaDoMes: 5 }), 28);
  assert.equal(n({ tipo: "semana", dias: [] }), null);
  assert.equal(r('dicaDaSerie([10], { tipo: "semana", dias: [1] })'), "Com esta repetição, avisos de 7 dias ou mais só aparecem no Hoje, sem tocar.");
  assert.equal(r('dicaDaSerie([5], { tipo: "semana", dias: [1] })'), "");
  assert.equal(r('dicaDaSerie([1], { tipo: "dia" })'), "Com esta repetição, avisos de 1 dia ou mais só aparecem no Hoje, sem tocar.");
  assert.equal(r("dicaDaSerie([10], null)"), "");
});

test("data curta do aviso", () => {
  assert.equal(r('dataDoAviso("2027-01-08T09:00")'), "sex, 08/01 às 09:00");
  assert.equal(r('dataDoAviso("2027-01-08")'), "sex, 08/01");
  assert.equal(r('dataDoAviso("")'), "");
});

test("nunca quebra com lixo no campo", () => {
  for (const avisarAntes of ["10", {}, [null]]) {
    assert.deepEqual(tocar({ ...T, avisarAntes }, "2027-01-08T08:00"), []);
    assert.deepEqual(hoje({ ...T, avisarAntes }, "2027-01-08T10:00"), []);
  }
  assert.deepEqual(tocar({ ...T, quando: "amanha" }, "2027-01-08T08:00"), []);
});

test("aviso adiado toca com os dias que faltam no titulo, e o id nao muda", () => {
  const it = Object.assign({}, T, { avisarAntes: [10] });
  const [a] = tocar(it, "2027-01-08T10:00", linhas([[AV10 + "@2027-01-08T09:00", { resposta: "adiado", ate: "2027-01-17T09:00" }]]));
  assert.equal(a.titulo, "Em 1 dia: Aniversário da Ana");
  assert.equal(a.id, AV10);
  assert.equal(a.dias, 10);
});
