// Unit: the helper functions the production suite relies on (so a passing prod run means something).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseColor, toHsl, isPinkish, contrast, imageSize, imageMetadata, findPhones, findEmails, cspProblems, sha256 } from '../lib/checks.mjs';
import { parseBib } from '../lib/bibtex.mjs';

test('parseColor / contrast (WCAG reference values)', () => {
  assert.deepEqual(parseColor('rgb(255, 255, 255)'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0.5)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(parseColor('#1f4e79'), { r: 31, g: 78, b: 121, a: 1 });
  assert.equal(Math.round(contrast(parseColor('#000'), parseColor('#fff')) * 100) / 100, 21);
  assert.equal(Math.round(contrast(parseColor('#777'), parseColor('#fff')) * 100) / 100, 4.48);
});

test('isPinkish: pink/magenta/purple detected, navy/grey/red not', () => {
  for (const c of ['#ff69b4', '#b509ac', '#800080', '#c71585', '#9b59b6', 'rgb(255, 0, 255)']) assert.ok(isPinkish(parseColor(c)), c);
  for (const c of ['#1f4e79', '#2c6cb0', '#000080', '#808080', '#ff0000', '#ffffff', '#000000', '#f5f5f7', 'rgba(255, 0, 255, 0)']) assert.ok(!isPinkish(parseColor(c)), c);
  assert.ok(Math.abs(toHsl(parseColor('#ff00ff')).h - 300) < 1e-6);
});

test('imageSize reads PNG and JPEG headers', () => {
  const png = Buffer.alloc(33); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(0x0d0a1a0a, 4); png.writeUInt32BE(13, 8); png.write('IHDR', 12); png.writeUInt32BE(1200, 16); png.writeUInt32BE(630, 20);
  assert.deepEqual(imageSize(png), { type: 'png', width: 1200, height: 630 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x02, 0x76, 0x04, 0xb0, 3, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { type: 'jpeg', width: 1200, height: 630 });
});

test('imageMetadata finds Exif with GPS in a JPEG and tEXt in a PNG', () => {
  // TIFF II header, IFD0 at 8 with one entry: tag 0x8825 (GPS IFD pointer)
  const tiff = Buffer.alloc(26); tiff.write('II', 0); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4); tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x8825, 10);
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const seg = Buffer.alloc(4); seg.writeUInt16BE(0xffe1, 0); seg.writeUInt16BE(exif.length + 2, 2);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg, exif, Buffer.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  const md = imageMetadata(jpg);
  assert.equal(md.length, 1); assert.equal(md[0].kind, 'jpeg APP1 Exif'); assert.equal(md[0].gps, true);
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); return b; };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', Buffer.from('Author\0me')), chunk('IEND', Buffer.alloc(0))]);
  assert.deepEqual(imageMetadata(png).map((m) => m.kind), ['png tEXt']);
  assert.deepEqual(imageMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2])), []);
});

test('findPhones: real phone shapes match, DOIs/dates/ORCID/page ranges do not', () => {
  for (const p of ['010-1234-5678', '+82 10-1234-5678', '02-2049-6000', '+91 98765 43210', '9876543210', '+1 (415) 555-0134']) assert.ok(findPhones(` call ${p} now`).length, p);
  for (const s of ['doi 10.1016/j.automatica.2021.109726', '2021-06-07', '0000-0002-2882-3151', 'pages 564--565', 'id 202503F3F627', '1200x630', 'v1.0.15', '2022–2025']) assert.deepEqual(findPhones(s), [], s);
});

test('findEmails ignores image@2x names', () => {
  assert.deepEqual(findEmails('a me@x.ac.kr icon@2x.png 1.2@3.4'), ['me@x.ac.kr']);
});

test('cspProblems: hashes an inline script and handler, flags a missing one', () => {
  const body = 'console.log(1)';
  const good = `<meta http-equiv="Content-Security-Policy" content="script-src 'self' ${sha256(body)}"><script>${body}</script>`;
  assert.deepEqual(cspProblems(good).problems, []);
  const bad = `<meta http-equiv="Content-Security-Policy" content="script-src 'self' __CSP_INLINE_HASHES__"><script>x()</script><img onerror="y()">`;
  assert.equal(cspProblems(bad).problems.length, 3);
});

test('parseBib handles nested braces and @comment', () => {
  const { entries, errors } = parseBib('@comment{x}\n@article{k1, title={A {B} c}, author={Toe, Myat and {이재우}}, year=2021,}');
  assert.deepEqual(errors, []);
  assert.equal(entries[0].fields.title, 'A B c');
  assert.equal(entries[0].fields.year, '2021');
});
