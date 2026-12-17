// O Mapa como dado (src/mapa.js): a arvore de rotas, planos, escalas, conexoes, tarefas e passos, o Patio e os Pousados.
// Aqui `esc` e a fabrica de escalas do apoio (esc("e1") -> { id, nome: "Escala e1", feita: false }), nao o escape de HTML.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, esc } from "./apoio-telas.mjs";

const J = JSON.stringify;
const chaves = (m, filtro = "") => m.r(`mapaChaves(mapaArvore(${J(filtro)}))`);
const achar = (arv, chave) => { const ir = no => (no.chave === chave ? no : no.filhos.map(ir).find(Boolean)); return arv.galhos.map(ir).find(Boolean); };
const ligar = (plano, escala) => ({ chega: [{ plano, escala }] });

test("mapa: rota > destino final > plano > escala > conexao e tarefas > passos; rascunho fora", () => {
  const m = carregar({
    planos: [{ id: "F", destino: "Meta", rota: "trabalho", final: true },
      Object.assign({ id: "P", destino: "Plano P", rota: "trabalho", escalas: [esc("e1"), esc("e2")] }, ligar("F", null)),
      Object.assign({ id: "V", destino: "Voo V", rota: "trabalho" }, ligar("P", "e1")),
      Object.assign({ id: "R", destino: "Rascunho", rota: "trabalho", estado: "rascunho" }, ligar("P", "e1"))],
    itens: [{ id: "t1", lista: "proximas", escala: "e1", plano: "P" }, { id: "t1a", lista: "proximas", plano: null, pai: "t1" }, { id: "s2", lista: "passo", escala: "e2", plano: "P" }],
  });
  const c = chaves(m);
  for (const k of ["r:trabalho/p:F/p:P/e:e1/p:V", "r:trabalho/p:F/p:P/e:e1/i:t1", "r:trabalho/p:F/p:P/e:e1/i:t1/i:t1a", "r:trabalho/p:F/p:P/e:e2/i:s2"])
    assert.ok(c.includes(k), "falta " + k + " em " + c.join(" | "));
  assert.ok(!c.some(k => k.includes("p:R")));
  const arv = m.r('mapaArvore("")');
  assert.equal(achar(arv, "r:trabalho/p:F/p:P/e:e2/i:s2").passoDoPlano, true);
  assert.equal(achar(arv, "r:trabalho/p:F/p:P/e:e1/i:t1").passoDoPlano, false);
  const P = achar(arv, "r:trabalho/p:F/p:P");
  assert.equal(P.feitas, 0); assert.equal(P.total, 2); assert.equal(P.vez, "Escala e1"); assert.equal(P.conexoes, 1);
  assert.equal(achar(arv, "r:trabalho/p:F").final, true);
  assert.equal(achar(arv, "r:trabalho").planos, 3);
  assert.equal(arv.torre.planos, 3);
});

test("mapa: plano sem escalas pendura direto os planos que chegam no destino; plano com escalas os poe sob Destino", () => {
  const m = carregar({
    planos: [{ id: "F", rota: "trabalho", final: true }, Object.assign({ id: "A", rota: "trabalho", escalas: [esc("e1")] }, ligar("F", null)),
      Object.assign({ id: "B", rota: "trabalho" }, ligar("A", null)), Object.assign({ id: "C", rota: "trabalho" }, ligar("B", null))],
    itens: [{ id: "x", lista: "proximas", plano: "F", escala: null }] });
  const c = chaves(m);
  for (const k of ["r:trabalho/p:F/p:A", "r:trabalho/p:F/p:A/d/p:B", "r:trabalho/p:F/p:A/d/p:B/p:C", "r:trabalho/p:F/s/i:x"])
    assert.ok(c.includes(k), "falta " + k + " em " + c.join(" | "));
  assert.ok(!c.some(k => k.endsWith("/p:F/d") || k.endsWith("/p:B/d")), "plano sem escalas nao tem o grupo Destino");
  const arv = m.r('mapaArvore("")');
  assert.deepEqual(achar(arv, "r:trabalho/p:F").filhos.map(f => [f.tipo, f.titulo]), [["plano", "A"], ["grupo", "Sem escala"]]);
  assert.deepEqual(achar(arv, "r:trabalho/p:F/p:A").filhos.map(f => [f.tipo, f.titulo]), [["escala", "Escala 1 · Escala e1"], ["grupo", "Destino"]]);
});

