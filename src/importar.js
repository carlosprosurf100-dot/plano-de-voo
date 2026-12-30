"use strict";
/* Importar pagamentos de um arquivo, sem tela e sem rede (testado em testes/importar.test.mjs): o texto do arquivo,
   CSV, XLSX (um zip com XML, lido a mao), datas, o palpite das colunas e o preparo das linhas. Nada aqui grava nem
   registra o que veio do arquivo. */

const IMP_MAX_BYTES = 5 * 1024 * 1024;
const IMP_MAX_LINHAS = 1000;
const IMP_MAX_COLUNAS = 100;
const IMP_MAX_ABERTO = 50 * 1024 * 1024;  // o que o xlsx pode ocupar depois de descomprimido
const IMP_ERRO_TIPO = "Use um arquivo .csv ou .xlsx.";
const IMP_ERRO_GRANDE = "Arquivo grande demais (até 5 MB).";
const IMP_ERRO_LINHAS = "O arquivo tem mais de 1.000 linhas; divida em partes.";
const IMP_ERRO_XLSX = "Não consegui ler esse arquivo .xlsx.";

/* UTF-8 (sem a marca do comeco); o que nao for, windows-1252 (o "CSV" do Excel em portugues) */
function textoDoArquivo(bytes) {
  let t;
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch (e) { t = new TextDecoder("windows-1252").decode(bytes); }
  return t.replace(/^\uFEFF/, "");
}

/* ---------- CSV ---------- */
/* o separador mais usado fora das aspas na primeira linha que nao e vazia; no empate, ";" */
function impSeparador(texto) {
  let conta = { ";": 0, ",": 0, "\t": 0 }, aspas = false, inicio = true, cheia = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') i++; else aspas = false; }
    } else if (c === "\n") {
      if (cheia) break;
      conta = { ";": 0, ",": 0, "\t": 0 };
      inicio = true;
    } else {
      if (c !== " ") cheia = true;
      if (c === '"' && inicio) aspas = true;
      inicio = c in conta;
      if (inicio) conta[c]++;
    }
  }
  return [",", "\t"].reduce((melhor, s) => (conta[s] > conta[melhor] ? s : melhor), ";");
}
/* aspas como no RFC 4180: "" dentro vira ", e o campo pode ter o separador e quebra de linha */
function lerCsv(texto) {
  const t = String(texto).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), sep = impSeparador(t), linhas = [];
  let linha = [], celula = "", aspas = false;
  const fimDaLinha = () => {
    linha.push(celula);
    if (linha.some(x => x.trim() !== "")) linhas.push(linha);
    linha = []; celula = "";
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c !== '"') celula += c;
      else if (t[i + 1] === '"') { celula += '"'; i++; }
      else aspas = false;
    } else if (c === '"' && celula === "") aspas = true;  // aspas no meio do texto sao texto
    else if (c === sep) { linha.push(celula); celula = ""; }
    else if (c === "\n") fimDaLinha();
    else celula += c;
  }
  fimDaLinha();
  return linhas;
}

