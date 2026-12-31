// Flight certificate: the result card ("You did it"). Mounts into a container it is given and removes itself again;
// styles are in certificate.css (all rules are scoped under .fc-root). No globals, no storage, no network: the
// picture is made on a canvas in this browser, the download uses a blob: URL that is revoked afterwards, and the
// personal link keeps the result in the URL fragment.
//
// Every piece of visitor text (the name) is set with textContent / input.value and drawn with canvas fillText.
import { cleanName, NAME_MAX } from './text.js';
import { encodeLink, isFinished } from './record.js';
import { renderCertificate, certificateLines, DEFAULT_SITE } from './render.js';

let uid = 0;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

// mountCertificate(container, options) -> { element, close(), setSnapshot(image, { focus, zoom, scene, sceneCredit }), getName() }
//   record       a finished flight record (record.js)
//   name         initial name (optional)
//   snapshot     optional picture of the game view (canvas / ImageBitmap / loaded <img>), sceneCredit its credit line,
//                focus [x, y] (0..1) and zoom (1..3) say which part of it is shown (default: the centre, no zoom)
//   scene        'mars' | 'earth': the environment the picture shows (label on the picture, self-drawn backdrop)
//   siteLabel    site address printed on the certificate (plain text)
//   linkBase     address the personal link points to, without a fragment (default: this page)
//   fromLink     true when the certificate was opened from a personal link: read-only name, different words
//   onClose      called once after the card was closed ("Keep flying", Esc)
export function mountCertificate(container, { record, name = '', snapshot = null, scene, sceneCredit = '', focus, zoom, siteLabel = DEFAULT_SITE, linkBase = '', fromLink = false, onClose = null, festive = false } = {}) {
  if (!container || !record) throw new Error('mountCertificate: a container and a record are needed');
  const id = 'fc' + (++uid);
  const state = { name: cleanName(name), format: 'landscape', snapshot, scene, sceneCredit, focus, zoom, festive: festive === true, closed: false, urls: new Set(), timers: new Set(), raf: 0 };
  const returnFocus = document.activeElement;

  const root = el('div', 'fc-root');
  const card = el('div', 'fc-card');
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', id + 't'); card.tabIndex = -1;
  root.appendChild(card);

  const head = el('div', 'fc-head');
  head.appendChild(el('p', 'fc-kicker', 'Illustrative game'));
  const title = el('h2', 'fc-title', fromLink ? 'Flight certificate' : 'You did it'); title.id = id + 't';
  head.appendChild(title);
  head.appendChild(el('p', 'fc-lead', fromLink
    ? 'This certificate was opened from a personal link. It is a souvenir of an illustrative game, not proof of anything.'
    : (isFinished(record) ? 'All 9 rings passed. Here is your flight certificate, a souvenir of an illustrative game.' : 'Here is your flight certificate so far, a souvenir of an illustrative game.')));
  card.appendChild(head);

  const grid = el('div', 'fc-grid');
  card.appendChild(grid);

  // preview: the canvas is a picture for sighted visitors; the same words follow as real text for screen readers
  const fig = el('div', 'fc-preview');
  const canvas = el('canvas', 'fc-canvas');
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Preview of the flight certificate'); canvas.setAttribute('aria-describedby', id + 'alt');
  const alt = el('div', 'fc-sr'); alt.id = id + 'alt';
  fig.appendChild(canvas); fig.appendChild(alt);
  grid.appendChild(fig);

  const side = el('div', 'fc-side');
  grid.appendChild(side);
  const facts = el('dl', 'fc-record');
  side.appendChild(facts);

  let input = null;
  if (!fromLink) {
    const field = el('div', 'fc-field');
    const label = el('label', 'fc-label', 'Name on the certificate (optional)'); label.htmlFor = id + 'n';
    input = el('input', 'fc-input'); input.id = id + 'n'; input.type = 'text'; input.maxLength = NAME_MAX * 4; input.value = state.name;
    input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'words'); input.placeholder = 'Guest pilot';
    input.setAttribute('aria-describedby', id + 'h');
    const hint = el('p', 'fc-hint', `Up to ${NAME_MAX} characters. It stays in this browser.`); hint.id = id + 'h';
    field.appendChild(label); field.appendChild(input); field.appendChild(hint);
    side.appendChild(field);
  }

  const shape = el('fieldset', 'fc-shape');
  shape.appendChild(el('legend', 'fc-label', 'Picture'));
  for (const [value, text] of [['landscape', 'Wide'], ['square', 'Square']]) {
    const l = el('label', 'fc-pick'), r = el('input');
    r.type = 'radio'; r.name = id + 'f'; r.value = value; r.checked = value === state.format;
    r.addEventListener('change', () => { if (r.checked) { state.format = value; draw(); } });
    l.appendChild(r); l.appendChild(el('span', '', text)); shape.appendChild(l);
  }
  side.appendChild(shape);

  const buttons = el('div', 'fc-buttons');
  const button = (text, cls, fn) => { const b = el('button', 'fc-btn ' + cls, text); b.type = 'button'; b.addEventListener('click', fn); buttons.appendChild(b); return b; };
  const bDownload = button('Download picture', 'fc-main', download);
  const bShare = button('Share', '', share); bShare.hidden = true;
  const bCopy = button('Copy link', '', copyLink);
  if (!isFinished(record)) bCopy.hidden = true;                     // a personal link exists for a finished flight only
  const bClose = button(fromLink ? 'Fly it yourself' : 'Keep flying', 'fc-ghost', () => close());
  side.appendChild(buttons);

  const linkBox = el('input', 'fc-input fc-link'); linkBox.type = 'text'; linkBox.readOnly = true; linkBox.hidden = true;
  linkBox.setAttribute('aria-label', 'Personal link to this certificate');
  side.appendChild(linkBox);
  const status = el('p', 'fc-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  side.appendChild(status);
  side.appendChild(el('p', 'fc-note', fromLink
    ? 'The link contains the name and the result; nothing is stored on a server. Anyone can edit such a link.'
    : 'The link contains your name and result; nothing is stored on a server.'));

  // ---------------------------------------------------------------- drawing
  function draw() {
    state.raf = 0;
    if (state.closed) return;
    const t = renderCertificate(canvas, { record, name: state.name, snapshot: state.snapshot, scene: state.scene, sceneCredit: state.sceneCredit, focus: state.focus, zoom: state.zoom, siteLabel, format: state.format, festive: state.festive });
    canvas.dataset.format = state.format;
    alt.replaceChildren(...certificateLines(t).map((line) => el('p', '', line)));
    const rows = [...t.stats, ['Flown', t.badges.join(' · ')], ['Date', t.date]];
    facts.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', '', k.charAt(0) + k.slice(1).toLowerCase()), el('dd', '', v)]));
  }
  const later = () => { if (!state.raf) state.raf = requestAnimationFrame(draw); };
  const say = (text) => { status.textContent = text; };
  const wait = (fn, ms) => { const t = setTimeout(() => { state.timers.delete(t); fn(); }, ms); state.timers.add(t); };
  if (input) input.addEventListener('input', () => { state.name = cleanName(input.value); later(); });

  // ---------------------------------------------------------------- picture: download and share
  const fileName = () => `flight-certificate-${record.day || 'game'}${state.format === 'square' ? '-square' : ''}.png`;
  const toBlob = () => new Promise((resolve) => {
    try { draw(); canvas.toBlob((b) => resolve(b), 'image/png'); } catch (e) { resolve(null); }   // e.g. a snapshot the browser will not export
  });
  async function download() {
    const blob = await toBlob();
    if (!blob || state.closed) { say('The picture could not be made in this browser.'); return; }
    const url = URL.createObjectURL(blob); state.urls.add(url);
    const a = el('a'); a.href = url; a.download = fileName(); a.hidden = true;
    root.appendChild(a); a.click(); a.remove();
    wait(() => { URL.revokeObjectURL(url); state.urls.delete(url); }, 20000);
    say('Picture saved as ' + fileName() + '.');
  }
  const shareFile = (blob) => new File([blob], fileName(), { type: 'image/png' });
  try {
    if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && typeof File === 'function'
      && navigator.canShare({ files: [new File([new Uint8Array(1)], 'c.png', { type: 'image/png' })] })) bShare.hidden = false;
  } catch (e) { bShare.hidden = true; }
  async function share() {
    const blob = await toBlob();
    if (!blob || state.closed) { say('The picture could not be made in this browser.'); return; }
    try { await navigator.share({ files: [shareFile(blob)], title: 'Flight certificate', text: 'Flight certificate from an illustrative browser game.' }); }
    catch (e) { if (!e || e.name !== 'AbortError') say('Sharing did not work here. You can download the picture instead.'); }
  }

  // ---------------------------------------------------------------- personal link (fragment only)
  function linkText() {
    const code = encodeLink(record, state.name);
    if (!code) return '';
    let base = linkBase;
    if (!base) { try { base = location.origin + location.pathname + location.search; } catch (e) { base = ''; } }
    return base.split('#')[0] + '#cert=' + code;
  }
  async function copyLink() {
    const link = linkText();
    if (!link) { say('A link can be made after all rings are passed.'); return; }
    let copied = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(link); copied = true; } } catch (e) { copied = false; }
    if (state.closed) return;
    linkBox.value = link; linkBox.hidden = false;
    if (copied) say('Link copied.');
    else { linkBox.focus(); linkBox.select(); say('Copy the link from the field above.'); }
  }

  // ---------------------------------------------------------------- keyboard: Esc closes, Tab stays inside, keys do not reach the game
  const focusables = () => [...card.querySelectorAll('button, input, a[href]')].filter((n) => !n.hidden && !n.disabled && n.offsetParent !== null);
  function onKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(); if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], at = document.activeElement;
    // a radio group is one Tab stop: leaving it from either radio counts as leaving the group
    if (e.shiftKey && (at === first || at === card || !card.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !card.contains(at))) { e.preventDefault(); first.focus(); }
  }
  const swallow = (e) => e.stopPropagation();
  root.addEventListener('keydown', onKey);
  root.addEventListener('keyup', swallow);
  root.addEventListener('keypress', swallow);
  const onFocusIn = (e) => { if (!state.closed && !root.contains(e.target)) card.focus({ preventScroll: true }); };   // focus never leaves the open card
  document.addEventListener('focusin', onFocusIn);

  function close() {
    if (state.closed) return;
    state.closed = true;
    if (state.raf) cancelAnimationFrame(state.raf);
    for (const t of state.timers) clearTimeout(t);
    for (const u of state.urls) URL.revokeObjectURL(u);
    state.timers.clear(); state.urls.clear();
    document.removeEventListener('focusin', onFocusIn);
    root.remove();
    try { if (returnFocus && returnFocus.focus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true }); } catch (e) { /* nothing to return to */ }
    if (typeof onClose === 'function') onClose({ name: state.name });
  }

  container.appendChild(root);
  draw();
  card.focus({ preventScroll: true });
  return {
    element: root,
    close,
    getName: () => state.name,
    setSnapshot(image, view = {}) {
      state.snapshot = image || null; state.focus = view.focus; state.zoom = view.zoom;
      if (view.scene) state.scene = view.scene;
      if (typeof view.sceneCredit === 'string') state.sceneCredit = view.sceneCredit;
      later();
    },
    buttons: { download: bDownload, share: bShare, copy: bCopy, close: bClose },
  };
}
