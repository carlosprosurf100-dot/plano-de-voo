// Os passos antigos de uma tarefa (src/subtarefas.js): desde o 4.3 so se le o que ficou (item.subtarefas). As regras de
// marcar, tirar, editar e mover passos foram para o modelo novo, em que cada passo e uma tarefa (passos.test.mjs).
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

test("subtarefasDe: a lista antiga, ou vazia quando nao ha (ou nao e lista)", () => {
  const { r } = mundo();
  assert.deepEqual(r(`subtarefasDe(${item([sub("a", 5)])})`), [sub("a", 5)]);
  for (const x of ["null", "{ id: 'y' }", "{ subtarefas: 'x' }"]) assert.deepEqual(r(`subtarefasDe(${x})`), [], x);
});

test("contagem 2/5 e vazia sem passos", () => {
  const { r } = mundo();
  const cinco = [sub("a", 1), sub("b", 2), sub("c"), sub("d"), sub("e")];
  assert.equal(r(`contagemDeSubtarefas(${item(cinco)})`), "2/5");
  assert.equal(r(`contagemDeSubtarefas(${item([])})`), "");
  assert.equal(r(`contagemDeSubtarefas({ id: "y" })`), "");
});

test("so le: nao muda o item recebido, e nao sobrou regra que cria ou muda passo antigo", () => {
  const { r } = mundo();
  const ok = r(`(() => { const it = ${item([sub("a", 5), sub("b")])}; const antes = JSON.stringify(it);
    subtarefasDe(it); contagemDeSubtarefas(it);
    return JSON.stringify(it) === antes; })()`);
  assert.equal(ok, true);
  for (const nome of ["novaSubtarefa", "marcarSubtarefa", "tirarSubtarefa", "editarSubtarefa", "moverSubtarefa", "moverSubtarefaPara", "fotosDaSubtarefa"])
    assert.equal(r(`typeof ${nome}`), "undefined", nome);
});
