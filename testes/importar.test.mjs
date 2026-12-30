// Testes da importacao (src/importar.js): texto, CSV, XLSX, datas, palpite das colunas e o preparo das linhas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as F from "./apoio-financeiro.mjs";
import { montarXlsx, montarZip } from "./apoio-xlsx.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const ctx = vm.createContext({ console, Date, DecompressionStream, Blob, Response, TextDecoder });
vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "recorrencia.js", "antecipados.js", "pagamentos.js", "financeiros.js", "importar.js"])
  vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
const limpo = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const chamar = (nome, ...args) => limpo(vm.runInContext(nome, ctx)(...args));
const xlsx = async bytes => limpo(await vm.runInContext("lerXlsx", ctx)(bytes));
const planilha = async (nome, bytes) => limpo(await vm.runInContext("lerPlanilha", ctx)(nome, bytes));
const bytes = t => new TextEncoder().encode(t);

const IMPORT = `Descrição;Valor;Vencimento;Categoria
Luz;120,00;05/01/2027;Energia
Aluguel;1.500,00;08/01/2027;Aluguel
Internet;;12/01/2027;
;50,00;10/01/2027;
Gás;abc;10/01/2027;
Água;80;31/02/2027;Saneamento
Escola;700,00;20/01/2027;Educação
`;
const MAPA = { para: 0, valor: 1, vencimento: 2, categoria: 3, grupo: -1, obs: -1 };
const PESSOAL = { id: "pessoal", ...F.CFG["fin.pessoal"] };
const preparar = (linhas, mais = {}, mapa = MAPA) =>
  chamar("importarPreparar", linhas, mapa, { financeiro: "pessoal", fin: PESSOAL, existentes: F.PAGAMENTOS, temCabecalho: true, ...mais });

test("dataDoTexto", () => {
  for (const t of ["15/01/2027", "15/1/27", "2027-01-15", "15-01-2027"]) assert.equal(chamar("dataDoTexto", t), "2027-01-15", t);
  for (const t of ["31/02/2027", "15/01", "abc", "", "15/13/2027"]) assert.equal(chamar("dataDoTexto", t), "", t);
});

test("lerCsv: BOM, ponto e vírgula, aspas com ; e quebra de linha, CRLF e linha em branco", () => {
  const t = '\uFEFFPara;Obs\r\nLuz;"a; b\r\nc ""d"""\r\n;\r\n\r\nGás;TV 32"\r\n';
  assert.deepEqual(chamar("lerCsv", t), [["Para", "Obs"], ["Luz", 'a; b\nc "d"'], ["Gás", 'TV 32"']]);
});
test("lerCsv: vírgula, tabulação e empate", () => {
  assert.deepEqual(chamar("lerCsv", 'a,b,c\n1,"2,5",3'), [["a", "b", "c"], ["1", "2,5", "3"]]);
  assert.deepEqual(chamar("lerCsv", "a\tb\n1,5\t2"), [["a", "b"], ["1,5", "2"]]);
  assert.deepEqual(chamar("lerCsv", "\n\na,b;c\n"), [["a,b", "c"]], "empate: ;");
  assert.deepEqual(chamar("lerCsv", '"x;y;z",b\n1,2'), [["x;y;z", "b"], ["1", "2"]], "o que está entre aspas não conta");
});

test("textoDoArquivo: UTF-8, ou windows-1252", () => {
  assert.equal(chamar("textoDoArquivo", new Uint8Array([0xc1, 0x67, 0x75, 0x61])), "Água");
  assert.equal(chamar("textoDoArquivo", bytes("Água")), "Água");
  assert.equal(chamar("textoDoArquivo", new Uint8Array([0xef, 0xbb, 0xbf, 0x61])), "a");
});

