// Scroll-driven research page: shared 3D vehicle (exploded view) + lazily loaded section modules.
// Scene units: cm, Y up, body centred at the origin. Each wing strokes about a vertical steel shaft at x = ±1.98.
//
// Page model (see index.html): every <section class="sec"> is one scroll stop whose content is pinned for one
// viewport. "vehicle" sections play a slice [va, vb] of the vehicle camera timeline v (0..1) on the shared canvas;
// "module" sections mount scroll/modules/<id>/index.js into their .host and receive update(p) with their own local
// progress p (0..1) while they are on screen. The vehicle canvas fades out whenever no vehicle section is on screen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createMission } from './mission.js';
import { makeMaterials, matFor, addBoxUVs, springRig, createMars, loadBg, saveBg, MARS, TWIST, addWingVeins, refineAlongX, RIM_LIGHTS, RIM_COLOR } from '../lib/extras.js';
import { siteUrl } from '../lib/site.js';
import { festiveOn, setFestive, onFestive, initFestive } from '../lib/festive.js';
import { createTopicBg } from './topicbg.js';

const qs = new URLSearchParams(location.search);
if (qs.get('theme') === 'light' || qs.get('theme') === 'dark') document.documentElement.dataset.theme = qs.get('theme');

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // easeInOutCubic
const ramp = (p, a, b) => ease(clamp((p - a) / (b - a), 0, 1));
const D2R = Math.PI / 180;
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// reduced motion: wing stroke, hover bob and camera drift stop. Read at load and followed live (the setting can be
// switched while the page is open); modules and the mission inset get the value they were created with.
const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
let reduce = qs.has('reduce') || reduceMq.matches;
reduceMq.addEventListener('change', (e) => { reduce = qs.has('reduce') || e.matches; });
const mq = matchMedia('(max-width: 767px)');
// Debug / screenshot parameters: ?p=0..1 (whole page), ?section=<id>&sp=0..1 (one section's local progress),
// ?t=phase freezes the wing stroke. In debug mode the page scrolls inside <main> (see style.css).
const DEBUG_P = qs.has('p') ? clamp(parseFloat(qs.get('p')) || 0, 0, 1) : null;
const DEBUG_SEC = qs.get('section');
const DEBUG_SP = clamp(parseFloat(qs.get('sp')) || 0, 0, 1);
const DEBUG = DEBUG_P !== null || DEBUG_SEC !== null;
const FREEZE_T = qs.has('t') ? parseFloat(qs.get('t')) || 0 : null;
// ?cam=x,y,z&look=x,y,z[&fov=deg] (cm): fixed close-up camera for screenshots, replaces the timeline camera
const vec3q = (k) => { const a = (qs.get(k) || '').split(',').map(Number); return a.length === 3 && a.every(Number.isFinite) ? a : null; };
const CAM_OVR = vec3q('cam') && vec3q('look') ? { pos: vec3q('cam'), look: vec3q('look'), fov: clamp(parseFloat(qs.get('fov')) || 35, 5, 90) } : null;
const FLAP_HZ = 1.4;            // display frequency (the real vehicle flaps much faster)
const ASSETS = new URL('assets/', import.meta.url).href;   // from this file, not the page address: the page is also served at the root of the host   // photos for the modules (scroll/assets/photos/)

// ---------- vehicle timeline: camera keyframes over v = 0..1 (az/el in degrees, dist in cm, sx/sy = screen shift in NDC) ----------
const KEYS_DESKTOP = [
  { p: 0.00, az: -32, el: 14, dist: 33, sx: 0.30, sy: 0.00 },
  { p: 0.10, az: -20, el: 16, dist: 33, sx: 0.30, sy: 0.00 },
  { p: 0.22, az: 52, el: 16, dist: 31, sx: -0.28, sy: 0.00 },
  { p: 0.32, az: 62, el: 18, dist: 31, sx: -0.28, sy: 0.00 },
  { p: 0.43, az: 20, el: 18, dist: 54, sx: 0.30, sy: -0.04 },
  { p: 0.57, az: 30, el: 18, dist: 54, sx: 0.30, sy: -0.04 },
  { p: 0.67, az: -6, el: 34, dist: 40, sx: -0.30, sy: 0.02 },
  { p: 0.78, az: -14, el: 34, dist: 40, sx: -0.30, sy: 0.02 },
  { p: 0.87, az: -18, el: 14, dist: 52, sx: 0.55, sy: 0.00 },
  { p: 0.94, az: -8, el: 14, dist: 52, sx: 0.55, sy: 0.00 },
  { p: 1.00, az: 0, el: 12, dist: 50, sx: 0.00, sy: 0.30 },
];
// Mobile: one gentle orbit, model kept in the upper part of the screen, text panel at the bottom.
const KEYS_MOBILE = [
  { p: 0.00, az: -25, el: 16, dist: 52, sx: 0, sy: 0.36 },
  { p: 0.30, az: 40, el: 14, dist: 52, sx: 0, sy: 0.36 },
  { p: 0.45, az: 25, el: 18, dist: 84, sx: 0, sy: 0.36 },
  { p: 0.57, az: 30, el: 18, dist: 84, sx: 0, sy: 0.36 },
  { p: 0.70, az: -10, el: 32, dist: 58, sx: 0, sy: 0.36 },
  { p: 0.85, az: -15, el: 14, dist: 80, sx: 0, sy: 0.50 },
  { p: 1.00, az: 0, el: 12, dist: 80, sx: 0, sy: 0.50 },
];
function camAt(keys, p) {
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1].p) i++;
  const a = keys[i], b = keys[i + 1];
  const t = ease(clamp((p - a.p) / (b.p - a.p), 0, 1));
  const o = {};
  for (const k of ['az', 'el', 'dist', 'sx', 'sy']) o[k] = lerp(a[k], b[k], t);
  return o;
}
// Explode, staggered in ST_N stages (each ramps over ST_W of v, starts spaced evenly): 0 plastic cap, 1 extension
// springs, 2 wing caps, 3 wings + shafts, 4 spur gears, 5 motors + pinions + yaw-bias link, 6 board.
// Explode 0.36→0.49, hold, reassemble in reverse order 0.56→0.66. Stroke arc and yaw-bias tilt 0.64→0.80.
const ST_N = 7, ST_W = 0.045, ST_E = [0.36, 0.49], ST_R = [0.56, 0.66];
function stageAt(p, i) {
  const a = ST_E[0] + ((ST_E[1] - ST_W - ST_E[0]) * i) / (ST_N - 1);
  const b = ST_R[0] + ((ST_R[1] - ST_W - ST_R[0]) * (ST_N - 1 - i)) / (ST_N - 1);
  return ramp(p, a, a + ST_W) * (1 - ramp(p, b, b + ST_W));
}
const arcAt = (p) => ramp(p, 0.64, 0.70) * (1 - ramp(p, 0.78, 0.83));
// Exploded offsets (cm). The plastic cap lifts highest; the springs let go of both holes and float below it in their
// rest shape; the wing caps (carbon arms) lift off the spur gears; each wing stays on its steel shaft and the pair
// moves outward; the spur gears lift a little; motors, yaw-bias link and board move down.
const EXP = { capUp: 6.6, springUp: 4.8, springOut: 1.5, wcapUp: 3.2, wcapOut: 1.0, gearUp: 1.7, wingOut: 4.4, wingUp: 0.4,
  motorDown: 3.4, motorOut: 1.4, yawDown: 2.4, yawFwd: 3.4, boardDown: 5.2 };
