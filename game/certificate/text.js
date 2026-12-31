// Flight certificate: text helpers (pure: no DOM, no canvas, no storage; unit-tested in tests/unit/game_certificate.test.mjs).
//
//   cleanName(raw)                      what a visitor typed -> a string that is safe to DRAW and to put in a link:
//                                       trimmed, whitespace collapsed, control / format / bidi-override characters
//                                       removed, at most NAME_MAX code points, never cut inside a grapheme.
//   graphemes(text)                     user-perceived characters (a Korean syllable, a Burmese cluster, an emoji
//                                       sequence each count as one)
//   fitText(measure, text, maxWidth, …) shrink the font size until the text fits; ellipsis at the smallest size
//   wrapLines(measure, text, …)         word wrap with a line limit (ellipsis on the last line)
//
// A cleaned name is still plain text typed by a stranger. The caller only ever draws it with canvas fillText or
// sets it with textContent; it is never used as HTML.

export const NAME_MAX = 40;        // code points
const INPUT_MAX = 2048;            // longer input is cut before any work is done on it

let segmenter = null;
try { if (typeof Intl !== 'undefined' && Intl.Segmenter) segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (e) { segmenter = null; }

export function graphemes(text) {
  const s = String(text);
  if (segmenter) return Array.from(segmenter.segment(s), (x) => x.segment);
  // fallback (very old browsers): code points, with joiners, variation selectors and combining marks kept on their base
  const out = [];
  for (const ch of s) {
    const joinPrev = out.length && (/^[‌‍︎️\p{M}]$/u.test(ch) || out[out.length - 1].endsWith('‍'));
    if (joinPrev) out[out.length - 1] += ch; else out.push(ch);
  }
  return out;
}

export function cleanName(raw, max = NAME_MAX) {
  if (typeof raw !== 'string') return '';
  let s = raw.length > INPUT_MAX ? raw.slice(0, INPUT_MAX) : raw;
  s = s.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');                      // control characters, line and paragraph separators
  // format characters (bidi overrides and isolates, direction marks, zero-width space, BOM, soft hyphen, tag
  // characters), private-use characters, lone surrogates, replacement characters. The two joiners stay: emoji
  // sequences and several scripts need them.
  s = s.replace(/[\p{Cf}\p{Co}\p{Cs}￼�]/gu, (c) => (c === '‍' || c === '‌' ? c : ''));
  s = s.normalize('NFC');
  s = s.replace(/(\p{M}{6})\p{M}+/gu, '$1');                         // stacked combining marks ("zalgo") cannot grow tall
  s = s.replace(/\s+/gu, ' ');
  const tidy = (t) => t.replace(/^[\s‌‍\p{M}]+/u, '').replace(/[\s‌‍]+$/u, '');
  s = tidy(s);
  let out = '', n = 0;
  for (const g of graphemes(s)) {
    const len = Array.from(g).length;
    if (n + len > max) break;
    out += g; n += len;
  }
  return tidy(out);
}

// measure(text, sizePx) -> width in px. Returns { text, size, truncated }.
export function fitText(measure, text, maxWidth, { max = 48, min = 20, step = 2 } = {}) {
  const t = String(text);
  for (let size = max; size > min; size -= step) if (measure(t, size) <= maxWidth) return { text: t, size, truncated: false };
  if (measure(t, min) <= maxWidth) return { text: t, size: min, truncated: false };
  const g = graphemes(t);
  while (g.length > 1) {
    g.pop();
    const cut = g.join('').replace(/[\s‌‍]+$/u, '') + '…';
    if (measure(cut, min) <= maxWidth) return { text: cut, size: min, truncated: true };
  }
  return { text: '…', size: min, truncated: true };
}

// Word wrap at a fixed size. A word wider than the line is broken between graphemes. Returns an array of lines
// (at most maxLines; the last one ends with an ellipsis when text was left over).
export function wrapLines(measure, text, maxWidth, size, maxLines = 3) {
  const words = String(text).split(/\s+/u).filter(Boolean);
  const lines = [];
  let line = '';
  const push = (l) => { lines.push(l); };
  for (const word of words) {
    const tryLine = line ? line + ' ' + word : word;
    if (measure(tryLine, size) <= maxWidth) { line = tryLine; continue; }
    if (line) { push(line); line = ''; }
    if (measure(word, size) <= maxWidth) { line = word; continue; }
    for (const g of graphemes(word)) {                                 // one very long word
      if (line && measure(line + g, size) > maxWidth) { push(line); line = ''; }
      line += g;
    }
  }
  if (line) push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = fitText(measure, kept[maxLines - 1] + ' …', maxWidth, { max: size, min: size });
  kept[maxLines - 1] = last.truncated ? last.text : kept[maxLines - 1] + ' …';
  return kept;
}