test("adivinharColunas", () => {
  assert.deepEqual(chamar("adivinharColunas", ["Descrição", "Valor (R$)", "Vencimento", "Categoria"]), { para: 0, valor: 1, vencimento: 2, categoria: 3, grupo: -1, obs: -1 });
  assert.deepEqual(chamar("adivinharColunas", ["Data", "Grupo", "Observação", "Favorecido", "Total"]), { para: 3, valor: 4, vencimento: 0, categoria: -1, grupo: 1, obs: 2 });
  assert.deepEqual(chamar("adivinharColunas", []), { para: -1, valor: -1, vencimento: -1, categoria: -1, grupo: -1, obs: -1 });
});

test("importarPreparar com a fixture", () => {
  const r = preparar(chamar("lerCsv", IMPORT));
  assert.deepEqual(r.linhas.map(l => [l.n, l.erro, l.repetido]),
    [[2, "", true], [3, "", true], [4, "", false], [5, "Sem Para", false], [6, "Valor não entendido", false], [7, "Data não entendida", false], [8, "", false]]);
  assert.deepEqual(r.novasCategorias, ["Educação"]);
  assert.deepEqual(r.novosGrupos, []);
  assert.deepEqual(r.linhas[2].dados, { financeiro: "pessoal", para: "Internet", valor: null, data: "2027-01-12", grupoNome: "", categoriaNome: "", obs: "" });
  assert.equal(r.linhas[3].dados, null);
});
test("linha igual duas vezes no arquivo: a segunda parece repetida", () => {
  const r = preparar([["Feira", "10", "09/01/2027", ""], ["feira", "10,00", "9/1/27", ""]], { temCabecalho: false });
  assert.deepEqual(r.linhas.map(l => [l.n, l.repetido]), [[1, false], [2, true]]);
});
test("nomes novos: sem acento nem caixa, uma vez só; comprido demais é erro da linha", () => {
  const mapa = { para: 0, vencimento: 1, grupo: 2, categoria: 3, valor: -1, obs: 4 };
  const r = preparar([["A", "09/01/2027", "ANA", "Saúde", "x"], ["B", "09/01/2027", "Filhos", "saude", ""], ["C".repeat(121), "09/01/2027", "Outro", "", ""],
    ["D", "09/01/2027", "g".repeat(41), "", ""], ["E", "09/01/2027", "", "", "o".repeat(2001)]], { temCabecalho: false }, mapa);
  assert.deepEqual(r.novosGrupos, ["Filhos"]);
  assert.deepEqual(r.novasCategorias, ["Saúde"]);
  assert.deepEqual(r.linhas.map(l => l.erro), ["", "", "Para com mais de 120 letras", "Grupo com mais de 40 letras", "Observação com mais de 2000 letras"]);
  assert.equal(r.linhas[0].dados.valor, null);
  assert.equal(r.linhas[0].dados.obs, "x");
});
test("pagamento no lixo não conta como repetido", () => {
  const r = preparar([["Condomínio", "600", "10/01/2027", ""]], { temCabecalho: false });
  assert.equal(r.linhas[0].repetido, false);
});

for (const compactar of [true, false]) {
  test(`lerXlsx: textos (${compactar ? "comprimido" : "sem compressão"})`, async () => {
    const b = montarXlsx({ compactar, linhas: [["Para", "Obs"], [{ rico: ["Á", "gua"] }, { inline: "a & <b>" }], ["Água", null]] });
    assert.deepEqual(await xlsx(b), [["Para", "Obs"], ["Água", "a & <b>"], ["Água"]]);
  });
}
test("lerXlsx: datas pelo estilo, nos sistemas 1900 e 1904", async () => {
  const linhas = [[{ n: 46037, s: 1 }, { n: 46037, s: 2 }, 46037, { n: 46037, s: 3 }]];
  assert.deepEqual(await xlsx(montarXlsx({ linhas, estilos: [14, "dd/mm/yyyy", '[Red]0.00 "dia"'] })), [["2026-01-15", "2026-01-15", "46037", "46037"]]);
  assert.deepEqual(await xlsx(montarXlsx({ linhas: [[{ n: 44575, s: 1 }]], estilos: [14], data1904: true })), [["2026-01-15"]]);
});
test("números do xlsx viram texto com 2 casas", async () => {
  assert.deepEqual(await xlsx(montarXlsx({ linhas: [[1234.5599999999999, 80, 0.1]] })), [["1234,56", "80", "0,1"]]);
});
test("lerXlsx: célula solta cai na coluna dela e linha vazia some", async () => {
  assert.deepEqual(await xlsx(montarXlsx({ linhas: [["a"], [], [null, null, "c"]] })), [["a"], ["", "", "c"]]);
});