const PIVOT_Y = 1.276;            // yaw-bias tilt pivot: top frame plate (OBJ z = 0)
const YAW_L = 2.75, YAW_R = 1.96; // cm: pivot -> yaw-bias link (OBJ z = -27.5 mm); link arm radius (shaft extension x = ±19.6 mm)
const YAW_TILT = 6 * D2R;         // illustrative stroke-plane tilt in the "closing the loop" section
const PITCH_LAG = 0.03;           // passive pitch lags the stroke by this fraction of a cycle
// One download per model file: the intro and board modules load the same two .glb files as this page. With THREE.Cache on,
// three.js keeps the fetched bytes by URL (and joins requests that are still running), so each file is fetched once and
// every module still parses its own copy. The URLs are absolute so that all modules ask for exactly the same string.
THREE.Cache.enabled = true;
const MODEL_URL = new URL('../model/fwmav.glb', import.meta.url).href;
const BOARD_URL = new URL('modules/board/board.glb', import.meta.url).href, BOARD_PLACEMENT = new URL('modules/board/placement.json', import.meta.url).href;

// ---------- renderer ----------
// No WebGL (old browser, blocked GPU, lost driver): show the text-only version (scroll/nogl.css) instead of a loader
// that never ends. The probe uses its own throw-away canvas, so three.js does not log an error for a missing context.
const canvas = document.getElementById('gl');
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
let renderer = null;
if (webglOK()) {
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: DEBUG }); } catch (e) { renderer = null; }
}
if (!renderer) {
  document.getElementById('noglCss').media = 'all';
  document.documentElement.classList.add('nogl');
  console.info('[scroll] WebGL is not available: showing the text-only version');
  window.__nogl = true;
  await new Promise(() => {});   // stop here: nothing below can run without a renderer
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 6000);

const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.8); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(12, 30, 18); scene.add(key);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004;
Object.assign(key.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 5, far: 90 });
const fill = new THREE.DirectionalLight(0xdfe8f2, 0.9); fill.position.set(-15, 8, -10); scene.add(fill);
// Studio + dark only: two cool lights from behind and above put a bright edge on the dark carbon frame, the motors and
// the wing spars, so the vehicle stands out from the dark backdrop. Off (not in the scene's light list) in every other mode.
const rims = RIM_LIGHTS.map(([x, y, z, k]) => { const l = new THREE.DirectionalLight(RIM_COLOR, k); l.position.set(x, y, z); l.visible = false; scene.add(l); return l; });

const vehicle = new THREE.Group(); scene.add(vehicle);
vehicle.position.y = -0.3;
const mars = createMars({ horizon: '../assets/nasa/jezero_horizon_strip.png' }); scene.add(mars);
// mission-control inset (Mars only, #s-vehicle / #s-closing): see scroll/mission.js
const MC_SECTIONS = ['vehicle', 'closing'];
const mission = createMission({ THREE, renderer, scene, vehicle, groundY: MARS.groundY, reduce, flapHz: FLAP_HZ });

// ---------- materials ----------
const MAT = makeMaterials(renderer);
MAT.arc = new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthTest: false });

// ---------- background mode: Mars (default) or Studio; theme = light/dark of the studio palette ----------
let bg = loadBg(qs);
const toggle = document.getElementById('bgToggle');
const themeBtn = document.getElementById('themeToggle');
const themeNow = () => document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
// marsK: 1 inside the Mars part of the page (intro ... closing), 0 from the first other section on (and always 0 in the
// Studio mode). It fades the 3D Mars scene, its fog and its warm light into the neutral studio look; the CSS side is the
// stack of topic layers (topicbg.js). The vehicle canvas is already faded out between those parts, so the switch is invisible.
let marsK = bg === 'mars' ? 1 : 0, lightsDark = false, topicBg = null;
const L_MARS = { hc: new THREE.Color(0xf3d2b0), hg: new THREE.Color(0x8a4a2a), hi: 1.5, kc: new THREE.Color(0xfff0de), ki: 2.6, fc: new THREE.Color(0xe8b98f), fi: 0.55 };
const cA = new THREE.Color(), cB = new THREE.Color();
function applyLights() {
  const k = bg === 'mars' ? marsK : 0, dark = lightsDark;
  mars.visible = k > 0.001;
  scene.fog = k > 0.001 ? new THREE.Fog(MARS.haze, 250, 3400) : null;
  const S = { hc: 0xffffff, hg: dark ? 0x5a6472 : 0xb8c2cc, hi: dark ? 1.9 : 1.8, kc: 0xffffff, ki: 2.2, fc: 0xdfe8f2, fi: 0.9 };
  hemi.color.copy(cA.set(S.hc).lerp(L_MARS.hc, k)); hemi.groundColor.copy(cB.set(S.hg).lerp(L_MARS.hg, k)); hemi.intensity = lerp(S.hi, L_MARS.hi, k);
  key.color.copy(cA.set(S.kc).lerp(L_MARS.kc, k)); key.intensity = lerp(S.ki, L_MARS.ki, k);
  fill.color.copy(cA.set(S.fc).lerp(L_MARS.fc, k)); fill.intensity = lerp(S.fi, L_MARS.fi, k);
  rims.forEach((l, i) => { l.visible = dark && k < 0.999; l.intensity = RIM_LIGHTS[i][3] * (1 - k); });
  document.documentElement.dataset.mz = k > 0.001 ? '1' : '0';
}
function applyBg() {
  document.documentElement.dataset.bg = bg;
  const m = bg === 'mars';
  lightsDark = css('color-scheme') === 'dark';
  applyLights();
  MAT.arc.color.set(css('--accent') || '#1f4e79');
  toggle.querySelectorAll('span').forEach((s) => s.classList.toggle('on', s.dataset.v === bg));
  toggle.setAttribute('aria-pressed', String(m));
  const th = themeNow();
  themeBtn.querySelectorAll('span').forEach((s) => s.classList.toggle('on', s.dataset.t === th));
  themeBtn.setAttribute('aria-pressed', String(th === 'dark'));
  for (const s of sections) if (s.api) s.api.setTheme(th, bg);
  if (topicBg) topicBg.refresh();   // canvas backdrops re-read their colours
}
toggle.addEventListener('click', () => { bg = bg === 'mars' ? 'studio' : 'mars'; saveBg(bg); applyBg(); });
// studio light/dark: an explicit choice overrides the system setting and is remembered (storage may be unavailable)
themeBtn.addEventListener('click', () => {
  const t = themeNow() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('fwmav-theme', t); } catch (e) { /* private mode: choice lasts for this visit only */ }
  applyBg();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyBg);

