// Pure helper functions shared by the production suite and unit-tested in tests/unit/lib.test.mjs.
import { createHash } from 'node:crypto';

// ---------- colours ----------
// parse "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" / "rgb(1 2 3 / 50%)" / "#abc" / "#aabbcc" -> {r,g,b,a} (0-255, a 0-1) or null
export function parseColor(s) {
  if (!s) return null;
  s = s.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    const n = (k) => parseInt(h.slice(k, k + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    let a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  return null;
}
// HSL of an rgb colour: h in degrees, s and l 0..1
export function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d > 1e-9) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = 60 * (((g - b) / d) % 6); else if (max === g) h = 60 * ((b - r) / d + 2); else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s, l };
}
// pink / magenta / purple: hue 270-345 deg, saturation > 0.25, not near-grey, not near-black/white, visible
export function isPinkish(c) {
  if (!c || c.a < 0.05) return false;
  const { h, s, l } = toHsl(c);
  const chroma = (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / 255;
  return h >= 270 && h <= 345 && s > 0.25 && chroma > 0.08 && l > 0.06 && l < 0.97;
}
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
export const luminance = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
// alpha-composite fg over an opaque bg
export const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });

// ---------- images ----------
// width/height from the header bytes of a JPEG, PNG or WebP buffer
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let p = 2;
    while (p + 9 < buf.length) {
      if (buf[p] !== 0xff) { p++; continue; }
      const marker = buf[p + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue; }
      const len = buf.readUInt16BE(p + 2);
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: 'jpeg', height: buf.readUInt16BE(p + 5), width: buf.readUInt16BE(p + 7) };
      }
      p += 2 + len;
    }
    return null;
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const fmt = buf.toString('ascii', 12, 16);
    if (fmt === 'VP8X') return { type: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (fmt === 'VP8 ') return { type: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (fmt === 'VP8L') { const b = buf.readUInt32LE(21); return { type: 'webp', width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
  }
  return null;
}
// list metadata blocks that can carry camera/GPS/personal data: JPEG APP1 (Exif / XMP), APP13 (IPTC), COM;
// PNG eXIf, tEXt, zTXt, iTXt; WebP EXIF, XMP chunks. Returns [{kind, bytes, gps?}]
export function imageMetadata(buf) {
  const out = [];
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let p = 2;
    while (p + 4 < buf.length) {
      if (buf[p] !== 0xff) { p++; continue; }
      const marker = buf[p + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) { p += marker === 0xff ? 1 : 2; continue; }
      if (marker === 0xda || marker === 0xd9) break; // start of scan: no more metadata segments
      const len = buf.readUInt16BE(p + 2);
      const seg = buf.subarray(p + 4, p + 2 + len);
      if (marker === 0xe1 && seg.toString('ascii', 0, 4) === 'Exif') out.push({ kind: 'jpeg APP1 Exif', bytes: len, gps: exifHasGps(seg.subarray(6)) });
      else if (marker === 0xe1 && seg.toString('ascii', 0, 28).startsWith('http://ns.adobe.com/xap/1.0/')) out.push({ kind: 'jpeg APP1 XMP', bytes: len });
      else if (marker === 0xed) out.push({ kind: 'jpeg APP13 IPTC/Photoshop', bytes: len });
      else if (marker === 0xfe) out.push({ kind: 'jpeg COM comment', bytes: len, text: seg.toString('latin1').slice(0, 60) });
      p += 2 + len;
    }
  } else if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
    let p = 8;
    while (p + 8 <= buf.length) {
      const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
      if (['eXIf', 'tEXt', 'zTXt', 'iTXt'].includes(type)) out.push({ kind: 'png ' + type, bytes: len, ...(type === 'eXIf' ? { gps: exifHasGps(buf.subarray(p + 8, p + 8 + len)) } : { text: buf.toString('latin1', p + 8, p + 8 + Math.min(len, 60)) }) });
      if (type === 'IEND') break;
      p += 12 + len;
    }
  } else if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    let p = 12;
    while (p + 8 <= buf.length) {
      const type = buf.toString('ascii', p, p + 4), len = buf.readUInt32LE(p + 4);
      if (type === 'EXIF') out.push({ kind: 'webp EXIF', bytes: len, gps: exifHasGps(buf.subarray(p + 8, p + 8 + len)) });
      if (type === 'XMP ') out.push({ kind: 'webp XMP', bytes: len });
      p += 8 + len + (len & 1);
    }
  }
  return out;
}
// TIFF/Exif block: does IFD0 contain the GPS IFD pointer tag 0x8825?
export function exifHasGps(tiff) {
  try {
    if (tiff.toString('ascii', 0, 4) === 'Exif') tiff = tiff.subarray(6);
    const le = tiff.toString('ascii', 0, 2) === 'II';
    const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o)), u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const ifd = u32(4), n = u16(ifd);
    for (let k = 0; k < n; k++) if (u16(ifd + 2 + k * 12) === 0x8825) return true;
    return false;
  } catch { return null; }
}

