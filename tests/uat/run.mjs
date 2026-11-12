// User acceptance tests: serves the production build on 127.0.0.1 and drives headless Chrome over CDP.
//   node tests/uat/run.mjs [siteDir]
// siteDir: argument, else SITE_DIR env, else <repo>/_site_test (build it first: node tests/build.mjs).
// The contact-form and visitors-box markup checks use <siteDir>_variant (dummy keys, see tests/build.mjs);
// if it is missing those checks are reported as manual.
// Safety: every request to Web3Forms and Flag Counter (and, in the variant, to the other visitor-counter services) is blocked in the
// browser with Fetch interception + Network.setBlockedURLs, and the form is never submitted.
// Output: tests/uat/results.json and screenshots in tests/uat/shots/.
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../lib/cdp.mjs';
import { suite, ok } from '../lib/harness.mjs';
import { serve } from '../lib/serve.mjs';
import { parseColor, toHsl, isPinkish } from '../lib/checks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const SITE = resolve(process.argv[2] || process.env.SITE_DIR || join(REPO, '_site_test'));
const VARIANT = SITE + '_variant';
const SHOTS = join(HERE, 'shots');
if (!existsSync(join(SITE, 'index.html'))) { console.error(`No build at ${SITE}. Run: node tests/build.mjs`); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });

const PAGES = [
  ['home', '/'], ['publications', '/publications/'], ['projects', '/projects/'],
  ['proj1-fwmav-hover', '/projects/1_fwmav_hover/'], ['proj2-digital-twin', '/projects/2_digital_twin/'], ['proj3-lqr', '/projects/3_lqr_attitude/'],
  ['proj4-sliding-mode', '/projects/4_sliding_mode/'], ['proj5-cable-thermal', '/projects/5_cable_thermal/'], ['proj6-uam-tiltrotor', '/projects/6_uam_tiltrotor/'],
  ['cv', '/cv/'], ['blog-post', '/blog/2026/why-flapping-wings-are-hard-to-control/'], ['repositories', '/repositories/'],
  ['contact', '/contact/'], ['404', '/this-page-does-not-exist/'],
];
// The local preview of the 3D vehicle block exists only while `fwmav_3d: true` in _config.yml
const HAS_3D = existsSync(join(SITE, 'preview-3d', 'index.html'));
if (HAS_3D) PAGES.push(['preview-3d', '/preview-3d/']);
const BLOCK = ['*web3forms.com*', '*flagcounter.com*']; // Flag Counter: the map image is a real page-view counter, so tests must not load it
const BLOCK_VARIANT = [...BLOCK, '*goatcounter.com*', '*gc.zgo.at*', '*clustrmaps.com*', '*revolvermaps.com*'];

const S = suite('uat', HERE);
const srv = await serve(SITE);
const vsrv = existsSync(join(VARIANT, 'index.html')) ? await serve(VARIANT) : null;
const browser = await launch();
console.log(`Chrome ${browser.version}, Node ${process.version}, site ${SITE} at ${srv.url}${vsrv ? `, variant at ${vsrv.url}` : ''}\n`);
const isLocal = (u) => /^http:\/\/127\.0\.0\.1:\d+\//.test(u || '') || /^(data|blob|about|chrome-extension):/.test(u || '');

async function newPage(opts = {}, block = BLOCK) {
  const p = await browser.newPage({ width: 1366, height: 900, ...opts });
  p.blockedHits = [];
  try { await p.send('Network.setBlockedURLs', { urls: block }); } catch { await p.send('Network.setBlockedURLs', { urlPatterns: block.map((u) => ({ urlPattern: u, block: true })) }); }
  await p.send('Fetch.enable', { patterns: block.map((u) => ({ urlPattern: u })) });
  p.on((m, prm) => { if (m === 'Fetch.requestPaused') { p.blockedHits.push(prm.request.url); p.send('Fetch.failRequest', { requestId: prm.requestId, errorReason: 'BlockedByClient' }).catch(() => {}); } });
  return p;
}
async function open(p, url, settle = 900) { p.resetLog(); await p.goto(url); await p.waitFor('document.readyState === "complete"', 15000); await sleep(settle); }
// classify what the page log recorded
function classify(log) {
  const docResp = log.responses.find((r) => r.type === 'Document');
  const errs = [...log.console.filter((c) => c.type === 'error' || c.type === 'assert').map((c) => ({ text: 'console.error: ' + c.text, url: '' })),
    ...log.entries.filter((e) => e.level === 'error').map((e) => ({ text: `log(${e.source}): ${e.text}`, url: e.url || '' }))];
  const cspEntries = log.entries.filter((e) => /Content Security Policy/i.test(e.text));
  const docUrl = docResp?.url;
  const firstErr = errs.filter((e) => !(docResp?.status === 404 && e.url === docUrl && /status of 404/.test(e.text)) && !/Content Security Policy/i.test(e.text) && (isLocal(e.url) || !e.url) && !(e.text.includes('Failed to load resource') && e.url && !isLocal(e.url)));
  const thirdErr = errs.filter((e) => !firstErr.includes(e) && !isLocal(e.url) && !/Content Security Policy/i.test(e.text));
  const failed1 = log.failed.filter((f) => isLocal(f.url) && !f.canceled);
  const failed3 = log.failed.filter((f) => !isLocal(f.url) && !f.canceled);
  const bad1 = log.responses.filter((r) => isLocal(r.url) && r.status >= 400 && r.type !== 'Document');
  const bad3 = log.responses.filter((r) => !isLocal(r.url) && r.status >= 400);
  return { status: docResp?.status, firstErr, thirdErr, exceptions: log.exceptions, csp: [...log.csp, ...cspEntries], failed1: [...failed1, ...bad1], failed3: [...failed3, ...bad3],
    thirdHosts: [...new Set(log.requests.filter((r) => !isLocal(r.url)).map((r) => new URL(r.url).host))] };
}
const short = (a, n = 3) => a.slice(0, n).map((x) => (typeof x === 'string' ? x : x.text || `${x.url} ${x.error || x.status || ''} ${x.blocked || ''}`).slice(0, 220)).join(' || ');

