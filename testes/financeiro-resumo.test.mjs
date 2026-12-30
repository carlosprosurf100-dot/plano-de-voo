// O Resumo do mes e o cartao Financeiro do Hoje. Relogio parado em sexta, 08/01/2027 (testes/apoio-financeiro.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";
import { AGORA, CFG, PAGAMENTOS } from "./apoio-financeiro.mjs";

const pagina = ({ cfg = CFG, pagamentos = PAGAMENTOS, ...mais } = {}) => carregar({ cfg, pagamentos, agoraEm: AGORA, ...mais });
const tela = m => m.r("telaFinanceiro()");
const toca = (m, acao, dados = {}) => { m.semTrava(); m.r(`ACOES[${JSON.stringify(acao)}](${JSON.stringify(dados)})`); };
const resumo = (m, fin = "pessoal") => { toca(m, "fin-sel", { fin }); toca(m, "fin-parte", { v: "resumo" }); return tela(m); };
/* o pedaco da tela de um data-secao, ate o proximo */
const faixa = (h, nome) => { const k = h.indexOf(`data-secao="${nome}"`); assert.ok(k >= 0, "falta a secao " + nome); const fim = h.indexOf('data-secao="', k + 12); return h.slice(k, fim < 0 ? undefined : fim); };
/* so o texto, para ler as linhas sem depender das tags */
const texto = h => h.replace(/<[^>]*>/g, " ").replace(/[^<>]*>/, "").replace(/\s+/g, " ").trim();
const cartao = m => m.r("blocoFinanceiroHoje()");
const doFin = (h, id) => { const r = new RegExp(`data-acao="fin-ir" data-fin="${id}">([^]*?)</button>`).exec(h); return r ? texto(r[1]) : ""; };

test("as partes: Vencimentos e Resumo do mês", () => {
  const m = pagina();
  assert.match(tela(m), /data-acao="fin-parte" data-v="vencimentos" aria-pressed="true">Vencimentos<[^]*data-v="resumo" aria-pressed="false">Resumo do mês</);
  toca(m, "fin-parte", { v: "resumo" });
  const h = tela(m);
  assert.match(h, /data-v="resumo" aria-pressed="true"/);
  assert.ok(!h.includes('data-secao="fin-atrasados"'), "o resumo nao mostra as faixas");
  toca(m, "fin-parte", { v: "vencimentos" });
  assert.ok(tela(m).includes('data-secao="fin-atrasados"'));
});

test("resumo de janeiro", () => {
  const m = pagina(), h = resumo(m);
  assert.match(h, /data-acao="fin-mes" data-mes="2026-12"[^>]*>‹<[^]*janeiro de 2027[^]*data-acao="fin-mes" data-mes="2027-02"[^>]*>›</);
  assert.match(h, /data-ajuda="financeiroresumo"/);
  assert.doesNotMatch(h, /data-acao="fin-grupo"|data-acao="fin-cat"/, "o resumo nao filtra");
  const totais = texto(faixa(h, "fin-res-totais"));
  assert.ok(totais.includes("Pago 1 · R$ 700,00"), totais);
  assert.ok(totais.includes("A pagar 6 · R$ 2.250,40 + 1 sem valor"), totais);
  const cats = texto(faixa(h, "fin-res-categorias"));
  assert.ok(cats.includes("Por categoria"));
  assert.ok(cats.includes("Energia Pago R$ 0,00 A pagar R$ 120,00"), cats);
  assert.ok(cats.includes("Aluguel Pago R$ 0,00 A pagar R$ 1.500,00"), cats);
  assert.ok(cats.includes("Sem categoria Pago R$ 700,00 A pagar R$ 630,40 + 1 sem valor"), cats);
  const grupos = texto(faixa(h, "fin-res-grupos"));
  assert.ok(grupos.includes("Eu Pago R$ 0,00 A pagar R$ 1.620,00"), grupos);
  assert.ok(grupos.includes("Sem grupo Pago R$ 700,00 A pagar R$ 530,50 + 1 sem valor"), grupos);
  assert.ok(texto(faixa(h, "fin-res-antes")).includes("Atrasados de meses anteriores 1 · R$ 50,00"));
  const pagos = faixa(h, "fin-res-pagos");
  assert.match(pagos, /<details class="dobra" id="fin-pagos-pessoal">/, "fechada");
  assert.match(pagos, /Pagos em janeiro[^]*data-acao="fin-abrir" data-id="p7"[^]*Escola[^]*R\$ 700,00[^]*pago 03\/01/);
  assert.ok(!h.includes("Condomínio"), "o que esta no lixo nao conta");
});

