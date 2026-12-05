// Testes do aviso com a pagina aberta (conferirLembretes, em src/programa.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);

test("com a pagina aberta, so avisa tarefa de lista ativa: passo, item guardado e concluida nao", () => {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "programa.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __avisos = []; var brinde = t => __avisos.push(t); var desenhar = () => {};
    PV.pronto = true;
    var d = new Date(Date.now() - 60000), quando = diaISO(d) + "T" + dois(d.getHours()) + ":" + dois(d.getMinutes());
    for (const lista of ["proximas", "passo", "origem", "feito"]) PV.itens.set(lista, novoItem({ id: lista, titulo: lista, lista, plano: "p", quando }));
    conferirLembretes(); conferirLembretes();`, ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("__avisos", ctx))), ["Lembrete: proximas"]);
});