// ------------------------------------------------------------- pages
const pageInfo = {};
const third = [];
{
  const p = await newPage();
  await p.media([{ name: 'prefers-color-scheme', value: 'light' }]);
  for (const [slug, path] of PAGES) {
    await open(p, srv.url + path);
    const c = classify(p.log);
    const info = await p.eval(`({ title: document.title, h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim()).slice(0,3), textLen: document.body.innerText.length,
      imgs: document.images.length, links: document.links.length })`);
    pageInfo[slug] = { path, ...info, status: c.status, thirdHosts: c.thirdHosts };
    await p.screenshot(join(SHOTS, `desktop-${slug}.png`), { captureBeyondViewport: false });
    const want = slug === '404' ? 404 : 200;
    await S.check(`page.${slug}.load`, `${path} loads (HTTP ${want}), has a title and an h1, 0 console errors, 0 uncaught exceptions`, () =>
      ok(c.status === want && info.title && info.h1.length >= 1 && !c.firstErr.length && !c.exceptions.length,
        `HTTP ${c.status}, h1="${info.h1[0] || ''}", ${c.firstErr.length} console errors, ${c.exceptions.length} exceptions${c.firstErr.length || c.exceptions.length ? ': ' + short([...c.exceptions, ...c.firstErr]) : ''}`, info));
    await S.check(`page.${slug}.csp`, `${path}: 0 Content-Security-Policy violations`, () => ok(!c.csp.length, `${c.csp.length} violations${c.csp.length ? ': ' + short(c.csp.map((x) => x.text || JSON.stringify(x.details).slice(0, 200))) : ''}`));
    await S.check(`page.${slug}.net`, `${path}: no failed same-site requests (third-party reported separately)`, () =>
      ok(!c.failed1.length, `${c.failed1.length} same-site failures${c.failed1.length ? ': ' + short(c.failed1) : ''}; third-party hosts: ${c.thirdHosts.join(', ') || 'none'}; third-party failures: ${c.failed3.length}`, { third: c.failed3 }));
    for (const f of c.failed3) third.push({ page: path, url: f.url, error: f.error || f.status, blocked: f.blocked });
    for (const e of c.thirdErr) third.push({ page: path, url: e.url, error: e.text });
    if (p.blockedHits.length) third.push(...p.blockedHits.map((u) => ({ page: path, url: u, error: 'blocked by test (Web3Forms / Flag Counter)' })));
  }
  await S.check('page.third-party', 'Third-party request failures (report only; e.g. blocked offline or by the site)', () =>
    ({ ok: true, detail: third.length ? `${third.length}: ` + short(third.map((t) => `${t.page} ${t.url} ${t.error}`), 6) : 'none', data: third }));
  await p.close();
}