/* ---------- XLSX: o zip ---------- */
/* Le o zip pelo indice do fim (EOCD e diretorio central). Devolve ler(nome) -> texto, ou null se nao ha a entrada. */
function impAbrirZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = p => v.getUint16(p, true), u32 = p => v.getUint32(p, true);
  const nomeEm = (p, n) => new TextDecoder("utf-8").decode(bytes.subarray(p, p + n));
  let fim = bytes.length - 22;
  const limite = Math.max(0, fim - 65535);
  while (fim >= limite && u32(fim) !== 0x06054b50) fim--;
  if (fim < limite) throw new Error("sem indice");
  const entradas = new Map();
  for (let k = 0, p = u32(fim + 16); k < u16(fim + 10); k++) {
    if (u32(p) !== 0x02014b50) throw new Error("indice estragado");
    const nomeLen = u16(p + 28);
    entradas.set(nomeEm(p + 46, nomeLen), { metodo: u16(p + 10), tam: u32(p + 20), local: u32(p + 42) });
    p += 46 + nomeLen + u16(p + 30) + u16(p + 32);
  }
  let sobra = IMP_MAX_ABERTO;
  return async nome => {
    const e = entradas.get(nome);
    if (!e) return null;
    const comeco = e.local + 30 + u16(e.local + 26) + u16(e.local + 28);
    if (comeco + e.tam > bytes.length) throw new Error("cortado");
    let dados = bytes.subarray(comeco, comeco + e.tam);
    if (e.metodo === 8) dados = await impInflar(dados, sobra);
    else if (e.metodo !== 0) throw new Error("compressao desconhecida");
    sobra -= dados.length;
    if (sobra < 0) throw new Error("grande demais");
    return new TextDecoder("utf-8").decode(dados);
  };
}
/* aos pedacos, para parar quando passar do limite (o tamanho escrito no zip pode mentir) */
async function impInflar(dados, limite) {
  const leitor = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > limite) { leitor.cancel(); throw new Error("grande demais"); }
    partes.push(value);
  }
  const junto = new Uint8Array(total);
  partes.reduce((p, parte) => { junto.set(parte, p); return p + parte.length; }, 0);
  return junto;
}

/* ---------- XLSX: o XML ---------- */
const IMP_ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const impDesescapar = t => t.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (tudo, e) =>
  (e[0] !== "#" ? IMP_ENTIDADES[e] : String.fromCodePoint(Number(e[1] === "x" ? "0" + e.slice(1) : e.slice(1)))));
/* os elementos com esse nome (com ou sem prefixo), na ordem: { atr: os atributos, dentro: o miolo } */
function impElementos(xml, nome) {
  const re = new RegExp(`<(?:[\\w-]+:)?${nome}((?:\\s+[^\\s=/>]+\\s*=\\s*(?:"[^"]*"|'[^']*'))*)\\s*(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}\\s*>)`, "g");
  return [...xml.matchAll(re)].map(m => ({ atr: m[1], dentro: m[2] || "" }));
}
/* nome e um pedaco de expressao regular; null = nao tem */
function impAtributo(atr, nome) {
  const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(atr);
  return m ? impDesescapar(m[1] ?? m[2]) : null;
}
/* o texto de um <si> ou <is>: os <t> em ordem (os trechos formatados), sem a leitura fonetica */
const impTextoDe = dentro => impElementos(dentro.replace(/<(?:[\w-]+:)?rPh[\s>][\s\S]*?<\/(?:[\w-]+:)?rPh>/g, ""), "t")
  .map(t => impDesescapar(t.dentro)).join("");

/* os estilos de celula (cellXfs) que mostram data: formato de fabrica de data ou hora, ou proprio com d ou y */
function impEstilosDeData(xml) {
  const proprios = new Map(impElementos(xml, "numFmt").map(f => [impAtributo(f.atr, "numFmtId"), impAtributo(f.atr, "formatCode") || ""]));
  const ehData = id => {
    const n = Number(id);
    if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true;
    /* texto entre aspas, escapado e [Red] nao contam */
    return /[dy]/i.test((proprios.get(id) || "").replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, ""));
  };
  const lista = impElementos(xml, "cellXfs")[0];
  return impElementos(lista ? lista.dentro : "", "xf").map(x => ehData(impAtributo(x.atr, "numFmtId")));
}
/* "C2" -> 2 (a partir do zero) */
function impColuna(r) {
  let n = 0;
  for (const c of /^[A-Z]*/.exec(r || "")[0]) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}
