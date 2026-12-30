// Apoio dos testes da importacao: monta os bytes de um .xlsx de mentira (zip com o XML minimo), so com node:zlib.
// Cada celula: texto = sharedStrings; numero = valor cru; { n, s } = numero com estilo; { rico: [..] } = texto com
// trechos formatados; { inline } = texto na propria celula; null = celula que o arquivo nao traz (pelo r).
// estilos: o formato de cada estilo a partir do 1 (numero = numFmt de fabrica; texto = formato proprio, id 164+).
import { deflateRawSync } from "node:zlib";

const xml = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TABELA = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = TABELA[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function montarZip(entradas, compactar = true) {
  const locais = [], central = [];
  let posicao = 0;
  for (const [nome, texto] of entradas) {
    const n = Buffer.from(nome), aberto = Buffer.from(texto), dados = compactar ? deflateRawSync(aberto) : aberto, metodo = compactar ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(crc32(aberto), 14); local.writeUInt32LE(dados.length, 18); local.writeUInt32LE(aberto.length, 22); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(metodo, 10);
    c.writeUInt32LE(crc32(aberto), 16); c.writeUInt32LE(dados.length, 20); c.writeUInt32LE(aberto.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(posicao, 42);
    locais.push(local, n, dados);
    central.push(c, n);
    posicao += 30 + n.length + dados.length;
  }
  const meio = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(meio.length, 12); fim.writeUInt32LE(posicao, 16);
  return new Uint8Array(Buffer.concat([...locais, meio, fim]));
}

const coluna = k => (k >= 26 ? coluna(Math.floor(k / 26) - 1) : "") + String.fromCharCode(65 + (k % 26));

export function montarXlsx({ linhas, estilos = [], data1904 = false, compactar = true }) {
  const textos = [];
  const guardado = si => (textos.push(si), textos.length - 1);
  const t = s => `<t xml:space="preserve">${xml(s)}</t>`;
  const celula = (v, r) => {
    if (v == null) return "";
    if (typeof v === "number") return `<c r="${r}"><v>${v}</v></c>`;
    if (typeof v === "string") return `<c r="${r}" t="s"><v>${guardado(t(v))}</v></c>`;
    if (v.rico) return `<c r="${r}" t="s"><v>${guardado(v.rico.map(p => `<r><rPr><b/></rPr>${t(p)}</r>`).join(""))}</v></c>`;
    if ("inline" in v) return `<c r="${r}" t="inlineStr"><is>${t(v.inline)}</is></c>`;
    return `<c r="${r}" s="${v.s || 0}"><v>${v.n}</v></c>`;
  };
  const folha = `<?xml version="1.0"?><worksheet><sheetData>${linhas.map((l, i) =>
    `<row r="${i + 1}">${l.map((v, k) => celula(v, coluna(k) + (i + 1))).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const proprios = estilos.map((f, k) => (typeof f === "string" ? { id: 164 + k, codigo: f } : { id: f }));
  const estilosXml = `<?xml version="1.0"?><styleSheet><numFmts>${proprios.filter(p => p.codigo).map(p => `<numFmt numFmtId="${p.id}" formatCode="${xml(p.codigo)}"/>`).join("")}</numFmts>` +
    `<cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0" xfId="0"/>${proprios.map(p => `<xf numFmtId="${p.id}" xfId="0" applyNumberFormat="1"/>`).join("")}</cellXfs></styleSheet>`;
  return montarZip([
    ["[Content_Types].xml", '<?xml version="1.0"?><Types/>'],
    ["xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns:r="r"><workbookPr${data1904 ? ' date1904="1"' : ""}/><sheets><sheet name="Contas" sheetId="1" r:id="rId7"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", '<?xml version="1.0"?><Relationships><Relationship Id="rId7" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", folha],
    ["xl/sharedStrings.xml", `<?xml version="1.0"?><sst>${textos.map(s => `<si>${s}</si>`).join("")}</sst>`],
    ["xl/styles.xml", estilosXml],
  ], compactar);
}