test("mapa: plano que chega em dois lugares aparece nos dois, com chaves diferentes; circulo termina", () => {
  const m = carregar({
    planos: [{ id: "A", rota: "trabalho", escalas: [esc("e1")] }, { id: "B", rota: "trabalho", escalas: [esc("e1")] },
      { id: "Q", rota: "trabalho", chega: [{ plano: "A", escala: "e1" }, { plano: "B", escala: "e1" }] },
      { id: "X", rota: "saude", chega: [{ plano: "Y", escala: null }] }, { id: "Y", rota: "saude", chega: [{ plano: "X", escala: null }] }],
  });
  const c = chaves(m);
  assert.equal(c.filter(k => k.endsWith("/p:Q")).length, 2);
  assert.ok(c.includes("r:trabalho/p:A/e:e1/p:Q") && c.includes("r:trabalho/p:B/e:e1/p:Q"));
  assert.ok(c.some(k => k.includes("p:X")) && c.some(k => k.includes("p:Y")));
  for (const k of c) for (const id of ["X", "Y"]) assert.ok(k.split("/").filter(s => s === "p:" + id).length <= 1, "plano repetido no caminho: " + k);
});

test("mapa: tarefa de escala apagada vai para Sem escala", () => {
  const m = carregar({ planos: [{ id: "P", rota: "trabalho", escalas: [esc("e1")] }], itens: [{ id: "x", lista: "proximas", plano: "P", escala: "nao-existe" }] });
  const c = chaves(m);
  assert.ok(c.includes("r:trabalho/p:P/s/i:x"), c.join(" | "));
  assert.equal(achar(m.r('mapaArvore("")'), "r:trabalho/p:P/s").titulo, "Sem escala");
});

test("mapa: Patio por lista, na ordem do desenho; passo sob a mae; passo de mae concluida pela propria lista", () => {
  const m = carregar({ itens: [
    { id: "u", lista: "umdia", plano: null }, { id: "ag", lista: "aguardando", plano: null }, { id: "en", lista: "entrada", plano: null },
    { id: "rf", lista: "referencia", plano: null }, { id: "m", lista: "proximas", plano: null }, { id: "m1", lista: "proximas", plano: null, pai: "m" },
    { id: "mf", lista: "proximas", plano: null, feitoEm: 5 }, { id: "k1", lista: "proximas", plano: null, pai: "mf" }] });
  const arv = m.r('mapaArvore("")'), c = chaves(m);
  const listas = arv.galhos.find(g => g.tipo === "patio").filhos.map(l => l.id);
  assert.deepEqual(listas, ["proximas", "referencia", "entrada", "aguardando", "umdia"]);
  assert.ok(c.includes("patio/l:proximas/i:m/i:m1"));
  assert.ok(!c.includes("patio/l:proximas/i:m1"));
  assert.ok(c.includes("patio/l:proximas/i:k1"));
  assert.equal(arv.torre.patio, 6);  // u, ag, en, rf, m, k1
});

test("mapa: Plano apagado so depois da leitura inteira (PV.leuEm)", () => {
  const m = carregar({ itens: [{ id: "z", lista: "proximas", plano: "sumiu" }] });
  m.r("PV.leuEm = 0");
  assert.ok(!chaves(m).includes("patio/l:apagado/i:z") && !chaves(m).some(k => k.startsWith("patio/l:apagado")));
  m.r("PV.leuEm = 1");
  assert.ok(chaves(m).includes("patio/l:apagado/i:z"));
});

test("mapa: a mae no Plano apagado leva os passos dela; o passo nao aparece de novo pela propria lista", () => {
  const m = carregar({ itens: [{ id: "m", lista: "proximas", plano: "sumiu", escala: null }, { id: "m1", lista: "proximas", plano: null, escala: null, pai: "m" },
    { id: "m2", lista: "proximas", plano: "sumiu", escala: null, pai: "m" }] });
  m.r("PV.leuEm = 1");
  const c = chaves(m);
  assert.deepEqual(c.filter(k => k.endsWith("/i:m1")), ["patio/l:apagado/i:m/i:m1"]);
  assert.deepEqual(c.filter(k => k.endsWith("/i:m2")), ["patio/l:apagado/i:m/i:m2"]);
  assert.equal(m.r('mapaArvore("")').torre.patio, 1);
  /* antes da leitura inteira a mae ainda nao aparece: o passo vem pela propria lista */
  m.r("PV.leuEm = 0");
  assert.deepEqual(chaves(m).filter(k => k.endsWith("/i:m1")), ["patio/l:proximas/i:m1"]);
});

