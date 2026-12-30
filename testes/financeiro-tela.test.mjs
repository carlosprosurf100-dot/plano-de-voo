// A aba Financeiro e a ficha do pagamento. Relogio parado em sexta, 08/01/2027 (testes/apoio-financeiro.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";
import { AGORA, CFG, PAGAMENTOS } from "./apoio-financeiro.mjs";

const PESSOAL = { "fin.pessoal": CFG["fin.pessoal"] };
const meus = () => PAGAMENTOS.filter(p => p.financeiro === "pessoal");
const pagina = ({ cfg = CFG, pagamentos = PAGAMENTOS, ...mais } = {}) => carregar({ cfg, pagamentos, agoraEm: AGORA, ...mais });
const tela = m => m.r("telaFinanceiro()");
const toca = (m, acao, dados = {}) => { m.semTrava(); m.r(`ACOES[${JSON.stringify(acao)}](${JSON.stringify(dados)})`); };
/* o pedaco da tela de um data-secao, ate o proximo */
const faixa = (h, nome) => { const k = h.indexOf(`data-secao="${nome}"`); assert.ok(k >= 0, "falta a secao " + nome); const fim = h.indexOf('data-secao="', k + 12); return h.slice(k, fim < 0 ? undefined : fim); };
const pg = (m, id) => m.r(`PV.pagamentos.get(${JSON.stringify(id)}) || null`);

test("a barra tem a aba Financeiro na posição 6, com ícone SVG", () => {
  const m = pagina();
  assert.deepEqual(m.r('ABAS.map(a => [a.rota, a.nome, a.ordem]).find(a => a[0] === "financeiro")'), ["financeiro", "Financeiro", 6]);
  assert.match(m.r('ABAS.find(a => a.rota === "financeiro").icone'), /^<svg/, "icone SVG, nunca emoji");
  assert.equal(m.r("ABAS.find(a => a.rota === 'financeiro').icone === ICO.dinheiro"), true);
  assert.equal(m.r("TELAS.financeiro === telaFinanceiro"), true);
});

test("um financeiro: sem seletor; dois: Todos, Pessoal, Empresa, e Todos por padrão", () => {
  assert.doesNotMatch(tela(pagina({ cfg: PESSOAL, pagamentos: meus() })), /data-acao="fin-sel"/);
  const h = tela(pagina());
  assert.match(h, /data-acao="fin-sel" data-fin="todos" aria-pressed="true">Todos<[^]*data-fin="pessoal" aria-pressed="false">Pessoal<[^]*data-fin="empresa" aria-pressed="false">Empresa</);
  assert.doesNotMatch(h, /data-acao="fin-grupo"|data-acao="fin-cat"/, "filtro so com um financeiro escolhido");
  assert.match(h, /data-acao="fin-novo"[^>]*>Novo pagamento</);
  assert.match(h, /data-ajuda="financeiro"/);
  assert.match(h, /data-acao="fin-importar">Importar</);
});

test("Todos mostra cada financeiro com o seu total e nunca a soma", () => {
  const h = tela(pagina());
  assert.ok(h.includes("2 · R$ 1.599,90"));
  assert.ok(h.includes("1 · R$ 300,00"));
  assert.ok(!h.includes("R$ 1.899,90"));
});