// ------------------------------------------------------------- theme toggle
{
  const p = await newPage();
  await p.media([{ name: 'prefers-color-scheme', value: 'light' }]);
  await open(p, srv.url + '/');
  const state = () => p.eval(`({ theme: document.documentElement.getAttribute('data-theme'), setting: document.documentElement.getAttribute('data-theme-setting'),
    stored: (()=>{ try { return localStorage.getItem('theme'); } catch(e) { return 'ERR'; } })(), bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color })`);
  const clickToggle = async () => {
    const r = await p.eval(`(() => { const b = document.getElementById('light-toggle'); if (!b) return null; b.scrollIntoView({block:'center'}); const r = b.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
    if (!r) throw new Error('#light-toggle not found');
    await p.click(r.x, r.y); await sleep(700);
  };
  const s0 = await state();
  const seq = [s0];
  for (let i = 0; i < 3; i++) { await clickToggle(); seq.push(await state()); }
  // cycle is system -> light -> dark -> system; stop on dark and reload
  while ((await state()).setting !== 'dark' && seq.length < 8) { await clickToggle(); seq.push(await state()); }
  const sd = await state();
  await p.screenshot(join(SHOTS, 'desktop-home-dark.png'));
  await open(p, srv.url + '/');
  const sr = await state();
  await open(p, srv.url + '/publications/');
  const sp = await state();
  await p.screenshot(join(SHOTS, 'desktop-publications-dark.png'));
  const light = seq.find((s) => s.theme === 'light');
  await S.check('theme.toggle', 'Theme toggle switches light <-> dark (data-theme and body background change)', () =>
    ok(light && sd.theme === 'dark' && light.bg !== sd.bg, `sequence: ${seq.map((s) => `${s.setting}/${s.theme}`).join(' -> ')}; light bg ${light?.bg}, dark bg ${sd.bg}`, { seq }));
  await S.check('theme.persist', 'Chosen theme persists after reload and on another page (localStorage "theme")', () =>
    ok(sr.theme === 'dark' && sr.stored === 'dark' && sp.theme === 'dark' && sr.bg === sd.bg, `after reload: setting=${sr.setting} theme=${sr.theme} stored=${sr.stored} bg=${sr.bg}; /publications/: ${sp.theme}`));
  await p.close();
}

// ------------------------------------------------------------- owner name in author lists: "**Myat** Toe"
// Rule (website_rules.md): in author lists only "Myat" is bold, the name is upright (not italic), always in full.
// Markup comes from the local override _layouts/bib.liquid: <span class="author-self"><b>Myat</b> Toe</span>.
for (const path of ['/publications/', '/', '/cv/']) {
  const p = await newPage();
  await open(p, srv.url + path);
  const r = await p.eval(`(() => {
    const lists = [...document.querySelectorAll('.author, .authors')];
    const out = { lists: lists.length, withOwner: 0, bold: [], italicOwner: 0, ownerTexts: [], plainOwner: 0, abbreviated: [] };
    for (const el of lists) {
      const t = el.textContent.replace(/\s+/g, ' ');
      if (/Toe/.test(t)) out.withOwner++;
      // every text run in the list with its computed weight / style
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const txt = n.textContent.trim(); if (!txt) continue;
        const cs = getComputedStyle(n.parentElement);
        if (+cs.fontWeight >= 600) out.bold.push(txt);
        if (/Myat|Toe/.test(txt) && cs.fontStyle !== 'normal') out.italicOwner++;
      }
      const self = el.querySelector('.author-self');
      if (self) out.ownerTexts.push(self.textContent.replace(/\s+/g, ' ').trim()); else if (/Myat Toe/.test(t)) out.plainOwner++;
      for (const m of t.matchAll(/\b(M\.\s*Toe|Toe,\s*M\.?)(?![a-z])/g)) out.abbreviated.push(m[0]);
    }
    return out; })()`);
  const id = path === '/' ? 'home' : path.replace(/\//g, '');
  if (!r.lists) {
    await S.check(`authors.only-owner.${id}`, `${path}: only the owner is highlighted in author lists`, () =>
      ({ manual: true, detail: 'no author lists on this page (the al_folio_cv publications template renders title, venue and year only; authors in _data/cv.yml are not shown)', data: r }));
    await S.check(`authors.owner-bold.${id}`, `${path}: only "Myat" is bold in author lists`, () => ({ manual: true, detail: 'no author lists on this page', data: r }));
  } else {
    await S.check(`authors.only-owner.${id}`, `${path}: the owner is marked in every author list, always in full ("Myat Toe")`, () =>
      ok(r.withOwner > 0 && r.ownerTexts.length >= r.withOwner && r.ownerTexts.every((x) => x === 'Myat Toe') && !r.plainOwner && !r.abbreviated.length,
        `${r.lists} author lists, ${r.withOwner} with the owner; marked: ${r.ownerTexts.length} (${[...new Set(r.ownerTexts)].join(', ')}); unmarked: ${r.plainOwner}; abbreviated "M. Toe": ${r.abbreviated.length}`, r));
    await S.check(`authors.owner-bold.${id}`, `${path}: only "Myat" is bold and upright ("**Myat** Toe") in author lists`, () =>
      ok(r.bold.length >= r.withOwner && r.bold.every((b) => b === 'Myat') && !r.italicOwner,
        `bold text runs: ${r.bold.length} (${[...new Set(r.bold)].join(', ')}); italic owner runs: ${r.italicOwner}`, r));
  }
  await p.close();
}

{
  const p = await newPage();
  const r = [];
  for (const path of ['/', '/publications/']) {
  await open(p, srv.url + path, 300);
  r.push(...await p.eval(`[...document.querySelectorAll(${path === '/' ? "'h1.post-title'" : "'.navbar-brand'"})].map(el => {
    // weight of every text node inside the element (so "Myat" in a bold span and "Toe" as plain text are both measured)
    const w = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.textContent.trim()) w.push(n.textContent.trim() + ':' + getComputedStyle(n.parentElement).fontWeight);
    return { el: el.tagName.toLowerCase() + '.' + el.className.split(' ')[0], text: el.textContent.trim().replace(/\s+/g, ' '), weights: w, min: Math.min(...w.map(x => +x.split(':').pop())) }; })`));
  }
  await S.check('name.bold.header', 'Full name "Myat Toe" is bold in the home-page header (h1) and the navbar brand (other pages)', () =>
    ok(r.length >= 2 && r.every((x) => /Myat\s+Toe/.test(x.text) && x.min >= 600), r.map((x) => `${x.el} "${x.text}" [${x.weights.join(', ')}]`).join('; ') || 'name not found', r));
  await p.close();
}

// ------------------------------------------------------------- navy theme, no pink (light + dark, every page)
const pinkWalker = `(() => {
  ${parseColor.toString()}
  ${toHsl.toString()}
  ${isPinkish.toString()}
  const props = ['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','outline-color','fill','stroke','text-decoration-color','caret-color','column-rule-color'];
  const hits = []; let checked = 0;
  const visible = (el) => { if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (a.getBoundingClientRect().height < 1 && cs.overflow !== 'visible') return false; } return true; };
  const desc = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0,2).join('.') : '');
  const colorsIn = (v) => (v.match(/rgba?\\([^)]*\\)|#[0-9a-f]{3,8}\\b/gi) || []);
  for (const el of document.querySelectorAll('*')) {
    for (const pseudo of [null, '::before', '::after', '::marker']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === 'none' || cs.content === 'normal') && pseudo !== '::marker') continue;
      for (const prop of props) {
        const v = cs.getPropertyValue(prop); checked++;
        for (const c of colorsIn(v)) { const pc = parseColor(c); if (isPinkish(pc)) hits.push({ el: desc(el) + (pseudo || ''), prop, value: c, hue: Math.round(toHsl(pc).h), visible: visible(el) }); }
      }
      for (const prop of ['box-shadow','text-shadow','background-image']) {
        const v = cs.getPropertyValue(prop); if (!v || v === 'none') continue; checked++;
        for (const c of colorsIn(v)) { const pc = parseColor(c); if (isPinkish(pc)) hits.push({ el: desc(el) + (pseudo || ''), prop, value: c, hue: Math.round(toHsl(pc).h), visible: visible(el) }); }
      }
    }
  }
  const vars = {}; const rs = getComputedStyle(document.documentElement);
  for (const n of ['--global-theme-color','--global-hover-color','--global-text-color','--global-bg-color','--global-text-color-light','--global-divider-color','--global-highlight-color']) vars[n] = rs.getPropertyValue(n).trim();
  return { checked, hits: hits.slice(0, 50), total: hits.length, vars };
})()`;
const palette = {};
for (const mode of ['light', 'dark']) {
  const p = await newPage();
  await open(p, srv.url + '/');
  await p.eval(`localStorage.setItem('theme', '${mode}')`);
  let checked = 0; const hits = [];
  for (const [slug, path] of PAGES) {
    await open(p, srv.url + path, 400);
    const r = await p.eval(pinkWalker);
    checked += r.checked; hits.push(...r.hits.map((h) => ({ page: path, ...h })));
    if (slug === 'home') palette[mode] = r.vars;
  }
  const uniq = [...new Map(hits.map((h) => [`${h.prop}:${h.value}:${h.el}`, h])).values()];
  await S.check(`palette.nopink.${mode}`, `No pink/magenta/purple colours (hue 270-345, sat > 0.25) on any page in ${mode} mode`, () =>
    ok(!uniq.length, `${checked} colour values checked on ${PAGES.length} pages; ${uniq.length} pinkish (${uniq.filter((h) => h.visible).length} visible without clicking, ${uniq.filter((h) => !h.visible).length} in hidden/collapsed elements)${uniq.length ? ': ' + uniq.slice(0, 5).map((h) => `${h.page} ${h.el} ${h.prop}=${h.value} (hue ${h.hue})`).join(' || ') : ''}; theme colour ${palette[mode]?.['--global-theme-color']}`, { hits: uniq.slice(0, 40), vars: palette[mode] }));
  await p.close();
}
await S.check('palette.navy', 'Theme colour is navy/blue (hue 190-250 deg) in light and dark mode', () => {
  const hs = ['light', 'dark'].map((m) => { const c = parseColor(palette[m]?.['--global-theme-color']); return c ? Math.round(toHsl(c).h) : null; });
  return ok(hs.every((h) => h !== null && h >= 190 && h <= 250), `--global-theme-color light ${palette.light?.['--global-theme-color']} (hue ${hs[0]}), dark ${palette.dark?.['--global-theme-color']} (hue ${hs[1]})`);
});

// ------------------------------------------------------------- contact form
const cfg = readFileSync(join(REPO, '_config.yml'), 'utf8');
const keySet = /^\s*web3forms_access_key:\s*[^#\s]+/m.test(cfg);
{
  const p = await newPage();
  await open(p, srv.url + '/contact/');
  const r = await p.eval(`({ form: !!document.querySelector('form#contact-form'), text: document.querySelector('article, .post, main')?.innerText.slice(0, 300) || '' })`);
  await S.check('contact.state', `Contact page matches _config.yml (Web3Forms key ${keySet ? 'set: form shown' : 'empty: placeholder text, no form'})`, () =>
    ok(keySet ? r.form : !r.form && /available soon/i.test(r.text), `form rendered: ${r.form}; key in _config.yml: ${keySet ? 'set' : 'empty'}`));
  await p.close();
}
if (vsrv) {
  const p = await newPage({}, BLOCK_VARIANT);
  await open(p, vsrv.url + '/contact/');
  const r = await p.eval(`(() => {
    const f = document.querySelector('form#contact-form'); if (!f) return null;
    const q = (s) => f.querySelector(s);
    const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    const lbl = (el) => !!el && (!!f.querySelector('label[for="' + el.id + '"]') || !!el.closest('label'));
    const field = (s, type) => { const el = q(s); return el ? { present: true, required: el.required, type: el.type, visible: vis(el), label: lbl(el), maxlength: el.maxLength } : { present: false }; };
    const hp = q('input[name="botcheck"]');
    const consent = [...f.querySelectorAll('input[type=checkbox]')].find(x => x.name !== 'botcheck');
    return { action: f.action, method: f.method, name: field('#cf-name'), email: field('#cf-email'), title: field('#cf-title'), message: field('#cf-msg'), topic: field('#cf-topic'),
      consent: consent ? { required: consent.required, visible: vis(consent), label: !!consent.closest('label') } : null,
      honeypot: hp ? { visible: vis(hp), tabindex: hp.tabIndex, autocomplete: hp.autocomplete } : null,
      accessKeyField: !!q('input[type=hidden][name=access_key]'), submit: !!q('button[type=submit]'), status: !!f.querySelector('[role=status]') };
  })()`);
  await p.screenshot(join(SHOTS, 'desktop-contact-form-variant.png'), { captureBeyondViewport: true });
  const c = classify(p.log);
  const fields = r ? ['name', 'email', 'title', 'message'] : [];
  await S.check('contact.fields', 'Contact form (variant build, dummy key): name, email, title, message are present, visible, labelled and required', () =>
    ok(r && fields.every((k) => r[k].present && r[k].required && r[k].visible && r[k].label) && r.email.type === 'email' && r.submit,
      r ? fields.map((k) => `${k}: ${r[k].present ? (r[k].required ? 'required' : 'NOT required') + (r[k].label ? '+label' : ' NO LABEL') + (r[k].maxlength > 0 ? ' max ' + r[k].maxlength : '') : 'missing'}`).join('; ') + `; email type=${r.email.type}; topic select: ${r.topic.present}` : 'form not rendered', r));
  await S.check('contact.consent', 'Consent checkbox is visible, labelled and required', () => ok(r?.consent?.required && r.consent.visible && r.consent.label, JSON.stringify(r?.consent)));
  await S.check('contact.honeypot', 'Honeypot (botcheck) exists, is hidden from users and not keyboard-focusable', () => ok(r?.honeypot && !r.honeypot.visible && r.honeypot.tabindex === -1, JSON.stringify(r?.honeypot)));
  await S.check('contact.target', 'Form posts to https://api.web3forms.com/submit with an access_key field; nothing was sent', () =>
    ok(r?.action === 'https://api.web3forms.com/submit' && r.method === 'post' && r.accessKeyField && !p.log.requests.some((q) => /web3forms/.test(q.url) && !p.blockedHits.includes(q.url)),
      `action=${r?.action} method=${r?.method}; requests to web3forms: ${p.log.requests.filter((q) => /web3forms/.test(q.url)).length} (all blocked: ${p.blockedHits.length})`));
  await S.check('contact.variant.clean', 'Contact page with the form: 0 console errors, 0 exceptions, 0 CSP violations', () =>
    ok(!c.firstErr.length && !c.exceptions.length && !c.csp.length, `${c.firstErr.length} errors, ${c.exceptions.length} exceptions, ${c.csp.length} CSP${c.csp.length ? ': ' + short(c.csp.map((x) => x.text || JSON.stringify(x))) : ''}`));
  await p.close();
} else {
  await S.check('contact.fields', 'Contact form fields (needs the variant build)', () => ({ manual: true, detail: `no ${VARIANT}; run node tests/build.mjs` }));
}

// ------------------------------------------------------------- visitors box
const visIds = ['goatcounter_code', 'clustrmaps_id', 'revolvermaps_id'].filter((k) => new RegExp(`^\\s*${k}:\\s*[^#\\s]+`, 'm').test(cfg));
{
  const p = await newPage({}, BLOCK_VARIANT);
  await open(p, srv.url + '/');
  const r = await p.eval(`({ box: !!document.querySelector('section.visitors'), scripts: [...document.scripts].map(s => s.src).filter(s => /goatcounter|zgo\\.at|clustrmaps|revolvermaps/.test(s)) })`);
  const reqs = p.log.requests.filter((q) => /goatcounter|zgo\.at|clustrmaps|revolvermaps/.test(q.url)).length;
  await S.check('visitors.state', `Visitors box matches _config.yml (ids set: ${visIds.join(', ') || 'none'})`, () =>
    ok(visIds.length ? r.box || r.scripts.length : !r.box && !r.scripts.length && !reqs, `box rendered: ${r.box}; counter scripts: ${r.scripts.length}; counter requests: ${reqs}`));
  await p.close();
}
if (vsrv) {
  const p = await newPage({}, BLOCK_VARIANT);
  await open(p, vsrv.url + '/');
  const r = await p.eval(`(() => { const s = document.querySelector('section.visitors'); return { box: !!s, heading: s?.querySelector('h2')?.textContent.trim(), label: s?.getAttribute('aria-label'),
    note: s?.textContent.includes('No personal data'), hidden: s ? getComputedStyle(s).display === 'none' : null, scripts: [...document.scripts].map(x => x.src).filter(x => /goatcounter|zgo\\.at|clustrmaps|revolvermaps/.test(x)).map(x => new URL(x).host) }; })()`);
  await S.check('visitors.render', 'Visitors box (variant build, dummy ids): section, heading, privacy note and the 3 counter scripts are in the page; the box stays hidden while the counter requests are blocked (no "0 views", no broken image)', () =>
    ok(r.box && r.heading && r.note && r.scripts.length === 3 && r.hidden === true, `box ${r.box}, hidden ${r.hidden}, heading "${r.heading}", privacy note ${r.note}, scripts: ${r.scripts.join(', ')}; counter requests blocked: ${p.log.failed.filter((f) => f.blocked || /BLOCKED/.test(f.error || '')).length + p.blockedHits.length}, reached a server: ${p.log.responses.filter((x) => /goatcounter|zgo\.at|clustrmaps|revolvermaps/.test(x.url)).length}`));
  await p.close();
}

// ------------------------------------------------------------- mobile 390 px
{
  const p = await newPage();
  await p.viewport(390, 844, true, 2);
  const res = [];
  for (const [slug, path] of PAGES) {
    await open(p, srv.url + path, 500);
    const r = await p.eval(`(() => { const d = document.documentElement; const wide = [];
      for (const el of document.body.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.right > d.clientWidth + 1 && b.width > 0 && getComputedStyle(el).position !== 'fixed') { let p = el.parentElement, clipped = false; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { clipped = true; break; } p = p.parentElement; } if (!clipped) wide.push(el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + ' ' + Math.round(b.right)); } }
      const txt = document.querySelector('article p, .post p, main p, p');
      return { sw: d.scrollWidth, cw: d.clientWidth, bodyFont: parseFloat(getComputedStyle(document.body).fontSize), pFont: txt ? parseFloat(getComputedStyle(txt).fontSize) : null, wide: wide.slice(0, 5) }; })()`);
    res.push({ slug, path, ...r });
    await p.screenshot(join(SHOTS, `mobile-${slug}.png`));
  }
  const badScroll = res.filter((r) => r.sw > 390), badFont = res.filter((r) => r.bodyFont < 14 || (r.pFont !== null && r.pFont < 14));
  await S.check('mobile.noscroll', 'Mobile 390x844: no horizontal scroll on any page (scrollWidth <= 390)', () =>
    ok(!badScroll.length, badScroll.length ? badScroll.map((r) => `${r.path} scrollWidth ${r.sw} (${r.wide.join(', ')})`).join(' || ') : `max scrollWidth ${Math.max(...res.map((r) => r.sw))} on ${res.length} pages`, res));
  await S.check('mobile.font', 'Mobile: body and paragraph text >= 14 px', () =>
    ok(!badFont.length, badFont.length ? badFont.map((r) => `${r.path} body ${r.bodyFont}px p ${r.pFont}px`).join('; ') : `body ${[...new Set(res.map((r) => r.bodyFont))].join('/')} px, paragraphs ${[...new Set(res.map((r) => r.pFont))].join('/')} px`));
  await open(p, srv.url + '/', 500);
  const nav = async () => p.eval(`(() => { const t = document.querySelector('.navbar-toggler'); const m = document.getElementById('navbarNav'); const r = t?.getBoundingClientRect();
    return { toggler: !!t && r.width > 0 && getComputedStyle(t).display !== 'none', x: r ? r.x + r.width/2 : 0, y: r ? r.y + r.height/2 : 0, expanded: t?.getAttribute('aria-expanded'),
      menuVisible: !!m && m.getBoundingClientRect().height > 10 && getComputedStyle(m).display !== 'none' && getComputedStyle(m).visibility !== 'hidden',
      links: m ? [...m.querySelectorAll('a.nav-link')].filter(a => a.getBoundingClientRect().height > 0).length : 0 }; })()`);
  const n0 = await nav();
  if (n0.toggler) { await p.click(n0.x, n0.y); await sleep(700); }
  const n1 = await nav();
  await p.screenshot(join(SHOTS, 'mobile-home-menu-open.png'));
  await S.check('mobile.navbar', 'Mobile: navbar collapses behind a toggle button and opens on tap', () =>
    ok(n0.toggler && !n0.menuVisible && n1.menuVisible && n1.expanded === 'true' && n1.links >= 5, `toggler visible ${n0.toggler}; collapsed menu visible ${n0.menuVisible}; after tap: visible ${n1.menuVisible}, aria-expanded ${n1.expanded}, ${n1.links} links`));
  await p.close();
}

// ------------------------------------------------------------- 3D vehicle block (/preview-3d/, only while fwmav_3d: true)
if (HAS_3D) {
  const URL3D = srv.url + '/preview-3d/';
  const HEAVY = /three\.module|GLTFLoader|BufferGeometryUtils|RoomEnvironment|meshopt|scene\.js|\.glb/;   // everything except the poster and the starter
  const settled = (p) => p.waitFor(`(() => { const s = document.querySelector('.fwmav3d')?.dataset.state; return s === 'live' || s === 'poster' ? s : null; })()`, 30000);
  const stageBox = (p) => p.eval(`(() => { const r = document.querySelector('.fwmav3d__stage').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  const shot = async (p) => (await p.send('Page.captureScreenshot', { format: 'png', clip: { ...(await stageBox(p)), scale: 1 } })).data;
  const noGL = { manual: true, detail: 'this test browser has no WebGL, so the block stayed on the poster; check by hand in a normal browser' };

  // --- normal visit: live view, clean console, everything from this site
  const p = await newPage();
  await p.media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
  p.resetLog(); await p.goto(URL3D);
  const box0 = await stageBox(p);
  const state = await settled(p);
  await sleep(1200);
  const c = classify(p.log);
  const heavy = p.log.responses.filter((r) => HEAVY.test(r.url));
  const foreign = p.log.requests.filter((r) => /fwmav3d|three|gltf|glb|meshopt/i.test(r.url) && !isLocal(r.url));
  const box1 = await stageBox(p);
  await p.screenshot(join(SHOTS, 'desktop-preview-3d-live.png'), { captureBeyondViewport: false });
  await S.check('fwmav3d.clean', '/preview-3d/ after the 3D view has loaded: 0 console errors, 0 exceptions, 0 CSP violations, 0 failed requests, every 3D file from this site', () =>
    ok(state && !c.firstErr.length && !c.exceptions.length && !c.csp.length && !c.failed1.length && !foreign.length,
      `state "${state}"; ${c.firstErr.length} errors, ${c.exceptions.length} exceptions, ${c.csp.length} CSP, ${c.failed1.length} failed, ${foreign.length} off-site 3D requests; 3D files: ${heavy.length}, ${Math.round(heavy.reduce((n, r) => n + (r.encoded || 0), 0) / 1024)} kB${c.firstErr.length || c.exceptions.length || c.csp.length ? ': ' + short([...c.exceptions, ...c.firstErr, ...c.csp.map((x) => x.text || JSON.stringify(x.details).slice(0, 200))]) : ''}`));
  await S.check('fwmav3d.no-shift', 'The block keeps its size from the first paint to the live view (poster has width/height, nothing moves)', () =>
    ok(Math.abs(box0.height - box1.height) < 1 && Math.abs(box0.y - box1.y) < 1 && box0.height > 50, `stage ${Math.round(box0.width)}x${Math.round(box0.height)} at y ${Math.round(box0.y)} -> ${Math.round(box1.width)}x${Math.round(box1.height)} at y ${Math.round(box1.y)}`));
  if (state === 'live') {
    const a = await shot(p); await sleep(250); const b = await shot(p);
    await S.check('fwmav3d.motion', 'The wings move (two pictures of the live view, 0.25 s apart, differ)', () => ok(a !== b, a !== b ? 'frames differ' : 'frames identical'));
    const acc = await p.eval(`(() => { const c = document.querySelector('.fwmav3d canvas'), i = document.querySelector('.fwmav3d__poster'), f = document.querySelector('.fwmav3d');
      c.focus(); return { role: c.getAttribute('role'), label: c.getAttribute('aria-label'), tab: c.tabIndex, focused: document.activeElement === c, alt: i.getAttribute('alt'), caption: f.querySelector('figcaption').innerText.trim() }; })()`);
    await p.key('Tab', 'Tab', 9); await sleep(150);
    const left = await p.eval(`document.activeElement !== document.querySelector('.fwmav3d canvas')`);
    await S.check('fwmav3d.a11y', 'Live view has a text alternative and a caption, can be reached with the keyboard and Tab leaves it again', () =>
      ok(acc.role === 'img' && acc.label && acc.label.length > 20 && acc.alt && acc.tab === 0 && acc.focused && left && /drag to rotate/.test(acc.caption),
        `role=${acc.role}, aria-label "${acc.label}", poster alt "${acc.alt}", focusable ${acc.focused}, Tab leaves the canvas ${left}, caption "${acc.caption}"`));
  } else {
    await S.check('fwmav3d.motion', 'The wings move', () => noGL);
    await S.check('fwmav3d.a11y', 'Live view: text alternative, keyboard', () => noGL);
  }
  await p.close();

  // --- reduced motion: still picture, but a drag still turns the model
  {
    const q = await newPage();
    await q.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await open(q, URL3D, 0);
    const st = await settled(q); await sleep(800);
    if (st === 'live') {
      const a = await shot(q); await sleep(400); const b = await shot(q);
      const bx = await stageBox(q), y = bx.y + bx.height / 2, x = bx.x + bx.width / 2;
      await q.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await q.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 6; i++) await q.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + i * 25, y, button: 'left', buttons: 1 });
      await q.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 150, y, button: 'left', clickCount: 1 });
      await sleep(400);
      const d = await shot(q);
      await S.check('fwmav3d.reduced-motion', 'prefers-reduced-motion: no flapping and no turning (two pictures 0.4 s apart are identical), a drag still turns the model', () =>
        ok(a === b && d !== b, `still: ${a === b}; changed by the drag: ${d !== b}`));
    } else await S.check('fwmav3d.reduced-motion', 'prefers-reduced-motion: still picture, still draggable', () => noGL);
    await q.close();
  }

  // --- Save-Data: poster only, the 3D code and the model are never requested
  {
    const q = await newPage();
    await q.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g' }) });` });
    await open(q, URL3D, 0);
    const st = await settled(q); await sleep(1500);
    const r = await q.eval(`(() => { const f = document.querySelector('.fwmav3d'), i = f.querySelector('.fwmav3d__poster'); return { canvas: !!f.querySelector('canvas'), poster: i.complete && i.naturalWidth > 0 && getComputedStyle(i).opacity === '1' }; })()`);
    const got = q.log.requests.filter((x) => HEAVY.test(x.url));
    await S.check('fwmav3d.save-data', 'Save-Data: the poster stays, no canvas, and three.js / the model are not requested', () =>
      ok(st === 'poster' && r.poster && !r.canvas && !got.length, `state "${st}", poster shown ${r.poster}, canvas ${r.canvas}, heavy requests ${got.length}`));
    await q.close();
  }

  // --- phone: a vertical swipe that starts on the 3D view scrolls the page
  {
    const q = await newPage();
    await q.viewport(390, 420, true, 2);
    await open(q, URL3D, 0);
    await settled(q); await sleep(600);
    const bx = await stageBox(q);
    const y0 = await q.eval('window.scrollY');
    const tx = Math.round(bx.x + bx.width / 2), ty = Math.round(bx.y + bx.height / 2);
    await q.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
    for (let i = 1; i <= 10; i++) { await q.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx, y: ty - i * 12 }] }); await sleep(16); }
    await q.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
    const y1 = await q.eval('window.scrollY');
    const room = await q.eval('document.documentElement.scrollHeight - innerHeight');
    await S.check('fwmav3d.touch-scroll', 'Phone (390 px): a vertical swipe on the 3D view scrolls the page (the view does not capture it)', () =>
      ok(room > 60 && y1 - y0 > 40, `scrollY ${y0} -> ${y1} (page can scroll ${room} px)`));
    await q.close();
  }
}