test("linha e lista sem valor nunca somem", () => {
  const pags = PAGAMENTOS.map(p => p.id === "p5" ? { ...p, pagoEm: "2027-01-07" } : p);
  const h = resumo(pagina({ pagamentos: pags }));
  assert.ok(texto(faixa(h, "fin-res-totais")).includes("Pago 2 · R$ 700,00 + 1 sem valor"));
  assert.ok(texto(faixa(h, "fin-res-categorias")).includes("Sem categoria Pago R$ 700,00 + 1 sem valor"));
  assert.match(faixa(h, "fin-res-pagos"), /Seguro[^]*sem valor/);
});

test("fevereiro: zerado e 2 atrasados de antes", () => {
  const m = pagina();
  resumo(m);
  toca(m, "fin-mes", { mes: "2027-02" });
  const h = tela(m);
  assert.ok(h.includes("fevereiro de 2027"));
  const totais = texto(faixa(h, "fin-res-totais"));
  assert.ok(totais.includes("Pago 0 · R$ 0,00") && totais.includes("A pagar 0 · R$ 0,00"), totais);
  assert.ok(texto(faixa(h, "fin-res-antes")).includes("2 · R$ 170,00"));
  assert.ok(!h.includes('data-secao="fin-res-categorias"') && !h.includes('data-secao="fin-res-pagos"'));
  /* a virada do ano nas setas */
  toca(m, "fin-mes", { mes: "2026-12" });
  assert.match(tela(m), /data-mes="2026-11"[^]*dezembro de 2026[^]*data-mes="2027-01"/);
});

test("o mês sem escolha segue o relógio", () => {
  const m = pagina();
  resumo(m);
  toca(m, "fin-mes", { mes: "2027-02" });
  toca(m, "fin-mes", { mes: "2027-01" });
  m.r(`__agora = ${new Date(2027, 1, 1, 8, 0).getTime()}`);
  assert.ok(tela(m).includes("fevereiro de 2027"));
});

test("resumo com Todos nunca soma", () => {
  const h = resumo(pagina(), "todos");
  assert.ok(texto(h).includes("A pagar 6 · R$ 2.250,40 + 1 sem valor"));
  assert.ok(texto(h).includes("A pagar 1 · R$ 300,00"));
  assert.ok(!h.includes("2.550,40"));
  assert.match(h, /class="fin-nome">Pessoal<[^]*class="fin-nome">Empresa</);
  assert.equal([...h.matchAll(/data-secao="fin-res-grupos"/g)].length, 1, "a Empresa nao tem grupos");
});

test("resumo com a leitura falhando e nada no mês não afirma zero", () => {
  const m = pagina({ pagamentos: [] });
  m.r("PV.pagamentosLidos = false");
  const h = resumo(m);
  assert.match(h, /Não consegui ler os pagamentos agora/);
  assert.ok(!h.includes('data-secao="fin-res-totais"'));
});

test("cartão do Hoje", () => {
  const m = pagina(), h = cartao(m);
  assert.match(h, /^<section class="aviso faixa fin-hoje" data-secao="financeiro-hoje">/);
  assert.match(h, /<h2>Financeiro<\/h2>[^]*data-ajuda="financeirohoje"/);
  assert.equal(doFin(h, "pessoal"), "Pessoal 2 vencem hoje · R$ 1.599,90 2 atrasados · R$ 170,00");
  assert.equal(doFin(h, "empresa"), "Empresa 1 vence hoje · R$ 300,00");
  const hoje = m.r("T.subs.hoje = 'hoje'; telaHoje()");
  const k = hoje.indexOf('data-secao="financeiro-hoje"'), seg = hoje.indexOf('class="segmentos-linha"');
  assert.ok(seg >= 0 && k > seg);
  assert.equal([...hoje.slice(0, k).matchAll(/<section|ceu-do-dia/g)].length, 1, "logo depois do topo: so a propria section");
});

test("fin-ir abre o Financeiro naquele financeiro", () => {
  const m = pagina();
  resumo(m);
  m.r('FIN.grupo = "g-eu"');
  toca(m, "fin-ir", { fin: "empresa" });
  assert.deepEqual(m.r("[T.rota, FIN.sel, FIN.parte, FIN.grupo]"), ["financeiro", "empresa", "vencimentos", ""]);
});

