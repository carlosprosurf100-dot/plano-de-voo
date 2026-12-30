"use strict";
/* Importar pagamentos de um arquivo, sem tela e sem rede (testado em testes/importar.test.mjs): o texto do arquivo,
   CSV, XLSX (um zip com XML, lido a mao), datas, o palpite das colunas e o preparo das linhas. Nada aqui grava nem
   registra o que veio do arquivo. */

const IMP_MAX_BYTES = 5 * 1024 * 1024;
const IMP_MAX_LINHAS = 1000;
const IMP_MAX_COLUNAS = 100;
/* E o que limita o trabalho num xlsx inflado: a leitura anda uma vez so pelo texto. Sem teto de contagem, que
   recusaria planilha normal (muito texto, outras abas). */
const IMP_MAX_ABERTO = 10 * 1024 * 1024;  // o que o xlsx pode ocupar depois de descomprimido
const IMP_MAX_TEXTO = 10000;              // de uma celula; acima do que qualquer campo aceita
const IMP_ERRO_TIPO = "Use um arquivo .csv ou .xlsx.";
const IMP_ERRO_GRANDE = "Arquivo grande demais (até 5 MB).";
const IMP_ERRO_LINHAS = "O arquivo tem mais de 1.000 linhas; divida em partes.";
const IMP_ERRO_XLSX = "Não consegui ler esse arquivo .xlsx.";
const IMP_ERRO_ASPAS = "O arquivo tem aspas sem fechar.";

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
  if (aspas) throw new Error(IMP_ERRO_ASPAS);  // o resto do arquivo teria virado uma celula so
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
/* Os elementos com esse nome (com ou sem prefixo), um de cada vez e na ordem: { atr: os atributos, dentro: o miolo,
   de/ate: onde comeca e acaba }. Anda uma vez so pelo texto: tag sem ">" ou sem fechamento e erro, nao nova busca. */