// ---------- Christmas toggle (lib/festive.js): off by default, remembered, any time. CSS reads html[data-festive]; modules
// subscribe themselves with onFestive(cb) (no change to the module contract) ----------
initFestive();
const festBtn = document.getElementById('festiveToggle');
const showFestive = (on) => festBtn.setAttribute('aria-pressed', String(on));
showFestive(festiveOn());
festBtn.addEventListener('click', () => setFestive(!festiveOn()));
onFestive(showFestive);

// ---------- sections ----------
const sections = [...document.querySelectorAll('.sec')].map((el, i) => {
  const s = { el, i, id: el.id.replace(/^s-/, ''), kind: el.dataset.kind || 'vehicle', title: el.dataset.title || '', group: el.dataset.group || '', top: 0, h: 0, p: 0, visible: false };
  if (s.kind === 'vehicle') {
    const [va, vb] = (el.dataset.v || '0,1').split(',').map(Number); s.va = va; s.vb = vb;
    s.panels = [...el.querySelectorAll('.panel')].map((pn) => ({ el: pn, a: +pn.dataset.a, b: +pn.dataset.b, nav: pn.dataset.nav || '' }));
  } else {
    s.module = el.dataset.module; s.host = el.querySelector('.host'); s.api = null; s.state = 'idle';
  }
  return s;
});
const vehicleSections = sections.filter((s) => s.kind === 'vehicle');
let fixedObstacles = [];
// Debug scrolling happens inside <main> (headless Chrome does not capture a scrolled window reliably).
const scroller = DEBUG ? document.querySelector('main') : null;
if (scroller) document.documentElement.classList.add('debug');
const scrollPos = () => (scroller ? scroller.scrollTop : scrollY);
const scrollMax = () => (scroller ? scroller.scrollHeight - scroller.clientHeight : document.documentElement.scrollHeight - innerHeight);
function scrollTo_(y, smooth) {
  if (scroller) { scroller.scrollTop = y; return; }
  window.scrollTo({ top: y, behavior: smooth && !reduce ? 'smooth' : 'auto' });
}
function layout() {
  const base = scrollPos();
  for (const s of sections) { const r = s.el.getBoundingClientRect(); s.top = r.top + base; s.h = r.height; }
  // text panels relative to their pinned viewport (the mission-control inset avoids them)
  for (const s of vehicleSections) {
    const pr = s.el.querySelector('.pin').getBoundingClientRect();
    for (const pn of s.panels) { const r = pn.el.getBoundingClientRect(); pn.rel = { l: r.left, t: r.top - pr.top, r: r.right, b: r.bottom - pr.top }; }
  }
  const fixedRect = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  fixedObstacles = ['secnav', 'viewctl'].map(fixedRect).filter(Boolean);
  for (const n of navItems) n.y = navTarget(n);
}
// Position (in vehicle timeline v) → scroll position inside a vehicle section
const vToScroll = (s, v) => s.top + (s.vb > s.va ? (v - s.va) / (s.vb - s.va) : 0) * Math.max(0, s.h - innerHeight);
function debugGoto() {
  if (!scroller) return;
  let y = 0;
  if (DEBUG_SEC !== null) {
    const s = sections.find((x) => x.id === DEBUG_SEC || x.module === DEBUG_SEC);
    if (s) y = s.top + DEBUG_SP * Math.max(0, s.h - innerHeight);
  } else y = DEBUG_P * scrollMax();
  scroller.scrollTop = y;
}