test("seções com contagem e total", () => {
  const m = pagina();
  toca(m, "fin-sel", { fin: "pessoal" });
  const h = tela(m);
  assert.match(faixa(h, "fin-atrasados"), /Atrasados[^]*2 · R\$ 170,00[^]*Gás[^]*venceu 20\/12[^]*Luz[^]*venceu 05\/01/);
  assert.match(faixa(h, "fin-hoje"), /Vencem hoje[^]*2 · R\$ 1\.599,90[^]*Aluguel[^]*R\$ 1\.500,00[^]*hoje[^]*Eu<[^]*Aluguel</);
  assert.match(faixa(h, "fin-semana"), /Próximos 7 dias[^]*2 · R\$ 450,50 \+ 1 sem valor[^]*Seguro[^]*sem valor[^]*Cartão/);
  const adiante = faixa(h, "fin-adiante");
  assert.match(adiante, /<details class="dobra" id="fin-adiante-pessoal">/, "fechada");
  assert.match(adiante, /Mais adiante[^]*1 · R\$ 80,00[^]*Água/);
  assert.ok(!h.includes("Escola") && !h.includes("Condomínio"), "pago e no lixo ficam de fora");
  assert.match(h, /data-acao="fin-paguei" data-id="p2">Paguei</);
  assert.match(h, /data-acao="fin-abrir" data-id="p2"/);
});

test("seção vazia diz Nenhum. e Mais adiante vazia não aparece", () => {
  const m = pagina();
  toca(m, "fin-sel", { fin: "empresa" });
  const h = tela(m);
  assert.match(faixa(h, "fin-atrasados"), /Nenhum\./);
  assert.match(faixa(h, "fin-semana"), /Nenhum\./);
  assert.ok(!h.includes('data-secao="fin-adiante"'));
  assert.ok(!h.includes('data-acao="fin-grupo"') && !h.includes('data-acao="fin-cat"'), "sem grupos nem categorias, sem filtro");
});

test("filtro por grupo e por categoria", () => {
  const m = pagina();
  toca(m, "fin-sel", { fin: "pessoal" });
  assert.match(tela(m), /data-acao="fin-grupo" data-v="" aria-pressed="true">Todos os grupos<[^]*data-v="g-eu"[^]*data-v="sem"[^>]*>Sem grupo<[^]*>Todas as categorias<[^]*>Sem categoria</);
  toca(m, "fin-grupo", { v: "g-eu" });
  assert.match(faixa(tela(m), "fin-atrasados"), /1 · R\$ 120,00/);
  toca(m, "fin-grupo", { v: "" });
  toca(m, "fin-cat", { v: "sem" });
  assert.match(faixa(tela(m), "fin-hoje"), /1 · R\$ 99,90/);
  toca(m, "fin-sel", { fin: "todos" });
  toca(m, "fin-sel", { fin: "pessoal" });
  assert.match(faixa(tela(m), "fin-hoje"), /2 · R\$ 1\.599,90/, "trocar de financeiro limpa os filtros");
});

test("grupo que saiu do financeiro conta como Sem grupo", () => {
  const cfg = { "fin.pessoal": { ...CFG["fin.pessoal"], grupos: [{ id: "g-eu", nome: "Eu" }] } };
  const m = pagina({ cfg, pagamentos: meus() });
  assert.match(faixa(tela(m), "fin-hoje"), /Internet[^]*Sem grupo</);
  toca(m, "fin-grupo", { v: "sem" });
  assert.match(faixa(tela(m), "fin-hoje"), /1 · R\$ 99,90/);
});

test("Paguei na linha: brinde, Desfazer volta", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  toca(m, "fin-paguei", { id: "p2" });
  assert.equal(pg(m, "p2").pagoEm, "2027-01-08");
  assert.equal(pg(m, "p2-20270208").vencimento, "2027-02-08");
  assert.equal(m.r("__brindes.at(-1)"), "Pago: “Aluguel”.");
  assert.ok(!faixa(tela(m), "fin-hoje").includes("Aluguel"));
  toca(m, "desfazer");
  assert.equal(pg(m, "p2").pagoEm, null);
  assert.equal(pg(m, "p2-20270208"), null);
});

test("toque dobrado no Paguei não paga a linha que subiu", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  toca(m, "fin-paguei", { id: "p8" });
  m.r('ACOES["fin-paguei"]({ id: "p1" })');
  assert.equal(pg(m, "p1").pagoEm, null);
});

