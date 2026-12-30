// A folha de importar: arquivo, colunas, previa e Importar.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";
import { AGORA, CFG, PAGAMENTOS } from "./apoio-financeiro.mjs";
import { montarXlsx } from "./apoio-xlsx.mjs";

const IMPORT = `Descrição;Valor;Vencimento;Categoria
Luz;120,00;05/01/2027;Energia
Aluguel;1.500,00;08/01/2027;Aluguel
Internet;;12/01/2027;
;50,00;10/01/2027;
Gás;abc;10/01/2027;
Água;80;31/02/2027;Saneamento
Escola;700,00;20/01/2027;Educação
`;
const pagina = ({ cfg = CFG, pagamentos = PAGAMENTOS } = {}) => carregar({ cfg, pagamentos, agoraEm: AGORA, globais: { DecompressionStream, Blob, Response } });
const toca = (m, acao, dados = {}) => { m.semTrava(); m.r(`ACOES[${JSON.stringify(acao)}](${JSON.stringify(dados)})`); };
const muda = (m, id, valor) => { m.preencher({ [id]: valor }); m.noDocumento("change", { target: { id } }); };
const arquivo = (nome, conteudo, tamanho) => {
  const b = typeof conteudo === "string" ? new TextEncoder().encode(conteudo) : conteudo;
  return { name: nome, size: tamanho ?? b.length, arrayBuffer: async () => b.slice().buffer };
};
async function escolhe(m, a) {
  m.noDocumento("change", { target: { id: "imp-arquivo", files: [a] } });
  for (let k = 0; k < 200 && /Lendo o arquivo/.test(m.html()); k++) await m.esperar(5);
}
async function abre(conteudo = IMPORT, opcoes) {
  const m = pagina(opcoes);
  toca(m, "fin-importar");
  await escolhe(m, arquivo("contas.csv", conteudo));
  return m;
}
const gravados = m => m.r('__gravou.filter(g => g[0] === "pagamento").map(g => g[1])');
const categorias = m => m.r('financeiro("pessoal").categorias.map(c => c.nome)');

test("a tela tem o Importar, que abre a folha", () => {
  const m = pagina();
  assert.match(m.r("telaFinanceiro()"), /data-acao="fin-importar">Importar</);
  toca(m, "fin-importar");
  assert.match(m.html(), /<h2>Importar<\/h2>[^]*data-ajuda="importar"/);
  assert.match(m.html(), /type="file" id="imp-arquivo" accept="\.csv,\.xlsx"/);
  assert.match(m.html(), /id="imp-fin"/);
  assert.ok(!m.html().includes("para importar"));
});

test("prévia mostra contagens e erros", async () => {
  const m = await abre();
  const h = m.html();
  assert.match(h, /2 para importar · 3 com erro · 2 parecem repetidos/);
  for (const erro of ["Sem Para", "Valor não entendido", "Data não entendida", "parece repetido"]) assert.ok(h.includes(erro), erro);
  assert.match(h, /Categorias novas: Educação</);
  assert.ok(!h.includes("Grupos novos"));
  assert.match(h, /data-acao="fin-imp-importar">Importar 2</);
  assert.match(h, /<select id="imp-col-para">[^]*?<option value="0" selected>Descrição<\/option>/);
  assert.match(h, /<input type="checkbox" id="imp-cab" checked>/);
});

test("nada no Banco antes de Importar", async () => {
  const m = await abre();
  muda(m, "imp-rep", true);
  muda(m, "imp-fin", "empresa");
  assert.equal(m.r("__gravou.length + __cfg.length"), 0);
  toca(m, "fechar-folha");
  assert.equal(m.r("__gravou.length + __cfg.length"), 0);
  toca(m, "fin-importar");
  assert.ok(!m.html().includes("Internet"), "a folha fechada não guarda nada do arquivo");
});