test("sem nada hoje nem atrasado: sem cartão", () => {
  const m = pagina({ pagamentos: PAGAMENTOS.filter(p => ["p4", "p6", "p7", "p9"].includes(p.id)) });
  assert.equal(cartao(m), "");
  assert.ok(!m.r("T.subs.hoje = 'hoje'; telaHoje()").includes("financeiro-hoje"));
});

test("com a leitura falhando o cartão continua com o que está guardado", () => {
  const m = pagina(), antes = m.r("marcaDosHorarios()");
  assert.ok(!cartao(m).includes("Não consegui ler"));
  m.r("PV.pagamentosLidos = false");
  const h = cartao(m);
  assert.equal(doFin(h, "pessoal"), "Pessoal 2 vencem hoje · R$ 1.599,90 2 atrasados · R$ 170,00");
  assert.match(h, /Não consegui ler os pagamentos agora\. O que aparece pode estar velho\./);
  assert.notEqual(m.r("marcaDosHorarios()"), antes, "o Hoje se redesenha e o aviso aparece");
});

test("lista cortada: o cartão do Hoje avisa, mesmo sem nada vencendo no que veio", () => {
  const m = pagina(), antes = m.r("marcaDosHorarios()");
  m.r("PV.pagamentosInteiros = false");
  assert.match(cartao(m), /veio cortada/);
  assert.equal(doFin(cartao(m), "pessoal"), "Pessoal 2 vencem hoje · R$ 1.599,90 2 atrasados · R$ 170,00");
  assert.notEqual(m.r("marcaDosHorarios()"), antes);
  const vazia = pagina({ pagamentos: [] });
  vazia.r("PV.pagamentosInteiros = false");
  assert.match(cartao(vazia), /data-secao="financeiro-hoje"[^]*veio cortada/);
  assert.match(resumo(vazia), /veio cortada/);
  assert.ok(!resumo(vazia).includes('data-secao="fin-res-totais"'), "um mes vazio numa lista cortada nao e zero");
});

test("com a leitura falhando e nada vencendo não há cartão", () => {
  for (const pagamentos of [[], PAGAMENTOS.filter(p => ["p4", "p6", "p7"].includes(p.id))]) {
    const m = pagina({ pagamentos });
    m.r("PV.pagamentosLidos = false");
    assert.equal(cartao(m), "");
  }
});

test("o cartão do Hoje vira à meia-noite", () => {
  const m = pagina({ agoraEm: new Date(2027, 0, 7, 23, 59).getTime() });
  let h = cartao(m);
  assert.equal(doFin(h, "pessoal"), "Pessoal 2 atrasados · R$ 170,00");
  assert.equal(doFin(h, "empresa"), "");
  const marca = m.r("marcaDoFinanceiro()"), horarios = m.r("marcaDosHorarios()");
  m.r(`__agora = ${new Date(2027, 0, 8, 0, 1).getTime()}`);
  assert.notEqual(m.r("marcaDoFinanceiro()"), marca);
  assert.notEqual(m.r("marcaDosHorarios()"), horarios);
  h = cartao(m);
  assert.match(doFin(h, "pessoal"), /2 vencem hoje · R\$ 1\.599,90/);
  assert.match(doFin(h, "empresa"), /^Empresa 1 vence hoje/);
});

test("pagar muda a marca na mesma hora: o Hoje se redesenha", () => {
  const m = pagina(), marca = m.r("marcaDosHorarios()");
  assert.equal(m.r('marcarPago("p2").erro || ""'), "");
  assert.notEqual(m.r("marcaDosHorarios()"), marca);
  assert.match(doFin(cartao(m), "pessoal"), /1 vence hoje · R\$ 99,90/);
});

test("escapado", () => {
  const cfg = { "fin.pessoal": { nome: RUIM, ordem: 1, grupos: [{ id: "g", nome: RUIM }], categorias: [{ id: "c", nome: RUIM }] } };
  const base = { ...PAGAMENTOS[0], para: RUIM, categoria: "c", grupo: "g" };
  const m = pagina({ cfg, pagamentos: [base, { ...base, id: "x", pagoEm: "2027-01-06" }] });
  for (const h of [cartao(m), resumo(m)]) assert.ok(h.includes("&lt;img") && !h.includes("<img"));
});
