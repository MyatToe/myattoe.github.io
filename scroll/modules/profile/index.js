// Module "profile": scroll-driven researcher profile card (CSS 3D) + "In the field" gallery strip.
// Contract: export meta + mount(el, opts) -> { update(p), resize(), setTheme(theme, bg), dispose() }.

export const meta = { id: 'profile', title: 'Researcher profile', minHeightVh: 160 };

import { siteUrl } from '../../../lib/site.js';   // links to the website: one base path for the whole repo

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const ramp = (p, a, b) => easeOut(clamp((p - a) / (b - a), 0, 1));
const r2 = (x) => Math.round(x * 1000) / 1000;

// University e-mail, percent-encoded exactly as in the public site's socials.yml (never written in plain text).
const EMAIL_HREF = 'mailto:%6D%79%61%74%74%6F%77%39%32@%6B%6F%6E%6B%75%6B.%61%63.%6B%72';

const ICONS = {
  orcid: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="currentColor" d="M8.3 6.9a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zM7.5 10h1.6v7.1H7.5zM10.7 10h3c2.8 0 4 1.8 4 3.55s-1.2 3.55-4 3.55h-3zm1.6 1.45v4.2h1.3c1.9 0 2.5-1.1 2.5-2.1s-.6-2.1-2.5-2.1z"/></svg>',
  github: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .3C5.4.3 0 5.7 0 12.3c0 5.3 3.4 9.8 8.2 11.4.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 24 12.3C24 5.7 18.6.3 12 .3z"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.4 20.4h-3.5v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9v5.7H9.4V9h3.4v1.6c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 1 1 0-4.1 2.1 2.1 0 0 1 0 4.1zM7.1 20.4H3.6V9h3.5v11.4zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6c0 .9.8 1.7 1.8 1.7h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
  email: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.2"/><path d="m3.5 7.5 8.5 5.8 8.5-5.8"/></svg>',
  cv: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 2.5h7.5l4.5 4.5v14.5h-12z"/><path d="M14 2.5V7h4.5"/><path d="M9.2 12.3h5.6M9.2 16h5.6"/></svg>',
  pubs: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 4.5h5.5a3 3 0 0 1 3 3v12.5a2.2 2.2 0 0 0-2.2-2.2H3.5z"/><path d="M20.5 4.5H15a3 3 0 0 0-3 3v12.5a2.2 2.2 0 0 1 2.2-2.2h6.3z"/></svg>',
};

