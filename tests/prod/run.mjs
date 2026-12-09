// Production-readiness checks on the built site (static analysis + headless Chrome for rendered checks).
//   node tests/prod/run.mjs [siteDir]
// siteDir: argument, else SITE_DIR env, else <repo>/_site_test (build it first: node tests/build.mjs).
// Output: tests/prod/results.json (+ tests/prod/measurements.json with the numbers for TEST_REPORT.md).
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve, relative, extname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { suite, ok } from '../lib/harness.mjs';
import { serve } from '../lib/serve.mjs';
import { launch, sleep } from '../lib/cdp.mjs';
import { cspProblems, imageSize, imageMetadata, findPhones, findEmails, parseColor, contrast, over } from '../lib/checks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const SITE = resolve(process.argv[2] || process.env.SITE_DIR || join(REPO, '_site_test'));
if (!existsSync(join(SITE, 'index.html'))) { console.error(`No build at ${SITE}. Run: node tests/build.mjs`); process.exit(2); }
const ORIGIN = 'https://myattoe.github.io';
const OWNER_EMAILS = ['myattow92@konkuk.ac.kr']; // university address: allowed
const S = suite('prod', HERE);
const M = {}; // measurements

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(SITE);
const rel = (p) => '/' + relative(SITE, p).split('\\').join('/');
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const html = Object.fromEntries(htmlFiles.map((f) => [rel(f), readFileSync(f, 'utf8')]));
const pageUrl = (r) => r.replace(/index\.html$/, '');
M.pages = Object.keys(html).map(pageUrl);
const entity = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
  e = e.toLowerCase(); if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e]; });