function impValorDaCelula(celula, textos, datas, base1904) {
  const tipo = impAtributo(celula.atr, "t") || "n";
  if (tipo === "inlineStr") return impTextoDe(celula.dentro);
  const v = impElementos(celula.dentro, "v")[0], bruto = v ? impDesescapar(v.dentro) : "";
  if (bruto === "") return "";
  if (tipo === "s") return textos[Number(bruto)] ?? "";
  if (tipo === "d") return bruto.slice(0, 10);
  const num = Number(bruto);
  if (tipo !== "n" || !Number.isFinite(num)) return bruto;
  if (datas[Number(impAtributo(celula.atr, "s") || 0)] && num >= 0 && num < 2958466) {
    const zero = base1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    return new Date(zero + Math.floor(num) * 864e5).toISOString().slice(0, 10);
  }
  return String(Math.round(num * 100) / 100).replace(".", ",");
}
/* a primeira planilha do arquivo, pelo workbook e os rels dele */
async function impPrimeiraPlanilha(ler) {
  const livro = await ler("xl/workbook.xml"), rels = await ler("xl/_rels/workbook.xml.rels");
  const folha = impElementos(livro, "sheet")[0], rid = impAtributo(folha.atr, "[\\w-]+:id");
  const rel = impElementos(rels, "Relationship").find(r => impAtributo(r.atr, "Id") === rid);
  const alvo = impAtributo(rel.atr, "Target"), xml = await ler(alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo);
  if (xml === null) throw new Error("sem a planilha");
  const pr = impElementos(livro, "workbookPr")[0];
  return { xml, base1904: !!pr && /^(1|true)$/.test(impAtributo(pr.atr, "date1904") || "") };
}
async function lerXlsx(bytes) {
  try {
    const ler = impAbrirZip(bytes), { xml, base1904 } = await impPrimeiraPlanilha(ler);
    const textos = impElementos((await ler("xl/sharedStrings.xml")) || "", "si").map(s => impTextoDe(s.dentro));
    const datas = impEstilosDeData((await ler("xl/styles.xml")) || ""), linhas = [];
    for (const row of impElementos(xml, "row")) {
      const celulas = [];
      let proxima = 0;
      for (const c of impElementos(row.dentro, "c")) {
        const r = impAtributo(c.atr, "r"), k = r ? impColuna(r) : proxima;
        proxima = k + 1;
        if (k >= 0 && k < IMP_MAX_COLUNAS) celulas[k] = impValorDaCelula(c, textos, datas, base1904);
      }
      const linha = Array.from(celulas, x => x ?? "");
      if (linha.some(x => x.trim() !== "")) linhas.push(linha);
      if (linhas.length > IMP_MAX_LINHAS + 1) break;  // ja da para recusar
    }
    return linhas;
  } catch (e) { throw new Error(IMP_ERRO_XLSX); }
}

/* { linhas } ou { erro }. Ate 1001 linhas: as 1000 de dados e o cabecalho, que aqui ainda nao se sabe se existe. */
async function lerPlanilha(nome, bytes) {
  const ext = /\.(csv|txt|xlsx)$/i.exec(String(nome));
  if (!ext) return { erro: IMP_ERRO_TIPO };
  if (bytes.length > IMP_MAX_BYTES) return { erro: IMP_ERRO_GRANDE };
  let linhas;
  try { linhas = ext[1].toLowerCase() === "xlsx" ? await lerXlsx(bytes) : lerCsv(textoDoArquivo(bytes)); }
  catch (e) { return { erro: e.message }; }
  return linhas.length > IMP_MAX_LINHAS + 1 ? { erro: IMP_ERRO_LINHAS } : { linhas };
}