test("mapa: filtro por rota segue na Torre, no Patio e nos Pousados; filtros so com rotas que tem algo", () => {
  const m = carregar({
    planos: [{ id: "T", rota: "trabalho" }, { id: "S", rota: "saude" }, { id: "S2", rota: "saude" }, { id: "Z", rota: "saude", estado: "pousou" }, { id: "ZT", rota: "trabalho", estado: "pousou" }],
    itens: [{ id: "a", lista: "proximas", plano: null, rota: "saude" }, { id: "b", lista: "proximas", plano: null, rota: "trabalho" }, { id: "c", lista: "entrada", plano: null }] });
  const arv = m.r('mapaArvore("saude")');
  assert.deepEqual(arv.galhos.filter(g => g.tipo === "rota").map(g => g.chave), ["r:saude"]);
  assert.equal(arv.torre.planos, 2); assert.equal(arv.torre.patio, 1);
  const c = chaves(m, "saude");
  assert.ok(c.includes("patio/l:proximas/i:a") && !c.includes("patio/l:proximas/i:b") && !c.includes("patio/l:entrada/i:c"));
  assert.ok(c.includes("pousados/p:Z") && !c.includes("pousados/p:ZT"));
  const tudo = m.r('mapaArvore("")');
  assert.deepEqual(tudo.filtros.map(f => f[0]), ["", "trabalho", "saude", "_"]);  // "_": a tarefa c, sem rota
  assert.deepEqual(tudo.filtros[0], ["", "Tudo"]);
  assert.equal(tudo.torre.planos, 3);
  const so = carregar({ planos: [{ id: "T", rota: "trabalho" }] });
  assert.deepEqual(so.r('mapaArvore("")').filtros.map(f => f[0]), ["", "trabalho"]);
  assert.equal(so.r('mapaArvore("")').galhos.filter(g => g.tipo === "rota").length, 5 - 1);  // toda rota de fabrica aparece em Tudo, mesmo vazia
});

test("mapa: mapaCaminhoAte acha a primeira ocorrencia (B vem antes de A: o mais novo primeiro); tarefa de plano pousado cai no plano; rascunho e concluida dao null", () => {
  const m = carregar({
    planos: [{ id: "A", rota: "trabalho", escalas: [esc("e1")] }, { id: "B", rota: "trabalho", escalas: [esc("e1")] },
      { id: "Q", rota: "trabalho", chega: [{ plano: "A", escala: "e1" }, { plano: "B", escala: "e1" }] },
      { id: "PO", rota: "trabalho", estado: "pousou" }, { id: "RS", estado: "rascunho" }],
    itens: [{ id: "t", lista: "proximas", plano: "A", escala: "e1" }, { id: "tp", lista: "proximas", plano: "PO" }, { id: "tr", lista: "proximas", plano: "RS" },
      { id: "td", lista: "proximas", plano: "A", escala: "e1", feitoEm: 9 }, { id: "tfp", lista: "proximas", plano: "PO", feitoEm: 9 }] });
  const cam = alvo => m.r(`mapaCaminhoAte(mapaArvore(""), ${J(alvo)})`);
  assert.deepEqual(cam({ tipo: "plano", id: "Q" }), ["r:trabalho", "r:trabalho/p:B", "r:trabalho/p:B/e:e1", "r:trabalho/p:B/e:e1/p:Q"]);
  assert.deepEqual(cam({ tipo: "item", id: "t" }), ["r:trabalho", "r:trabalho/p:A", "r:trabalho/p:A/e:e1", "r:trabalho/p:A/e:e1/i:t"]);
  assert.deepEqual(cam({ tipo: "item", id: "tp" }), ["pousados", "pousados/p:PO"]);
  assert.equal(cam({ tipo: "item", id: "tr" }), null);
  assert.equal(cam({ tipo: "item", id: "td" }), null);
  assert.equal(cam({ tipo: "item", id: "tfp" }), null);
  assert.equal(cam({ tipo: "plano", id: "RS" }), null);
});
