// Testes da fila de decolagem (src/fila.js): prazo, urgencia, pontos e ordem. So contas, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* relogio de mentira: 10/12/2026, 12:00 */
function mundo({ cfg = {} } = {}) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  r(`PV.cfg = ${JSON.stringify(cfg)}`);
  const item = (id, c = {}) => `novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: 1 }, c))})`;
  const ordem = lista => r(`ordenarPorPontos([${lista.map(([id, c]) => item(id, c)).join(",")}], Date.now()).map(i => i.id)`);
  const pts = (c = {}) => r(`pontosDeDecolagem(${item("x", c)}, Date.now())`);
  return { r, item, ordem, pts };
}
const urg = (r, prazo) => r(`urgenciaDoPrazo({ prazo: ${JSON.stringify(prazo)} }, Date.now())`);

test("urgenciaDoPrazo segue a tabela", () => {
  const { r } = mundo();
  const dias = [null, "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-24", "2026-12-25"];
  assert.deepEqual(dias.map(d => urg(r, d)), [0, 200, 150, 100, 60, 40, 35, 30, 25, 20, 10, 10, 0]);
});

test("urgenciaDoPrazo com hora: hoje as 9h ja venceu, hoje as 15h ainda nao", () => {
  const { r } = mundo();
  assert.equal(urg(r, "2026-12-10T09:00"), 200);
  assert.equal(urg(r, "2026-12-10T15:00"), 150);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10T09:00" }, Date.now())'), true);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10T15:00" }, Date.now())'), false);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10" }, Date.now())'), false);
  assert.equal(r('prazoVencido({ prazo: "2026-12-09" }, Date.now())'), true);
  assert.equal(r('prazoVencido({}, Date.now())'), false);
});

test("diasAtePrazo, diaDoPrazo e venceHoje", () => {
  const { r } = mundo();
  assert.equal(r('diasAtePrazo({ prazo: "2026-12-09" }, Date.now())'), -1);
  assert.equal(r('diasAtePrazo({ prazo: "2026-12-13T08:00" }, Date.now())'), 3);
  assert.equal(r("diasAtePrazo({}, Date.now())"), null);
  assert.equal(r('diaDoPrazo({ prazo: "2026-12-13T08:00" })'), "2026-12-13");
  assert.equal(r("diaDoPrazo({})"), "");
  assert.equal(r('venceHoje({ prazo: "2026-12-09" }, Date.now())'), true);
  assert.equal(r('venceHoje({ prazo: "2026-12-10T23:00" }, Date.now())'), true);
  assert.equal(r('venceHoje({ prazo: "2026-12-11" }, Date.now())'), false);
  assert.equal(r('venceHoje({ prazo: "2026-12-09", feitoEm: 5 }, Date.now())'), false);
  assert.equal(r("venceHoje({}, Date.now())"), false);
});

test("caso 1, exame: G de saude com prazo amanha vem antes de M de trabalho sem prazo", () => {
  const { ordem } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] } } });
  const exame = { rota: "saude", milhas: 500, prazo: "2026-12-11" }, reuniao = { rota: "trabalho", milhas: 250 };
  assert.deepEqual(ordem([["reuniao", reuniao], ["exame", exame]]), ["exame", "reuniao"]);
  const estrelas = { hoje: "2026-12-10" };
  assert.deepEqual(ordem([["reuniao", Object.assign({}, reuniao, estrelas)], ["exame", Object.assign({}, exame, estrelas)]]), ["exame", "reuniao"]);
});

test("caso 2: M de trabalho (peso 3) vem antes de M pessoal (peso 1), sem prazo", () => {
  const { ordem } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] }, "rota.pessoal": { nome: "Pessoal", peso: 1, ordem: 4, subs: [] } } });
  assert.deepEqual(ordem([["p", { rota: "pessoal", milhas: 250 }], ["t", { rota: "trabalho", milhas: 250 }]]), ["t", "p"]);
});

