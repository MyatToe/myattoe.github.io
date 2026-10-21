// Small BibTeX reader (no dependencies): enough for _bibliography/papers.bib.
// Returns [{ type, key, fields: { name: value }, line }]. Values keep inner braces stripped.
export function parseBib(src) {
  const entries = [];
  const errors = [];
  let i = 0;
  const lineAt = (pos) => src.slice(0, pos).split('\n').length;
  while (true) {
    const at = src.indexOf('@', i);
    if (at < 0) break;
    const m = /^@([A-Za-z]+)\s*([{(])/.exec(src.slice(at));
    if (!m) { i = at + 1; continue; }
    const type = m[1].toLowerCase();
    let p = at + m[0].length;
    if (['comment', 'preamble', 'string'].includes(type)) { i = skipGroup(src, p - 1); continue; }
    const comma = src.indexOf(',', p);
    if (comma < 0) { errors.push(`line ${lineAt(at)}: entry without key`); break; }
    const key = src.slice(p, comma).trim();
    p = comma + 1;
    const fields = {};
    const end = skipGroup(src, at + m[0].length - 1);
    if (end < 0) { errors.push(`line ${lineAt(at)}: unbalanced braces in ${key}`); break; }
    const body = src.slice(p, end - 1);
    let j = 0;
    while (j < body.length) {
      const fm = /^\s*([A-Za-z_][\w-]*)\s*=\s*/.exec(body.slice(j));
      if (!fm) { if (body.slice(j).trim().replace(/^,/, '').trim()) errors.push(`${key}: cannot parse near "${body.slice(j, j + 30).trim()}"`); break; }
      j += fm[0].length;
      let val;
      if (body[j] === '{') { const e = skipGroup(body, j); if (e < 0) { errors.push(`${key}: unbalanced field ${fm[1]}`); break; } val = body.slice(j + 1, e - 1); j = e; }
      else if (body[j] === '"') { const e = body.indexOf('"', j + 1); val = body.slice(j + 1, e); j = e + 1; }
      else { const e = /^[^,\s]*/.exec(body.slice(j))[0]; val = e; j += e.length; }
      fields[fm[1].toLowerCase()] = val.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
      const c = /^\s*,?/.exec(body.slice(j)); j += c[0].length;
    }
    entries.push({ type, key, fields, line: lineAt(at) });
    i = end;
  }
  return { entries, errors };
}

// returns the index just after the matching close of the bracket at src[open]
function skipGroup(src, open) {
  const o = src[open], c = o === '(' ? ')' : '}';
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '\\') { k++; continue; }
    if (src[k] === o) depth++;
    else if (src[k] === c) { depth--; if (depth === 0) return k + 1; }
  }
  return -1;
}

export const splitAuthors = (a) => a.split(/\s+and\s+/).map((s) => s.trim()).filter(Boolean);