test("sem nada a pagar: Nada a pagar por aqui. com Novo pagamento", () => {
  const h = tela(pagina({ cfg: PESSOAL, pagamentos: [] }));
  assert.match(h, /Nada a pagar por aqui\.[^]*data-acao="fin-novo" data-fin="pessoal">Novo pagamento</);
  assert.equal(h.split('data-acao="fin-novo"').length, 2, "um botao so");
  assert.ok(!h.includes('data-secao="fin-atrasados"'));
});

test("nenhum financeiro: o texto e o Criar financeiro", () => {
  const h = tela(pagina({ cfg: { "fin.pessoal": null }, pagamentos: [] }));
  assert.match(h, /Nenhum financeiro\. Crie um para começar\./);
  assert.match(h, /data-acao="fin-gerir">Criar financeiro</);
  assert.doesNotMatch(h, /data-acao="fin-novo"/);
});

test("ficha nova: sábado com antecipar mostra a dica e grava sexta", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: [] });
  toca(m, "fin-novo");
  let h = m.html();
  assert.match(h, /<h2>Novo pagamento<\/h2>[^]*data-ajuda="pagamento"/);
  assert.doesNotMatch(h, /id="pag-fin"|id="pag-antecipa"|data-acao="pag-paguei"|data-acao="pag-lixo"/);
  assert.match(h, /inputmode="decimal"/);
  assert.match(h, /data-acao="pag-rep" data-v="" aria-pressed="true">Não<[^]*>Todo mês<[^]*>Toda semana<[^]*>Todo ano</);
  assert.match(h, /data-ajuda="pagrepetir"/);
  toca(m, "pag-rep", { v: "mes" });
  assert.match(m.html(), /id="pag-antecipa" checked[^]*Se cair no fim de semana, pagar na sexta antes/);
  m.preencher({ "pag-para": "Condomínio", "pag-valor": "1.234,56", "pag-data": "2027-01-09", "pag-antecipa": true, "pag-obs": "" });
  m.noDocumento("change", { target: { id: "pag-data" } });
  assert.equal(m.el("pag-dica").textContent, "Cai num sábado: vence sex, 08/01.");
  m.preencher({ "pag-para": "Condomínio", "pag-valor": "1.234,56", "pag-data": "2027-01-10", "pag-antecipa": true, "pag-obs": "" });
  m.noDocumento("change", { target: { id: "pag-data" } });
  assert.equal(m.el("pag-dica").textContent, "Cai num domingo: vence sex, 08/01.");
  m.preencher({ "pag-para": "Condomínio", "pag-valor": "1.234,56", "pag-data": "2027-01-09", "pag-antecipa": true, "pag-obs": "" });
  toca(m, "pag-salvar");
  const [p] = m.r("[...PV.pagamentos.values()]");
  assert.deepEqual([p.financeiro, p.para, p.valor, p.vencimento, p.ref, p.rep], ["pessoal", "Condomínio", 123456, "2027-01-08", "2027-01-09", { tipo: "mes", dia: 9, antecipa: true }]);
  assert.equal(m.r("folhaAtual"), null);
});

test("ficha com dois financeiros: select do financeiro, grupos do escolhido", () => {
  const m = pagina();
  m.r('abrirPagamento(null, { financeiro: "empresa" })');
  assert.match(m.html(), /id="pag-fin"[^]*<option value="empresa" selected>Empresa</);
  assert.doesNotMatch(m.html(), /id="pag-grupo"|id="pag-categoria"/);
  m.preencher({ "pag-fin": "pessoal" });
  m.noDocumento("change", { target: { id: "pag-fin" } });
  assert.match(m.html(), /id="pag-grupo"[^]*>Ana<[^]*id="pag-categoria"[^]*>Energia</);
});

