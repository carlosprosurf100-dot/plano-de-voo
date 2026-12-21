process.env.TZ = "America/Sao_Paulo";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIMITES,
  conferirLimiteDaChamada,
  contarUltimaHora,
  conferirLimiteDaHora,
} from "../limites.mjs";

test("LIMITES", () => {
  assert.deepEqual(LIMITES, {
    criadasPorPedido: 30,
    lixoPorPedido: 10,
    mudancasPorHora: 100,
    lixoPorHora: 20,
  });
});

test("30 criadas passa e 31 recusa", () => {
  conferirLimiteDaChamada({ criadas: 30, lixo: 0 });
  assert.throws(() => conferirLimiteDaChamada({ criadas: 31, lixo: 0 }), /^Error: acima do limite por pedido: .*31.*30/);
});

test("10 lixo passa e 11 recusa", () => {
  conferirLimiteDaChamada({ criadas: 0, lixo: 10 });
  assert.throws(() => conferirLimiteDaChamada({ criadas: 0, lixo: 11 }), /acima do limite por pedido: .*11.*10/);
});

test("chamada aceita campos ausentes", () => {
  conferirLimiteDaChamada({});
  conferirLimiteDaChamada({ criadas: 1 });
});

test("contarUltimaHora conta lixo pelos campos", () => {
  const linhas = [
    { acao: "editar", campos: { lista: ["hoje", "lixo"] }, em: 1 },
    { acao: "editar", campos: { lista: ["hoje", "amanha"] }, em: 2 },
    { acao: "editar", campos: { titulo: ["a", "b"] }, em: 3 },
    { acao: "criar", campos: null, em: 4 },
    { acao: "criar", em: 5 },
  ];
  assert.deepEqual(contarUltimaHora(linhas), { mudancas: 5, lixo: 1 });
  assert.deepEqual(contarUltimaHora([]), { mudancas: 0, lixo: 0 });
});

test("hora: 95 + 6 recusa, 95 + 5 passa", () => {
  conferirLimiteDaHora({ mudancas: 95, lixo: 0 }, { mudancas: 5, lixo: 0 });
  assert.throws(
    () => conferirLimiteDaHora({ mudancas: 95, lixo: 0 }, { mudancas: 6, lixo: 0 }),
    /^Error: acima do limite por hora: .*100/
  );
});

test("hora: lixo 15 + 5 passa, 15 + 6 recusa", () => {
  conferirLimiteDaHora({ mudancas: 0, lixo: 15 }, { mudancas: 5, lixo: 5 });
  assert.throws(
    () => conferirLimiteDaHora({ mudancas: 0, lixo: 15 }, { mudancas: 6, lixo: 6 }),
    /acima do limite por hora: .*lixo.*20/
  );
});
