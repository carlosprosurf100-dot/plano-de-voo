// A folha "Financeiros" (criar, renomear, lixo, grupos e categorias) e a do Lixo do financeiro.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";
import { AGORA, CFG, PAGAMENTOS } from "./apoio-financeiro.mjs";

const pagina = ({ cfg = CFG, pagamentos = PAGAMENTOS } = {}) => carregar({ cfg, pagamentos, agoraEm: AGORA });
const toca = (m, acao, dados = {}) => { m.semTrava(); m.r(`ACOES[${JSON.stringify(acao)}](${JSON.stringify(dados)})`); };
const envia = (m, form, dados = {}) => { m.semTrava(); m.r(`FORMS[${JSON.stringify(form)}]({ dataset: ${JSON.stringify(dados)} })`); };
const confirma = m => toca(m, "confirmar-ok");
const pergunta = m => (/<p class="pergunta">([^<]*)<\/p>/.exec(m.html()) || [])[1];
const pg = (m, id) => m.r(`PV.pagamentos.get(${JSON.stringify(id)}) || null`);
const fins = m => m.r("financeiros().map(f => f.nome)");
const doFin = (m, id) => m.r(`financeiro(${JSON.stringify(id)})`);

test("a tela tem os botões Financeiros e Lixo, que abrem as folhas", () => {
  const m = pagina();
  const h = m.r("telaFinanceiro()");
  assert.match(h, /data-acao="fin-gerir">Financeiros</);
  assert.match(h, /data-acao="fin-lixo">[^]*?Lixo</);
  toca(m, "fin-gerir");
  assert.match(m.html(), /<h2>Financeiros<\/h2>[^]*data-ajuda="financeiros"/);
  toca(m, "fechar-folha");
  toca(m, "fin-lixo");
  assert.match(m.html(), /<h2>Lixo do financeiro<\/h2>[^]*data-ajuda="financeirolixo"/);
});

test("criar Empresa aparece no seletor", () => {
  const m = pagina({ cfg: {}, pagamentos: [] });
  toca(m, "fin-gerir");
  m.preencher({ "fg-novo": "Empresa" });
  envia(m, "fin-ger-novo");
  assert.deepEqual(fins(m), ["Pessoal", "Empresa"]);
  assert.match(m.r("telaFinanceiro()"), /data-acao="fin-sel"[^>]*>Empresa</);
  assert.match(m.html(), /id="fg-novo"[^>]*value=""/, "o campo esvazia");
});

test("sem financeiro vivo: Criar financeiro abre a folha", () => {
  const m = pagina({ cfg: { "fin.pessoal": null }, pagamentos: [] });
  const h = m.r("telaFinanceiro()");
  assert.match(h, /Nenhum financeiro\. Crie um para começar\.[^]*data-acao="fin-gerir">Criar financeiro</);
  assert.ok(!h.includes('data-acao="fin-novo"'));
  toca(m, "fin-gerir");
  assert.match(m.html(), /id="fg-novo"[^>]*data-foco/);
  assert.ok(!m.html().includes('id="fg-fin-'), "a chave nula nunca e listada");
  assert.ok(!m.html().includes("Grupos"));
});

test("nome repetido mostra o erro", () => {
  const m = pagina();
  toca(m, "fin-gerir");
  m.preencher({ "fg-novo": "empresa" });
  envia(m, "fin-ger-novo");
  assert.match(m.html(), /id="fg-erro"[^>]*>Já existe um financeiro com esse nome\.</);
  assert.match(m.html(), /id="fg-novo"[^>]*value="empresa"/);
  m.preencher({ "fg-novo-grupos": "ana" });
  envia(m, "fin-ger-rotulo", { tipo: "grupos" });
  assert.match(m.html(), /Já existe um grupo com esse nome\./);
  assert.equal(doFin(m, "pessoal").grupos.length, 2);
});

test("renomear", () => {
  const m = pagina();
  toca(m, "fin-gerir");
  m.preencher({ "fg-fin-pessoal": "Casa", "fg-fin-empresa": "Empresa" });
  toca(m, "fin-ger-salvar");
  assert.deepEqual(fins(m), ["Casa", "Empresa"]);
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes.at(-1)"), "Salvo.");
  toca(m, "fin-gerir");
  m.preencher({ "fg-fin-pessoal": "Empresa", "fg-fin-empresa": "Empresa" });
  envia(m, "fin-ger-salvar");
  assert.match(m.html(), /Já existe um financeiro com esse nome\./);
  assert.deepEqual(fins(m), ["Casa", "Empresa"]);
});

