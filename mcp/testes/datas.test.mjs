process.env.TZ = "America/Sao_Paulo";
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolverData, quandoDe, diaDe } from "../datas.mjs";

// sexta, 2026-12-25 10:00 em Sao Paulo
const AGORA = new Date(2026, 11, 25, 10, 0).getTime();
const r = (t, a = AGORA) => resolverData(t, a);

test("amanha 15h", () => {
  const x = r("amanha 15h");
  assert.equal(x.dia, "2026-12-26");
  assert.equal(x.hora, "15:00");
});

test("hoje e depois de amanha, com acento e maiuscula", () => {
  assert.deepEqual([r("Hoje").dia, r("Hoje").hora], ["2026-12-25", null]);
  assert.equal(r("AMANHÃ").dia, "2026-12-26");
  assert.equal(r("depois de amanhã").dia, "2026-12-27");
  assert.equal(r("  depois   de   amanha  ").dia, "2026-12-27");
});

test("dia da semana igual a hoje vale +7", () => {
  assert.equal(r("sexta").dia, "2027-01-01");
  assert.equal(r("sexta-feira").dia, "2027-01-01");
  assert.equal(r("sexta feira").dia, "2027-01-01");
  assert.equal(r("sexta que vem").dia, "2027-01-01");
});

test("dia da semana adiante", () => {
  assert.equal(r("segunda que vem").dia, "2026-12-28");
  assert.equal(r("terça").dia, "2026-12-29");
  assert.equal(r("terca-feira").dia, "2026-12-29");
  assert.equal(r("sábado").dia, "2026-12-26");
  assert.equal(r("domingo").dia, "2026-12-27");
});

test("dd/mm: este ano ou o proximo", () => {
  assert.equal(r("31/12").dia, "2026-12-31");
  assert.equal(r("10/01").dia, "2027-01-10");
  assert.equal(r("25/12").dia, "2026-12-25");
  assert.equal(r("dia 31/12").dia, "2026-12-31");
});

test("dd/mm/aaaa explicito, inclusive passado", () => {
  assert.equal(r("05/03/2027").dia, "2027-03-05");
  assert.equal(r("05/03/2020").dia, "2020-03-05");
});

test("datas impossiveis sao recusadas", () => {
  assert.throws(() => r("31/02"), /nao entendi a data: 31\/02/);
  assert.throws(() => r("32/01/2027"), /nao entendi a data/);
  assert.throws(() => r("10/13"), /nao entendi a data/);
  assert.throws(() => r("2027-02-30"), /nao entendi a data/);
});

test("29/02 so quando existe este ano ou no proximo", () => {
  assert.throws(() => r("29/02"), /nao entendi a data/); // 2026 e 2027 nao sao bissextos
  const ag = new Date(2027, 11, 25, 10).getTime();
  assert.equal(resolverData("29/02", ag).dia, "2028-02-29");
});

test("hora sozinha vale hoje, mesmo ja passada", () => {
  const x = r("9h");
  assert.equal(x.dia, "2026-12-25");
  assert.equal(x.hora, "09:00");
});

test("formas de hora", () => {
  assert.equal(r("amanha 15h30").hora, "15:30");
  assert.equal(r("amanha 15:30").hora, "15:30");
  assert.equal(r("amanha às 15h").hora, "15:00");
  assert.equal(r("amanha as 9:05").hora, "09:05");
  assert.equal(r("sexta às 15h").dia, "2027-01-01");
  assert.equal(r("31/12 9h").dia, "2026-12-31");
  assert.equal(r("31/12 9h").hora, "09:00");
  assert.equal(r("às 15h").hora, "15:00");
});

test("hora impossivel e recusada", () => {
  assert.throws(() => r("amanha 25h"), /nao entendi a data/);
  assert.throws(() => r("amanha 10:75"), /nao entendi a data/);
});

test("ISO com e sem hora", () => {
  assert.deepEqual(
    { ...r("2026-12-30T08:00") },
    { dia: "2026-12-30", hora: "08:00", porExtenso: "quarta, 30/12/2026 às 08:00" }
  );
  assert.equal(r("2026-12-30").hora, null);
  assert.throws(() => r("2026-12-30T25:00"), /nao entendi a data/);
});

test("virada de mes e de ano", () => {
  const ag = new Date(2026, 11, 31, 23, 30).getTime();
  assert.equal(resolverData("amanhã", ag).dia, "2027-01-01");
  const fev = new Date(2028, 1, 28, 8).getTime();
  assert.equal(resolverData("amanha", fev).dia, "2028-02-29");
});

test("porExtenso", () => {
  assert.equal(r("amanha 15h").porExtenso, "sábado, 26/12/2026 às 15:00");
  assert.equal(r("amanha").porExtenso, "sábado, 26/12/2026");
  assert.equal(r("segunda que vem").porExtenso, "segunda, 28/12/2026");
});

test("texto que nao entende nunca e ignorado", () => {
  for (const t of ["amanhã talvez", "banana", "", "   ", "15", "sexta de manha", null, undefined, 42]) {
    assert.throws(() => r(t), /nao entendi a data/, String(t));
  }
});

test("quandoDe e diaDe", () => {
  assert.equal(quandoDe(r("amanha 15h")), "2026-12-26T15:00");
  assert.equal(diaDe(r("amanha 15h")), "2026-12-26");
  assert.throws(() => quandoDe(r("amanha")), /hora/);
});