function* impElementos(xml, nome) {
  const abre = new RegExp(`<(?:[\\w-]+:)?${nome}(?=[\\s/>])`, "g"), fecha = new RegExp(`</(?:[\\w-]+:)?${nome}\\s*>`, "g");
  for (let m; (m = abre.exec(xml));) {
    let i = abre.lastIndex, aspa = "";
    for (; i < xml.length && xml[i] !== "<"; i++) {
      const c = xml[i];
      if (aspa) { if (c === aspa) aspa = ""; }
      else if (c === '"' || c === "'") aspa = c;
      else if (c === ">") break;
    }
    if (xml[i] !== ">") throw new Error("tag sem fim");
    const sozinho = xml[i - 1] === "/", atr = xml.slice(abre.lastIndex, sozinho ? i - 1 : i);
    let dentro = "", ate = i + 1;
    if (!sozinho) {
      fecha.lastIndex = ate;
      const f = fecha.exec(xml);
      if (!f) throw new Error("sem fechamento");
      dentro = xml.slice(ate, f.index);
      ate = fecha.lastIndex;
    }
    abre.lastIndex = ate;
    yield { atr, dentro, de: m.index, ate };
  }
}
const impPrimeiro = (xml, nome) => impElementos(xml, nome).next().value;
/* nome e um pedaco de expressao regular; null = nao tem */
const impRegexDoAtributo = new Map();
function impAtributo(atr, nome) {
  if (!atr) return null;
  let re = impRegexDoAtributo.get(nome);
  if (!re) impRegexDoAtributo.set(nome, re = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  const m = re.exec(atr);
  return m ? impDesescapar(m[1] ?? m[2]) : null;
}
/* o texto de um <si> ou <is>: os <t> em ordem (os trechos formatados), sem a leitura fonetica */
function impTextoDe(dentro) {
  if (!dentro) return "";
  let semFonetica = "", p = 0, texto = "";
  if (dentro.includes("rPh")) for (const e of impElementos(dentro, "rPh")) { semFonetica += dentro.slice(p, e.de); p = e.ate; }
  for (const e of impElementos(semFonetica + dentro.slice(p), "t")) texto += impDesescapar(e.dentro);
  return texto.slice(0, IMP_MAX_TEXTO);
}

/* os estilos de celula (cellXfs) que mostram data: formato de fabrica de data ou hora, ou proprio com d ou y */
function impEstilosDeData(xml) {
  /* texto entre aspas, escapado e [Red] nao contam; uma conta por formato, nao por estilo */
  const proprios = new Map();
  for (const f of impElementos(xml, "numFmt"))
    proprios.set(impAtributo(f.atr, "numFmtId"), /[dy]/i.test((impAtributo(f.atr, "formatCode") || "").replace(/"[^"]*"|\\.|\[[^\][]*\]|[_*]./g, "")));
  const ehData = id => {
    const n = Number(id);
    return (n >= 14 && n <= 22) || (n >= 45 && n <= 47) || !!proprios.get(id);
  };
  const lista = impPrimeiro(xml, "cellXfs"), datas = [];
  for (const x of impElementos(lista ? lista.dentro : "", "xf")) datas.push(ehData(impAtributo(x.atr, "numFmtId")));
  return datas;
}
/* "C2" -> 2 (a partir do zero) */
function impColuna(r) {
  let n = 0;
  for (const c of /^[A-Z]*/.exec(r || "")[0]) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}
function impValorDaCelula(celula, textos, datas, base1904) {
  if (!celula.dentro) return "";
  const tipo = impAtributo(celula.atr, "t") || "n";
  if (tipo === "inlineStr") return impTextoDe(celula.dentro);
  const v = impPrimeiro(celula.dentro, "v"), bruto = v ? impDesescapar(v.dentro).slice(0, IMP_MAX_TEXTO) : "";
  if (bruto === "") return "";
  if (tipo === "s") return textos[Number(bruto)] ?? "";
  if (tipo === "d") return bruto.slice(0, 10);
  const num = Number(bruto);
  if (tipo !== "n" || !Number.isFinite(num)) return bruto;
  if (datas[Number(impAtributo(celula.atr, "s") || 0)] && num >= 1 && num < 2958466) {
    const zero = base1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    return new Date(zero + Math.floor(num) * 864e5).toISOString().slice(0, 10);
  }
  return String(Math.round(num * 100) / 100).replace(".", ",");
}
/* a primeira planilha do arquivo, pelo workbook e os rels dele */
async function impPrimeiraPlanilha(ler) {
  const livro = await ler("xl/workbook.xml"), rels = await ler("xl/_rels/workbook.xml.rels");
  const folha = impPrimeiro(livro, "sheet"), rid = impAtributo(folha.atr, "[\\w-]+:id");
  const rel = [...impElementos(rels, "Relationship")].find(r => impAtributo(r.atr, "Id") === rid);
  const alvo = impAtributo(rel.atr, "Target"), xml = await ler(alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo);
  if (xml === null) throw new Error("sem a planilha");
  const pr = impPrimeiro(livro, "workbookPr");
  return { xml, base1904: !!pr && /^(1|true)$/.test(impAtributo(pr.atr, "date1904") || "") };
}
async function lerXlsx(bytes) {
  try {
    const ler = impAbrirZip(bytes), { xml, base1904 } = await impPrimeiraPlanilha(ler);
    const textos = [];
    for (const s of impElementos((await ler("xl/sharedStrings.xml")) || "", "si")) textos.push(impTextoDe(s.dentro));
    const datas = impEstilosDeData((await ler("xl/styles.xml")) || ""), linhas = [];
    for (const row of impElementos(xml, "row")) {
      if (!row.dentro) continue;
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

const IMP_ERRO_COLUNAS = "Colunas a mais nesta linha; o valor tem vírgula? Use aspas ou ponto e vírgula.";
/* ate onde a linha vai, sem contar as vazias do fim */
const impLargura = linha => linha.reduce((n, c, k) => (String(c ?? "").trim() ? k + 1 : n), 0);

/* Cada linha de dados vira { n, dados | null, erro, repetido }; n = a linha no arquivo, contando o cabecalho. O valor
   vazio e "sem valor". repetido olha o que ja existe (fora o Lixo) e as linhas de antes deste arquivo. */
function importarPreparar(linhas, mapa, { financeiro, fin, existentes, temCabecalho }) {
  const vistos = existentes.filter(p => !p.lixoEm), saida = [], novas = { categorias: [], grupos: [] };
  const anotar = (tipo, nome) => {
    if (nome && !fin[tipo].some(x => impMesmoNome(x.nome, nome)) && !novas[tipo].some(x => impMesmoNome(x, nome))) novas[tipo].push(nome);
  };
  const largura = impLargura(linhas[0] || []);  // a do cabecalho; sem ele, a da primeira linha
  for (let k = temCabecalho ? 1 : 0; k < linhas.length; k++) {
    const de = campoDe => (mapa[campoDe] >= 0 ? String(linhas[k][mapa[campoDe]] ?? "") : "");
    const para = impUmaLinha(de("para")), data = dataDoTexto(de("vencimento")), lido = valorDoCampo(de("valor"));
    const obs = de("obs").trim(), grupoNome = impUmaLinha(de("grupo")), categoriaNome = impUmaLinha(de("categoria"));
    /* os limites sao os do novoPagamento e do criarRotulo: barrar aqui, senao a linha se perderia calada */
    /* "120,50" sem aspas num arquivo separado por virgula vira duas celulas e entraria como R$ 120,00 */
    const erro = impLargura(linhas[k]) > largura ? IMP_ERRO_COLUNAS : !para ? "Sem Para" : !data ? "Data não entendida" : lido.erro ? "Valor não entendido"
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