test("grupo e categoria: criar, renomear, tirar com confirmação", () => {
  const m = pagina();
  toca(m, "fin-gerir");
  assert.match(m.html(), /Grupos[^]*value="Eu"[^]*value="Ana"[^]*Categorias[^]*value="Energia"/);
  toca(m, "fin-ger-sel", { fin: "empresa" });
  assert.ok(!m.html().includes('value="Energia"'));
  m.preencher({ "fg-novo-grupos": "Loja" });
  envia(m, "fin-ger-rotulo", { tipo: "grupos" });
  m.preencher({ "fg-novo-categorias": "Imposto" });
  envia(m, "fin-ger-rotulo", { tipo: "categorias" });
  assert.deepEqual([doFin(m, "empresa").grupos.map(g => g.nome), doFin(m, "empresa").categorias.map(g => g.nome)], [["Loja"], ["Imposto"]]);
  toca(m, "fin-ger-sel", { fin: "pessoal" });
  m.preencher({ "fg-grupos-g-eu": "Bia", "fg-categorias-c-luz": "Luz e gás" });
  toca(m, "fin-ger-salvar");
  assert.equal(doFin(m, "pessoal").grupos[0].nome, "Bia");
  assert.equal(doFin(m, "pessoal").categorias[0].nome, "Luz e gás");

  toca(m, "fin-gerir");
  toca(m, "fin-ger-tirar", { tipo: "grupos", id: "g-eu" });
  assert.equal(pergunta(m), "Tirar o grupo “Bia”? Os pagamentos dele ficam sem grupo.");
  assert.match(m.html(), /data-acao="confirmar-ok">Tirar</);
  confirma(m);
  assert.deepEqual(doFin(m, "pessoal").grupos.map(g => g.id), ["g-ana"]);
  assert.ok(!m.html().includes('id="fg-grupos-g-eu"'), "a folha se refaz");
  toca(m, "fin-ger-tirar", { tipo: "categorias", id: "c-luz" });
  assert.equal(pergunta(m), "Tirar a categoria “Luz e gás”? Os pagamentos dela ficam sem categoria.");
  confirma(m);
  assert.deepEqual(doFin(m, "pessoal").categorias.map(g => g.id), ["c-alug"]);
});

test("financeiro para o lixo: confirmação com a contagem certa (0, 1, 3)", () => {
  const e = (id, nome) => ({ ...PAGAMENTOS.at(-1), id, para: nome });
  const casos = [[[], "Mandar “Empresa” para o lixo?"],
    [[e("e1", "a")], "Mandar “Empresa” e o 1 pagamento dele para o lixo?"],
    [[e("e1", "a"), e("e2", "b"), e("e3", "c"), { ...e("e4", "d"), lixoEm: 1 }], "Mandar “Empresa” e os 3 pagamentos dele para o lixo?"]];
  for (const [pagamentos, texto] of casos) {
    const m = pagina({ pagamentos });
    toca(m, "fin-gerir");
    toca(m, "fin-ger-lixo", { id: "empresa" });
    assert.equal(pergunta(m), texto);
    assert.match(m.html(), /data-acao="confirmar-ok">Mandar para o lixo</);
    confirma(m);
    assert.deepEqual(fins(m), ["Pessoal"]);
    assert.ok(!m.html().includes('id="fg-fin-empresa"'), "a folha se refaz");
  }
});

test("o toque dobrado na confirmação não apaga nem manda para o lixo", () => {
  const m = pagina();
  toca(m, "fin-gerir");
  toca(m, "fin-ger-lixo", { id: "empresa" });
  m.r('ACOES["confirmar-ok"]({})');
  assert.deepEqual(fins(m), ["Pessoal", "Empresa"]);
  confirma(m);
  m.r('ACOES["fin-ger-lixo"]({ id: "pessoal" })');  // o segundo toque cai na linha que subiu
  assert.equal(pergunta(m), undefined);
});