test("ficha valida e mostra o erro", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: [] });
  m.r("abrirPagamento(null)");
  m.preencher({ "pag-para": "Ana", "pag-valor": "abc", "pag-data": "2027-01-20" });
  toca(m, "pag-salvar");
  assert.match(m.html(), /id="pag-erro"[^>]*>Escreva o valor em reais, como 1\.234,56\.</);
  assert.match(m.html(), /id="pag-valor"[^>]*value="abc"/, "o que ele digitou continua");
  assert.equal(m.r("PV.pagamentos.size"), 0);
  m.preencher({ "pag-para": "", "pag-valor": "", "pag-data": "2027-01-20" });
  toca(m, "pag-salvar");
  assert.match(m.html(), /Diga para quem é o pagamento\./);
  m.preencher({ "pag-para": "Ana", "pag-valor": "", "pag-data": "2027-01-20" });
  toca(m, "pag-salvar");
  assert.equal(m.r("[...PV.pagamentos.values()][0].valor"), null);
});

test("editar mostra a data digitada, não a antecipada, e grava só o que mudou", () => {
  const conta = { ...PAGAMENTOS[1], id: "x", ref: "2027-01-09", vencimento: "2027-01-08", rep: { tipo: "mes", dia: 9, antecipa: true } };
  const m = pagina({ cfg: PESSOAL, pagamentos: [conta] });
  toca(m, "fin-abrir", { id: "x" });
  assert.match(m.html(), /id="pag-data" value="2027-01-09"/);
  assert.match(m.html(), /id="pag-valor"[^>]*value="1\.500,00"/);
  assert.match(m.html(), /Cai num sábado: vence sex, 08\/01\./);
  /* outro aparelho muda a observacao com a ficha aberta */
  m.r('PV.pagamentos.get("x").obs = "boleto novo"');
  m.preencher({ "pag-para": "Aluguel novo", "pag-valor": "1.500,00", "pag-data": "2027-01-09", "pag-antecipa": true, "pag-obs": "", "pag-grupo": "g-eu", "pag-categoria": "c-alug", "pag-dia": "2027-01-08" });
  toca(m, "pag-salvar");
  const p = pg(m, "x");
  assert.deepEqual([p.para, p.obs, p.ref, p.vencimento, p.rep.dia], ["Aluguel novo", "boleto novo", "2027-01-09", "2027-01-08", 9]);
});

test("ficha: Paguei usa o dia escolhido e Desfazer volta", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  m.r('abrirPagamento("p1")');
  assert.match(m.html(), /id="pag-dia" max="2027-01-08" value="2027-01-08"/);
  m.preencher({ "pag-para": "Luz", "pag-valor": "130", "pag-data": "2027-01-05", "pag-obs": "", "pag-grupo": "g-eu", "pag-categoria": "c-luz", "pag-dia": "2027-01-06" });
  toca(m, "pag-paguei");
  assert.deepEqual([pg(m, "p1").pagoEm, pg(m, "p1").valor], ["2027-01-06", 13000]);
  assert.equal(m.r("__brindes.at(-1)"), "Pago: “Luz”.");
  assert.equal(m.r("folhaAtual"), null);
  toca(m, "desfazer");
  assert.equal(pg(m, "p1").pagoEm, null);
});

test("ficha de pago: Não foi pago", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  m.r('abrirPagamento("p7")');
  assert.match(m.html(), /Pago em 03\/01[^]*data-acao="pag-nao-pago"[^>]*>Não foi pago</);
  assert.doesNotMatch(m.html(), /data-acao="pag-paguei"/);
  toca(m, "pag-nao-pago");
  assert.equal(pg(m, "p7").pagoEm, null);
});

test("ficha: para o Lixo, com Desfazer", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  m.r('abrirPagamento("p1")');
  toca(m, "pag-lixo");
  assert.ok(pg(m, "p1").lixoEm > 0);
  assert.equal(m.r("__brindes.at(-1)"), "“Luz” foi para o lixo.");
  assert.equal(m.r("folhaAtual"), null);
  toca(m, "desfazer");
  assert.equal(pg(m, "p1").lixoEm, null);
});