// ------------------------------------------------------------- where the vehicle picture is shown: home, /projects/ card, project page
// fwmav_3d: true  -> home and the project page show the live 3D block, the project card a still picture of the 3D model
// fwmav_3d: false -> the drawing everywhere (inline SVG on home, the SVG thumbnail on the card), no 3D file requested
{
  const settled = (p) => p.waitFor(`(() => { const s = document.querySelector('.fwmav3d')?.dataset.state; return s === 'live' || s === 'poster' ? s : null; })()`, 30000);
  const count = (p) => p.eval(`(() => { const f = document.querySelector('.fwmav3d'), c = f && f.querySelector('canvas'), r = c && c.getBoundingClientRect();
    return { blocks: document.querySelectorAll('.fwmav3d').length, canvases: document.querySelectorAll('.fwmav3d canvas').length, canvas: r ? Math.round(r.width) + 'x' + Math.round(r.height) : 'none', shown: !!c && getComputedStyle(c).opacity === '1' && r.width > 100 && r.height > 50,
      caption: f ? f.querySelector('figcaption').innerText.trim() : '', drawing: document.querySelectorAll('figure.fwmav-hero svg').length, oldCaption: /hover \\(illustration\\)/.test(document.body.innerText), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
  const card = (p) => p.eval(`(() => { const i = document.querySelector('a[href$="/projects/1_fwmav_hover/"] .card img'); if (!i) return null; const r = i.getBoundingClientRect();
    return { src: i.currentSrc || i.src, alt: i.alt, loaded: i.complete && i.naturalWidth > 0, natural: i.naturalWidth + 'x' + i.naturalHeight, ratio: r.height ? +(r.width / r.height).toFixed(2) : 0 }; })()`);
  const p = await newPage();
  await p.media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
  if (HAS_3D) {
    for (const [id, path, what] of [['fwmav3d.home', '/', 'Home'], ['fwmav3d.project-page', '/projects/1_fwmav_hover/', 'Flapping-wing project page']]) {
      p.resetLog(); await p.goto(srv.url + path);
      const state = await settled(p); await sleep(1200);
      const c = classify(p.log), n = await count(p);
      const foreign = p.log.requests.filter((r) => /fwmav3d|three|gltf|glb|meshopt/i.test(r.url) && !isLocal(r.url));
      const clean = !c.firstErr.length && !c.exceptions.length && !c.csp.length && !c.failed1.length && !foreign.length;
      await S.check(id, `${what}: the 3D block is shown instead of the drawing (one block, the canvas appears, the block's caption, the drawing and its caption are gone), 0 console errors, 0 exceptions, 0 CSP violations, 0 failed requests`, () =>
        state === 'poster' && n.blocks === 1 && !n.drawing && !n.oldCaption && clean
          ? { manual: true, detail: 'this test browser has no WebGL, so the block stayed on the poster (1 block, no drawing, 0 errors); check the live view by hand in a normal browser' }
          : ok(state === 'live' && n.blocks === 1 && n.canvases === 1 && n.shown && !n.drawing && !n.oldCaption && /^3D model of the flapping-wing vehicle/.test(n.caption) && !n.sideways && clean,
            `state "${state}"; blocks ${n.blocks}, canvas ${n.canvas} (shown ${n.shown}); drawings ${n.drawing}; drawing caption ${n.oldCaption}; caption "${n.caption}"; sideways scroll ${n.sideways}; ${c.firstErr.length} errors, ${c.exceptions.length} exceptions, ${c.csp.length} CSP, ${c.failed1.length} failed, ${foreign.length} off-site 3D requests${c.firstErr.length || c.exceptions.length || c.csp.length ? ': ' + short([...c.exceptions, ...c.firstErr, ...c.csp.map((x) => x.text || JSON.stringify(x.details).slice(0, 200))]) : ''}`));
    }
    await open(p, srv.url + '/projects/');
    const k = await card(p), n = await count(p);
    await S.check('fwmav3d.card', '/projects/: the flapping-wing card shows a still picture of the 3D model (loaded, 8:5, alt text) and no live view', () =>
      ok(k && /\/assets\/fwmav3d\/card-800\.webp/.test(k.src) && k.loaded && k.natural === '800x500' && Math.abs(k.ratio - 1.6) < 0.03 && /^3D model of the flapping-wing vehicle/.test(k.alt) && !n.blocks,
        k ? `src ${new URL(k.src).pathname}, ${k.natural}, loaded ${k.loaded}, shown ${k.ratio}:1, alt "${k.alt}", live blocks on the page ${n.blocks}` : 'card picture not found'));
  } else {
    const HEAVY = /fwmav3d|three\.module|GLTFLoader|meshopt|\.glb/;
    await open(p, srv.url + '/');
    const n = await count(p), got = p.log.requests.filter((r) => HEAVY.test(r.url));
    await S.check('home.drawing', 'Home (3D block off): the animated drawing with its caption is shown, no 3D block and no 3D file is requested', () =>
      ok(n.drawing === 1 && n.oldCaption && !n.blocks && !got.length, `drawings ${n.drawing}; drawing caption ${n.oldCaption}; 3D blocks ${n.blocks}; 3D requests ${got.length}`));
    await open(p, srv.url + '/projects/');
    const k = await card(p), got2 = p.log.requests.filter((r) => HEAVY.test(r.url));
    await S.check('projects.card-drawing', '/projects/ (3D block off): the flapping-wing card shows the drawing, no 3D file is requested', () =>
      ok(k && /fwmav-hover\.svg/.test(k.src) && k.loaded && /^Drawing of/.test(k.alt) && !got2.length, k ? `src ${new URL(k.src).pathname}, loaded ${k.loaded}, alt "${k.alt}", 3D requests ${got2.length}` : 'card picture not found'));
    await open(p, srv.url + '/projects/1_fwmav_hover/');
    const m = await count(p), got3 = p.log.requests.filter((r) => HEAVY.test(r.url));
    await S.check('project-page.no-3d', 'Flapping-wing project page (3D block off): no 3D block and no 3D file is requested', () =>
      ok(!m.blocks && !got3.length, `3D blocks ${m.blocks}; 3D requests ${got3.length}`));
  }
  await p.close();
}