// ---------- section navigator ----------
const navItems = [];
for (const s of sections) {
  if (s.kind === 'vehicle') { for (const pn of s.panels) if (pn.nav) navItems.push({ s, v: pn.a, title: pn.nav, y: 0 }); }
  else if (s.title) navItems.push({ s, v: null, title: s.title, y: 0 });
}
const navTarget = (n) => (n.v === null ? n.s.top : vToScroll(n.s, n.v));
const navOl = document.querySelector('#secnav ol');
navItems.forEach((n, i) => {
  const li = document.createElement('li'), a = document.createElement('a');
  const sp = document.createElement('span'); sp.textContent = `${i + 1} · ${n.title}`;   // text only: titles never become markup
  a.href = '#' + n.s.el.id; a.appendChild(sp); a.setAttribute('aria-label', n.title);
  a.addEventListener('click', (e) => { e.preventDefault(); scrollTo_(n.y, true); a.blur(); });
  li.appendChild(a); navOl.appendChild(li); n.a = a;
});
// ---------- page menu: one group per data-group, the navigator items as its sub-links ----------
const menuBtn = document.getElementById('menuBtn'), menuEl = document.getElementById('menu');
function setMenu(open, focusBtn) {
  menuEl.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open));
  document.getElementById('crumb').classList.toggle('menu-open', open);   // below 1024 px the two toggles need its place while the menu is open
  if (open) navItems[Math.max(0, navCur)].m.focus();
  else if (focusBtn) menuBtn.focus();
}
{
  let ul = null, group = null;
  navItems.forEach((n, i) => {
    if (!ul || n.s.group !== group) {
      group = n.s.group;
      const h = document.createElement('p'); h.className = 'mgroup'; h.textContent = group || 'Sections';
      ul = document.createElement('ul'); menuEl.append(h, ul);
    }
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = '#' + n.s.el.id; a.textContent = `${i + 1} · ${n.title}`;   // text only, as in the dot navigator
    a.addEventListener('click', (e) => { e.preventDefault(); setMenu(false); scrollTo_(n.y, true); });
    li.appendChild(a); ul.appendChild(li); n.m = a;
  });
  // two extra links below the sections: the flying game (its own page, game/index.html) and the website (lib/site.js)
  const gp = document.createElement('p'); gp.className = 'mgroup'; gp.textContent = 'More';
  const gul = document.createElement('ul'); menuEl.append(gp, gul);
  for (const [href, label] of [['../game/', 'Flying game (illustrative)'], [siteUrl(''), '← Website']]) {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = href; a.textContent = label; li.appendChild(a); gul.appendChild(li);
  }
}
menuBtn.addEventListener('click', () => setMenu(menuEl.hidden));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menuEl.hidden) setMenu(false, true); });
// a press outside closes the menu; the button bar (#viewctl) does not: below 1024 px the two toggles only show while the menu is open
addEventListener('pointerdown', (e) => { if (!menuEl.hidden && !menuEl.contains(e.target) && !menuBtn.parentElement.contains(e.target)) setMenu(false); });

let navCur = -1;
const crumbEl = document.getElementById('crumb');
// Phones: long text panels over a 3D scene start folded, so the scene stays visible (style.css, "phones: less on screen").
// .fold is added only when the text is taller than the folded height; a tap on the panel (not on a link or button)
// opens or closes it, and scrolling on closes it. Module panels are created later, so they are picked up as they appear.
const phoneMq = matchMedia('(max-width: 767px)');
const FOLD_SEL = '.layer > .panel:not(.hero):not(.cta), .m-uam .panel';
let foldY = 0;
function foldPanels() {
  for (const p of document.querySelectorAll(FOLD_SEL)) {
    if (!phoneMq.matches) { p.classList.remove('fold', 'open'); delete p.dataset.foldSeen; continue; }
    if (p.dataset.foldSeen || !p.offsetHeight) continue;
    p.dataset.foldSeen = '1';
    const limit = Math.min(14.5 * parseFloat(getComputedStyle(document.documentElement).fontSize), innerHeight * 0.31);
    if (p.scrollHeight > limit + 24) p.classList.add('fold');
  }
}
function closeFolds() { for (const p of document.querySelectorAll('.panel.fold.open')) { p.classList.remove('open'); p.scrollTop = 0; } }
document.addEventListener('click', (e) => {
  if (!phoneMq.matches || !(e.target instanceof Element)) return;
  const p = e.target.closest('.panel.fold');
  if (!p || e.target.closest('a, button, input, select, summary')) return;
  const open = p.classList.toggle('open'); foldY = scrollY; if (!open) p.scrollTop = 0;
});
addEventListener('scroll', () => { foldPanels(); if (Math.abs(scrollY - foldY) > innerHeight * 0.3) closeFolds(); }, { passive: true });
addEventListener('resize', foldPanels);
phoneMq.addEventListener?.('change', foldPanels);
setTimeout(foldPanels, 0); setInterval(foldPanels, 1500);

// Phones: cards that scroll inside themselves show a "more below" pill until the reader reaches the end (style.css, .more-below).
const MORE_SEL = '.m-eom .eom-panel, .m-kubeetle .kb-panel';
function moreHints() {
  for (const p of document.querySelectorAll(MORE_SEL)) {
    p.classList.toggle('more-below', phoneMq.matches && p.scrollHeight - p.scrollTop - p.clientHeight > 12);
  }
}
document.addEventListener('scroll', moreHints, { passive: true, capture: true });   // capture: scroll events of the cards do not bubble
addEventListener('resize', moreHints);
phoneMq.addEventListener?.('change', moreHints);
setTimeout(moreHints, 0); setInterval(moreHints, 700);

const menuCur = document.getElementById('menuCur');   // "4/13 · Modelling & control" inside the Menu button: where the reader is, and that the button jumps
function updateNav(sc) {
  let cur = 0;
  for (let i = 0; i < navItems.length; i++) if (navItems[i].y <= sc + innerHeight * 0.5) cur = i;
  if (cur === navCur) return;
  navCur = cur;
  if (menuCur && navItems[cur]) menuCur.textContent = `${cur + 1}/${navItems.length} · ${navItems[cur].title}`;   // text only
  crumbEl.hidden = cur > 0;
  menuBtn.classList.toggle('at-start', cur === 0);   // below 1024 px the "← Website" pill shares the top row on the first section: no section name there   // "← Website · 3D page" only over the first section, where the top left corner is free
  navItems.forEach((n, i) => {
    for (const a of [n.a, n.m]) if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  });
}

// ---------- module loading (lazy: when the section comes within one viewport) ----------
async function loadModule(s) {
  if (s.state !== 'idle') return;
  s.state = 'loading';
  try {
    const mod = await import(`./modules/${s.module}/index.js`);
    if (s.state !== 'loading') return;
    const want = mod.meta && mod.meta.minHeightVh;
    if (want && Math.abs(want - (s.h / innerHeight) * 100) > 2) console.info(`[scroll] section ${s.id}: --h is ${Math.round((s.h / innerHeight) * 100)}vh, module suggests ${want}vh`);
    s.host.classList.add('m-' + s.module);   // the contract: the integrator adds .m-<id>; the stylesheet is scoped under it
    s.api = mod.mount(s.host, { theme: themeNow(), bg, reducedMotion: reduce, assetsBase: ASSETS });
    s.state = 'ready';
    s.api.resize(); s.api.update(s.p);
  } catch (err) {
    s.state = 'error';
    const msg = document.createElement('p'); msg.className = 'mod-err';
    msg.textContent = `This section (${s.module}) could not be loaded. Serve the folder over http and check the console.`;
    s.host.replaceChildren(msg);
    console.error('[scroll] module', s.module, err);
  }
}
addEventListener('pagehide', () => { for (const s of sections) if (s.api) { try { s.api.dispose(); } catch (e) { /* ignore */ } s.api = null; s.state = 'disposed'; } });