test("leitura falhou: aviso, nunca “nada a pagar”", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: [] });
  m.r("PV.pagamentosLidos = false");
  const h = tela(m);
  assert.match(h, /Não consegui ler os pagamentos agora\. O que aparece pode estar velho\./);
  assert.ok(!h.includes("Nada a pagar por aqui."));
  assert.ok(!h.includes("Nenhum."));
});

test("lista cortada: aviso, nunca “nada a pagar”", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: [] });
  m.r("PV.pagamentosInteiros = false");
  const h = tela(m);
  assert.match(h, /A lista de pagamentos veio cortada: pode faltar conta aqui\./);
  assert.ok(!h.includes("Nada a pagar por aqui."));
  assert.ok(!h.includes("Nenhum."));
});

test("texto do usuário escapado", () => {
  const cfg = { "fin.pessoal": { nome: RUIM, ordem: 1, grupos: [{ id: "g-eu", nome: RUIM }], categorias: [{ id: "c", nome: RUIM }] }, "fin.empresa": CFG["fin.empresa"] };
  const conta = { ...PAGAMENTOS[1], para: RUIM, obs: RUIM, categoria: "c" };
  const m = pagina({ cfg, pagamentos: [conta] });
  const todos = tela(m);
  toca(m, "fin-sel", { fin: "pessoal" });
  const um = tela(m);
  m.r('abrirPagamento("p2")');
  for (const h of [todos, um, m.html()]) { assert.ok(!h.includes("<img"), h); assert.ok(h.includes("&lt;img")); }
});

test("pagamentos não aparecem na busca nem nas listas", () => {
  const m = pagina({ itens: [{ id: "t1", titulo: "Aluguel da sala de reunião", lista: "proximas", plano: null, escala: null }] });
  m.r('var B = busAbrir(); B.termo = "Aluguel"; redesenharFolha("#nenhum")');
  const busca = m.html();
  assert.equal(busca.split('data-acao="bus-abrir"').length, 2, "so a tarefa de controle");
  assert.ok(busca.includes("sala de reunião"));
  m.r('B.termo = "Internet"; redesenharFolha("#nenhum")');
  assert.match(m.html(), /Nada encontrado/);
  for (const sub of ["hoje", "agenda"]) {
    m.r(`T.rota = "hoje"; T.subs.hoje = "${sub}"`);
    assert.ok(!/Internet|Cartão|Contador/.test(m.r("telaHoje()")), sub);
  }
});

test("Salvar, Lixo e Não foi pago: o toque dobrado não paga a linha de baixo", () => {
  for (const [abre, acao] of [["p4", "pag-salvar"], ["p4", "pag-lixo"], ["p7", "pag-nao-pago"]]) {
    const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
    m.r(`abrirPagamento("${abre}")`);
    toca(m, acao);
    assert.equal(m.r("folhaAtual"), null, acao);
    m.r('ACOES["fin-paguei"]({ id: "p1" })');  // o segundo toque do mesmo dedo
    assert.equal(pg(m, "p1").pagoEm, null, acao);
  }
});

test("Paguei na ficha: o erro fica na ficha, que continua aberta", () => {
  const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
  const campos = { "pag-para": "Luz nova", "pag-valor": "120,00", "pag-data": "2027-01-05", "pag-obs": "", "pag-grupo": "g-eu", "pag-categoria": "c-luz" };
  m.r('abrirPagamento("p1")');
  m.preencher({ ...campos, "pag-dia": "2027-01-09" });
  toca(m, "pag-paguei");
  assert.match(m.html(), /id="pag-erro"[^>]*>O dia do pagamento não pode ser depois de hoje\.</);
  assert.equal(pg(m, "p1").pagoEm, null);
  assert.deepEqual(m.r("__brindes"), []);
  assert.equal(pg(m, "p1").para, "Luz nova", "a ficha foi salva antes");
  /* outro aparelho muda o nome: o Salvar de depois nao manda o campo ja salvo por cima */
  m.r('PV.pagamentos.get("p1").para = "Luz de outro aparelho"');
  toca(m, "pag-salvar");
  assert.equal(pg(m, "p1").para, "Luz de outro aparelho");

  m.r('abrirPagamento("p1")');
  m.r('PV.pagamentos.get("p1").pagoEm = "2027-01-07"');  // pago em outro aparelho com a ficha aberta
  m.preencher({ ...campos, "pag-para": "Luz de outro aparelho", "pag-dia": "2027-01-08" });
  toca(m, "pag-paguei");
  assert.match(m.html(), /id="pag-erro"[^>]*>Esse pagamento já está pago\.</);
  assert.notEqual(m.r("folhaAtual"), null);
});