/* ---------- datas, colunas e o preparo ---------- */
/* dd/mm/aaaa, dd/mm/aa, dd-mm-aaaa ou aaaa-mm-dd -> aaaa-mm-dd; "" quando nao e um dia que existe */
function dataDoTexto(t) {
  const s = String(t ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), ano, mes, dia;
  if (m) [, ano, mes, dia] = m;
  else if ((m = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})$/.exec(s))) [, dia, , mes, ano] = m;
  else return "";
  const iso = `${ano.length === 2 ? "20" + ano : ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
  return diaQueExiste(iso) ? iso : "";
}
/* Na ordem de escolha: "Nome do grupo" e grupo antes de ser Para. Cada coluna serve a um campo so. */
const IMP_PALPITES = [
  ["vencimento", [/venc/, /data|^dia$/]],
  ["categoria", [/categoria/, /^tipo$/]],
  ["grupo", [/grupo/]],
  ["valor", [/valor/, /preco|quantia|montante|total/]],
  ["obs", [/^obs|observa/, /nota|coment|detalhe/]],
  ["para", [/^para$/, /descri/, /fornecedor|favorecido|benefici|credor/, /nome|titulo|historico|conta/]],
];
function adivinharColunas(cab) {
  const nomes = cab.map(semAcento), mapa = { para: -1, valor: -1, vencimento: -1, grupo: -1, categoria: -1, obs: -1 }, usadas = new Set();
  for (const [campoDe, tentativas] of IMP_PALPITES) {
    for (const re of tentativas) {
      const k = nomes.findIndex((n, i) => !usadas.has(i) && re.test(n));
      if (k >= 0) { mapa[campoDe] = k; usadas.add(k); break; }
    }
  }
  return mapa;
}
const impUmaLinha = t => String(t ?? "").replace(/\s+/g, " ").trim();
/* grupo ou categoria pelo nome, sem contar acento, caixa e espaco repetido */
const impMesmoNome = (a, b) => semAcento(impUmaLinha(a)) === semAcento(impUmaLinha(b));

/* Cada linha de dados vira { n, dados | null, erro, repetido }; n = a linha no arquivo, contando o cabecalho. O valor
   vazio e "sem valor". repetido olha o que ja existe (fora o Lixo) e as linhas de antes deste arquivo. */
function importarPreparar(linhas, mapa, { financeiro, fin, existentes, temCabecalho }) {
  const vistos = existentes.filter(p => !p.lixoEm), saida = [], novas = { categorias: [], grupos: [] };
  const anotar = (tipo, nome) => {
    if (nome && !fin[tipo].some(x => impMesmoNome(x.nome, nome)) && !novas[tipo].some(x => impMesmoNome(x, nome))) novas[tipo].push(nome);
  };
  for (let k = temCabecalho ? 1 : 0; k < linhas.length; k++) {
    const de = campoDe => (mapa[campoDe] >= 0 ? String(linhas[k][mapa[campoDe]] ?? "") : "");
    const para = impUmaLinha(de("para")), data = dataDoTexto(de("vencimento")), lido = valorDoCampo(de("valor"));
    const obs = de("obs").trim(), grupoNome = impUmaLinha(de("grupo")), categoriaNome = impUmaLinha(de("categoria"));
    /* os limites sao os do novoPagamento e do criarRotulo: barrar aqui, senao a linha se perderia calada */
    const erro = !para ? "Sem Para" : !data ? "Data não entendida" : lido.erro ? "Valor não entendido"
      : para.length > 120 ? "Para com mais de 120 letras" : obs.length > 2000 ? "Observação com mais de 2000 letras"
      : grupoNome.length > 40 ? "Grupo com mais de 40 letras" : categoriaNome.length > 40 ? "Categoria com mais de 40 letras" : "";
    if (erro) { saida.push({ n: k + 1, dados: null, erro, repetido: false }); continue; }
    const este = { financeiro, para, valor: lido.valor, vencimento: data };
    saida.push({ n: k + 1, dados: { financeiro, para, valor: lido.valor, data, grupoNome, categoriaNome, obs }, erro: "",
      repetido: vistos.some(p => parecemIguais(este, p)) });
    vistos.push(este);
    anotar("grupos", grupoNome);
    anotar("categorias", categoriaNome);
  }
  return { linhas: saida, novasCategorias: novas.categorias, novosGrupos: novas.grupos };
}
