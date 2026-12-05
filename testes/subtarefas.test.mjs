// Passos dentro de uma tarefa (src/subtarefas.js). So contas, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function mundo() {
  const ctx = vm.createContext({ console });
  for (const arq of ["dados.js", "subtarefas.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r };
}
const item = (subs, extra = {}) => JSON.stringify(Object.assign({ id: "x", titulo: "x", feitoEm: null, subtarefas: subs }, extra));
const sub = (id, feito = null) => ({ id, texto: id, feito });

test("nova subtarefa corta o texto e nasce aberta com id", () => {
  const { r } = mundo();
  const s = r('novaSubtarefa("  ligar  ")');
  assert.equal(s.texto, "ligar");
  assert.equal(s.feito, null);
  assert.ok(s.id);
});

test("marcar o ultimo passo conclui", () => {
  const { r } = mundo();
  const o = r(`marcarSubtarefa(${item([sub("a", 5), sub("b")])}, "b", true, 1000)`);
  assert.equal(o.concluiu, true);
  assert.equal(o.reabriu, false);
  assert.equal(o.feitoEm, 1000);
  assert.deepEqual(o.subtarefas.map(s => s.feito), [5, 1000]);
});

test("desmarcar reabre a tarefa concluida", () => {
  const { r } = mundo();
  const o = r(`marcarSubtarefa(${item([sub("a", 5), sub("b", 6)], { feitoEm: 6 })}, "b", false, 1000)`);
  assert.equal(o.reabriu, true);
  assert.equal(o.concluiu, false);
  assert.equal(o.feitoEm, null);
  assert.deepEqual(o.subtarefas.map(s => s.feito), [5, null]);
});

test("marcar com outros abertos nao conclui", () => {
  const { r } = mundo();
  const o = r(`marcarSubtarefa(${item([sub("a"), sub("b")])}, "a", true, 1000)`);
  assert.equal(o.concluiu, false);
  assert.equal(o.feitoEm, null);
  assert.deepEqual(o.subtarefas.map(s => s.feito), [1000, null]);
});

test("passo desconhecido nao muda nada", () => {
  const { r } = mundo();
  const o = r(`marcarSubtarefa(${item([sub("a")])}, "zzz", true, 1000)`);
  assert.deepEqual(o, { subtarefas: [sub("a")], feitoEm: null, concluiu: false, reabriu: false });
});

test("tirar o ultimo aberto nao conclui", () => {
  const { r } = mundo();
  assert.deepEqual(r(`tirarSubtarefa(${item([sub("a", 5), sub("b")])}, "b")`), [sub("a", 5)]);
  assert.deepEqual(r(`tirarSubtarefa(${item([sub("a")])}, "a")`), []);
});

test("contagem 2/5 e vazia sem passos", () => {
  const { r } = mundo();
  const cinco = [sub("a", 1), sub("b", 2), sub("c"), sub("d"), sub("e")];
  assert.equal(r(`contagemDeSubtarefas(${item(cinco)})`), "2/5");
  assert.equal(r(`contagemDeSubtarefas(${item([])})`), "");
  assert.equal(r(`contagemDeSubtarefas({ id: "y" })`), "");
});

test("nao muda o item recebido", () => {
  const { r } = mundo();
  const ok = r(`(() => { const it = ${item([sub("a", 5), sub("b")])}; const antes = JSON.stringify(it);
    marcarSubtarefa(it, "b", true, 9); marcarSubtarefa(it, "a", false, 9); tirarSubtarefa(it, "a"); contagemDeSubtarefas(it);
    return JSON.stringify(it) === antes; })()`);
  assert.equal(ok, true);
});
