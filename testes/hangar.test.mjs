// Testes do Hangar (src/hangar.js): a arvore por rota, a folha da rota e as subcategorias, sem navegador.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIM, carregar, esc } from "./apoio-telas.mjs";

const emOrdemNaTela = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };
const acao = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES_HANGAR["${nome}"](${JSON.stringify(dados)})`); };
const solto = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "proximas", plano: null, escala: null }, mais);

test("hangar agrupa por rota, destino final, subcategoria e sem rota", () => {
  const m = carregar({
    planos: [
      { id: "f", destino: "Final Saude", final: true, rota: "saude", escalas: [esc("e1")] },
      { id: "v", destino: "Voo de saude", rota: "saude", chega: [{ plano: "f", escala: "e1" }], escalas: [esc("v1")] },
      { id: "sf", destino: "Voo sem final", rota: "saude" },
      { id: "orf", destino: "Final orfao", final: true },
    ],
    itens: [solto("a", { rota: "saude", sub: "exames" }), solto("b", { rota: "saude" }), solto("c"), solto("d", { rota: "trabalho", lista: "umdia" }),
      { id: "p1", titulo: "Passo do voo", plano: "v", escala: "v1" }],
  });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }; T.planosSub = "hangar"; T.planoAberto = null');
  const h = m.r("telaPlanos()");
  emOrdemNaTela(h, ["Trabalho", "Item d", "Família", "Saúde", "Destinos finais", "Final Saude", "Voo de saude", "Escala v1", "Voos sem destino final", "Voo sem final", "Exames", "Item a", "Sem subcategoria", "Item b", "Pessoal", "Sem rota", "Destinos finais", "Final orfao", "Item c"]);
  assert.equal(h.split("Final Saude").length, 2);
  assert.ok(!h.includes("Passo do voo"), "passo de plano nao e item solto");
  assert.match(h, /data-acao="hangar-rota" data-id="saude"/);
  assert.match(h, /data-acao="hangar-recolher"/);
  assert.match(h, /data-acao="editar" data-id="a"/);
  assert.match(m.r('T.planosSub = "voos"; T.planosSub = "hangar"; telaPlanos()'), /Hangar/);
});

test("hangar: recolher esconde o conteudo e nao persiste", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  m.r('T.planosSub = "hangar"');
  assert.ok(m.r("telaHangar()").includes("Item a"));
  const k = m.r("T.hangarFechado = new Set(); telaHangar()").match(/data-acao="hangar-recolher" data-k="(r:saude)"/)[1];
  acao(m, "hangar-recolher", { k });
  assert.ok(!m.r("telaHangar()").includes("Item a"));
  acao(m, "hangar-recolher", { k });
  assert.ok(m.r("telaHangar()").includes("Item a"));
});

test("item com sub apagada aparece em Sem subcategoria", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "velha" }), solto("b", { rota: "familia", sub: "exames" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  const h = m.r("telaHangar()");
  emOrdemNaTela(h, ["Saúde", "Sem subcategoria", "Item a"]);
  assert.ok(!h.includes(">Exames<") || h.indexOf("Item a") > h.indexOf("Sem subcategoria"));
  assert.deepEqual(m.r('[PV.itens.get("a").sub, PV.itens.get("b").sub, __gravou.length]'), ["velha", "exames", 0]);
  // rota apagada: o item vai para Sem rota
  m.r('PV.cfg = { "rota.saude": null }');
  const h2 = m.r("telaHangar()");
  emOrdemNaTela(h2, ["Sem rota", "Item a"]);
});

test("apagar subcategoria so mexe no cfg", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "exames" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }, { id: "dentista", nome: "Dentista" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-apagar" data-id="saude" data-sub="exames"/);
  acao(m, "hangar-sub-apagar", { id: "saude", sub: "exames" });
  assert.match(m.html(), /Apagar a subcategoria “Exames”\? Os itens dela vão para “Sem subcategoria”\./);
  m.r("confirmarSim()");
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "dentista", nome: "Dentista" }] } }]);
  assert.equal(m.r("__gravou.length"), 0, "Banco.item nunca e chamado");
  assert.equal(m.it("a").sub, "exames");
});

test("folha da rota: so grava o que mudou; apagar rota pede confirmacao e grava null", () => {
  const m = carregar();
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  m.preencher({ "hr-nome": "Saúde", "hr-peso": "2", "hr-sub-exames": "Exames" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  m.r('abrirRotaDoHangar("saude")');
  m.preencher({ "hr-nome": "Saúde e corpo", "hr-peso": "3", "hr-sub-exames": "Exames de rotina" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde e corpo", peso: 3, ordem: 3, subs: [{ id: "exames", nome: "Exames de rotina" }] } }]);
  m.r("__cfg.length = 0");
  m.r('abrirRotaDoHangar("trabalho")');
  acao(m, "hangar-rota-apagar", { id: "trabalho" });
  assert.deepEqual(m.r("__cfg"), []);
  m.r("confirmarSim()");
  assert.deepEqual(m.r("__cfg"), [{ "rota.trabalho": null }]);
  assert.ok(!m.r("rotas().map(r => r.id)").includes("trabalho"));
});

test("nova rota: peso 2 e ordem depois da ultima; nome vazio nao cria", () => {
  const m = carregar();
  m.semTrava(); m.r('FORMS_HANGAR["hangar-nova-rota"]({ n: { value: "  " } })');
  assert.deepEqual(m.r("__cfg"), []);
  m.semTrava(); m.r('FORMS_HANGAR["hangar-nova-rota"]({ n: { value: "Estudos" } })');
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const [chave, obj] = Object.entries(g[0])[0];
  assert.match(chave, /^rota\./);
  assert.deepEqual([obj.nome, obj.peso, obj.ordem, obj.subs], ["Estudos", 2, 5, []]);
});

test("hangar: nomes com HTML aparecem como texto", () => {
  const m = carregar({ planos: [{ id: "f", destino: RUIM, final: true, rota: "saude" }], itens: [solto("a", { titulo: RUIM, rota: "saude", sub: "x" })] });
  m.r(`PV.cfg = { "rota.saude": { nome: ${JSON.stringify(RUIM)}, peso: 2, ordem: 3, subs: [{ id: "x", nome: ${JSON.stringify(RUIM)} }] } }; T.planosSub = "hangar"`);
  for (const h of [m.r("telaPlanos()"), (m.r('abrirRotaDoHangar("saude")'), m.html())]) assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
});

test("pousados continua com os planos pousados", () => {
  const m = carregar({ planos: [{ id: "ok", destino: "Ja pousou", estado: "pousou" }, { id: "voa", destino: "Em voo agora" }] });
  m.r('T.planosSub = "pousados"; T.planoAberto = null');
  const h = m.r("telaPlanos()");
  assert.ok(h.includes("Ja pousou") && !h.includes("Em voo agora"));
  assert.match(h, /data-psub="pousados"[^>]*aria-selected="true"/);
  assert.match(h, /data-psub="hangar"[^>]*aria-selected="false">Hangar/);
});

test("nova subcategoria na folha da rota: um cfg so, sem tocar em item; vazio e repetido nao gravam", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] } }');
  m.r('abrirRotaDoHangar("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-nova" data-id="saude"/);
  m.preencher({ "hr-nova-sub": "  " }); acao(m, "hangar-sub-nova", { id: "saude" });
  m.preencher({ "hr-nova-sub": "éxames" }); acao(m, "hangar-sub-nova", { id: "saude" });
  assert.deepEqual(m.r("__cfg"), []);
  m.preencher({ "hr-nova-sub": "Dentista" }); acao(m, "hangar-sub-nova", { id: "saude" });
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const subs = g[0]["rota.saude"].subs;
  assert.deepEqual(subs.map(s => s.nome), ["Exames", "Dentista"]);
  assert.deepEqual([g[0]["rota.saude"].nome, g[0]["rota.saude"].peso, g[0]["rota.saude"].ordem], ["Saúde", 2, 3]);
  assert.equal(m.r("__gravou.length"), 0);
});