// ---------- model + rig ----------
const rig = {};
let arc = null, model = false, cap = null, yawG = null, yawBar = null, board = null;
const GEAR_RATIO = 70 / 7;      // spur gear : pinion (published 70:7)
const loaderEl = document.getElementById('loader'), pctEl = document.getElementById('pct');

new GLTFLoader().load(MODEL_URL, (gltf) => {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const get = (name) => root.getObjectByName(name);
  root.traverse((o) => {
    if (!o.isMesh) return;
    let isWing = false; for (let q = o; q; q = q.parent) if (/blade/.test(q.name)) isWing = true;
    if (!o.geometry.attributes.normal) { o.geometry = o.geometry.toNonIndexed(); o.geometry.computeVertexNormals(); }  // CAD parts: flat normals
    o.material = matFor(MAT, o.material.name, isWing);
    if (o.material === MAT.carbon) addBoxUVs(o.geometry, 1.2);
    if (o.material === MAT.membrane) o.geometry = refineAlongX(refineAlongX(o.geometry, 0.25), 0.3, 1);   // smooth membrane flex
    o.castShadow = o.material !== MAT.membrane;
  });

  vehicle.add(get('body'));
  for (const side of ['left', 'right']) {
    const out = side === 'left' ? -1 : 1;           // outward direction along x
    const sign = side === 'left' ? 1 : -1;          // stroke rotation sign
    const shaft = get('shaft_' + side), gear = get('gear_' + side), blade = get('wing_' + side + '_blade');
    const pinion = get('pinion_' + side), motorN = get('motor_' + side), springN = get('spring_' + side);
    const pivot = shaft.position.clone();
    const wingRoot = new THREE.Group(); wingRoot.position.copy(pivot); vehicle.add(wingRoot);
    // yaw-bias tilt about a horizontal axis at the top frame plate
    const tilt = new THREE.Group(); tilt.position.y = PIVOT_Y; wingRoot.add(tilt);
    const tiltIn = new THREE.Group(); tiltIn.position.y = -PIVOT_Y; tilt.add(tiltIn);
    // spur gear: strokes with the shaft, lifts a little when exploded
    const gearLift = new THREE.Group(); tiltIn.add(gearLift);
    const strokeGear = new THREE.Group(); gearLift.add(strokeGear);
    gear.position.set(0, 0, 0); strokeGear.add(gear);
    // wing assembly: steel shaft + blade. The blade is a child of the shaft, so they always move together.
    const assyOut = new THREE.Group(); tiltIn.add(assyOut);
    const strokeAssy = new THREE.Group(); assyOut.add(strokeAssy);
    shaft.position.set(0, 0, 0); strokeAssy.add(shaft);
    // wing cap: the carbon arm on the spur gear (the carbon primitive of the shaft node) strokes with the shaft but
    // is its own exploded part (lifts off the gear/shaft); the spring hole point stays on the shaft (same rotation)
    const wcap = shaft.children.find((m) => m.isMesh && m.material === MAT.carbon);
    const capLift = new THREE.Group(); tiltIn.add(capLift);
    const strokeCap = new THREE.Group(); capLift.add(strokeCap);
    if (wcap) strokeCap.add(wcap);
    blade.position.set(0, 0, 0);
    const bb = new THREE.Box3().setFromObject(blade);
    const sparY = bb.max.y - 0.05; TWIST.sparY.value = sparY;
    const pitch = new THREE.Group(); pitch.position.set(0, sparY, 0); shaft.add(pitch);   // passive pitch about the leading-edge spar
    blade.position.set(0, -sparY, 0); pitch.add(blade);
    const veins = addWingVeins(pitch, blade, side, MAT.vein, sparY);   // rigid carbon veins + root bar; veins pitch about the spar
    // motor + pinion: move down and outward
    const motor = new THREE.Group(); vehicle.add(motor);
    motor.add(motorN); motor.add(pinion);
    // extension spring: wing-cap hole <-> hole in the tip of the plastic cap
    vehicle.add(springN);
    const spring = springRig(springN, side, shaft, pivot.x);
    rig[side] = { out, sign, pivotX: pivot.x, tilt, gearLift, strokeGear, assyOut, strokeAssy, capLift, strokeCap, pitch, pinion, motor, blade, veins, shaft, gear, sparY, spring, springN };
  }
  cap = new THREE.Group(); cap.add(get('cap')); vehicle.add(cap);
  yawBar = get('yaw_bar');
  yawG = new THREE.Group(); yawG.add(yawBar); yawG.add(get('yaw_bias')); vehicle.add(yawG);
  // Avionics bay: the simple placeholder plate in fwmav.glb is replaced by the detailed board (modules/board/board.glb).
  const placeholder = get('board');
  board = new THREE.Group(); board.add(placeholder); vehicle.add(board);
  loadBoard(board, placeholder);

  // Stroke-angle arc indicator around the left wing shaft (horizontal stroke plane at the spar height).
  const R = 6.2, A = 60 * D2R, pts = [];
  for (let i = 0; i <= 64; i++) { const th = -A + (2 * A * i) / 64; pts.push(new THREE.Vector3(-R * Math.cos(th), 0, R * Math.sin(th))); }
  arc = new THREE.Group();
  arc.position.set(rig.left.pivotX, rig.left.sparY + 0.02, 0);
  arc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), MAT.arc));
  for (const th of [-A, A]) {
    arc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-(R - 0.5) * Math.cos(th), 0, (R - 0.5) * Math.sin(th)), new THREE.Vector3(-(R + 0.5) * Math.cos(th), 0, (R + 0.5) * Math.sin(th))]), MAT.arc));
  }
  const needle = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-(R + 0.9), 0, 0)]), MAT.arc);
  arc.add(needle); arc.userData.needle = needle;
  arc.traverse((o) => { o.renderOrder = 10; });
  vehicle.add(arc);

  model = true;
  loaderEl.classList.add('done');
  setTimeout(() => loaderEl.remove(), 600);
  window.__ready = true;
}, (e) => {
  if (e.lengthComputable) pctEl.textContent = Math.round((100 * e.loaded) / e.total) + '%';
}, (err) => {
  loaderEl.classList.add('err');
  loaderEl.textContent = 'Could not load the 3D model. Serve this folder over http.';
  console.error(err);
});