const pct = (s) => { try { return decodeURIComponent(s); } catch { return s.replace(/%([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))); } };
const noScripts = (h) => h.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
const tags = (h, name) => [...noScripts(h).matchAll(new RegExp(`<${name}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi'))].map((m) => m[1]);
const attr = (a, n) => { const m = new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>"']+))`, 'i').exec(a); return m ? entity(m[1] ?? m[2] ?? m[3]) : null; };

// Links to the 3D page and the flying game (`fwmav_pages` in _config.yml): two pages on the same host that are not part
// of this build. FWMAV_PAGES=true|false says how the tested build was made when it did not use _config.yml alone.
const PAGES = (() => {
  const blk = /^fwmav_pages:[ \t]*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(readFileSync(join(REPO, '_config.yml'), 'utf8'))?.[1] || '';
  const base = (/^[ \t]+base:[ \t]*["']?([^\s"'#]+)/m.exec(blk)?.[1] || '/fwmav').replace(/\/+$/, '');
  const on = process.env.FWMAV_PAGES ? process.env.FWMAV_PAGES === 'true' : /^[ \t]+enabled:[ \t]*true[ \t]*(#.*)?\r?$/m.test(blk);
  return { on, base, targets: [`${base}/scroll/`, `${base}/game/`] };
})();
// what a built page says about the two pages: the link rows and every href below the base folder
const pagesLinks = (h) => ({ rows: (h.match(/<nav[^>]*class="?fwmav-pages\b/g) || []).length,
  links: tags(h, 'a').map((a) => ({ href: attr(a, 'href') || '', target: attr(a, 'target'), rel: attr(a, 'rel') })).filter((a) => a.href === PAGES.base || a.href.startsWith(PAGES.base + '/')) });

// ------------------------------------------------------------- internal links + anchors
const idsOf = {};
const ids = (r) => (idsOf[r] ??= new Set([...noScripts(html[r]).matchAll(/\s(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>"']+))/gi)].map((m) => entity(m[1] ?? m[2] ?? m[3]))));
function resolveLocal(path) {
  path = pct(path.split('?')[0]);
  const f = join(SITE, path);
  if (path.endsWith('/')) return existsSync(join(f, 'index.html')) ? rel(join(f, 'index.html')) : null;
  if (existsSync(f) && statSync(f).isFile()) return rel(f);
  if (existsSync(join(f, 'index.html'))) return rel(join(f, 'index.html'));
  if (existsSync(f + '.html')) return rel(f + '.html');
  return null;
}
{
  let internal = 0, anchors = 0, external = 0, outside = 0; const broken = [], badAnchors = [], extHosts = new Map(), httpLinks = new Set();
  for (const [r, h] of Object.entries(html)) {
    const base = ORIGIN + pageUrl(r);
    const refs = [];
    for (const n of ['a', 'link', 'img', 'script', 'source', 'iframe', 'form', 'video', 'audio']) for (const a of tags(h, n)) {
      for (const at of ['href', 'src', 'action']) { const v = attr(a, at); if (v !== null) refs.push({ tag: n, v }); }
      const ss = attr(a, 'srcset'); if (ss) for (const part of ss.split(',')) refs.push({ tag: n, v: part.trim().split(/\s+/)[0] });
    }
    for (const { tag, v } of refs) {
      if (!v || /^(mailto:|tel:|javascript:|data:|blob:|#$)/i.test(v)) continue;
      let u; try { u = new URL(v, base); } catch { broken.push(`${pageUrl(r)} -> ${v} (unparseable)`); continue; }
      if (u.origin !== ORIGIN) {
        if (/^https?:$/.test(u.protocol)) { external++; extHosts.set(u.host, (extHosts.get(u.host) || 0) + 1); if (u.protocol === 'http:') httpLinks.add(u.href); }
        continue;
      }
      // the 3D page and the game live next to this build on the same host: only their two addresses are accepted (checked in `fwmav-pages.links`)
      if (PAGES.on && tag === 'a' && PAGES.targets.includes(u.pathname) && !u.search && !u.hash) { outside++; continue; }
      internal++;
      const target = resolveLocal(u.pathname);
      if (!target) { broken.push(`${pageUrl(r)} -> ${v}`); continue; }
      if (u.hash && u.hash.length > 1 && target.endsWith('.html')) {
        anchors++;
        const id = pct(u.hash.slice(1));
        if (!ids(target).has(id)) badAnchors.push(`${pageUrl(r)} -> ${v}`);
      }
    }
  }
  M.links = { internal, anchors, external, externalHosts: Object.fromEntries([...extHosts].sort((a, b) => b[1] - a[1])), httpLinks: [...httpLinks] };
  await S.check('links.internal', 'Every same-site href/src/srcset in every HTML page resolves to a file in the build', () =>
    ok(!broken.length, `${internal} same-site references on ${htmlFiles.length} pages${outside ? ` (plus ${outside} links to the 3D page and the game, which are not in this build)` : ''}; ${broken.length} broken${broken.length ? ': ' + [...new Set(broken)].slice(0, 8).join(' || ') : ''}`, { broken }));
  await S.check('links.anchors', 'Every #fragment points to an existing id on the target page', () =>
    ok(!badAnchors.length, `${anchors} fragment links; ${badAnchors.length} missing${badAnchors.length ? ': ' + [...new Set(badAnchors)].slice(0, 8).join(' || ') : ''}`, { badAnchors }));
  await S.check('links.external.http', 'External links that use plain http:// (report only)', () =>
    ({ ok: true, detail: `${external} external links to ${extHosts.size} hosts; http:// links: ${[...httpLinks].join(', ') || 'none'}` }));
  // sitemap + feed
  const sm = existsSync(join(SITE, 'sitemap.xml')) ? readFileSync(join(SITE, 'sitemap.xml'), 'utf8') : '';
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const missing = locs.filter((l) => !l.startsWith(ORIGIN) || !resolveLocal(new URL(l).pathname));
  M.sitemap = { urls: locs.length };
  await S.check('links.sitemap', 'sitemap.xml lists only https://myattoe.github.io URLs that exist in the build', () =>
    ok(locs.length > 0 && !missing.length, `${locs.length} URLs; missing: ${missing.join(', ') || 'none'}`));
}

// ------------------------------------------------------------- rel=noopener noreferrer
{
  const bad = []; let n = 0;
  for (const [r, h] of Object.entries(html)) for (const a of tags(h, 'a')) {
    const href = attr(a, 'href'); if (!href) continue;
    let u; try { u = new URL(href, ORIGIN + pageUrl(r)); } catch { continue; }
    const ext = /^https?:$/.test(u.protocol) && u.origin !== ORIGIN, blank = (attr(a, 'target') || '').toLowerCase() === '_blank';
    if (!ext && !blank) continue;
    n++;
    const relv = (attr(a, 'rel') || '').toLowerCase().split(/\s+/);
    if (!relv.includes('noopener') || !relv.includes('noreferrer')) bad.push(`${pageUrl(r)}: ${href} rel="${relv.join(' ')}"`);
  }
  M.relChecked = n;
  await S.check('links.rel', 'Every external or target=_blank link has rel containing noopener and noreferrer', () =>
    ok(!bad.length, `${n} links checked; ${bad.length} without both${bad.length ? ': ' + [...new Set(bad)].slice(0, 8).join(' || ') : ''}`, { bad }));
}

// ------------------------------------------------------------- CSP
{
  const probs = [], weak = []; let hashes = 0, handlers = 0;
  for (const [r, h] of Object.entries(html)) {
    const c = cspProblems(h); hashes += c.needed || 0; handlers += c.handlers || 0;
    if (c.problems.length) probs.push(`${pageUrl(r)}: ${c.problems.join('; ')}`);
    const sc = /script-src([^;]*)/.exec(c.csp || '')?.[1] || '';
    if (/'unsafe-inline'|'unsafe-eval'/.test(sc)) weak.push(pageUrl(r));
    if (!/default-src 'none'|default-src 'self'/.test(c.csp || '') || !/object-src 'none'/.test(c.csp || '') || !/base-uri 'self'/.test(c.csp || '')) weak.push(pageUrl(r) + ' (default-src/object-src/base-uri)');
  }
  M.csp = { pages: htmlFiles.length, inlineHashesNeeded: hashes, inlineHandlers: handlers };
  await S.check('csp.hashes', 'Every inline script and on*= handler hash is in the page CSP; no __CSP_INLINE_HASHES__ placeholder left', () =>
    ok(!probs.length, `${htmlFiles.length} pages, ${hashes} inline hashes needed (${handlers} handlers); problems: ${probs.length}${probs.length ? ': ' + probs.slice(0, 4).join(' || ') : ''}`));
  await S.check('csp.strict', "script-src has no 'unsafe-inline'/'unsafe-eval'; default-src, object-src 'none' and base-uri 'self' set", () =>
    ok(!weak.length, weak.length ? weak.join(', ') : 'all pages'));
  const ref = Object.entries(html).filter(([, h]) => !/<meta name="referrer" content="strict-origin-when-cross-origin"/.test(h)).map(([r]) => pageUrl(r));
  await S.check('csp.referrer', 'Every page sets <meta name="referrer" content="strict-origin-when-cross-origin">', () => ok(!ref.length, ref.length ? 'missing on ' + ref.join(', ') : `${htmlFiles.length} pages`));
}

// ------------------------------------------------------------- Subresource Integrity on CDN assets
{
  let n = 0; const bad = new Set();
  for (const [r, h] of Object.entries(html)) for (const [name, at] of [['script', 'src'], ['link', 'href']]) for (const a of tags(h, name)) {
    const u = attr(a, at); if (!u || !/^https:\/\/cdn\.jsdelivr\.net\//.test(u)) continue;
    if (name === 'link' && !/stylesheet|modulepreload|preload/.test(attr(a, 'rel') || '')) continue;
    n++;
    if (!/^sha(256|384|512)-/.test(attr(a, 'integrity') || '') || (attr(a, 'crossorigin') || '') !== 'anonymous') bad.add(u);
  }
  M.sri = { checked: n, missing: [...bad] };
  await S.check('sri.cdn', 'Every jsDelivr <script>/<link rel=stylesheet> has an integrity hash and crossorigin="anonymous"', () =>
    ok(n > 0 && !bad.size, `${n} CDN references; without SRI: ${[...bad].join(', ') || 'none'}`));
}

// ------------------------------------------------------------- robots / llms / JSON-LD / OG
{
  const robots = existsSync(join(SITE, 'robots.txt')) ? readFileSync(join(SITE, 'robots.txt'), 'utf8') : null;
  await S.check('seo.robots', 'robots.txt exists, allows crawling and has a Sitemap: line pointing to an existing sitemap.xml', () =>
    ok(robots && /^Sitemap:\s*https:\/\/myattoe\.github\.io\/sitemap\.xml\s*$/m.test(robots) && existsSync(join(SITE, 'sitemap.xml')) && !/^Disallow:\s*\/\s*$/m.test(robots),
      robots ? `${robots.split('\n').filter((l) => /^User-agent:/i.test(l)).length} user-agents; ${(/^Sitemap:.*$/m.exec(robots) || ['no Sitemap line'])[0]}` : 'missing'));
  const llms = existsSync(join(SITE, 'llms.txt')) ? readFileSync(join(SITE, 'llms.txt'), 'utf8') : null;
  await S.check('seo.llms', 'llms.txt exists, starts with "# Myat Toe", has a summary and links to the main pages', () =>
    ok(llms && /^# Myat Toe/.test(llms) && /^> /m.test(llms) && /publications/.test(llms) && /cv/.test(llms), llms ? `${llms.length} bytes, ${(llms.match(/https?:\/\//g) || []).length} links` : 'missing'));
  const blocks = [...html['/index.html'].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let person = null; const parseErr = [];
  for (const b of blocks) { try { const j = JSON.parse(b); for (const x of [j, ...(j['@graph'] || [])]) if (x['@type'] === 'Person') person = x; } catch (e) { parseErr.push(e.message); } }
  M.jsonld = person;
  await S.check('seo.jsonld', 'Home page JSON-LD parses; a Person block has name "Myat Toe", url, and sameAs profile URLs', () =>
    ok(!parseErr.length && person && person.name === 'Myat Toe' && person.url === ORIGIN + '/' && Array.isArray(person.sameAs) && person.sameAs.length >= 2 && person.sameAs.every((u) => /^https:\/\//.test(u)),
      `${blocks.length} JSON-LD blocks${parseErr.length ? ', parse errors: ' + parseErr.join('; ') : ''}; Person: ${person ? `${person.name}, ${person.url}, sameAs ${person.sameAs?.length}: ${person.sameAs?.join(' ')}` : 'none'}`));
  const allLd = Object.entries(html).flatMap(([r, h]) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => [r, m[1]]));
  const ldBad = allLd.filter(([, b]) => { try { JSON.parse(b); return false; } catch { return true; } }).map(([r]) => pageUrl(r));
  await S.check('seo.jsonld.all', 'Every JSON-LD block on every page is valid JSON', () => ok(!ldBad.length, `${allLd.length} blocks; invalid on: ${ldBad.join(', ') || 'none'}`));
  const ogs = Object.entries(html).map(([r, h]) => ({ r, img: /<meta property="og:image" content="([^"]+)"/.exec(h)?.[1], title: /<meta property="og:title" content="([^"]+)"/.exec(h)?.[1], desc: /<meta property="og:description"/.test(h), tw: /<meta name="twitter:card"/.test(h) }));
  const ogImgs = [...new Set(ogs.map((o) => o.img).filter(Boolean))];
  const dims = ogImgs.map((u) => { const p = new URL(u, ORIGIN).pathname; const f = join(SITE, p); return { url: u, exists: existsSync(f), ...(existsSync(f) ? imageSize(readFileSync(f)) : {}), bytes: existsSync(f) ? statSync(f).size : 0 }; });
  M.og = { images: dims, pagesWithOg: ogs.filter((o) => o.img).length };
  const noOg = ogs.filter((o) => !o.img || !o.title || !o.desc).map((o) => pageUrl(o.r));
  await S.check('seo.og', 'Every page has og:title, og:description, og:image; image exists in the build and is about 1200x630', () =>
    ok(!noOg.length && dims.length && dims.every((d) => d.exists && d.url.startsWith(ORIGIN) && Math.abs(d.width - 1200) <= 60 && Math.abs(d.height - 630) <= 32),
      `${ogs.length - noOg.length}/${ogs.length} pages complete${noOg.length ? ' (missing on ' + noOg.join(', ') + ')' : ''}; images: ${dims.map((d) => `${d.url} ${d.width}x${d.height} ${Math.round(d.bytes / 1024)} KB`).join('; ')}; twitter:card on ${ogs.filter((o) => o.tw).length} pages`));
}

// ------------------------------------------------------------- privacy: phones, emails
{
  const textFiles = files.filter((f) => ['.html', '.xml', '.txt', '.json', '.webmanifest', '.bib', '.md'].includes(extname(f).toLowerCase()) && !/\.map$/.test(f));
  const phones = [], emails = new Map(), gmail = [], mailtos = new Map(), tel = [];
  for (const f of textFiles) {
    const raw = readFileSync(f, 'utf8');
    const dec = entity(pct(raw));
    for (const m of raw.matchAll(/href\s*=\s*"mailto:([^"]+)"/gi)) mailtos.set(entity(pct(m[1])), rel(f));
    if (/href\s*=\s*"tel:/i.test(raw)) tel.push(rel(f));
    if (/gmail\.com/i.test(dec)) gmail.push(rel(f));
    for (const e of findEmails(dec)) { if (!emails.has(e.toLowerCase())) emails.set(e.toLowerCase(), new Set()); emails.get(e.toLowerCase()).add(rel(f)); }
    const text = f.endsWith('.html') ? entity(noScripts(raw).replace(/<[^>]+>/g, ' ')) : dec;
    for (const p of findPhones(text)) phones.push(`${rel(f)}: "${p.match}" (${p.name}) ...${text.slice(Math.max(0, p.index - 40), p.index + 40).replace(/\s+/g, ' ')}...`);
  }
  const otherEmails = [...emails.keys()].filter((e) => !OWNER_EMAILS.includes(e));
  M.privacy = { filesScanned: textFiles.length, emails: Object.fromEntries([...emails].map(([e, s]) => [e, [...s].length + ' files'])), mailtos: Object.fromEntries(mailtos), phones };
  await S.check('privacy.phone', 'No phone numbers (Korean / Indian / international formats) in any text file of the build, no tel: links', () =>
    ok(!phones.length && !tel.length, `${textFiles.length} files scanned; ${phones.length} phone-like matches${phones.length ? ': ' + phones.slice(0, 4).join(' || ') : ''}; tel: links ${tel.length}`));
  await S.check('privacy.gmail', 'No @gmail.com anywhere in the build (plain, percent- or entity-encoded)', () => ok(!gmail.length, gmail.length ? gmail.join(', ') : `${textFiles.length} files clean`));
  await S.check('privacy.emails', `Only the owner's university address appears (${OWNER_EMAILS.join(', ')}); no other people's emails`, () =>
    ok(!otherEmails.length, `addresses found: ${[...emails].map(([e, s]) => `${e} (${s.size} files)`).join(', ') || 'none'}; mailto: hrefs decode to: ${[...mailtos.keys()].join(', ') || 'none'}`));
  const js = files.filter((f) => /\.(js|css)$/.test(f));
  const jsEmails = new Set(); for (const f of js) for (const e of findEmails(readFileSync(f, 'utf8'))) jsEmails.add(e);
  await S.check('privacy.emails.vendor', 'Email addresses inside bundled JS/CSS (third-party licence headers; report only)', () =>
    ({ ok: true, detail: `${js.length} JS/CSS files; ${jsEmails.size} addresses${jsEmails.size ? ': ' + [...jsEmails].slice(0, 6).join(', ') : ''}` }));
}

// ------------------------------------------------------------- image metadata (EXIF / GPS)
{
  const imgs = [...new Set([...files.filter((f) => /[\\/]assets[\\/]img[\\/]/.test(f)), ...walk(join(REPO, 'assets', 'img'))])].filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const rows = imgs.map((f) => { const b = readFileSync(f); return { file: f.startsWith(SITE) ? 'build:' + rel(f) : 'repo:/' + relative(REPO, f).split('\\').join('/'), ...imageSize(b), kb: Math.round(b.length / 1024), meta: imageMetadata(b) }; });
  M.images = rows;
  const dirty = rows.filter((r) => r.meta.length);
  await S.check('privacy.exif', 'No Exif/GPS/XMP/IPTC/text metadata in any JPEG/PNG/WebP under assets/img (repo and build)', () =>
    ok(!dirty.length, `${rows.length} images: ${rows.map((r) => `${r.file} ${r.width}x${r.height} ${r.kb} KB`).join('; ')}${dirty.length ? ' || WITH METADATA: ' + dirty.map((r) => `${r.file}: ${r.meta.map((m) => m.kind + (m.gps ? ' +GPS' : '')).join(', ')}`).join('; ') : ''}`));
}

// ------------------------------------------------------------- GitHub Actions + Dependabot
{
  const wfDir = join(REPO, '.github', 'workflows');
  const uses = walk(wfDir).filter((f) => /\.ya?ml$/.test(f)).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/^\s*-?\s*uses:\s*([^\s#]+)\s*(#.*)?$/gm)].map((m) => ({ file: relative(REPO, f), ref: m[1], comment: (m[2] || '').trim() })));
  const unpinned = uses.filter((u) => !u.ref.startsWith('./') && !u.ref.startsWith('docker://') && !/@[0-9a-f]{40}$/.test(u.ref));
  M.actions = uses;
  await S.check('ci.pinned', 'Every GitHub Action in .github/workflows is pinned to a full 40-hex commit SHA', () =>
    ok(uses.length && !unpinned.length, `${uses.length} uses: ${uses.map((u) => `${u.ref.split('@')[0]} ${u.comment}`).join(', ')}${unpinned.length ? ' || UNPINNED: ' + unpinned.map((u) => u.ref).join(', ') : ''}`));
  const wf = readFileSync(join(wfDir, 'deploy.yml'), 'utf8');
  await S.check('ci.permissions', 'deploy.yml uses least-privilege permissions (top-level {} and contents: write only on the job)', () =>
    ok(/^permissions:\s*\{\}\s*$/m.test(wf) && /contents:\s*write/.test(wf) && !/write-all/.test(wf), 'permissions: {} at top, contents: write on the deploy job'));
  const dpath = join(REPO, '.github', 'dependabot.yml');
  let eco = [];
  if (existsSync(dpath)) {
    const RUBY = existsSync('C:/Ruby33-x64/bin/ruby.exe') ? 'C:/Ruby33-x64/bin/ruby.exe' : 'ruby';
    const j = JSON.parse(execFileSync(RUBY, ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.safe_load(File.read(ARGV[0])))', dpath], { encoding: 'utf8' }));
    eco = (j.updates || []).map((u) => `${u['package-ecosystem']} ${u.directory} ${u.schedule?.interval}`);
  }
  await S.check('ci.dependabot', '.github/dependabot.yml exists (parsed with Ruby Psych) and covers github-actions and bundler', () =>
    ok(eco.some((e) => e.startsWith('github-actions')) && eco.some((e) => e.startsWith('bundler')), eco.join('; ') || 'missing'));
}

// ------------------------------------------------------------- source hygiene in the build
{
  const leaks = [];
  for (const f of ['tests', 'TEST_REPORT.md', 'EDITING_GUIDE.md', 'SECURITY.md', 'Gemfile', '.github', '_config.yml', 'README.md']) if (existsSync(join(SITE, f))) leaks.push(f);
  const comments = Object.entries(html).flatMap(([r, h]) => [...noScripts(h).matchAll(/<!--([\s\S]*?)-->/g)].map((m) => `${pageUrl(r)}: ${m[1].trim().slice(0, 60)}`)).filter((c) => !/\[if |<!\[endif\]|^\s*$/.test(c));
  await S.check('build.no-source-files', 'Build contains no test files, repo docs or config (tests/, TEST_REPORT.md, EDITING_GUIDE.md, SECURITY.md, _config.yml ...)', () =>
    ok(!leaks.length, leaks.length ? 'present: ' + leaks.join(', ') : 'none present'));
  await S.check('build.html-comments', 'HTML comments left in the built pages (report only; commit c1c1acd removed internal notes)', () =>
    ({ ok: true, detail: `${comments.length} comments${comments.length ? ': ' + [...new Set(comments.map((c) => c.split(': ').slice(1).join(': ')))].slice(0, 8).join(' | ') : ''}`, data: comments }));
}

// ------------------------------------------------------------- 3D vehicle block gate (fwmav_3d in _config.yml)
{
  // FWMAV_3D=true|false says how the tested build was made when it did not use _config.yml alone (e.g. an extra --config file)
  const on = process.env.FWMAV_3D ? process.env.FWMAV_3D === 'true' : /^fwmav_3d:\s*true\b/m.test(readFileSync(join(REPO, '_config.yml'), 'utf8'));
  const assets = files.filter((f) => /[\\/]assets[\\/]fwmav3d[\\/]/.test(f)).map(rel);
  const mentions = Object.entries(html).filter(([, h]) => /fwmav3d|three\.module|GLTFLoader|\.glb\b/i.test(h)).map(([r]) => pageUrl(r));
  const preview = html['/preview-3d/index.html'];
  const noindex = !!preview && /<meta name="?robots"? content="?noindex/i.test(preview);
  const sitemap = existsSync(join(SITE, 'sitemap.xml')) ? readFileSync(join(SITE, 'sitemap.xml'), 'utf8') : '';
  // the places that show the vehicle: home, the /projects/ card, the project page (3D on) or the drawing (3D off)
  const home = html['/index.html'] || '', cards = html['/projects/index.html'] || '', proj = html['/projects/1_fwmav_hover/index.html'] || '';
  const blocks = (h) => (h.match(/<figure[^>]*class="?fwmav3d\b/g) || []).length;
  const drawing = /<figure[^>]*class="?fwmav-hero\b[\s\S]*?<svg/.test(home), oldCaption = /hover \(illustration\)/.test(home);
  const many = Object.entries(html).filter(([, h]) => blocks(h) > 1).map(([r]) => pageUrl(r));
  const cardPic = /card-800\.webp/.test(cards) ? 'still picture of the 3D model' : /fwmav-hover\.svg/.test(cards) ? 'drawing' : 'none';
  if (on) {
    await S.check('fwmav3d.places', '3D on: home and the flapping-wing project page show the 3D block (one live view per page at most), no drawing is left on home, the project card uses the still picture of the model with its alt text', () =>
      ok(blocks(home) === 1 && !drawing && !oldCaption && blocks(proj) === 1 && !many.length && cardPic.startsWith('still') && !/fwmav-hover\.svg/.test(cards) && /alt="?3D model of the flapping-wing vehicle: a carbon frame with two membrane wings/.test(cards) && assets.some((f) => /card-800\.webp$/.test(f)),
        `home: ${blocks(home)} block, drawing ${drawing}, drawing caption ${oldCaption}; project page: ${blocks(proj)} block; pages with more than one block: ${many.join(', ') || 'none'}; card picture: ${cardPic}`));
  } else {
    await S.check('fwmav3d.places', '3D off: home shows the drawing with its caption and the project card shows the drawing thumbnail, as before', () =>
      ok(drawing && oldCaption && !blocks(home) && !blocks(proj) && cardPic === 'drawing',
        `home: drawing ${drawing}, drawing caption ${oldCaption}, ${blocks(home)} 3D block; project page: ${blocks(proj)} 3D block; card picture: ${cardPic}`));
  }
  if (on) {
    await S.check('fwmav3d.release', '3D vehicle block: must be off for a public build until the lab agrees to show the CAD model', () =>
      ({ manual: true, detail: `fwmav_3d: true (local preview): ${assets.length} files under /assets/fwmav3d/, used on: ${mentions.join(', ') || 'no page'}. Set fwmav_3d: false before publishing.` }));
    await S.check('fwmav3d.preview-hidden', 'The local preview page /preview-3d/ is not in the sitemap and asks search engines not to index it', () =>
      ok(preview && noindex && !/preview-3d/.test(sitemap), `page built: ${!!preview}; noindex: ${noindex}; in sitemap.xml: ${/preview-3d/.test(sitemap)}`));
  } else {
    await S.check('fwmav3d.release', '3D vehicle block is off: no model, no three.js, no preview page and no reference to them anywhere in the build', () =>
      ok(!assets.length && !mentions.length && !preview && !/preview-3d|fwmav3d/.test(sitemap), `files under /assets/fwmav3d/: ${assets.length}; pages that mention it: ${mentions.join(', ') || 'none'}; preview page built: ${!!preview}`));
  }
}

// ------------------------------------------------------------- links to the 3D page and the flying game (fwmav_pages in _config.yml)
{
  const WHERE = ['/index.html', '/projects/1_fwmav_hover/index.html'];
  const NAMES = [[PAGES.targets[0], '3D page'], [PAGES.targets[1], 'Flying game (illustrative)']];
  const found = Object.fromEntries(Object.entries(html).map(([r, h]) => [r, pagesLinks(h)]));
  const withAny = Object.entries(found).filter(([, f]) => f.rows || f.links.length).map(([r]) => r);
  const textOf = (h, href) => { const m = new RegExp(`<a\\b[^>]*href="?${href.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"?[^>]*>([^<]*)</a>`).exec(h); return m ? entity(m[1]).trim() : null; };
  if (PAGES.on) {
    await S.check('fwmav-pages.links', `Links on: home and the flapping-wing project page each have one row with the two links (${PAGES.targets.join(', ')}), named "3D page" and "Flying game (illustrative)", same tab; no other page links there`, () => {
      const rows = WHERE.map((r) => { const f = found[r] || { rows: 0, links: [] };
        const names = NAMES.map(([href, name]) => textOf(html[r] || '', href) === name);
        return { r, good: f.rows === 1 && f.links.length === 2 && f.links.map((l) => l.href).join() === PAGES.targets.join() && f.links.every((l) => !l.target && !l.rel) && names.every(Boolean),
          say: `${pageUrl(r)}: ${f.rows} row, links ${f.links.map((l) => l.href).join(' ') || 'none'}, names ok ${names.every(Boolean)}` }; });
      const others = withAny.filter((r) => !WHERE.includes(r)).map(pageUrl);
      return ok(rows.every((x) => x.good) && !others.length, `${rows.map((x) => x.say).join('; ')}; other pages with such links: ${others.join(', ') || 'none'}`);
    });
    await S.check('fwmav-pages.release', 'Links to the 3D page and the game: must be off for a public build until the lab agrees and the two pages are hosted', () =>
      ({ manual: true, detail: `fwmav_pages.enabled: true, base ${PAGES.base} (local preview): ${withAny.map(pageUrl).join(', ') || 'no page'} link to ${PAGES.targets.join(' and ')}. Set fwmav_pages.enabled: false before publishing, unless both pages are really public there.` }));
  } else {
    await S.check('fwmav-pages.links', 'Links off: no page of the build has the link row or any link to the 3D page or the game', () =>
      ok(!withAny.length && !Object.values(html).some((h) => /fwmav-pages/.test(h)), `pages with the row or a link below ${PAGES.base}/: ${withAny.map(pageUrl).join(', ') || 'none'}`));
  }
  // The public configuration (tests/fixtures/_config.public.yml: fwmav_3d false, fwmav_pages off) is built by tests/build.mjs into <siteDir>_public.
  const PUB = SITE + '_public';
  await S.check('public-build.clean', 'Build with both switches off (the configuration for publishing): no link to the 3D page or the game, no 3D model, no three.js, the drawing on home', () => {
    if (!existsSync(join(PUB, 'index.html'))) return { manual: true, detail: `no build at ${PUB} (node tests/build.mjs makes it); check by hand that a build with fwmav_3d: false and fwmav_pages.enabled: false has no such link or file` };
    const pf = walk(PUB), ph = pf.filter((f) => f.endsWith('.html')).map((f) => [relative(PUB, f).split('\\').join('/'), readFileSync(f, 'utf8')]);
    const linked = ph.filter(([, h]) => { const f = pagesLinks(h); return f.rows || f.links.length || /fwmav-pages/.test(h); }).map(([r]) => r);
    const model = pf.filter((f) => /[\\/]assets[\\/]fwmav3d[\\/]/.test(f)).length, mention = ph.filter(([, h]) => /fwmav3d|three\.module|GLTFLoader|\.glb\b/i.test(h)).map(([r]) => r);
    const homeP = ph.find(([r]) => r === 'index.html')?.[1] || '', projP = ph.find(([r]) => r === 'projects/1_fwmav_hover/index.html')?.[1] || '';
    const drawing = /<figure[^>]*class="?fwmav-hero\b[\s\S]*?<svg/.test(homeP), other = pf.filter((f) => /\.(css|js|xml|json|txt)$/.test(f) && PAGES.targets.some((t) => readFileSync(f, 'utf8').includes(t))).map((f) => relative(PUB, f));
    return ok(ph.length > 10 && !linked.length && !model && !mention.length && drawing && !!projP && !other.length,
      `${ph.length} pages; with a link or the row: ${linked.join(', ') || 'none'}; files under /assets/fwmav3d/: ${model}; pages that mention the 3D files: ${mention.join(', ') || 'none'}; home shows the drawing: ${drawing}; other files (css, js, xml, json, txt) naming ${PAGES.targets.join(' or ')}: ${other.join(', ') || 'none'}`);
  });
}

// ------------------------------------------------------------- browser checks: alt, headings, contrast, wording
const srv = await serve(SITE);
const browser = await launch();
M.chrome = browser.version; M.node = process.version;
const pages = M.pages.filter((p) => p !== '/404.html').concat(['/404.html']);
const altBad = [], headBad = [], contrastRows = { light: [], dark: [] }, texts = {};
const p = await browser.newPage({ width: 1366, height: 900 });
try { await p.send('Network.setBlockedURLs', { urls: ['*web3forms.com*', '*flagcounter.com*'] }); } catch { /* ignore */ }
for (const mode of ['light', 'dark']) {
  await p.goto(srv.url + '/'); await p.eval(`localStorage.setItem('theme', '${mode}')`);
  for (const path of pages) {
    await p.goto(srv.url + path); await p.waitFor('document.readyState === "complete"', 15000); await sleep(250);
    if (mode === 'light') {
      const r = await p.eval(`(() => {
        const imgs = [...document.querySelectorAll('img')].map(i => ({ src: (i.currentSrc || i.src || '').slice(-60), alt: i.getAttribute('alt') }));
        const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => getComputedStyle(h).display !== 'none' && !h.closest('[hidden], template'))
          .map(h => ({ l: +h.tagName[1], t: h.textContent.trim().replace(/\\s+/g, ' ').slice(0, 50) }));
        const clone = document.body.cloneNode(true);
        clone.querySelectorAll('script, style, noscript, template').forEach(e => e.remove());
        const all = clone.textContent.replace(/\\s+/g, ' ');
        clone.querySelectorAll('.author, .authors, .bibtex, figure.highlight, pre').forEach(e => e.remove());
        const noAuthors = clone.textContent.replace(/\\s+/g, ' ');
        clone.querySelectorAll('.skill-item').forEach(e => e.remove());
        const noSkills = clone.textContent.replace(/\\s+/g, ' ');
        const meta = [...document.querySelectorAll('meta[name=description], meta[property^="og:"], title')].map(m => m.content || m.textContent).join(' ');
        return { imgs, hs, all, noAuthors, noSkills, meta };
      })()`);
      texts[path] = r;
      for (const i of r.imgs) if (i.alt === null) altBad.push(`${path}: ${i.src}`);
      const h1 = r.hs.filter((h) => h.l === 1).length; const skips = [];
      for (let k = 1; k < r.hs.length; k++) if (r.hs[k].l > r.hs[k - 1].l + 1) skips.push(`h${r.hs[k - 1].l} "${r.hs[k - 1].t}" -> h${r.hs[k].l} "${r.hs[k].t}"`);
      if (r.hs.length && r.hs[0].l !== 1 && h1) skips.push(`first heading is h${r.hs[0].l} "${r.hs[0].t}"`);
      if (h1 !== 1 || skips.length) headBad.push(`${path}: ${h1} h1${skips.length ? '; skips: ' + skips.join('; ') : ''}`);
    }
    const c = await p.eval(`(() => {
      const bgStack = (el) => { const st = []; for (let a = el; a; a = a.parentElement) { const cs = getComputedStyle(a); st.push(cs.backgroundColor); if (cs.backgroundImage !== 'none' && !/gradient/.test(cs.backgroundImage)) st.push('IMAGE'); } return st; };
      const out = []; const root = document.body; // navbar, content and footer
      const els = [...root.querySelectorAll('p, li, td, dd, dt, a, span, small, figcaption, h1, h2, h3, h4, h5, h6, em, strong, b, i, div, label, button, .periodical, .title, .author')]
        .filter(e => !e.closest('svg, .visitors') && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1) && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.1);
      const vis = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (a.getBoundingClientRect().height < 1 && getComputedStyle(a).overflow !== 'visible') return false; return true; };
      for (const e of els.filter(vis).slice(0, 2500)) { const cs = getComputedStyle(e);
        let op = 1; for (let a = e; a; a = a.parentElement) op *= +getComputedStyle(a).opacity;
        out.push({ tag: e.tagName.toLowerCase(), cls: (typeof e.className === 'string' ? e.className : '').split(' ').slice(0, 2).join('.'), link: !!e.closest('a'), heading: !!e.closest('h1,h2,h3,h4,h5,h6'), color: cs.color, op, size: parseFloat(cs.fontSize), weight: +cs.fontWeight, bg: bgStack(e), text: [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim().slice(0, 40) }); }
      return out; })()`);
    for (const e of c) {
      if (e.bg.includes('IMAGE')) continue;
      let bg = { r: 255, g: 255, b: 255, a: 1 };
      for (const s of [...e.bg].reverse()) { const pc = parseColor(s); if (pc && pc.a > 0) bg = over(pc, bg); }
      const fg0 = parseColor(e.color); if (!fg0) continue;
      const fg = over({ ...fg0, a: fg0.a * e.op }, bg);
      const large = e.size >= 24 || (e.size >= 18.66 && e.weight >= 700);
      contrastRows[mode].push({ page: path, el: `${e.tag}${e.cls ? '.' + e.cls : ''}`, link: e.link, heading: e.heading, ratio: Math.round(contrast(fg, bg) * 100) / 100, need: large ? 3 : 4.5, color: e.color, size: e.size, text: e.text });
    }
  }
}
await browser.close(); await srv.close();

M.alt = { images: Object.values(texts).reduce((n, t) => n + t.imgs.length, 0), missing: altBad.length };
await S.check('a11y.alt', 'Every <img> on every page has an alt attribute (empty allowed for decorative images)', () =>
  ok(!altBad.length, `${M.alt.images} images on ${pages.length} pages; ${altBad.length} without alt${altBad.length ? ': ' + altBad.slice(0, 6).join(' || ') : ''}`));
await S.check('a11y.headings', 'Exactly one h1 per page and no heading-level skips (e.g. h2 -> h4)', () =>
  ok(!headBad.length, headBad.length ? headBad.slice(0, 8).join(' || ') : `${pages.length} pages OK`, { headBad }));
for (const mode of ['light', 'dark']) {
  const rows = contrastRows[mode];
  for (const kind of ['text', 'links', 'headings']) {
    const set = rows.filter((r) => (kind === 'headings' ? r.heading : !r.heading && (kind === 'links') === r.link));
    const bad = set.filter((r) => r.ratio < r.need);
    const min = set.reduce((m, r) => (r.ratio < m.ratio ? r : m), { ratio: 99 });
    const uniqBad = [...new Map(bad.map((b) => [`${b.el}|${b.color}|${b.ratio}`, b])).values()];
    (M.contrast ??= {})[`${mode}.${kind}`] = { elements: set.length, min: min.ratio, minAt: `${min.page} ${min.el} "${min.text}"`, failing: uniqBad.length,
      median: set.length ? set.map((r) => r.ratio).sort((a, b) => a - b)[Math.floor(set.length / 2)] : null, worst: uniqBad.sort((a, b) => a.ratio - b.ratio).slice(0, 12) };
    await S.check(`a11y.contrast.${mode}.${kind}`, `WCAG contrast of ${{ links: 'links (outside headings)', text: 'body and secondary text (outside headings)', headings: 'headings (incl. decorative year/category labels)' }[kind]} vs effective background >= 4.5:1 (3:1 large) in ${mode} mode`, () =>
      ok(!bad.length, `${set.length} elements on ${pages.length} pages; min ${min.ratio}:1 (${min.page} ${min.el} "${min.text}"), median ${M.contrast[`${mode}.${kind}`].median}:1; ${bad.length} below threshold${uniqBad.length ? ' (' + uniqBad.length + ' distinct): ' + uniqBad.slice(0, 5).map((b) => `${b.page} ${b.el} ${b.color} ${b.ratio}:1 "${b.text}"`).join(' || ') : ''}`));
  }
}

// ------------------------------------------------------------- wording rules (personal_development/website_rules.md)
{
  const visible = Object.entries(texts).map(([path, t]) => ({ path, all: t.all + ' ' + t.meta, noAuthors: t.noAuthors + ' ' + t.meta, noSkills: (path === '/cv/' ? t.noSkills : t.noAuthors) + ' ' + t.meta }));
  const extra = ['llms.txt', 'robots.txt', 'feed.xml'].filter((f) => existsSync(join(SITE, f))).map((f) => { const s = entity(readFileSync(join(SITE, f), 'utf8').replace(/<[^>]+>/g, ' ')); return { path: '/' + f, all: s, noAuthors: s, noSkills: s }; });
  const corpus = [...visible, ...extra];
  const find = (re, field = 'all') => corpus.flatMap((c) => [...c[field].matchAll(re)].map((m) => ({ path: c.path, match: m[0], ctx: c[field].slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).trim() })));
  const W = (M.wording = {});
  const rule = async (id, title, hits, extraDetail = '') => { W[id] = hits.length; await S.check(`wording.${id}`, title, () => ok(!hits.length, `${hits.length} hits${hits.length ? ': ' + hits.slice(0, 4).map((h) => `${h.path} "${h.ctx}"`).join(' || ') : ''}${extraDetail}`, { hits })); };
  await rule('hinf', 'No H-infinity control anywhere (H-infinity, H∞, H_inf)', find(/H[\s-]?(?:inf(?:inity)?\b|∞)|H_\\?infty|\bH\s?infinity/gi));
  const hz = find(/\b\d+(?:\.\d+)?\s?k?Hz\b/g);
  await rule('500hz', 'No control-loop rate (500 Hz, or any number next to "loop rate"); only the published ~20 Hz resonance may appear',
    [...hz.filter((h) => !/^20\s?Hz$/.test(h.match)), ...find(/loop rate[^.]{0,30}\d|\d[^.]{0,30}loop rate/gi)],
    `; Hz figures found: ${[...new Set(hz.map((h) => h.match))].join(', ') || 'none'}; "loop rate" without a number: ${find(/loop rate/gi).length}x`);
  await rule('gear-ratio', 'No gear-ratio numbers (70:7) in visible text; say "pinion–spur gear reduction"', find(/70\s*[:∶/]\s*7/g));
  await rule('tools', 'PX4 / JSBSim / Gazebo only in the CV Skills list (not in descriptions)', find(/\b(PX4|JSBSim|Gazebo)\b/g, 'noSkills'));
  await rule('kada', 'No KADA (or its long form) anywhere', find(/\bKADA\b|Aerospace Design[-\s]Airworthiness/gi));
  await rule('jaewoo', 'Prof. Jae-Woo Lee / 이재우 / J.-W. Lee only inside publication author lists', find(/Jae[-\s]?Woo\s+Lee|Lee,?\s+Jae[-\s]?Woo|J\.-?\s?W\.\s?Lee|Lee,\s*J\.-?W\.|이재우/g, 'noAuthors'));
  await rule('advisor-former', 'No former-advisor phrasing ("former advisor", "previous advisor")', find(/\b(former|previous)\s+(advisor|supervisor)\b/gi));
  await rule('partnumbers', 'No exact sensor part numbers (e.g. ATI Nano17, MPU-6050, ICM-20948, BMI088, BNO055)', find(/\b(ATI\s+(Nano|Mini|Gamma)|Nano\s?17|Nano\s?25|Mini\s?40|MPU-?\d{4}|ICM-?\d{5}|BMI\d{3}|BNO\d{3}|LSM\d{1,2}[A-Z]{1,3}\d*|ADIS\d{5}|MTi-?\d+|VN-?[123]00)\b/g));
  // IMU long form
  const imuPages = corpus.filter((c) => /\bIMU\b/.test(c.all));
  const imuFirst = imuPages.map((c) => { const i = c.all.search(/\bIMU\b/); const before = c.all.slice(Math.max(0, i - 40), i + 4); return { path: c.path, longFirst: /inertial measurement unit \(IMU/i.test(before), ctx: before }; });
  const longAny = corpus.some((c) => /inertial measurement unit \(IMU\)/i.test(c.all));
  W.imuPages = imuFirst;
  await S.check('wording.imu.longform', 'The long form "inertial measurement unit (IMU)" appears on the site', () => ok(longAny, `long form on: ${corpus.filter((c) => /inertial measurement unit \(IMU\)/i.test(c.all)).map((c) => c.path).join(', ')}`));
  await S.check('wording.imu.first-use', 'On each page that mentions IMU, the first use is the long form "inertial measurement unit (IMU)"', () => {
    const bad = imuFirst.filter((x) => !x.longFirst);
    return ok(!bad.length, `${imuPages.length} pages mention IMU; first use is the short form on ${bad.length}${bad.length ? ': ' + bad.map((b) => `${b.path} "...${b.ctx}"`).join(' || ') : ''}`, imuFirst);
  });
  // load cell generic
  const lc = find(/load[\s-]cells?/gi).filter((h) => !/force\/torque(?:[\s-]sensors?)?\s*\(\s*load[\s-]cells?\s*\)/i.test(h.ctx));
  const ftAny = corpus.some((c) => /force\/torque[\s-]sensor/i.test(c.all));
  await S.check('wording.loadcell', 'Load cell is described generically ("six-axis force/torque sensor (load cell)" / "force/torque-sensor data")', () =>
    ok(ftAny && !lc.length, `force/torque-sensor wording present: ${ftAny}; bare "load cell" uses: ${lc.length}${lc.length ? ': ' + lc.slice(0, 4).map((h) => `${h.path} "${h.ctx}"`).join(' || ') : ''}`));
  // masses
  const kg = find(/\b\d+(?:\.\d+)?\s?kg\b/gi), grams = find(/\b(?:about|approximately|~|≈)?\s?\d+(?:\.\d+)?\s?g\b(?![-\w])/gi);
  const kgOther = kg.filter((h) => !/^11\.8\s?kg$/i.test(h.match));
  const kp2 = find(/KP2-?c/g);
  await S.check('wording.11-8kg', 'Flight-test aircraft is the 11.8 kg KP2-c (11.8 kg present; no other kg figure)', () =>
    ok(kg.length && !kgOther.length, `"11.8 kg" ${kg.length - kgOther.length}x; KP2-c ${kp2.length}x; other kg values: ${kgOther.map((h) => `${h.path} "${h.match}"`).join(', ') || 'none'}`));
  const gOther = grams.filter((h) => !/\b(22|100)\s?g$/.test(h.match.trim()));
  await S.check('wording.22g', 'FWMAV mass stated as about 22 g (measured 22.3 g; MAVs < 100 g); no other gram figures', () =>
    ok(find(/about 22\s?g\b/gi).length && !gOther.length, `"about 22 g" ${find(/about 22\s?g\b/gi).length}x; other gram values: ${gOther.map((h) => `${h.path} "${h.ctx}"`).slice(0, 4).join(' || ') || 'none'}`));
  // facts from the git history that should be visible
  const has = (re, field = 'all') => corpus.filter((c) => re.test(c[field])).map((c) => c.path);
  const facts = [
    ['automatica-date', 'Automatica paper online date 7 June 2021', /\b0?7 June,? 2021|June 0?7,? 2021|Jun 0?7,? 2021/],
    ['advisor-link', 'Advisor Prof. Taesam Kang links to sciprofiles.com/profile/2037377', null, () => Object.values(html).some((h) => /href="https:\/\/sciprofiles\.com\/profile\/2037377"[^>]*>\s*Prof\. Taesam Kang/.test(h))],
    ['mtech-advisor', 'M.Tech advisor Prof. Bijnan Bandyopadhyay linked (IIT Mandi profile)', null, () => Object.values(html).some((h) => /scee\.iitmandi\.ac\.in[^"]*"[^>]*>\s*Prof\. Bijnan Bandyopadhyay/.test(h))],
    ['kubeetle', 'KUBeetle collaboration (Prof. Hoon Cheol Park)', /KUBeetle[\s\S]{0,400}|Hoon Cheol Park/],
    ['toba', 'Flat cable: TOBA Co., Ltd. and Prof. KeeHyun Shin', /TOBA Co\., Ltd\.[\s\S]*KeeHyun Shin|KeeHyun Shin[\s\S]*TOBA Co\., Ltd\./],
    ['unreal', 'Unreal Engine digital-twin visualisation', /Unreal Engine/],
    ['mpc-pid', 'MPC and PID in research interests', /model predictive control \(MPC\) and PID/],
    ['nrf-brl', 'NRF Basic Research Laboratory (Martian Atmospheric Flying Robot Laboratory)', /Basic Research Laboratory[\s\S]{0,200}Martian Atmospheric Flying Robot Laboratory/],
    ['mdd-fwmaves', 'Published vehicle terminology (MDD-FWMAVES, extension springs)', /MDD-FWMAVES/],
    ['phd-candidate', '"PhD Candidate" title', /PhD Candidate/],
  ];
  for (const [id, title, re, fn] of facts) {
    const where = re ? has(re) : [];
    const pass = fn ? fn() : where.length > 0;
    await S.check(`content.${id}`, title, () => ok(pass, fn ? (pass ? 'found' : 'not found') : `on: ${where.join(', ') || 'none'}`));
  }
  const kpapers = (html['/publications/index.html'].match(/<div class="author">/g) || []).length;
  const prog = [...html['/publications/index.html'].matchAll(/href="(https:\/\/(?:ksas|sase)\.or\.kr[^"]+)"/g)].length;
  await S.check('content.papers', 'Publications page lists 8 papers (Automatica 2021 + 7 KSAS/SASE) with official program links', () =>
    ok(kpapers === 8 && prog >= 7, `${kpapers} entries, ${prog} KSAS/SASE program links`));
}

writeFileSync(join(HERE, 'measurements.json'), JSON.stringify(M, null, 2));
S.finish();