// ---------- privacy ----------
// Phone numbers: Korean (010-1234-5678, +82 10 ...), Indian (+91 98xxxxxxxx), generic international (+CC ...).
// Deliberately requires a phone-like shape so DOIs, ISBNs, dates, years and page ranges do not match.
export const PHONE_PATTERNS = [
  { name: 'Korean mobile/landline', re: /(?<![\w./-])(?:\+82[\s.-]?|0)(?:1[016789]|2|[3-6][1-5])[\s.)-]?\d{3,4}[\s.-]\d{4}(?![\w./-])/g },
  { name: 'Indian mobile', re: /(?<![\w./-])(?:\+91[\s.-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\w./-])/g },
  { name: 'International +CC', re: /(?<![\w/])\+\d{1,3}[\s.-]\(?\d{1,4}\)?[\s.-]\d{2,4}[\s.-]\d{3,4}(?![\w/])/g },
];
export function findPhones(text) {
  const hits = [];
  for (const { name, re } of PHONE_PATTERNS) for (const m of text.matchAll(re)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 13) continue;
    hits.push({ name, match: m[0], index: m.index });
  }
  return hits;
}
export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export function findEmails(text) {
  return [...text.matchAll(EMAIL_RE)].map((m) => m[0]).filter((e) => !/\.(png|jpe?g|gif|svg|webp|css|js)$/i.test(e) && !/^[\d.]+@/.test(e));
}

// ---------- CSP ----------
export const sha256 = (t) => "'sha256-" + createHash('sha256').update(t.replace(/\r\n/g, '\n').replace(/\r/g, '\n'), 'utf8').digest('base64') + "'";
const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
  e = e.toLowerCase();
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
});
// Port of scratchpad verify_hashes.py: every inline script body and every on*="" handler must be hashed in the page CSP.
export function cspProblems(html) {
  const problems = [];
  const m = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html);
  if (!m) return { csp: null, needed: 0, problems: ['no CSP meta tag'] };
  const csp = m[1];
  if (csp.includes('__CSP_INLINE_HASHES__')) problems.push('placeholder __CSP_INLINE_HASHES__ left in CSP');
  const need = new Set();
  for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, body] = s;
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const t = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
    if (t && !['text/javascript', 'application/javascript', 'module'].includes(t[1].toLowerCase())) continue;
    need.add(sha256(body));
  }
  let handlers = 0;
  for (const h of html.matchAll(/\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    handlers++; need.add(sha256(decodeEntities(h[1] ?? h[2])));
  }
  if (handlers && !csp.includes("'unsafe-hashes'")) problems.push("inline handlers present but no 'unsafe-hashes'");
  const missing = [...need].filter((x) => !csp.includes(x));
  if (missing.length) problems.push('missing hashes: ' + missing.join(' '));
  return { csp, needed: need.size, handlers, problems };
}