// The detailed flight-control board (built from the lab's layout, generic part names only) placed where the
// placeholder plate was; placement.json carries translation/rotation/scale in vehicle cm. Falls back to the
// placeholder if the board cannot be loaded.
function loadBoard(group, placeholder) {
  const env = MAT.steel.envMap;
  fetch(BOARD_PLACEMENT).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((pl) => {
    new GLTFLoader().load(BOARD_URL, (g) => {
      const t = (pl && pl.translation) || [0, -2.324, 0.0325], q = (pl && pl.rotation_quaternion_xyzw) || [0, 0, 0, 1], sc = (pl && pl.scale) || [1, 1, 1];
      const b = g.scene; b.position.fromArray(t); b.quaternion.fromArray(q); b.scale.fromArray(sc); b.name = 'board_detailed';
      b.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material && 'envMap' in o.material) { o.material.envMap = env; o.material.envMapIntensity = 0.5; o.material.needsUpdate = true; } } });
      placeholder.visible = false; group.add(b);
    }, undefined, (e) => { console.warn('[scroll] board.glb not loaded, keeping the placeholder plate', e); });
  });
}

// ---------- labels ----------
const labelEls = {}; document.querySelectorAll('.lbl').forEach((el) => { labelEls[el.dataset.k] = el; });
const svg = document.getElementById('leaders');
const NS = 'http://www.w3.org/2000/svg';
const leader = {};
for (const k in labelEls) {
  const g = document.createElementNS(NS, 'g');
  const l = document.createElementNS(NS, 'line'), c = document.createElementNS(NS, 'circle');
  c.setAttribute('r', '2.5'); g.append(l, c); svg.append(g); leader[k] = { g, l, c };
}
// anchor: object + local point; off: label offset from anchor in vw/vh (desktop) and (mobile)
const LABELS = [
  { k: 'wings', obj: () => rig.right.blade, local: new THREE.Vector3(8.5, 0, 0), off: [-1, -12], offM: [-4, -9], useSpar: true },
  { k: 'cap', obj: () => cap, local: new THREE.Vector3(0.4, 2.83, 0), off: [4, -7], offM: [5, -5] },
  { k: 'springs', obj: () => rig.left.springN, local: new THREE.Vector3(-1.1, 2.25, 0), off: [-5, -7], offM: [-3, -6] },
  { k: 'wingcap', obj: () => rig.right.strokeCap, local: new THREE.Vector3(0.45, 1.95, 0), off: [5, -8], offM: [4, -5] },
  { k: 'gear', obj: () => rig.left.gear, local: new THREE.Vector3(0.0, 1.62, 0.95), off: [-6, 2], offM: [-3, 4] },
  { k: 'motors', obj: () => rig.right.motor, local: new THREE.Vector3(0.95, 0.0, 0.2), off: [10, -2], offM: [10, -2] },
  { k: 'frame', obj: () => vehicle, local: new THREE.Vector3(-1.75, -0.78, 0.35), off: [-8, 6], offM: [-8, 3] },
  { k: 'yaw', obj: () => yawG, local: new THREE.Vector3(2.0, -1.47, 0), off: [9, 6], offM: [6, 6] },
  { k: 'board', obj: () => board, local: new THREE.Vector3(-1.4, -2.32, 0.6), off: [-9, 4], offM: [-10, 3] },
];
const ARC_LABEL = { k: 'arc', local: new THREE.Vector3(-6.2, 0, 0), off: [-3, -9], offM: [4, -8] };
const tmp = new THREE.Vector3();
function project(v) {
  tmp.copy(v).project(camera);
  return [(tmp.x + 1) * 0.5 * innerWidth, (1 - tmp.y) * 0.5 * innerHeight, tmp.z];
}
function placeLabel(k, world, off, alpha) {
  const el = labelEls[k], L = leader[k];
  if (alpha <= 0.001) { el.style.opacity = 0; L.g.style.opacity = 0; return; }
  const [ax, ay] = project(world);
  const lx = ax + (off[0] * innerWidth) / 100, ly = ay + (off[1] * innerHeight) / 100;
  const w = el.offsetWidth, h = el.offsetHeight;
  // label box: anchored so its nearest edge sits at (lx, ly)
  const bx = off[0] >= 0 ? lx : lx - w, by = ly - h / 2;
  el.style.transform = `translate(${bx}px, ${by}px)`;
  el.style.opacity = alpha;
  L.g.style.opacity = alpha;
  L.l.setAttribute('x1', ax); L.l.setAttribute('y1', ay); L.l.setAttribute('x2', lx); L.l.setAttribute('y2', ly);
  L.c.setAttribute('cx', ax); L.c.setAttribute('cy', ay);
}
function hideLabels() { for (const k in labelEls) { labelEls[k].style.opacity = 0; leader[k].g.style.opacity = 0; } }