test("Lixo: restaurar o financeiro traz os pagamentos dele; apagar de vez confirma e apaga", () => {
  const m = pagina();
  m.r('financeiroParaOLixo("empresa")');
  toca(m, "fin-lixo");
  assert.match(m.html(), /Empresa[^]*1 pagamento dele[^]*data-acao="fin-lixo-voltar-fin" data-id="empresa">Restaurar<[^]*data-acao="fin-lixo-apagar-fin" data-id="empresa">Apagar de vez</);
  assert.ok(!m.html().includes("Contador"), "o pagamento que foi junto so aparece na contagem");
  toca(m, "fin-lixo-voltar-fin", { id: "empresa" });
  assert.deepEqual(fins(m), ["Pessoal", "Empresa"]);
  assert.equal(pg(m, "e1").lixoEm, null);
  assert.ok(!m.html().includes('data-id="empresa"'));

  m.r('financeiroParaOLixo("empresa")');
  toca(m, "fin-lixo-apagar-fin", { id: "empresa" });
  assert.equal(pergunta(m), "Apagar de vez o financeiro “Empresa” e o 1 pagamento dele? Não dá para desfazer.");
  assert.match(m.html(), /data-acao="confirmar-ok">Apagar de vez</);
  assert.notEqual(pg(m, "e1"), null);
  confirma(m);
  assert.equal(pg(m, "e1"), null);
  assert.equal(m.r("financeirosNoLixo().length"), 0);
  assert.ok(!m.html().includes("Empresa"), "apagado de vez nunca mais aparece");
});

test("apagar de vez um financeiro com 0 e com 3 pagamentos", () => {
  for (const [n, texto] of [[0, "Apagar de vez o financeiro “Empresa”? Não dá para desfazer."], [3, "Apagar de vez o financeiro “Empresa” e os 3 pagamentos dele? Não dá para desfazer."]]) {
    const m = pagina({ pagamentos: Array.from({ length: n }, (_, k) => ({ ...PAGAMENTOS.at(-1), id: "e" + k })) });
    m.r('financeiroParaOLixo("empresa")');
    toca(m, "fin-lixo");
    toca(m, "fin-lixo-apagar-fin", { id: "empresa" });
    assert.equal(pergunta(m), texto);
  }
});

test("pagamento no lixo: restaurar e apagar de vez", () => {
  const m = pagina();
  toca(m, "fin-lixo");
  assert.match(m.html(), /Condomínio[^]*Pessoal[^]*R\$ 600,00[^]*data-acao="fin-lixo-voltar" data-id="p9">Restaurar<[^]*data-acao="fin-lixo-apagar" data-id="p9">Apagar de vez</);
  toca(m, "fin-lixo-voltar", { id: "p9" });
  assert.equal(pg(m, "p9").lixoEm, null);
  assert.match(m.html(), /O lixo está vazio\./);
  m.r('pagamentoParaOLixo("p9")');
  m.r("redesenharFolha()");
  toca(m, "fin-lixo-apagar", { id: "p9" });
  assert.equal(pergunta(m), "Apagar de vez “Condomínio”? Não dá para desfazer.");
  confirma(m);
  assert.equal(pg(m, "p9"), null);
  assert.match(m.html(), /O lixo está vazio\./);
});

test("pagamento de financeiro no Lixo ou apagado não é listado sozinho", () => {
  const m = pagina({ cfg: { ...CFG, "fin.velho": null }, pagamentos: [...PAGAMENTOS, { ...PAGAMENTOS.at(-1), id: "o1", financeiro: "velho", para: "Orfão", lixoEm: 5 }] });
  m.r('pagamentoParaOLixo("e1")');
  m.r("__agora += 1000");
  m.r('financeiroParaOLixo("empresa")');
  assert.deepEqual(m.r("pagamentosSoltosNoLixo().map(p => p.id)"), ["p9"]);
  m.r('tirarFinanceiroDoLixo("empresa")');
  assert.deepEqual(m.r("pagamentosSoltosNoLixo().map(p => p.id)"), ["e1", "p9"], "o que foi sozinho volta a aparecer");
});

test("texto do usuário escapado", () => {
  const cfg = { "fin.pessoal": { nome: RUIM, ordem: 1, grupos: [{ id: "g", nome: RUIM }], categorias: [{ id: "c", nome: RUIM }] },
    "fin.x": { nome: RUIM + "2", ordem: 2, grupos: [], categorias: [], lixoEm: 3 } };
  const m = pagina({ cfg, pagamentos: [{ ...PAGAMENTOS[0], para: RUIM, lixoEm: 2 }] });
  const telas = [];
  toca(m, "fin-gerir"); telas.push(m.html());
  toca(m, "fin-ger-lixo", { id: "pessoal" }); telas.push(m.html());
  toca(m, "fechar-folha");
  toca(m, "fin-ger-tirar", { tipo: "grupos", id: "g" }); telas.push(m.html());
  toca(m, "fechar-folha"); toca(m, "fechar-folha");
  toca(m, "fin-lixo"); telas.push(m.html());
  toca(m, "fin-lixo-apagar", { id: "p1" }); telas.push(m.html());
  for (const h of telas) { assert.ok(!h.includes("<img"), h); assert.ok(h.includes("&lt;img"), h); }
});