test("caso 3: o que venceu passa de tudo, em qualquer tamanho", () => {
  const { ordem, pts } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] }, "rota.pessoal": { nome: "Pessoal", peso: 1, ordem: 4, subs: [] } } });
  /* o mais forte sem prazo: sem milhas, rota de peso 3, estrela, lembrete de hoje, plano e urgente+importante (250 pontos) */
  const forte = { rota: "trabalho", hoje: "2026-12-10", quando: "2026-12-10T18:00", plano: "p", urgente: true, importante: true };
  assert.equal(pts(forte), 250);
  for (const [milhas, esperado] of [[100, 260], [250, 270], [500, 290]]) {
    const vencida = { rota: "pessoal", milhas, prazo: "2026-12-09" };   // lista ativa: vencida entra em Hoje (+50)
    assert.equal(pts(vencida), esperado, `pontos, milhas ${milhas}`);
    assert.deepEqual(ordem([["forte", forte], ["vencida", vencida]]), ["vencida", "forte"], `milhas ${milhas}`);
  }
});

test("caso 4: o sapo sem mais nada fica na frente do mais forte", () => {
  const { ordem } = mundo();
  const forte = { rota: "trabalho", milhas: 500, hoje: "2026-12-10", quando: "2026-12-10T18:00", prazo: "2026-12-09", urgente: true, importante: true };
  assert.deepEqual(ordem([["forte", forte], ["sapo", { sapo: true }]]), ["sapo", "forte"]);
});

test("caso 5: sem milhas, prazo e rota, a ordem e a da formula antiga da torre sem o termo do sapo", () => {
  const { r, ordem } = mundo();
  const antiga = i => (r("diaISO()") && 0) + (i.hoje ? 50 : 0) + (i.urgente && i.importante ? 40 : 0) + (i.importante ? 20 : 0) + (i.urgente ? 15 : 0) + (i.plano ? 5 : 0) + (i.quando && String(i.quando).slice(0, 10) <= "2026-12-10" ? 60 : 0);
  const itens = [
    ["a", { criado: 1 }],
    ["b", { criado: 2, hoje: "2026-12-10" }],
    ["c", { criado: 3, quando: "2026-12-10T18:00", plano: "p" }],
    ["d", { criado: 4, urgente: true, importante: true, hoje: "2026-12-10" }],
    ["e", { criado: 5, importante: true, plano: "p" }],
    ["f", { criado: 6, urgente: true, quando: "2026-12-09T08:00" }],
  ];
  const esperado = itens.map(([id, c]) => ({ id, c })).sort((x, y) => antiga(y.c) - antiga(x.c) || x.c.criado - y.c.criado).map(x => x.id);
  assert.deepEqual(ordem(itens), esperado);
});

test("os pontos: milhas x peso x 10, estrela, plano e bonus do legado so sem milhas e sem prazo", () => {
  const { pts } = mundo();
  assert.equal(pts({}), 40);                                  // M (2) x peso 2 x 10
  assert.equal(pts({ milhas: 100 }), 20);
  assert.equal(pts({ milhas: 500 }), 80);
  assert.equal(pts({ plano: "p" }), 45);
  assert.equal(pts({ urgente: true }), 55);
  assert.equal(pts({ milhas: 250, urgente: true, importante: true }), 55);   // com milhas o legado so conta o urgente
  assert.equal(pts({ prazo: "2026-12-11", urgente: true }), 40 + 100);       // com prazo o urgente nao conta
  assert.equal(pts({ prazo: "2026-12-11", importante: true }), 40 + 100 + 20);
  assert.equal(pts({ sapo: true }), 40);                      // o sapo nao entra nos pontos
});

const quad = (r, c) => r(`quadranteDe(${JSON.stringify(c)}, Date.now())`);
const solta = (r, c, para) => r(`mudancaAoSoltar(${JSON.stringify(c)}, ${JSON.stringify(para)}, Date.now())`);