test("lerPlanilha lê csv, txt e xlsx", async () => {
  assert.deepEqual(await planilha("Contas.CSV", bytes("a;b")), { linhas: [["a", "b"]] });
  assert.deepEqual(await planilha("contas.txt", bytes("a\tb")), { linhas: [["a", "b"]] });
  assert.deepEqual(await planilha("contas.xlsx", montarXlsx({ linhas: [["a"]] })), { linhas: [["a"]] });
});
test("lerPlanilha recusa", async () => {
  const ruim = { erro: "Não consegui ler esse arquivo .xlsx." };
  assert.deepEqual(await planilha("a.pdf", bytes("x")), { erro: "Use um arquivo .csv ou .xlsx." });
  assert.deepEqual(await planilha("a.csv", new Uint8Array(5 * 1024 * 1024 + 1)), { erro: "Arquivo grande demais (até 5 MB)." });
  const linhas = n => bytes("para;data\n" + "x;01/01/2027\n".repeat(n));
  assert.equal((await planilha("a.csv", linhas(1000))).linhas.length, 1001);
  const muitas = { erro: "O arquivo tem mais de 1.000 linhas; divida em partes." };
  assert.deepEqual(await planilha("a.csv", linhas(1001)), muitas);
  assert.deepEqual(await planilha("a.xlsx", montarXlsx({ linhas: Array.from({ length: 1002 }, () => ["x"]) })), muitas);
  assert.deepEqual(await planilha("a.xlsx", bytes("isto não é um zip")), ruim);
  assert.deepEqual(await planilha("a.xlsx", montarXlsx({ linhas: [["a"]] }).slice(0, 200)), ruim);
  assert.deepEqual(await planilha("a.xlsx", montarZip([["outra.txt", "x"]])), ruim);
  assert.deepEqual(await planilha("a.xlsx", montarZip([["xl/workbook.xml", " ".repeat(60 * 1024 * 1024)]])), ruim, "aberto grande demais");
});