/* os blocos da tela de um financeiro, como o blocos.js os reconhece (o DOM de mentira so tem o que as chaves olham) */
const chaves = m => [...tela(m).matchAll(/data-secao="([^"]+)"(?: data-fin="([^"]+)")?/g)].map(([, secao, fin]) =>
  m.r(`chaveDoBloco(chaveDaTelaDosBlocos(), { dataset: ${JSON.stringify(fin ? { secao, fin } : { secao })} }, 0)`));

test("esconder Atrasados do Pessoal não esconde o da Empresa", () => {
  const m = pagina();
  m.r('T.rota = "financeiro"');
  toca(m, "fin-sel", { fin: "pessoal" });
  const pessoal = chaves(m).find(k => k.includes("fin-atrasados"));
  m.r(`esconderBloco(${JSON.stringify(pessoal)})`);
  toca(m, "fin-sel", { fin: "empresa" });
  const empresa = chaves(m).find(k => k.includes("fin-atrasados"));
  assert.ok(pessoal && empresa);
  assert.equal(m.r(`blocosEscondidos.has(${JSON.stringify(empresa)})`), false);
});

test("em Todos o bloco é a seção, nunca o financeiro inteiro", () => {
  const m = pagina();
  m.r(`var __el = (classes, filhos = []) => ({ classes, children: filhos, matches: s => s.split(",").some(x => classes.includes(x.trim().slice(1))) })`);
  const r = m.r('blocosDe(__el([], [__el(["fin-bloco"], [__el(["fin-nome"]), __el(["secao"]), __el(["vazio"])])])).map(b => b.classes[0])');
  assert.deepEqual(r, ["secao", "vazio"]);
  assert.match(tela(m), /<section class="fin-bloco"><h2 class="fin-nome">Pessoal<\/h2>/);
});

test("toque dobrado no Paguei da ficha não desfaz o pago de outro aparelho", () => {
  for (const valor of ["120,00", "abc"]) {  // recusa do Paguei e recusa ao salvar: as duas redesenham o botao
    const m = pagina({ cfg: PESSOAL, pagamentos: meus() });
    m.r('abrirPagamento("p1")');
    m.r('PV.pagamentos.get("p1").pagoEm = "2027-01-07"');  // pago em outro aparelho com a ficha aberta
    m.preencher({ "pag-para": "Luz", "pag-valor": valor, "pag-data": "2027-01-05", "pag-obs": "", "pag-grupo": "g-eu", "pag-categoria": "c-luz", "pag-dia": "2027-01-08" });
    toca(m, "pag-paguei");
    assert.match(m.html(), /id="pag-erro"[^]*data-acao="pag-nao-pago"/);
    m.preencher({ "pag-para": "Luz", "pag-valor": "120,00", "pag-data": "2027-01-05", "pag-obs": "", "pag-grupo": "g-eu", "pag-categoria": "c-luz" });
    m.r('ACOES["pag-nao-pago"]({})');  // o segundo toque do mesmo dedo
    assert.equal(pg(m, "p1").pagoEm, "2027-01-07", valor);
    assert.notEqual(m.r("folhaAtual"), null, valor);
  }
});
