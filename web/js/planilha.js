// Planilha do Excel (.xlsx) já formatada, sem biblioteca: o XML da planilha vai num zip sem compressão.
// Visual: fundo branco (sem grade), cabeçalho grande com fundo azul-claro, divisórias azuis
// (pontilhadas entre linhas), contorno forte e um quadro ao lado com VALOR TOTAL, fatura etc.

const enc = new TextEncoder();
const AZUL = 'FF0070C0';
const FUNDO = 'FFCCF0FF';
const FUNDO_SUBTOTAL = 'FFEAF7FF';
const FMT_DATA = 164;
const FMT_MOEDA = 165;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const esc = s => String(s)
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const serial = iso => { const [a, m, d] = iso.split('-').map(Number); return (Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };
const letra = i => { let s = ''; for (let n = i + 1; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const moeda = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toFixed(2);

/**
 * colunas: títulos; linhas: valores (número em `numericas` = R$, texto AAAA-MM-DD = data);
 * destaques: índices de linhas de subtotal; lado: pares [rótulo, valor] no quadro à direita.
 * Devolve Uint8Array do arquivo .xlsx.
 */
export function gerarXlsx({ aba = 'Planilha', colunas, linhas, numericas = [], destaques = [], lado = [] }) {
  // ----- estilos, criados conforme o uso -----
  const fonts = [], fills = [], borders = [], xfs = [];
  const idx = (lista, x) => { let i = lista.indexOf(x); if (i < 0) { lista.push(x); i = lista.length - 1; } return i; };
  const font = (tam = 11, negrito = false) => idx(fonts, `<font>${negrito ? '<b/>' : ''}<sz val="${tam}"/><name val="Calibri"/><family val="2"/></font>`);
  const fill = cor => (cor ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${cor}"/><bgColor indexed="64"/></patternFill></fill>`) : 0);
  const lado1 = (nome, est) => (est ? `<${nome} style="${est}"><color rgb="${AZUL}"/></${nome}>` : `<${nome}/>`);
  const borda = ([e, d, c, b]) => idx(borders, `<border>${lado1('left', e)}${lado1('right', d)}${lado1('top', c)}${lado1('bottom', b)}<diagonal/></border>`);
  font();
  fills.push('<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>');
  borda([]);
  xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
  const estilo = ({ fmt = 0, tam, negrito, cor, b = [], alinhar = 'center' }) => idx(xfs,
    `<xf numFmtId="${fmt}" fontId="${font(tam, negrito)}" fillId="${fill(cor)}" borderId="${borda(b)}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${alinhar}" vertical="center"/></xf>`);

  // ----- células -----
  const grade = new Map(); // linha -> Map(coluna -> xml)
  const larg = [];
  const medir = (c, txt, fator = 1) => { larg[c] = Math.max(larg[c] || 0, Math.ceil(String(txt).length * fator)); };
  const por = (r, c, v, s, { fmt } = {}) => {
    const ref = letra(c) + (r + 1);
    let xml;
    if (v === '' || v == null) xml = `<c r="${ref}" s="${s}"/>`;
    else if (typeof v === 'number') xml = `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    else xml = `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    if (!grade.has(r)) grade.set(r, new Map());
    grade.get(r).set(c, xml);
    medir(c, fmt === FMT_MOEDA ? moeda(v) : fmt === FMT_DATA ? '00/00/0000' : v ?? '');
  };

  const nc = colunas.length, nl = linhas.length;
  colunas.forEach((t, c) => {
    por(0, c, t, estilo({ tam: 16, cor: FUNDO, b: ['medium', 'medium', 'medium', 'medium'] }));
    medir(c, t, 1.5);
  });
  linhas.forEach((l, i) => {
    const r = i + 1, sub = destaques.includes(i);
    l.forEach((v, c) => {
      const b = [c === 0 ? 'medium' : 'thin', c === nc - 1 ? 'medium' : 'thin', r === 1 ? 'medium' : 'dotted', r === nl ? 'medium' : 'dotted'];
      let fmt = 0, val = v;
      if (typeof v === 'number' && numericas.includes(c)) fmt = FMT_MOEDA;
      else if (typeof v === 'string' && ISO.test(v)) { fmt = FMT_DATA; val = serial(v); }
      por(r, c, val, estilo({ fmt, b, negrito: sub, cor: sub ? FUNDO_SUBTOTAL : '' }), { fmt });
    });
  });

  // quadro ao lado: uma coluna vazia de respiro, rótulo e valor
  const cr = nc + 1, cv = nc + 2;
  lado.forEach(([rot, v], k) => {
    const r = k + 1, c = k === 0 ? 'medium' : 'thin', b = k === lado.length - 1 ? 'medium' : 'thin';
    por(r, cr, rot, estilo({ cor: FUNDO, b: ['medium', 'thin', c, b], alinhar: 'left' }));
    const fmt = typeof v === 'number' ? FMT_MOEDA : 0;
    por(r, cv, v, estilo({ fmt, b: ['thin', 'medium', c, b], alinhar: 'left' }), { fmt });
  });

  const ultimaLinha = Math.max(nl, lado.length);
  const linhasXml = [];
  for (let r = 0; r <= ultimaLinha; r++) {
    const cels = grade.get(r);
    if (!cels) continue;
    const ht = r === 0 ? 27 : 18;
    linhasXml.push(`<row r="${r + 1}" ht="${ht}" customHeight="1">${[...cels.keys()].sort((a, b) => a - b).map(c => cels.get(c)).join('')}</row>`);
  }
  const ncTotal = lado.length ? cv + 1 : nc;
  const cols = Array.from({ length: ncTotal }, (_, c) => {
    const w = c === nc && lado.length ? 6 : Math.min(70, (larg[c] || 6) + 4);
    return `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`;
  }).join('');

  const folha = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    + '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${linhasXml.join('')}</sheetData>`
    + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>'
    + '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';

  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<numFmts count="2"><numFmt numFmtId="${FMT_DATA}" formatCode="dd/mm/yyyy"/><numFmt numFmtId="${FMT_MOEDA}" formatCode="&quot;R$&quot; #,##0.00;[Red]\\-&quot;R$&quot; #,##0.00"/></numFmts>`
    + `<fonts count="${fonts.length}">${fonts.join('')}</fonts>`
    + `<fills count="${fills.length}">${fills.join('')}</fills>`
    + `<borders count="${borders.length}">${borders.join('')}</borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const nomeAba = esc(String(aba).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Planilha');
  const arquivos = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nomeAba}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': estilos,
    'xl/worksheets/sheet1.xml': folha,
  };
  return zip(Object.entries(arquivos).map(([nome, txt]) => ({ nome, dados: enc.encode(txt) })));
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// ----- zip (sem compressão) -----
const TABELA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = dados => { let c = 0xffffffff; for (const b of dados) c = TABELA[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(arquivos) {
  const partes = [], central = [];
  let pos = 0;
  const DATA_DOS = 33; // 01/01/1980
  for (const { nome, dados } of arquivos) {
    const n = enc.encode(nome), crc = crc32(dados), tam = dados.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, DATA_DOS, true); h.setUint32(14, crc, true); h.setUint32(18, tam, true);
    h.setUint32(22, tam, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    partes.push(new Uint8Array(h.buffer), n, dados);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, DATA_DOS, true); c.setUint32(16, crc, true);
    c.setUint32(20, tam, true); c.setUint32(24, tam, true); c.setUint16(28, n.length, true); c.setUint32(42, pos, true);
    central.push(new Uint8Array(c.buffer), n);
    pos += 30 + n.length + tam;
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true); fim.setUint32(16, pos, true);
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
  const out = new Uint8Array(tudo.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of tudo) { out.set(x, o); o += x.length; }
  return out;
}