/* um xlsx com o XML escrito a mao, para os quebrados e os inflados */
const cru = ({ folha = "<row><c><v>1</v></c></row>", textos = "", estilos = "" }) => montarZip([
  ["xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="a" r:id="r1"/></sheets></workbook>'],
  ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="r1" Target="s.xml"/></Relationships>'],
  ["xl/s.xml", `<worksheet><sheetData>${folha}</sheetData></worksheet>`],
  ["xl/sharedStrings.xml", `<sst>${textos}</sst>`],
  ["xl/styles.xml", `<styleSheet>${estilos}</styleSheet>`],
]);
async function rapido(rotulo, partes, esperado) {
  const b = cru(partes), antes = Date.now(), r = await planilha("a.xlsx", b);
  assert.ok(Date.now() - antes < 1000, `${rotulo}: ${Date.now() - antes} ms`);
  assert.deepEqual(r, esperado, rotulo);
}
const RUIM_XLSX = { erro: "Não consegui ler esse arquivo .xlsx." };

test("xlsx com muitas tags sem fechar responde rápido", async () => {
  await rapido("row", { folha: "<row>".repeat(40000) }, RUIM_XLSX);
  await rapido("c", { folha: "<row>" + "<c>".repeat(40000) + "</row>" }, RUIM_XLSX);
  await rapido("si", { textos: "<si>".repeat(40000) }, RUIM_XLSX);
  await rapido("rPh", { textos: "<si>" + "<rPh>".repeat(40000) + "</si>" }, RUIM_XLSX);
  await rapido("tag sem >", { folha: "<row ".repeat(40000) }, RUIM_XLSX);
  await rapido("colchetes no formato", { estilos: `<numFmts><numFmt numFmtId="164" formatCode="${"[".repeat(100000)}"/></numFmts><cellXfs><xf numFmtId="164"/></cellXfs>` }, { linhas: [["1"]] });
});
test("xlsx com linhas vazias infladas responde rápido", async () => {
  /* sem teto de contagem: quem limita sao os 10 MB, e o vazio custa pouco */
  await rapido("linhas vazias", { folha: "<row/>".repeat(400000) + "<row><c><v>7</v></c></row>" }, { linhas: [["7"]] });
  await rapido("células vazias", { folha: "<row>" + "<c/>".repeat(400000) + "</row>" }, { linhas: [] });
  await rapido("textos vazios", { textos: "<si/>".repeat(400000) }, { linhas: [["1"]] });
  await rapido("aberto acima de 10 MB", { folha: " ".repeat(11 * 1024 * 1024) }, RUIM_XLSX);
  await rapido("linhas demais", { folha: "<row><c><v>1</v></c></row>".repeat(30000) }, { erro: "O arquivo tem mais de 1.000 linhas; divida em partes." });
});
test("um texto enorme do xlsx vem cortado", async () => {
  const b = cru({ folha: '<row><c t="s"><v>0</v></c></row>', textos: `<si><t>${"a".repeat(100000)}</t></si>` });
  assert.equal((await xlsx(b))[0][0].length, 10000);
});
test("célula de data com zero ou só com a hora não é data", async () => {
  const lido = await xlsx(montarXlsx({ linhas: [[{ n: 0, s: 1 }, { n: 0.5, s: 1 }, { n: 1, s: 1 }]], estilos: [14] }));
  assert.deepEqual(lido, [["0", "0,5", "1899-12-31"]]);
  assert.equal(preparar([["A", "10", lido[0][0], ""]], { temCabecalho: false }).linhas[0].erro, "Data não entendida");
});
test("csv com aspas sem fechar é recusado", async () => {
  assert.deepEqual(await planilha("a.csv", bytes('Para;Obs\nLuz;"sem fim\nGás;x\n')), { erro: "O arquivo tem aspas sem fechar." });
});

test("xlsx com 1.000 linhas e 30 colunas de texto único é lido", async () => {
  const linhas = Array.from({ length: 1001 }, (_, i) => Array.from({ length: 30 }, (_, k) => `texto ${i}-${k}`));
  const r = await planilha("a.xlsx", montarXlsx({ linhas }));
  assert.equal(r.erro, undefined);
  assert.equal(r.linhas.length, 1001);
  assert.equal(r.linhas[1000][29], "texto 1000-29");
});

test("linha com colunas a mais (vírgula no valor sem aspas) não é importada", () => {
  const msg = "Colunas a mais nesta linha; o valor tem vírgula? Use aspas ou ponto e vírgula.";
  const mapa = { para: 0, vencimento: 1, valor: 2, categoria: -1, grupo: -1, obs: -1 };
  const erros = (linhas, mais) => preparar(linhas, mais, mapa).linhas.map(l => [l.erro, !!l.dados]);
  const csv = texto => chamar("lerCsv", texto);
  assert.deepEqual(erros(csv("Para,Vencimento,Valor\nLuz,10/01/2027,120,50\nÁgua,10/01/2027,80\nGás,10/01/2027,50,, \n")),
    [[msg, false], ["", true], ["", true]], "vazias no fim não contam");
  /* sem cabecalho, vale a primeira linha */
  assert.deepEqual(erros(csv("Água,10/01/2027,80\nLuz,10/01/2027,120,50\n"), { temCabecalho: false }), [["", true], [msg, false]]);
  /* coluna do meio sem titulo nao e coluna a mais */
  const meio = preparar([["Para", "", "Vencimento"], ["Luz", "x", "10/01/2027"]], {}, { ...mapa, vencimento: 2, valor: -1 });
  assert.equal(meio.linhas[0].erro, "");
});