// ------------------------------------------------------------- links to the 3D page and the flying game (fwmav_pages in _config.yml)
// enabled: true  -> home (under the vehicle tile) and the flapping-wing project page (under the 3D view) show two plain links
// enabled: false -> neither page has them. FWMAV_PAGES=true|false says how the tested build was made when it did not use _config.yml alone.
{
  const blk = /^fwmav_pages:[ \t]*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(readFileSync(join(REPO, '_config.yml'), 'utf8'))?.[1] || '';
  const base = (/^[ \t]+base:[ \t]*["']?([^\s"'#]+)/m.exec(blk)?.[1] || '/fwmav').replace(/\/+$/, '');
  const on = process.env.FWMAV_PAGES ? process.env.FWMAV_PAGES === 'true' : /^[ \t]+enabled:[ \t]*true[ \t]*(#.*)?\r?$/m.test(blk);
  const read = (p) => p.eval(`(() => { const row = document.querySelector('.fwmav-pages'); const tile = document.querySelector('.hero-vehicle .fwmav3d__stage, .hero-vehicle .hero-slot, .fwmav3d.project-3d .fwmav3d__stage');
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom + scrollY), r: Math.round(r.right) }; };
    return { rows: document.querySelectorAll('.fwmav-pages').length, anywhere: [...document.querySelectorAll('a[href]')].filter((a) => a.getAttribute('href').startsWith(${JSON.stringify(base + '/')})).length,
      links: row ? [...row.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href'), text: a.textContent.trim(), target: a.getAttribute('target'), rel: a.getAttribute('rel'), shown: a.getClientRects().length > 0 && getComputedStyle(a).visibility === 'visible', arrow: getComputedStyle(a, '::after').content, ...box(a) })) : [],
      tile: tile ? box(tile) : null, primary: document.querySelectorAll('.hero .hero-btn').length, width: innerWidth, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
  const SIZES = [[390, 844, true], [768, 1024, false], [1440, 900, false]];
  for (const [id, path, what] of [['fwmav-pages.home', '/', 'Home'], ['fwmav-pages.project-page', '/projects/1_fwmav_hover/', 'Flapping-wing project page']]) {
    const rows = [];
    for (const [w, h, mobile] of SIZES) for (const scheme of ['light', 'dark']) {
      const p = await newPage({ width: w, height: h, mobile });
      await p.media([{ name: 'prefers-color-scheme', value: scheme }]);
      await open(p, srv.url + path, 1200);
      const r = await read(p), c = classify(p.log);
      if (on && r.links.length) { const y = Math.max(0, r.links[0].y - Math.round(h / 2)); await p.eval(`scrollTo(0, ${y})`); await sleep(250); await p.screenshot(join(SHOTS, `${id.replace('.', '-')}-${w}-${scheme}.png`)); }
      await p.close();
      rows.push({ w, scheme, ...r, errors: c.firstErr.length + c.exceptions.length, csp: c.csp.length });
    }
    if (on) {
      await S.check(id, `${what}: one row with the two links "3D page" and "Flying game (illustrative)" to ${base}/scroll/ and ${base}/game/, shown below the vehicle view, same tab, with an arrow, at least 44 px high, inside the page at 390 / 768 / 1440 px in light and dark; the top block keeps one primary button; 0 console errors, 0 CSP violations`, () => {
        const bad = rows.filter((r) => !(r.rows === 1 && r.anywhere === 2 && r.links.length === 2 && r.links[0].href === base + '/scroll/' && r.links[1].href === base + '/game/' && r.links[0].text === '3D page' && r.links[1].text === 'Flying game (illustrative)' &&
          r.links.every((l) => l.shown && !l.target && !l.rel && l.h >= 44 && l.x >= 0 && l.r <= r.width && /→/.test(l.arrow)) && (r.tile ? r.links.every((l) => l.y >= r.tile.b - 1) : path !== '/') &&(path !== '/' || r.primary === 1) && !r.sideways && !r.errors && !r.csp));
        const s = rows.find((r) => r.w === 390 && r.scheme === 'light');
        return ok(!bad.length, `${rows.length} views; 390 px: ${s.links.map((l) => `"${l.text}" ${l.w}×${l.h} at y ${l.y}`).join(', ')}, vehicle view ends at y ${s.tile?.b}; primary buttons in the top block ${s.primary}; failing views: ${bad.map((r) => `${r.w}/${r.scheme} (rows ${r.rows}, links ${r.links.map((l) => `${l.href} ${l.w}×${l.h} shown ${l.shown} arrow ${l.arrow}`).join(' | ')}, tile ${JSON.stringify(r.tile)}, sideways ${r.sideways}, errors ${r.errors}, CSP ${r.csp})`).join('; ') || 'none'}`);
      });
    } else {
      await S.check(id, `${what} (links off): no link to the 3D page or the game and no link row`, () => {
        const bad = rows.filter((r) => r.rows || r.anywhere);
        return ok(!bad.length, `${rows.length} views; rows ${rows[0].rows}; links below ${base}/: ${rows[0].anywhere}`);
      });
    }
  }
}

await browser.close();
await srv.close(); if (vsrv) await vsrv.close();
const sum = S.finish();
import('node:fs').then(({ writeFileSync }) => writeFileSync(join(HERE, 'pages.json'), JSON.stringify({ chrome: browser.version, node: process.version, pages: pageInfo, palette, third }, null, 2)));
void sum;