// ---------- pose ----------
// st: explode stage values 0..1 (see stageAt): cap, springs, wing caps, wings, gears, motors + yaw-bias, board
function pose(phase, bobT, st, arcA, yawT) {
  const [eCap, eSpr, eWcap, eWing, eGear, eMot, eBoard] = st;
  const amp = (60 - 30 * eWing) * D2R;
  const s = Math.sin(2 * Math.PI * phase), c = Math.cos(2 * Math.PI * (phase - PITCH_LAG));
  const phi = amp * s;
  // passive pitch: ~90 deg out of phase with the stroke (max mid-stroke, flips through zero at reversal), small lag
  const psi = 35 * D2R * (Math.tanh(3 * c) / Math.tanh(3)) * (1 - 0.6 * eWing);
  // yaw bias: the link turns about the vertical axis and pushes the lower shaft ends fore/aft in opposite directions
  const beta = Math.asin(clamp((YAW_L * Math.sin(yawT)) / YAW_R, -1, 1));
  TWIST.angle.value = psi;                           // membrane rotates about the spar (held at the root bar); veins rigid
  for (const side of ['left', 'right']) {
    const r = rig[side];
    r.veins.rotation.x = psi;                        // rigid veins rotate about the spar axis by the same angle
    r.strokeGear.rotation.y = r.sign * phi;
    r.strokeAssy.rotation.y = r.sign * phi;
    r.strokeCap.rotation.y = r.sign * phi;           // the lifted wing cap keeps stroking in step with its shaft
    r.tilt.rotation.x = r.out * yawT;
    r.pinion.rotation.y = -r.sign * GEAR_RATIO * phi;
    r.gearLift.position.y = EXP.gearUp * eGear;
    r.capLift.position.set(r.out * EXP.wcapOut * eWcap, EXP.wcapUp * eWcap, 0);
    r.assyOut.position.set(r.out * EXP.wingOut * eWing, EXP.wingUp * eWing, 0);
    r.motor.position.set(r.out * EXP.motorOut * eMot, -EXP.motorDown * eMot, 0);
  }
  cap.position.y = EXP.capUp * eCap;
  yawBar.rotation.y = beta;
  yawG.position.set(0, -EXP.yawDown * eMot, EXP.yawFwd * eMot);
  board.position.y = -EXP.boardDown * eBoard;
  // hover bob (off from the moment the cap starts to lift, or with reduced motion)
  const b = reduce ? 0 : 1 - eCap;
  vehicle.position.y = -0.3 + 0.35 * b * Math.sin(2 * Math.PI * 0.3 * bobT);
  vehicle.rotation.z = 2.0 * D2R * b * Math.sin(2 * Math.PI * 0.21 * bobT);
  vehicle.rotation.x = 1.2 * D2R * b * Math.sin(2 * Math.PI * 0.16 * bobT + 1);
  vehicle.updateMatrixWorld(true);
  // extension springs: assembled, the loop end sits in the cap hole and the hook end in the wing-cap hole (follows
  // the stroke). In the exploded view they are their own parts: the hooks come out of the wing caps as they start
  // to move (detach over the first quarter of the stage) and the springs float up and outboard in their rest shape
  for (const side of ['left', 'right']) rig[side].spring(vehicle, EXP.springUp * eSpr, clamp(eSpr * 4, 0, 1), EXP.springOut * eSpr);
  // arc
  MAT.arc.opacity = 0.9 * arcA;
  arc.visible = arcA > 0.001;
  arc.rotation.x = rig.left.tilt.rotation.x;
  arc.userData.needle.rotation.y = phi;     // left wing rotates by sign*phi = +phi
}

// ---------- text panels of a vehicle section: cross-fade on v within the section ----------
function updatePanels(s, v) {
  const n = s.panels.length;
  for (let i = 0; i < n; i++) {
    const { a, b, el } = s.panels[i];
    const t = b > a ? (v - a) / (b - a) : 0.5, f = 0.14;
    let o = 1;
    if (i > 0) o = Math.min(o, clamp(t / f, 0, 1));
    if (i < n - 1) o = Math.min(o, clamp((1 - t) / f, 0, 1));
    if (t < -0.2 || t > 1.2) o = 0;
    const y = reduce ? 0 : (1 - o) * (t < 0.5 ? 2 : -2);
    el.style.opacity = o.toFixed(3);
    s.panels[i].o = o;
    el.style.transform = y ? `translateY(${y}rem)` : '';
    el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
  }
}

// ---------- resize ----------
let mobile = mq.matches;
function resize() {
  mobile = mq.matches;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = mobile ? 42 : 35;
  camera.updateProjectionMatrix();
  layout();
  for (const s of sections) if (s.api) s.api.resize();
  debugGoto();
}
addEventListener('resize', resize);
addEventListener('load', () => { layout(); debugGoto(); });
if (document.fonts) document.fonts.ready.then(() => layout());   // panel heights change once Roboto has loaded
resize();

