// A Word file built in the browser (journey/zip.mjs, journey/docx.mjs): a small archive of our own and her resume
// layout, with nothing from outside. Whatever a person typed is text in it, and the file is always whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { zip } from '../../journey/zip.mjs';
import { docx, xmlText, DOCX_TYPE } from '../../journey/docx.mjs';

const u16 = (b, at) => b[at] | (b[at + 1] << 8);
const u32 = (b, at) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
// Read an archive back by its own directory, checking every header and CRC on the way.
export function unzip(bytes) {
  const end = bytes.length - 22;
  assert.equal(u32(bytes, end), 0x06054b50, 'the end record');
  const count = u16(bytes, end + 10), size = u32(bytes, end + 12);
  let at = u32(bytes, end + 16);
  assert.equal(at + size, end, 'the directory ends where the end record starts');
  const files = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(u32(bytes, at), 0x02014b50, 'a directory entry');
    const flags = u16(bytes, at + 8), method = u16(bytes, at + 10), crc = u32(bytes, at + 16), packed = u32(bytes, at + 20), full = u32(bytes, at + 24), nameLen = u16(bytes, at + 28), local = u32(bytes, at + 42);
    const name = utf8(bytes.slice(at + 46, at + 46 + nameLen));
    assert.deepEqual([flags & 0x0800, method, packed], [0x0800, 0, full], name + ': UTF-8 names, stored');
    assert.equal(u32(bytes, local), 0x04034b50, name + ': a local header');
    assert.deepEqual([u32(bytes, local + 14), u32(bytes, local + 18), u32(bytes, local + 22), u16(bytes, local + 26)], [crc, packed, full, nameLen], name + ': the local header says the same');
    const start = local + 30 + nameLen + u16(bytes, local + 28);
    const data = bytes.slice(start, start + full);
    assert.equal(zlib.crc32(data), crc, name + ': the CRC');
    files.push({ name, text: utf8(data) });
    at += 46 + nameLen + u16(bytes, at + 30) + u16(bytes, at + 32);
  }
  return files;
}

test('zip: each file has a local header, the bytes, and a central entry; the CRC is zlib\'s; names and text are UTF-8', () => {
  const files = [{ name: 'a.txt', text: 'hello' }, { name: 'word/naïve ☕.xml', text: 'It’s “fine” ☕ 🙂' }, { name: 'empty', text: '' }];
  const bytes = zip(files);
  assert.ok(bytes instanceof Uint8Array);
  assert.deepEqual(unzip(bytes), files);
  assert.deepEqual(unzip(zip([])), []);
  assert.deepEqual(unzip(zip([{ name: 'big', text: 'x'.repeat(70000) }]))[0].text.length, 70000);
});

// Review focus 1.
test('xmlText escapes &, < and >, drops the characters XML forbids, and keeps a tab, a line break and an emoji', () => {
  assert.equal(xmlText('Tom & <Jerry> ]]>'), 'Tom &amp; &lt;Jerry&gt; ]]&gt;');
  assert.equal(xmlText('a\u0000b\u0008c\u000Bd\u000Ce\u001Ff￾g￿h'), 'abcdefgh');
  assert.equal(xmlText('tab\there\nnext 🙂 ’'), 'tab\there\nnext 🙂 ’');
  assert.equal(xmlText('half \uD83D pair'), 'half  pair', 'half of an emoji is not valid text');
  assert.equal(xmlText(null), '');
  assert.equal(xmlText(42), '42');
});

test('docx: three parts; document.xml holds each line once, in order, with her run and paragraph settings', () => {
  const lines = [['name', 'SAM LEE'], ['contact', 'Sydney, NSW 2000  |  0491 570 006'], ['head', 'CORE SKILLS'], ['p', 'Customer service  •  Teamwork'], ['role', 'Barista  |  Bean There  |  2025'], ['bul', 'Kept the queue moving']];
  const parts = unzip(docx(lines));
  assert.deepEqual(parts.map((p) => p.name), ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
  assert.match(parts[0].text, /PartName="\/word\/document\.xml" ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/);
  assert.match(parts[1].text, /Target="word\/document\.xml"/);
  const xml = parts[2].text;
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'));
  assert.ok(xml.endsWith('<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1304" w:bottom="1134" w:left="1304" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>'), 'A4, her margins');
  const paras = xml.match(/<w:p>.*?<\/w:p>/g);
  assert.equal(paras.length, 6);
  const shown = paras.map((p) => /<w:t xml:space="preserve">(.*?)<\/w:t>/.exec(p)[1]);
  assert.deepEqual(shown, ['SAM LEE', 'Sydney, NSW 2000  |  0491 570 006', 'CORE SKILLS', 'Customer service  •  Teamwork', 'Barista  |  Bean There  |  2025', '•  Kept the queue moving']);
  assert.match(paras[0], /<w:b\/><w:sz w:val="32"\/>/, 'the name: bold, 16 pt');
  assert.match(paras[0], /w:ascii="Calibri"/);
  assert.match(paras[2], /<w:spacing w:before="220" w:after="80"\/><w:keepNext\/>.*<w:b\/><w:sz w:val="21"\/>/, 'a heading: bold, space above, kept with what follows');
  assert.match(paras[4], /<w:spacing w:before="120" w:after="40"\/><w:keepNext\/>/);
  assert.match(paras[5], /<w:ind w:left="360" w:hanging="220"\/>/, 'a bullet hangs');
  assert.ok(!/<w:b\/>/.test(paras[1]) && !/<w:b\/>/.test(paras[5]));
  assert.equal(DOCX_TYPE, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
});

test('docx: whatever was typed is text in it, and no line can break the file', () => {
  const xml = unzip(docx([['name', '<w:p>Sam & "Co"</w:p>'], ['bul', 'ctrl\u0001char ]]> <script>'], ['mystery', 'an unknown kind is a plain paragraph']]))[2].text;
  assert.equal(xml.match(/<w:p>/g).length, 3, 'three paragraphs, not four');
  assert.ok(xml.includes('&lt;w:p&gt;Sam &amp; "Co"&lt;/w:p&gt;'));
  assert.ok(xml.includes('•  ctrlchar ]]&gt; &lt;script&gt;'));
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml));
  const runs = [...xml.matchAll(/<w:t xml:space="preserve">(.*?)<\/w:t>/gs)].map((m) => m[1]);
  for (const r of runs) assert.ok(!/[<>]|&(?!amp;|lt;|gt;)/.test(r), r);
});

test('docx of no lines is still a whole file', () => {
  const parts = unzip(docx([]));
  assert.equal(parts.length, 3);
  assert.match(parts[2].text, /<w:body><w:sectPr>/);
});

// From the review of plan 3, 2026-11-25: the archive was built by spreading every byte into a call, which a browser
// refuses past a limit (about 64 KB in some): a long resume gave no file and no message.
test('zip: a part of 400 KB is written and reads back whole', () => {
  const big = 'é'.repeat(200000);
  const parts = unzip(zip([{ name: 'a.xml', text: big }, { name: 'b.xml', text: 'after' }]));
  assert.deepEqual([parts[0].text.length, parts[1].text], [200000, 'after']);
});