const LINKS = [
  { k: 'orcid', label: 'ORCID', href: 'https://orcid.org/0000-0002-2882-3151', ext: true },
  { k: 'github', label: 'GitHub', href: 'https://github.com/MyatToe', ext: true },
  { k: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/myattoe', ext: true },
  { k: 'email', label: 'Email', href: EMAIL_HREF, ext: false },
  { k: 'cv', label: 'CV', href: siteUrl('cv/'), ext: false },
  { k: 'pubs', label: 'Publications', href: siteUrl('publications/'), ext: false },
];

const CHIPS = [
  'UAM & tiltrotor flight dynamics and control',
  'Flight control: LQR, sliding mode, MPC, PID',
  'System identification',
  'Flapping-wing MAVs',
  'Vehicle digital twins',
  'Physics-informed AI for dynamics',
];

const FACTS = [
  { v: '1', l: 'journal paper · Automatica (2021)', s: 'journal' },
  { v: '7', l: 'conference papers · KSAS / SASE', s: 'conf.' },
  { v: 'NRF', l: 'Basic Research Laboratory member', s: 'BRL' },
];

// The three professors in the flapping-wing PhD work (same links as the public site's about page).
const TEAM = [
  { n: 'Prof. Taesam Kang', r: 'Advisor · CSRL', href: 'https://sciprofiles.com/profile/2037377' },
  { n: 'Prof. Jungkeun Park', r: 'Co-supervisor', href: 'https://aeroeng.konkuk.ac.kr/aeroeng/11837/subview.do' },
  { n: 'Prof. Hoon Cheol Park', r: 'KUBeetle collaboration', href: 'https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/' },
];

const SHOTS = [
  { f: 'talk_vdt_1.jpg', cap: 'Presenting the vehicle digital twin', alt: 'Myat Toe at a lectern presenting a slide on the key modules of a vehicle digital twin' },
  { f: 'talk_vdt_2.jpg', cap: 'Presenting the vehicle digital twin', alt: 'Myat Toe speaking at a lectern next to a slide titled Digital Twin Technology' },
  { f: 'ksas2023_fall.jpg', cap: 'KSAS 2023 Fall Conference', alt: 'Myat Toe standing beside the KSAS 2023 Fall Conference sign' },
  { f: 'v22_osprey.jpg', cap: 'With a V-22 Osprey tiltrotor', alt: 'Myat Toe in front of a V-22 Osprey tiltrotor at an air show' },
  { f: 'nrf_brl_plaque.jpg', cap: 'NRF Basic Research Laboratory', alt: 'Plaque of the NRF Basic Research Laboratory, Martian Atmospheric Flying Robot Laboratory' },
];

const BIO = 'I work on hover control and system identification for flapping-wing micro air vehicles: small, light vehicles whose wings beat many times a second while the body responds far more slowly. I do this PhD work with my advisor Prof. Taesam Kang, my co-supervisor Prof. Jungkeun Park, and Prof. Hoon Cheol Park (KUBeetle collaboration) at Konkuk University. Before that I developed flight dynamics models, flight controllers and vehicle digital twins for UAM tiltrotor aircraft, including flight tests of a scaled box-wing tiltrotor eVTOL.';
const BIO_X = 'My M.Tech at IIT Bombay was on sliding-mode tracking control for non-minimum-phase systems';   // hidden on short phone viewports
const BIO_X_ADV = '(advisor <a href="https://scee.iitmandi.ac.in/faculty_personal.php?id=4jqlmgx" target="_blank" rel="noopener">Prof. Bijnan Bandyopadhyay</a>).';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function mount(el, opts = {}) {
  const reduced = !!opts.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const base = opts.assetsBase != null ? String(opts.assetsBase).replace(/\/?$/, '/') : new URL('../../assets/', import.meta.url).href;
  const photo = (f) => base + 'photos/' + f;

  el.classList.add('m-profile');
  if (reduced) el.classList.add('reduced');

  el.innerHTML = `
    <div class="pf-inner">
      <div class="pf-top">
        <div class="pf-stage">
          <div class="pf-card">
            <div class="pf-glow" aria-hidden="true"></div>
            <div class="pf-body">
              <div class="pf-photo-wrap">
                <span class="${reduced ? 'pf-ring-static' : 'pf-ring'}" aria-hidden="true"></span>
                <img class="pf-photo" src="${photo('profile.jpg')}" width="600" height="600" alt="Portrait of Myat Toe" decoding="async">
              </div>
              <div class="pf-id">
                <h2 class="pf-name">Myat Toe</h2>
                <p class="pf-role">PhD Candidate · Aerospace Information Engineering · Konkuk University, Seoul</p>
                <p class="pf-lab">Control System Research Lab (CSRL) · advisor <a href="https://sciprofiles.com/profile/2037377" target="_blank" rel="noopener noreferrer">Prof. Taesam Kang</a> · co-supervisor <a href="https://aeroeng.konkuk.ac.kr/aeroeng/11837/subview.do" target="_blank" rel="noopener noreferrer">Prof. Jungkeun Park</a></p>
                <p class="pf-lab">Collaborations: KUBeetle with <a href="https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/" target="_blank" rel="noopener noreferrer">Prof. Hoon Cheol Park</a> · flat-cable design with <a href="https://www.konkuk.ac.kr/en/14567/subview.do?enc=Zm5jdDF8QEB8JTJGcHJvZkluZm8lMkZlbiUyRjM5NyUyRjIxOTIwMTg2JTJGdmlldy5kbyUzRnNyY2hDdGdyJTNEJTI2" target="_blank" rel="noopener noreferrer">Prof. KeeHyun Shin</a> and <a href="http://toba.kr/" target="_blank" rel="noopener noreferrer">TOBA Co., Ltd.</a> (external)</p>
              </div>
              <nav class="pf-links" aria-label="Profile links">
                ${LINKS.map((l) => `<a class="pf-btn" href="${l.href}"${l.ext ? ' target="_blank" rel="noopener"' : ''} aria-label="${l.label}">${ICONS[l.k]}<span>${l.label}</span></a>`).join('')}
              </nav>
            </div>
          </div>
        </div>
        <div class="pf-text">
          <div class="pf-intro">
            <p class="pf-kicker">10 · Researcher profile</p>
            <p class="pf-bio" style="margin-top:0.6rem">${esc(BIO)} <span class="pf-bio-x">${esc(BIO_X)} ${BIO_X_ADV}</span></p>
            <p class="pf-lab pf-lab-text">Control System Research Lab (CSRL) · advisor <a href="https://sciprofiles.com/profile/2037377" target="_blank" rel="noopener noreferrer">Prof. Taesam Kang</a> · co-supervisor <a href="https://aeroeng.konkuk.ac.kr/aeroeng/11837/subview.do" target="_blank" rel="noopener noreferrer">Prof. Jungkeun Park</a></p>
            <p class="pf-lab pf-lab-text">Collaborations: KUBeetle with <a href="https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/" target="_blank" rel="noopener noreferrer">Prof. Hoon Cheol Park</a> · flat-cable design with <a href="https://www.konkuk.ac.kr/en/14567/subview.do?enc=Zm5jdDF8QEB8JTJGcHJvZkluZm8lMkZlbiUyRjM5NyUyRjIxOTIwMTg2JTJGdmlldy5kbyUzRnNyY2hDdGdyJTNEJTI2" target="_blank" rel="noopener noreferrer">Prof. KeeHyun Shin</a> and <a href="http://toba.kr/" target="_blank" rel="noopener noreferrer">TOBA Co., Ltd.</a> (external)</p>
          </div>
          <div class="pf-chipbox">
            <p class="pf-sub">Research interests</p>
            <ul class="pf-chips">${CHIPS.map((c) => `<li class="pf-chip">${esc(c)}</li>`).join('')}</ul>
          </div>
          <div class="pf-teambox">
            <p class="pf-sub">Flapping-wing PhD team · Konkuk University</p>
            <ul class="pf-team">${TEAM.map((t) => `<li class="pf-prof"><a href="${t.href}" target="_blank" rel="noopener noreferrer">${esc(t.n)}</a><span>${esc(t.r)}</span></li>`).join('')}</ul>
          </div>
          <ul class="pf-facts">${FACTS.map((f) => `<li class="pf-fact"><b data-short="${esc(f.s)}">${f.v}</b><span>${esc(f.l)}</span></li>`).join('')}</ul>
        </div>
      </div>
      <section class="pf-gallery" aria-label="In the field">
        <h3>In the field</h3>
        <ul class="pf-strip">
          ${SHOTS.map((s, i) => `<li class="pf-shot"><figure><button type="button" data-i="${i}" aria-label="Enlarge: ${esc(s.cap)}"><img src="${photo(s.f)}" alt="${esc(s.alt)}" loading="lazy" decoding="async"></button><figcaption>${esc(s.cap)}</figcaption></figure></li>`).join('')}
        </ul>
      </section>
    </div>
    <div class="pf-lightbox" role="dialog" aria-modal="true" aria-label="Photo" hidden>
      <button type="button" class="pf-close" aria-label="Close">&times;</button>
      <figure><img alt=""><figcaption></figcaption></figure>
    </div>`;

  const q = (s) => el.querySelector(s);
  const card = q('.pf-card'), body = q('.pf-body'), glow = q('.pf-glow'), stage = q('.pf-stage');
  const intro = q('.pf-intro'), chipbox = q('.pf-chipbox'), chips = [...el.querySelectorAll('.pf-chip')];
  const facts = [...el.querySelectorAll('.pf-fact')];
  const profs = [...el.querySelectorAll('.pf-prof')];
  const gallery = q('.pf-gallery'), shots = [...el.querySelectorAll('.pf-shot')];
  const lightbox = q('.pf-lightbox'), lbImg = lightbox.querySelector('img'), lbCap = lightbox.querySelector('figcaption');

  // ---------- theme ----------
  function setTheme(theme, bg) {
    const dark = bg === 'mars' || theme !== 'light';
    el.classList.toggle('is-dark', dark);
    el.classList.toggle('is-light', !dark);
    el.classList.toggle('bg-mars', bg === 'mars');
    el.classList.toggle('bg-studio', bg !== 'mars');
  }
  setTheme(opts.theme || 'light', opts.bg || 'mars');

  // ---------- pointer tilt (desktop, fine pointer only) ----------
  const finePointer = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  let hover = false, tx = 0, ty = 0, rx = 0, ry = 0;        // target / current tilt in degrees
  let rect = null;
  const onEnter = () => { rect = card.getBoundingClientRect(); hover = true; };
  const onMove = (e) => {
    if (!rect) rect = card.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1) * 2 - 1;
    const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1) * 2 - 1;
    ty = nx * 9; tx = -ny * 7;
    el.style.setProperty('--pf-mx', `${r2((nx + 1) * 50)}%`);
    el.style.setProperty('--pf-my', `${r2((ny + 1) * 50)}%`);
  };
  const onLeave = () => { hover = false; tx = 0; ty = 0; el.style.setProperty('--pf-mx', '50%'); el.style.setProperty('--pf-my', '35%'); };
  if (finePointer && !reduced) {
    stage.addEventListener('pointerenter', onEnter);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
  }

  // ---------- lightbox ----------
  const openLb = (i) => {
    const s = SHOTS[i]; if (!s) return;
    lbImg.src = photo(s.f); lbImg.alt = s.alt; lbCap.textContent = s.cap;
    lightbox.hidden = false; lightbox.classList.add('open');
    lightbox.querySelector('.pf-close').focus();
  };
  const closeLb = () => { lightbox.classList.remove('open'); lightbox.hidden = true; lbImg.removeAttribute('src'); };
  const onStripClick = (e) => { const b = e.target.closest('button[data-i]'); if (b) openLb(+b.dataset.i); };
  const onLbClick = (e) => { if (e.target === lightbox || e.target.closest('.pf-close')) closeLb(); };
  const onKey = (e) => { if (e.key === 'Escape' && !lightbox.hidden) closeLb(); };
  q('.pf-strip').addEventListener('click', onStripClick);
  lightbox.addEventListener('click', onLbClick);
  document.addEventListener('keydown', onKey);

  // ---------- scroll-driven state ----------
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const stagger = (nodes, p, a, b, dir) => {
    const n = nodes.length;
    nodes.forEach((node, i) => {
      const s = a + (b - a) * (i / Math.max(1, n)) * 0.55;
      const t = ramp(p, s, s + (b - a) * 0.6);
      node.style.opacity = r2(t);
      node.style.transform = reduced ? '' : `translate3d(${r2((1 - t) * dir)}rem, 0, 0)`;
    });
  };
  function applyStatic(p) {
    // card 0 → 0.28, bio 0.22 → 0.42, chips 0.30 → 0.58, facts 0.42 → 0.62, gallery 0.55 → 0.92
    const tc = ramp(p, 0, 0.28);
    card.style.opacity = r2(tc);
    const ti = ramp(p, 0.22, 0.42);
    intro.style.opacity = r2(ti);
    intro.style.transform = reduced ? '' : `translate3d(0, ${r2((1 - ti) * 1.2)}rem, 0)`;
    chipbox.querySelector('.pf-sub').style.opacity = r2(ramp(p, 0.3, 0.42));
    stagger(chips, p, 0.3, 0.58, 1.2);
    stagger(profs, p, 0.36, 0.56, 0);
    stagger(facts, p, 0.42, 0.62, 0);
    facts.forEach((f) => { if (!reduced) f.style.transform = `translate3d(0, ${r2((1 - parseFloat(f.style.opacity)) * 0.8)}rem, 0)`; });
    const tg = ramp(p, 0.55, 0.8);
    gallery.style.opacity = r2(tg);
    gallery.style.transform = reduced ? '' : `translate3d(${r2((1 - tg) * 12)}%, 0, 0)`;
    stagger(shots, p, 0.58, 0.92, 2.5);
    return tc;
  }
  function update(p) {
    p = clamp(+p || 0, 0, 1);
    const tc = applyStatic(p);
    if (reduced) { card.style.transform = ''; glow.style.transform = 'translateZ(-2.5rem)'; return; }
    // fly-in with depth: from far behind, below, pitched back
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const tsec = (now - t0) / 1000;
    const swayX = hover ? 0 : Math.sin(tsec * 0.55) * 1.6;
    const swayY = hover ? 0 : Math.cos(tsec * 0.41) * 2.4;
    const k = hover ? 0.12 : 0.06;
    rx += (tx + swayX - rx) * k;
    ry += (ty + swayY - ry) * k;
    const fly = 1 - tc;
    card.style.transform =
      `translate3d(0, ${r2(fly * 6)}vh, ${r2(-fly * 40)}rem) rotateX(${r2(fly * 22 + rx)}deg) rotateY(${r2(ry)}deg)`;
    glow.style.transform = `translate3d(${r2(-ry * 0.08)}rem, ${r2(rx * 0.08)}rem, -2.5rem)`;
    body.style.setProperty('--pf-sheen', hover ? '1' : '0.6');
  }
  function resize() { rect = null; }
  function dispose() {
    stage.removeEventListener('pointerenter', onEnter);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('keydown', onKey);
    el.innerHTML = '';
    el.classList.remove('m-profile', 'reduced', 'is-dark', 'is-light', 'bg-mars', 'bg-studio');
  }

  update(0);
  return { update, resize, setTheme, dispose };
}