// ---------- loop ----------
const clock = new THREE.Clock();
const progressBar = document.querySelector('#progress span');
const captionEl = document.getElementById('caption'), dimEl = document.getElementById('dim');
let vCur = 0, phase = FREEZE_T ?? 0.12, time = 0;
const target = new THREE.Vector3(0, 0.6, 0);
let debugFrames = 0, vehicleFrozen = false, lastAlpha = -1;
function frame() {
  if (document.hidden) return;
  // keep the drawing buffer in sync with the viewport (a missed resize event would stretch the canvas)
  const pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(innerWidth * pr) || canvas.height !== Math.floor(innerHeight * pr)) resize();
  const dt = Math.min(clock.getDelta(), 0.1);
  const sc = scrollPos(), vh = innerHeight;
  const max = scrollMax();
  progressBar.style.transform = `scaleX(${(max > 0 ? clamp(sc / max, 0, 1) : 0).toFixed(4)})`;
  updateNav(sc);

  // --- sections: local progress, visibility, module loading / updates
  let canvasA = 0, vT = null, vDist = Infinity, mcA = 0;
  for (const s of sections) {
    const rel = sc - s.top, range = Math.max(1, s.h - vh);
    s.p = clamp(rel / range, 0, 1);
    s.visible = rel > -vh && rel < s.h;
    if (s.kind === 'module') {
      if (s.state === 'idle' && rel > -1.25 * vh && rel < s.h + 0.25 * vh) loadModule(s);   // within ~one viewport
      if (s.api && s.visible) s.api.update(s.p);
      if (s.host.inert === s.visible) s.host.inert = !s.visible;   // off-screen modules: links and buttons out of the Tab order
    } else {
      // vehicle canvas alpha: fades in while this section slides in (covering 40 % -> 90 % of the viewport) and
      // out while it slides away (60 % -> 10 %), so the vehicle stays behind the text until the section has mostly left
      const a = Math.min(clamp((rel + 0.6 * vh) / (0.5 * vh), 0, 1), clamp((s.h - 0.1 * vh - rel) / (0.5 * vh), 0, 1));
      canvasA = Math.max(canvasA, a);
      if (MC_SECTIONS.includes(s.id)) mcA = Math.max(mcA, a);
      // target point on the vehicle timeline: from the nearest vehicle section (its edge value when not inside it)
      let d = 0, v = s.va + (s.vb - s.va) * s.p;
      if (rel < 0) { d = -rel; v = s.va; } else if (rel > range) { d = rel - range; v = s.vb; }
      if (d < vDist) { vDist = d; vT = v; }
      if (s.visible) updatePanels(s, s.va + (s.vb - s.va) * s.p);
      else if (s.shown !== false) for (const pn of s.panels) pn.el.style.visibility = 'hidden';   // off-screen panels: out of the Tab order
      s.shown = s.visible;
    }
  }
  // Mars part = intro ... closing. marsK fades out with the closing section (same window as the vehicle canvas fade), so
  // the Mars scene, fog and light are gone before the first other section; the topic layers fade in over the page background.
  {
    const cl = sections.find((x) => x.id === 'closing');
    const k = bg === 'mars' && cl ? Math.round(clamp((cl.top + cl.h - sc - 0.1 * vh) / (0.5 * vh), 0, 1) * 1000) / 1000 : 0;
    if (k !== marsK) { marsK = k; applyLights(); }
    const amt = {};
    for (const id of ['kubeetle', 'vdt', 'snn', 'smc', 'profile']) {
      const x = sections.find((q) => q.id === id);
      amt[id] = x ? ease(clamp((sc - x.top + 0.6 * vh) / (0.5 * vh), 0, 1)) : 0;
    }
    topicBg.update(amt);
  }
  // intro hand-off: the intro module fades its own canvas out at p 0.955-0.99, so the shared vehicle canvas
  // (already at the hero framing, v = 0) must be visible underneath while the intro is still pinned
  const intro = sections.find((s) => s.module === 'intro');
  if (intro && intro.visible) canvasA = Math.max(canvasA, clamp((intro.p - 0.95) / 0.03, 0, 1));
  if (vT === null) vT = vCur;
  if (canvasA <= 0.001 || reduce || DEBUG) vCur = vT; else vCur += (vT - vCur) * Math.min(1, dt * 7);
  if (Math.abs(vT - vCur) < 1e-4) vCur = vT;
  if (!reduce && FREEZE_T === null) { phase += FLAP_HZ * dt; time += dt; }
  window.__fwmavClock = { phase, time, frozen: FREEZE_T !== null };   // shared clock: the intro module phase-locks its vehicle (wings, bob, camera drift) to this one at the hand-off

  // --- vehicle canvas fade (and the overlays that belong to it)
  if (canvasA !== lastAlpha) {
    lastAlpha = canvasA;
    canvas.style.opacity = canvasA.toFixed(3);
    const shot = document.getElementById('glshot'); if (shot) shot.style.opacity = canvasA.toFixed(3);
    captionEl.style.opacity = canvasA.toFixed(3);
    dimEl.style.opacity = mobile ? canvasA.toFixed(3) : '0';
  }
  // mission-control inset: Mars only; keeps clear of the visible text panels (pinned at the section's sticky offset)
  const obstacles = fixedObstacles.slice();
  if (mcA > 0.001) for (const s of vehicleSections) {
    if (!s.visible || !MC_SECTIONS.includes(s.id)) continue;
    const pinTop = Math.min(Math.max(s.top - sc, 0), s.top + s.h - vh - sc);
    for (const pn of s.panels) if (pn.rel && pn.o > 0.02) obstacles.push({ l: pn.rel.l, r: pn.rel.r, t: pn.rel.t + pinTop, b: pn.rel.b + pinTop });
  }
  mission.update({ alpha: bg === 'mars' ? mcA : 0, dt, mobile, obstacles });
  if (canvasA <= 0.001) { hideLabels(); return; }       // nothing of the vehicle is on screen: no render
  if (vehicleFrozen) return;                             // screenshot mode: the frozen frame is shown as an image

  const cam = camAt(mobile ? KEYS_MOBILE : KEYS_DESKTOP, vCur);
  const st = []; for (let i = 0; i < ST_N; i++) st.push(stageAt(vCur, i));
  const arcA = arcAt(vCur);
  // yaw-bias tilt: slow back-and-forth while the stroke arc is shown (static tilt with reduced motion / frozen phase)
  const yawT = YAW_TILT * arcA * (reduce || FREEZE_T !== null ? 1 : Math.cos(2 * Math.PI * 0.2 * time));
  const drift = reduce || FREEZE_T !== null ? 0 : 5 * Math.sin(time * 0.22) * (1 - st[0]);
  const az = (cam.az + drift) * D2R, el = cam.el * D2R;
  camera.position.set(
    target.x + cam.dist * Math.cos(el) * Math.sin(az),
    target.y + cam.dist * Math.sin(el),
    target.z + cam.dist * Math.cos(el) * Math.cos(az));
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  // lens shift: moves the model sideways on screen without changing the perspective
  camera.projectionMatrix.elements[8] = -cam.sx;
  camera.projectionMatrix.elements[9] = -cam.sy;
  if (CAM_OVR) {   // screenshot close-up: fixed camera, no lens shift
    camera.position.fromArray(CAM_OVR.pos); camera.lookAt(tmp.fromArray(CAM_OVR.look));
    camera.fov = CAM_OVR.fov; camera.updateProjectionMatrix();
  }
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  if (model) {
    pose(phase, time, st, arcA, yawT);
    scene.updateMatrixWorld();
    // labels once the last stage is nearly complete (none with the close-up camera: their offsets suit the timeline view)
    const la = CAM_OVR ? 0 : clamp((st[ST_N - 1] - 0.75) / 0.25, 0, 1) * canvasA;
    for (const L of LABELS) {
      const r = L.obj();
      const w = L.useSpar ? r.localToWorld(tmp.set(L.local.x, rig.right.sparY, 0)).clone() : r.localToWorld(L.local.clone());
      placeLabel(L.k, w, mobile ? L.offM : L.off, la);
    }
    placeLabel('arc', arc.localToWorld(ARC_LABEL.local.clone()), mobile ? ARC_LABEL.offM : ARC_LABEL.off, arcA * canvasA);
  }
  mission.renderPip();                                   // small chase-camera view (~15 fps) while the inset is shown
  renderer.render(scene, camera);
  // Screenshot mode (?p= / ?section=): the vehicle scene is static. After a few frames, freeze the canvas into an
  // <img> and stop rendering the vehicle (software WebGL in headless Chrome is too slow to keep rendering until the
  // capture); the module sections keep receiving update(p).
  if (DEBUG && model && ++debugFrames > 12) {
    const img = new Image(); img.src = canvas.toDataURL(); img.id = 'glshot'; img.alt = '';
    img.style.opacity = canvas.style.opacity; canvas.after(img); vehicleFrozen = true;
  }
}
topicBg = createTopicBg({ reduce: () => reduce });
applyBg();
renderer.setAnimationLoop(frame);
// screenshot mode: headless Chrome can resize the viewport just before capture; render again at the new size
if (DEBUG) addEventListener('resize', () => { document.getElementById('glshot')?.remove(); debugFrames = 0; vehicleFrozen = false; });
