// Unit: _bibliography/papers.bib parses, has the required fields, unique keys, the owner in every author list,
// and every program/url/html/pdf/doi link answers. Link results are written to tests/unit/bib-links.json.
// Network policy: 403/405/429/5xx/timeouts are REPORTED but do not fail (many publisher and society sites block
// bots); only DNS failures and 404/410 fail. Set OFFLINE=1 to skip the link test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBib, splitAuthors } from '../lib/bibtex.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const src = readFileSync(join(REPO, '_bibliography', 'papers.bib'), 'utf8').replace(/^---[\s\S]*?---/, '');
const { entries, errors } = parseBib(src);
const OWNER = /^(Toe,\s*Myat|Myat\s+Toe|Toe,\s*M\.?)$/;
const REQUIRED = { article: ['title', 'author', 'year', 'journal'], inproceedings: ['title', 'author', 'year', 'booktitle'],
  incollection: ['title', 'author', 'year', 'booktitle'], book: ['title', 'author', 'year', 'publisher'], phdthesis: ['title', 'author', 'year', 'school'],
  mastersthesis: ['title', 'author', 'year', 'school'], misc: ['title', 'author', 'year'], techreport: ['title', 'author', 'year', 'institution'] };

test('papers.bib parses without errors', (t) => {
  t.diagnostic(`${entries.length} entries: ` + entries.map((e) => `${e.type}:${e.key}`).join(', '));
  assert.deepEqual(errors, []);
  assert.ok(entries.length >= 1);
});

test('papers.bib keys are unique', () => {
  const seen = new Map();
  for (const e of entries) { assert.ok(!seen.has(e.key), `duplicate key ${e.key} (lines ${seen.get(e.key)} and ${e.line})`); seen.set(e.key, e.line); }
});

for (const e of entries) {
  test(`papers.bib ${e.key}: required fields for @${e.type}`, () => {
    const req = REQUIRED[e.type];
    assert.ok(req, `unknown entry type @${e.type}`);
    for (const f of req) assert.ok(e.fields[f], `missing ${f}`);
    assert.match(e.fields.year, /^(19|20)\d\d$/, 'year is four digits');
  });
  test(`papers.bib ${e.key}: owner "Toe, Myat" in the author list`, () => {
    const authors = splitAuthors(e.fields.author || '');
    const n = authors.filter((a) => OWNER.test(a)).length;
    assert.equal(n, 1, `owner appears ${n} times in: ${authors.join(' | ')}`);
  });
}

test('papers.bib: 6 KSAS/SASE conference papers + Automatica article', () => {
  const conf = entries.filter((e) => e.type === 'inproceedings' && /KSAS|SASE/.test(e.fields.booktitle));
  assert.ok(conf.length >= 6, `found ${conf.length} KSAS/SASE inproceedings`);
  assert.ok(conf.every((e) => e.fields.html), 'every conference paper links its official program (html=)');
  assert.ok(entries.some((e) => e.type === 'article' && /Automatica/.test(e.fields.journal)), 'Automatica article present');
});

// ---------- links ----------
const links = [];
for (const e of entries) for (const f of ['html', 'url', 'pdf', 'program', 'website', 'code']) {
  if (e.fields[f] && /^https?:\/\//.test(e.fields[f])) links.push({ key: e.key, field: f, url: e.fields[f] });
}
for (const e of entries) if (e.fields.doi) links.push({ key: e.key, field: 'doi', url: 'https://doi.org/' + e.fields.doi });

async function probe(url) {
  const UA = 'Mozilla/5.0 (link check for myattoe.github.io tests)';
  const one = async (method) => {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(url, { method, redirect: 'follow', signal: ac.signal, headers: { 'User-Agent': UA, ...(method === 'GET' ? { Range: 'bytes=0-1023' } : {}) } });
      try { await r.body?.cancel(); } catch { /* ignore */ }
      return { status: r.status, finalUrl: r.url, method };
    } finally { clearTimeout(tm); }
  };
  try {
    let r = await one('HEAD');
    if (r.status >= 400) { try { r = await one('GET'); } catch { /* keep HEAD answer */ } }
    return r;
  } catch (err) {
    const code = err?.cause?.code || err?.name || 'error';
    return { status: null, error: code + (err?.cause?.message ? ': ' + err.cause.message : ''), method: 'HEAD' };
  }
}
const verdict = (r) => {
  if (r.status && r.status < 400) return 'ok';
  if (r.status === 404 || r.status === 410) return 'fail';
  if (r.error && /ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(r.error)) return 'fail';
  return 'reported'; // 401/403/405/429/5xx, timeouts, TLS quirks: site blocks bots; check by hand
};

test('papers.bib links answer (HEAD, fallback GET)', { skip: process.env.OFFLINE ? 'OFFLINE=1' : false, timeout: 180000 }, async (t) => {
  const out = await Promise.all(links.map(async (l) => { const r = await probe(l.url); return { ...l, ...r, verdict: verdict(r) }; }));
  for (const r of out) t.diagnostic(`${r.verdict.toUpperCase().padEnd(8)} ${String(r.status ?? r.error).padEnd(6)} ${r.method} ${r.key}.${r.field} ${r.url}`);
  writeFileSync(join(HERE, 'bib-links.json'), JSON.stringify({ date: new Date().toISOString(), links: out }, null, 2));
  const bad = out.filter((r) => r.verdict === 'fail');
  assert.deepEqual(bad.map((r) => `${r.key}.${r.field} ${r.status ?? r.error} ${r.url}`), []);
});
