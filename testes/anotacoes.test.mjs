// Regras das anotacoes (src/anotacoes.js): virar anotacao, pastas e arvore. Sem tela e sem banco.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, PLANO } from "./apoio-telas.mjs";

const SUBS = [{ id: "exames", nome: "Exames" }, { id: "consultas", nome: "Consultas" }];
const cfgRotas = { "rota.saude": { subs: SUBS }, "rota.pessoal": { subs: [] } };
const ap = (t, cfg = cfgRotas) => { t.r(`PV.cfg = ${JSON.stringify(cfg)}`); return t; };

test("virar anotacao limpa datas, sapo, bloco e plano, e herda a rota do plano", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { rota: "saude" })],
    itens: [{ id: "a", hoje: "2026-12-05", dia: "2026-12-06", quando: "2026-12-07T10:00", prazo: "2026-12-08", sapo: true, bloco: "b1", escala: "e1", milhas: 500, fotos: ["f1"] }] }));
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  const a = t.it("a");
  assert.equal(a.lista, "referencia");
  assert.deepEqual([a.hoje, a.dia, a.quando, a.prazo, a.sapo, a.bloco, a.plano, a.escala], [null, null, null, null, false, null, null, null]);
  assert.equal(a.rota, "saude");
  assert.equal(a.milhas, 500);
  assert.deepEqual(a.fotos, ["f1"]);
});

test("o item que deu origem a um plano continua ligado a ele", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { origem: "a" })], itens: [{ id: "a", escala: "e1" }] }));
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  assert.deepEqual([t.it("a").plano, t.it("a").escala], ["p", "e1"]);
});

test("arvore: rotas na ordem, subcategorias, Sem subcategoria, Sem pasta no fim, so pastas com anotacao, mais nova primeiro", () => {
  const t = ap(carregar({ planos: [], itens: [
    { id: "s1", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "consultas", criado: 1 },
    { id: "s2", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "exames", criado: 2 },
    { id: "s3", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "exames", criado: 5 },
    { id: "s4", lista: "referencia", plano: null, escala: null, rota: "saude", sub: "apagada", criado: 3 },
    { id: "p1", lista: "referencia", plano: null, escala: null, rota: "pessoal", criado: 4 },
    { id: "o1", lista: "referencia", plano: null, escala: null, rota: "sumiu", criado: 6 },
    { id: "o2", lista: "referencia", plano: null, escala: null, criado: 7 },
  ] }));
  const arv = t.r(`arvoreDeAnotacoes([...PV.itens.values()]).map(f => ({ rota: f.rota && f.rota.id, n: f.n, grupos: f.grupos.map(g => ({ sub: g.sub && g.sub.id, ids: g.itens.map(i => i.id) })) }))`);
  assert.deepEqual(arv, [
    { rota: "saude", n: 4, grupos: [{ sub: "exames", ids: ["s3", "s2"] }, { sub: "consultas", ids: ["s1"] }, { sub: null, ids: ["s4"] }] },
    { rota: "pessoal", n: 1, grupos: [{ sub: null, ids: ["p1"] }] },
    { rota: null, n: 2, grupos: [{ sub: null, ids: ["o2", "o1"] }] },
  ]);
  /* rota apagada vira Sem pasta */
  t.r(`PV.cfg = { "rota.saude": null }`);
  assert.deepEqual(t.r(`arvoreDeAnotacoes([PV.itens.get("s2")]).map(f => [f.rota && f.rota.id, f.grupos[0].sub])`), [[null, null]]);
});

test("nomeDaPasta", () => {
  const t = ap(carregar());
  assert.equal(t.r(`nomeDaPasta("saude", "exames")`), "Saúde › Exames");
  assert.equal(t.r(`nomeDaPasta("saude", "")`), "Saúde");
  assert.equal(t.r(`nomeDaPasta("saude", "apagada")`), "Saúde");
  assert.equal(t.r(`nomeDaPasta(null, null)`), "Sem pasta");
  assert.equal(t.r(`nomeDaPasta("sumiu", "exames")`), "Sem pasta");
});

test("anotacao nunca aparece no Hoje, em Acoes, no Hangar, nem nas contas do plano", () => {
  const t = ap(carregar({ planos: [Object.assign({}, PLANO, { rota: "saude", estado: "voando" })],
    itens: [{ id: "a", titulo: "ZZZ-unica", lista: "proximas", hoje: true, quando: "2026-12-05T10:00", escala: "e1" }] }));
  assert.equal(t.r(`paraHoje().some(i => i.id === "a")`), true, "antes: aparece no Hoje");
  t.r(`paraAnotacao(PV.itens.get("a"))`);
  assert.equal(t.r(`paraHoje().some(i => i.id === "a")`), false);
  assert.equal(t.r(`agendados().some(i => i.id === "a")`), false);
  assert.equal(t.r(`acoesDoPlano("p").some(i => i.id === "a")`), false);
  t.r(`T.planosSub = "hangar"`);
  assert.equal(t.r(`telaPlanos().includes("ZZZ-unica")`), false);
});
