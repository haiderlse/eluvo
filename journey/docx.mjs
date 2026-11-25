// A Word file (.docx) from a list of lines: her resume layout from the trial (version 1794966428-ef0b, lines 1071 to
// 1081). A4, one column, no tables, Calibri: easy for online application systems to read.
//   docx([[kind, text]]) -> Uint8Array      kind: 'name' | 'contact' | 'head' | 'role' | 'bul' | anything else, a paragraph
import { zip } from './zip.mjs';

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
// Text as it may stand in XML: what XML 1.0 forbids is dropped, and &, < and > are written as entities.
export const xmlText = (s) => String(s ?? '').replace(FORBIDDEN, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const run = (t, o = {}) => '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' + (o.b ? '<w:b/>' : '') + '<w:sz w:val="' + (o.sz || 21) + '"/></w:rPr><w:t xml:space="preserve">' + xmlText(t) + '</w:t></w:r>';
const para = (inner, o = {}) => '<w:p><w:pPr><w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 60 : o.after) + '"/>' + (o.ind ? '<w:ind w:left="360" w:hanging="220"/>' : '') + (o.keep ? '<w:keepNext/>' : '') + '</w:pPr>' + inner + '</w:p>';
const LINE = {
  name: (x) => para(run(x, { b: true, sz: 32 }), { after: 40 }),
  contact: (x) => para(run(x), { after: 20 }),
  head: (x) => para(run(x, { b: true }), { before: 220, after: 80, keep: true }),
  role: (x) => para(run(x, { b: true }), { before: 120, after: 40, keep: true }),
  bul: (x) => para(run('•  ' + x), { ind: true, after: 30 }),
};
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const TYPES = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
const RELS = HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const PAGE = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1304" w:bottom="1134" w:left="1304" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>';

export function docx(lines) {
  const body = lines.map(([kind, x]) => (Object.hasOwn(LINE, kind) ? LINE[kind](x) : para(run(x)))).join('');
  const document = HEAD + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + PAGE + '</w:body></w:document>';
  return zip([{ name: '[Content_Types].xml', text: TYPES }, { name: '_rels/.rels', text: RELS }, { name: 'word/document.xml', text: document }]);
}