test("importar sem os repetidos cria 2 e a categoria Educação", async () => {
  const m = await abre();
  toca(m, "fin-imp-importar");
  const criados = gravados(m);
  assert.deepEqual(criados.map(p => p.para), ["Internet", "Escola"]);
  assert.deepEqual(categorias(m), ["Energia", "Aluguel", "Educação"]);
  assert.ok(m.r('__cfg.some(c => c["fin.pessoal"] && c["fin.pessoal"].categorias.some(x => x.nome === "Educação"))'));
  const educacao = m.r('financeiro("pessoal").categorias[2].id');
  assert.deepEqual(criados.map(p => [p.financeiro, p.valor, p.vencimento, p.categoria, p.rep]),
    [["pessoal", null, "2027-01-12", null, null], ["pessoal", 70000, "2027-01-20", educacao, null]]);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "2 pagamentos importados.");
  assert.equal(m.r("!!folhaAtual"), false);
  toca(m, "fin-imp-importar");
  assert.equal(gravados(m).length, 2, "o segundo toque não importa de novo");
});

test("marcando os repetidos cria 4", async () => {
  const m = await abre();
  muda(m, "imp-rep", true);
  assert.match(m.html(), /4 para importar · 3 com erro · 2 parecem repetidos/);
  assert.match(m.html(), />Importar 4</);
  toca(m, "fin-imp-importar");
  assert.deepEqual(gravados(m).map(p => p.para), ["Luz", "Aluguel", "Internet", "Escola"]);
  assert.equal(gravados(m)[0].categoria, "c-luz");
});

test("escapado", async () => {
  const q = t => `"${t.replace(/"/g, '""')}"`;
  const m = await abre(`Para;Vencimento;Categoria;${q(RUIM)}\n${q(RUIM)};09/01/2027;${q(RUIM)};x\n;${q(RUIM)};;x\n`);
  assert.ok(m.html().includes("&lt;img src=x"));
  assert.ok(!m.html().includes("<img"));
});

test("trocar o financeiro, as colunas e o cabeçalho refaz a prévia", async () => {
  const m = await abre();
  muda(m, "imp-fin", "empresa");
  assert.match(m.html(), /4 para importar · 3 com erro · 0 parecem repetidos/);
  assert.match(m.html(), /Categorias novas: Energia, Aluguel, Educação</);
  muda(m, "imp-col-categoria", "-1");
  assert.ok(!m.html().includes("Categorias novas"));
  muda(m, "imp-cab", false);
  assert.match(m.html(), /4 para importar · 4 com erro/);
  assert.match(m.html(), />Coluna A<\/option>/);
  muda(m, "imp-col-para", "-1");
  assert.match(m.html(), /Escolha as colunas Para e Vencimento\./);
  assert.match(m.html(), /data-acao="fin-imp-importar" disabled>/);
});

test("um xlsx com grupo novo: cria o grupo antes do pagamento", async () => {
  const m = pagina();
  toca(m, "fin-importar");
  await escolhe(m, arquivo("contas.xlsx", montarXlsx({ estilos: [14], linhas: [["Para", "Valor", "Vencimento", "Grupo"], ["Feira", 12.5, { n: 46400, s: 1 }, "Filhos"]] })));
  assert.match(m.html(), /Grupos novos: Filhos</);
  toca(m, "fin-imp-importar");
  const [p] = gravados(m);
  assert.deepEqual([p.para, p.valor, p.vencimento], ["Feira", 1250, "2027-01-13"]);
  assert.equal(m.r('financeiro("pessoal").grupos[2].id'), p.grupo);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "1 pagamento importado.");
});

test("arquivo recusado mostra o motivo, sem prévia", async () => {
  const m = await abre();
  await escolhe(m, arquivo("a.pdf", "x"));
  assert.match(m.html(), /role="alert">Use um arquivo \.csv ou \.xlsx\.</);
  assert.ok(!m.html().includes("para importar"));
  await escolhe(m, arquivo("a.csv", "x", 5 * 1024 * 1024 + 1));
  assert.match(m.html(), /Arquivo grande demais \(até 5 MB\)\./);
});