test("quadrante: milhas e prazo mandam, booleanos antigos so na falta", () => {
  const { r } = mundo();
  assert.equal(quad(r, { milhas: 500, prazo: "2026-12-11" }), "q1");
  assert.equal(quad(r, { milhas: 500, prazo: "2026-12-20" }), "q2");
  assert.equal(quad(r, { milhas: 250, prazo: "2026-12-12" }), "q3");
  assert.equal(quad(r, { milhas: 100 }), "q4");
  assert.equal(quad(r, { milhas: 250, importante: true, urgente: true }), "q3", "milhas manda sobre importante; urgente antigo vale sem prazo");
  assert.equal(quad(r, { milhas: 250, urgente: true, prazo: "2026-12-30" }), "q4", "com prazo, urgente antigo nao conta");
  assert.equal(quad(r, { importante: true, urgente: true }), "q1");
  assert.equal(quad(r, { importante: true }), "q2");
  assert.equal(quad(r, { urgente: true }), "q3");
  assert.equal(quad(r, {}), "q4");
  assert.equal(quad(r, { prazo: "2026-12-01" }), "q3", "vencido e urgente");
  assert.equal(r("ehImportante({ milhas: '500', importante: true })"), true, "milhas invalida (texto) nao conta: vale o booleano");
  assert.equal(r("ehImportante({ milhas: 300, importante: true })"), true, "milhas invalida (300) nao conta: vale o booleano");
  assert.equal(r("ehImportante({ milhas: 300 })"), false);
  assert.equal(r("ehImportante({ milhas: 250, importante: true })"), false);
});

test("urgente pelo lembrete de hoje", () => {
  const { r } = mundo();
  assert.equal(quad(r, { quando: "2026-12-10T15:00" }), "q3");
  assert.equal(quad(r, { quando: "2026-12-09T08:00", milhas: 500 }), "q1");
  assert.equal(quad(r, { quando: "2026-12-11T08:00" }), "q4");
  assert.equal(quad(r, { quando: "2026-12-10T15:00", feitoEm: 5 }), "q4", "feita nao e urgente");
  assert.equal(r('urgentePeloLembrete({ quando: "2026-12-10T15:00" }, Date.now())'), true);
});

test("soltar em importante grava 500 e apaga so importante", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 100, prazo: "2026-12-30" }, "q2"), { milhas: 500, importante: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-30" }, "q4"), { milhas: 250, importante: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-30" }, "q2"), {}, "mesmo quadrante nao grava nada");
});

test("soltar em urgente sem prazo grava amanha", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250 }, "q3"), { prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 250, prazo: "2026-12-30" }, "q3"), { prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 250 }, "q1"), { milhas: 500, importante: false, prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q1"), {}, "ja urgente: sem campo de urgencia");
});

test("sair de urgente pergunta o prazo com +7 dias", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250, prazo: "2026-12-11" }, "q4"), { perguntarPrazo: "2026-12-17" });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q2"), { perguntarPrazo: "2026-12-17" });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q4"), { perguntarPrazo: "2026-12-17", milhas: 250, importante: false }, "os dois eixos mudaram");
});

test("sair de urgente pelo lembrete e recusado com o texto da ficha", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250, quando: "2026-12-10T15:00" }, "q4"), { recusa: "Urgente pelo lembrete de hoje às 15:00. Mude o lembrete na ficha" });
  assert.deepEqual(solta(r, { milhas: 500, quando: "2026-12-10T15:00" }, "q2"), { recusa: "Urgente pelo lembrete de hoje às 15:00. Mude o lembrete na ficha" });
});

test("mudancaAoSoltar preserva o outro eixo", () => {
  const { r } = mundo();
  const a = { importante: true }, ca = solta(r, a, "q1");
  assert.deepEqual(ca, { prazo: "2026-12-11", urgente: false });
  assert.equal("importante" in ca, false);
  assert.equal(quad(r, Object.assign({}, a, ca)), "q1");
  const b = { urgente: true }, cb = solta(r, b, "q1");
  assert.deepEqual(cb, { milhas: 500, importante: false });
  assert.equal("urgente" in cb, false);
  assert.equal(quad(r, Object.assign({}, b, cb)), "q1");
});

test("matriz nunca escreve quando", () => {
  const { r } = mundo();
  const itens = [{}, { milhas: 500 }, { importante: true, urgente: true }, { prazo: "2026-12-11" }, { quando: "2026-12-10T15:00" }, { quando: "2026-12-20T09:00", milhas: 500 }];
  for (const i of itens) for (const para of ["q1", "q2", "q3", "q4"]) {
    assert.equal("quando" in solta(r, i, para), false, JSON.stringify(i) + " -> " + para);
  }
});
