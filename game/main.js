// Flying game: page glue (renderer, input, camera, HUD, overlays, flight certificate). The flight rules live in core.js
// (pure, unit-tested), the vehicle rig in vehicle.js, each place in scenes/<id>.js, the certificate in certificate/.
// Static files only; nothing is sent anywhere and only the chosen mode, camera, assist, environment and Mars air
// settings are remembered (localStorage key "fwmav-game"). The flight record of the certificate lives in memory only.
// Scene units are cm (as on the scroll page); the flight core works in metres, so positions are scaled by 100.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as core from './core.js';
import { loadVehicle } from './vehicle.js';
import * as marsScene from './scenes/mars.js';
import * as earthScene from './scenes/earth.js';
import * as cert from './certificate/index.js';
import { setFestive, onFestive, initFestive } from '../lib/festive.js';     // the shared Christmas switch (localStorage key "festive")
import { createDecor } from './festive_view.js';
import { festiveObstacles } from './festive_data.js';

window.__gameBoot = true;
const SCENES = { mars: marsScene, earth: earthScene };   // a further scene module is added here (interface: scenes/mars.js)
const qs = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const M = 100;                              // cm per metre
const hz = (x) => x.toFixed(1) + ' Hz (model)';

function fail(text) {
  if (text) $('failText').textContent = text;
  for (const id of ['start', 'hud', 'bar', 'pause', 'help', 'info']) $(id).hidden = true;
  $('caption').hidden = true; $('fail').hidden = false;
  window.__ready = true; window.__gameFailed = true;
}

// ---------------------------------------------------------------- settings (validated; storage may be blocked)
const KEY = 'fwmav-game';
let settings = core.cleanSettings(null);
try { settings = core.cleanSettings(localStorage.getItem(KEY)); } catch (e) { /* storage blocked: defaults */ }
if (qs.get('mode') === 'physics' || qs.get('mode') === 'game') settings.mode = qs.get('mode');
if (qs.get('scene') === 'mars' || qs.get('scene') === 'earth') settings.scene = qs.get('scene');
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };

const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
let reduce = qs.has('reduce') || reduceMq.matches;
reduceMq.addEventListener('change', (e) => { reduce = qs.has('reduce') || e.matches; });

// ---------------------------------------------------------------- renderer (plain message when WebGL is missing)
const canvas = $('gl');
function webglOK() {
  if (qs.has('nogl')) return false;
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
let renderer = null;
if (webglOK()) { try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { renderer = null; } }
if (!renderer) {
  fail('This game needs WebGL, and WebGL is not available in this browser.');
  await new Promise(() => {});              // nothing below can run without a renderer
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 2, 6000);
const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.8); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.2); scene.add(key); scene.add(key.target);
key.castShadow = true; key.shadow.bias = -0.0006;
const fill = new THREE.DirectionalLight(0xdfe8f2, 0.9); fill.position.set(-15, 8, -10); scene.add(fill);
const KEY_DIR = new THREE.Vector3(12, 30, 18).normalize();
// shadows: by default a small, sharp area that follows the vehicle; a scene may ask for one fixed area instead
const SHADOW = { follow: true, half: 260, map: 2048, distance: 420, near: 10, far: 1500, normalBias: 0 };
let shadow = SHADOW;

// ---------------------------------------------------------------- scenes (Mars, Earth) and their world data
const built = {};                           // a scene is built on first use and kept, so switching back is instant
let sceneId = null, sceneMod = null, world = null, place = null, decor = null;
let festive = initFestive();                // Christmas theme: the shared switch, not part of the game's settings
let env = core.physicsEnv(settings.scene, settings);
const refreshEnv = () => { env = core.physicsEnv(sceneId, settings); };
function useScene(id) {
  id = SCENES[id] ? id : 'mars';
  if (place) place.group.visible = false;
  sceneId = id; sceneMod = SCENES[id];
  if (!built[id]) { const w = sceneMod.createWorld(), p = sceneMod.build({ THREE, world: w }); scene.add(p.group); const d = createDecor({ THREE, world: w, sceneId: id }); scene.add(d.group); built[id] = { world: w, place: p, decor: d }; }
  ({ world, place, decor } = built[id]);
  place.group.visible = true;
  scene.fog = new THREE.Fog(place.fog.color, place.fog.near, place.fog.far);
  scene.background = new THREE.Color(place.fog.color);
  hemi.color.set(place.lights.hemi[0]); hemi.groundColor.set(place.lights.hemi[1]); hemi.intensity = place.lights.hemi[2];
  key.color.set(place.lights.key[0]); key.intensity = place.lights.key[1];
  fill.color.set(place.lights.fill[0]); fill.intensity = place.lights.fill[1];
  if (place.lights.dir) KEY_DIR.set(...place.lights.dir).normalize(); else KEY_DIR.set(12, 30, 18).normalize();
  shadow = { ...SHADOW, ...(place.shadow || {}) };
  key.shadow.mapSize.set(shadow.map, shadow.map);
  Object.assign(key.shadow.camera, { left: -shadow.half, right: shadow.half, top: shadow.half, bottom: -shadow.half, near: shadow.near, far: shadow.far });
  key.shadow.camera.updateProjectionMatrix(); key.shadow.normalBias = shadow.normalBias;
  if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
  $('sceneCredit').textContent = sceneMod.meta.caption;
  document.documentElement.dataset.scene = id;
  refreshEnv(); syncFestive();
}
// Christmas theme on or off: the decorations of the scene in view, and the one thing the flight core sees of them (the little
// Christmas tree on Earth is an obstacle while the theme is on, so the vehicle cannot fly through it)
function syncFestive() {
  for (const [id, b] of Object.entries(built)) {
    b.decor.setVisible(festive && id === sceneId);
    const list = b.world.obstacles, has = list.some((o) => o.festive);
    if (festive && !has) list.push(...festiveObstacles(b.world, id));
    else if (!festive && has) for (let i = list.length - 1; i >= 0; i--) if (list[i].festive) list.splice(i, 1);
  }
}
useScene(settings.scene);

// soft round marker on the ground straight below the vehicle (helps to judge the height)
const blob = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(20,10,5,0.75)'); gr.addColorStop(1, 'rgba(20,10,5,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; scene.add(m);
  return m;
})();

// ---------------------------------------------------------------- game state
const state = core.newState(world, 'game');
const clock = { acc: 0 };
let screen = 'loading';                     // loading | start | fly
let paused = false, panel = null;           // panel: null | 'help' | 'info'
let crashOpen = false, crashFx = null;     // crash dialog shown | the short crash effect before it (see beginCrash)
let vehicle = null, flapPhase = 0.12, time = 0, rings = 0, fps = 60, frames = 0;
const ringTimers = Array(cert.RING_COUNT).fill(0);
// flight certificate: one record for the whole visit (it continues across environments and resets); memory only
const flightRecord = cert.createRecord();
let certView = null, certShown = false, certName = '', picturePose = false;
const running = () => screen !== 'loading' && !paused && !panel && !certView && !crashOpen;
// a ring shows as "to do" until it is counted for the certificate; after the ninth, rings light up again 14 s after a pass
const ringOpen = (i) => (cert.isFinished(flightRecord) ? ringTimers[i] <= 0 : !(flightRecord.rings & (1 << i)));
const setRing = (i, armed) => { place.setRing(i, armed); decor.setRing(i, armed); };
const syncRings = () => { for (let i = 0; i < world.rings.length; i++) setRing(i, ringOpen(i)); };
syncRings();

// ---------------------------------------------------------------- input (keyboard is sufficient; mouse only looks)
const down = new Set();
const FLY_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC'];
const has = (...c) => c.some((k) => down.has(k));
function readInput() {
  if (screen !== 'fly') return { fwd: 0, turn: 0, strafe: 0, up: 0 };
  return {
    fwd: (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0),
    turn: (has('KeyA', 'ArrowLeft') ? 1 : 0) - (has('KeyD', 'ArrowRight') ? 1 : 0),
    strafe: (has('KeyE') ? 1 : 0) - (has('KeyQ') ? 1 : 0),
    up: (has('Space') ? 1 : 0) - (has('ShiftLeft', 'ShiftRight', 'KeyC') ? 1 : 0),
  };
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (certView) return;                     // the certificate card handles its own keys (typing a name never flies)
  if (screen === 'start' && e.code === 'KeyK' && !e.repeat) { toggleFestive(); return; }     // the Christmas switch works on the start screen too
  if (screen !== 'fly') return;             // the start screen is plain HTML: Tab, Enter and Space work as usual
  const c = e.code;
  if (state.crash) {                         // crashed: only the dialog's keys work (Esc continues, R restarts; Enter and Tab act on the buttons)
    if (crashOpen && c === 'Escape') { e.preventDefault(); continueCrash(); }
    else if (crashOpen && c === 'KeyR' && !e.repeat) { e.preventDefault(); restartCrash(); }
    return;
  }
  if (c === 'Escape') { e.preventDefault(); if (panel) closePanel(); else setPaused(!paused); return; }
  if (panel || paused) {
    if (c === 'KeyH' && panel === 'help') closePanel();
    else if (c === 'KeyI' && panel === 'info') closePanel();
    else if (c === 'KeyP' && paused) setPaused(false);
    return;                                  // dialogs keep normal keyboard behaviour (Tab, Enter, Space on buttons)
  }
  if (FLY_KEYS.includes(c)) { down.add(c); e.preventDefault(); return; }
  if (e.repeat) return;
  const phys = state.mode === 'physics';
  if (c === 'KeyR') { resetFlight(); note('Back at the start'); }
  else if (c === 'KeyK') toggleFestive();
  else if (c === 'KeyH') openPanel('help');
  else if (c === 'KeyM') setMode(phys ? 'game' : 'physics');
  else if (c === 'KeyV') nextCam();
  else if (c === 'KeyP') setPaused(true);
  else if (c === 'KeyT' && phys) setAssist(!settings.assist);
  else if (c === 'KeyX' && phys && sceneId === 'mars') setBoost(!settings.boost);
  else if (c === 'KeyI' && phys) openPanel('info');
});
addEventListener('keyup', (e) => { down.delete(e.code); });
addEventListener('blur', () => down.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) { down.clear(); if (screen === 'fly' && !panel && !certView && !state.crash) setPaused(true); } });

// mouse: drag to look around (eases back behind the vehicle), wheel to zoom
const look = { yaw: 0, pitch: 0, zoom: 1, drag: false, x: 0, y: 0 };
canvas.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; look.drag = true; look.x = e.clientX; look.y = e.clientY; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); });
canvas.addEventListener('pointermove', (e) => {
  if (!look.drag) return;
  look.yaw = wrap(look.yaw - (e.clientX - look.x) * 0.005); look.pitch = clamp(look.pitch + (e.clientY - look.y) * 0.004, -0.45, 1.1);
  look.x = e.clientX; look.y = e.clientY;
});
const endDrag = () => { look.drag = false; canvas.classList.remove('drag'); };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); look.zoom = clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.6, 2.5); }, { passive: false });

// ---------------------------------------------------------------- HUD and overlays (text is written with textContent only)
const el = { mode: $('hMode'), place: $('hPlace'), speed: $('hSpeed'), height: $('hHeight'), rings: $('hRings'), hz: $('hHz'), need: $('hNeed'), limit: $('hLimit'),
  g: $('hG'), air: $('hAir'), model: $('modelNote'), airNote: $('airNote'), note: $('note') };
const CAM_NAMES = { chase: 'Chase', close: 'Close', top: 'Top' };
const other = () => (sceneId === 'mars' ? 'earth' : 'mars');
// what real physics mode on Mars is doing right now, in plain words (the numbers come from the model)
function airText() {
  if (env.boost) return `Real Mars air. Assumed: the motor and wings can flap up to ${hz(env.fLimit)} (hover needs ${hz(env.fHover)}). The real vehicle flaps at about 20 Hz.`;
  return `Real Mars air: at the normal limit of ${hz(env.fLimit)} the model cannot lift off. Hover would need ${hz(env.fHover)}.`;
}
let noteT = 0, hudT = 0, edgeShown = false;
function note(text, seconds = 2.6) { el.note.textContent = text; el.note.classList.add('on'); noteT = seconds; }
function hud(force) {
  if (!force && time - hudT < 0.12) return;
  hudT = time;
  const phys = state.mode === 'physics', mars = sceneId === 'mars', name = sceneMod.meta.title;
  document.documentElement.dataset.mode = state.mode;
  el.mode.textContent = phys ? `PHYSICS · ASSIST ${env.assist ? 'ON' : 'OFF'}` : 'GAME · SELF-LEVELLING';
  el.place.textContent = name.toUpperCase();
  el.speed.textContent = Math.hypot(state.v[0], state.v[1], state.v[2]).toFixed(1) + ' m/s';
  const agl = state.p[1] - world.heightAt(state.p[0], state.p[2]);
  const rest = world.isWater && world.isWater(state.p[0], state.p[2]) ? ' · ON THE WATER' : ' · ON THE GROUND';
  el.height.textContent = Math.max(0, agl).toFixed(2) + ' m' + (phys && state.grounded ? rest : '');
  el.rings.textContent = `${cert.ringCount(flightRecord)} / ${cert.RING_COUNT}`;
  el.hz.textContent = hz(state.fHz);
  el.need.textContent = hz(env.fHover);
  el.limit.textContent = hz(env.fLimit) + (env.canHover ? '' : ' · TOO LOW');
  el.g.textContent = `${env.g} m/s² · ${name.toUpperCase()}`;
  el.air.textContent = `${env.rho.toFixed(3)} kg/m³` + (mars ? ' · REAL MARS AIR' : '');
  el.model.textContent = phys ? 'Simplified physics model for illustration — not the flight dynamics of the real vehicle' : 'Illustrative game — not the flight dynamics of the real vehicle';
  el.airNote.textContent = airText();
  $('limitBtn').setAttribute('aria-pressed', String(!env.boost)); $('boostBtn').setAttribute('aria-pressed', String(env.boost));
  $('modeBtn').querySelector('b').textContent = phys ? 'Real physics' : 'Game';
  $('camBtn').querySelector('b').textContent = CAM_NAMES[settings.cam];
  $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
}
const cannotFly = () => state.mode === 'physics' && !env.canHover;
const GROUNDED_NOTE = 'Normal wingbeat limit: the model cannot lift off in Mars air. X: Mars wingbeat (assumed)';
function setMode(m, quiet) {
  core.setMode(state, m); settings.mode = state.mode; save(); hud(true);
  if (quiet) return;
  if (cannotFly()) note(GROUNDED_NOTE, 6);
  else note(state.mode === 'physics' ? 'Real physics mode: the height is not held for you. I shows the model.' : 'Game mode: the vehicle keeps itself level', 3.4);
}
function setAssist(on) { settings.assist = on; save(); refreshEnv(); hud(true); note(on ? 'Attitude assist on' : 'Attitude assist off: the keys command torques'); }
function setBoost(on) {
  settings.boost = on; save(); refreshEnv(); hud(true);
  note(env.boost ? `Mars wingbeat (assumed): up to ${hz(env.fLimit)}, about 5× the real vehicle` : GROUNDED_NOTE, env.boost ? 4.5 : 6);
}
function nextCam() { const order = ['chase', 'close', 'top']; settings.cam = order[(order.indexOf(settings.cam) + 1) % 3]; save(); hud(true); note('Camera: ' + CAM_NAMES[settings.cam], 1.4); }
function resetFlight() {
  endCrash();
  core.resetState(state, world); clock.acc = 0; look.yaw = 0; look.pitch = 0;
  cam.yaw = state.yaw; cam.snap = true;
}
// the other environment: the flight starts again at its pad; the record for the certificate goes on
function switchScene(id, remember = true) {
  if (!SCENES[id] || id === sceneId) return;
  useScene(id);
  if (remember) { settings.scene = id; save(); }
  ringTimers.fill(0); syncRings(); resetFlight(); edgeShown = false;
  scenePick.forEach((r) => { r.checked = r.value === sceneId; });
  $('envBtn').textContent = `Fly on ${SCENES[other()].meta.title} instead`;
  hud(true);
}
function setPaused(p) {
  if (state.crash) return;
  paused = p; down.clear(); $('pause').hidden = !p;
  $('certBtn').hidden = !cert.isFinished(flightRecord);
  hud(true);
  if (p) $('resumeBtn').focus(); else canvas.focus();
  last = performance.now();
}
function openPanel(which) {
  if (state.crash) return;
  panel = which; down.clear(); $(which).hidden = false;
  const card = $(which).querySelector('.card'); card.focus({ preventScroll: true }); card.scrollTop = 0;
}
function closePanel() { if (!panel) return; $(panel).hidden = true; panel = null; canvas.focus(); last = performance.now(); }
const click = (id, fn) => $(id).addEventListener('click', (e) => { if (state.crash) return; fn(e); if (e.currentTarget.blur && !paused && !panel && !certView) e.currentTarget.blur(); });
click('modeBtn', () => setMode(state.mode === 'game' ? 'physics' : 'game'));
click('camBtn', nextCam);
click('infoBtn', () => openPanel('info'));
click('helpBtn', () => openPanel('help'));
click('pauseBtn', () => setPaused(!paused));
click('resumeBtn', () => setPaused(false));
click('resetBtn', () => { resetFlight(); setPaused(false); });
click('envBtn', () => { switchScene(other()); setPaused(false); note(cannotFly() ? GROUNDED_NOTE : `${sceneMod.meta.title}: back at the start pad. Your rings are kept.`, cannotFly() ? 6 : 3.4); });
click('certBtn', () => { setPaused(false); showCertificate(); });
click('limitBtn', () => setBoost(false));
click('boostBtn', () => setBoost(true));
click('festivePauseBtn', () => toggleFestive());
click('helpClose', closePanel);
click('infoClose', closePanel);
for (const id of ['help', 'info']) $(id).addEventListener('pointerdown', (e) => { if (e.target === $(id)) closePanel(); });   // press on the backdrop closes
// keep Tab inside an open dialog
addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || certView) return;
  const box = crashOpen ? $('crash') : paused ? $('pause') : panel ? $(panel) : null; if (!box) return;
  const f = [...box.querySelectorAll('button, a[href]')].filter((n) => !n.hidden); if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
});

// Christmas theme (lib/festive.js): the key "festive" is shared with the 3D page and the website; the decorations follow it at once
const festiveBtns = [$('festiveBtn'), $('festivePauseBtn')];
function showFestive() { festiveBtns.forEach((b, i) => { b.setAttribute('aria-pressed', String(festive)); b.textContent = (i ? 'Christmas theme: ' : 'Christmas: ') + (festive ? 'on' : 'off'); }); }   // the start screen has little room: the short label
function toggleFestive() { setFestive(!festive); }
onFestive((on) => { festive = on; syncFestive(); showFestive(); if (screen === 'fly') note(on ? 'Christmas theme on' : 'Christmas theme off', 1.6); });
$('festiveBtn').addEventListener('click', toggleFestive);
showFestive();

// model panel: the parameter table and the numbers in the text are the ones the equations use
for (const [name, value, source] of core.paramTable()) {
  const tr = document.createElement('tr');
  for (const t of [name, value, source]) { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }
  if (source === 'illustrative') tr.lastChild.className = 'ill';
  $('paramRows').appendChild(tr);
}
{
  const E = core.ENVIRONMENTS, earth = core.physicsEnv('earth'), real = core.physicsEnv('mars', { boost: false }), take = core.physicsEnv('mars', { boost: true });
  const text = { mEarthHz: earth.fHover.toFixed(0), mEarthHz2: earth.fHover.toFixed(0), mMarsHz: real.fHover.toFixed(0), mLimit: String(core.MODEL.fMax), mLimit2: String(core.MODEL.fMax),
    mShare: (real.liftShare * 100).toFixed(0), mTake: take.fLimit.toFixed(0), mRatio: (E.earth.rho / E.mars.rho).toFixed(0), mRatio2: (E.earth.rho / E.mars.rho).toFixed(0),
    tMarsG: String(E.mars.g), tMarsRho: E.mars.rho.toFixed(3), tEarthG: String(E.earth.g), tEarthRho: String(E.earth.rho) };
  for (const [id, t] of Object.entries(text)) $(id).textContent = t;
}

// start screen
const pick = [...document.querySelectorAll('input[name="mode"]')], scenePick = [...document.querySelectorAll('input[name="scene"]')];
pick.forEach((r) => { r.checked = r.value === settings.mode; });
scenePick.forEach((r) => { r.checked = r.value === sceneId; r.addEventListener('change', () => { if (r.checked && screen === 'start') switchScene(r.value); }); });
$('envBtn').textContent = `Fly on ${SCENES[other()].meta.title} instead`;
if (matchMedia('(hover: none) and (pointer: coarse)').matches) $('touchNote').hidden = false;
$('start').hidden = false;
$('flyBtn').addEventListener('click', () => {
  if (screen !== 'start') return;
  const m = (pick.find((r) => r.checked) || {}).value || 'game';
  screen = 'fly';
  if (settings.scene !== sceneId) { settings.scene = sceneId; save(); }       // a certificate link may have shown the other place
  resetFlight(); setMode(m, true);
  $('start').hidden = true; $('hud').hidden = false; $('bar').hidden = false;
  cam.snap = true; canvas.focus(); last = performance.now();
  if (cannotFly()) note(GROUNDED_NOTE, 7);
  else note(m === 'physics' ? 'Real physics mode: Space keeps you up. I shows the model.' : 'W A S D to fly, Space up, Shift down. Pass all 9 rings.', 4);
});

// ---------------------------------------------------------------- crash: a short effect (tumble, dust, sparks, a little camera shake), then a dialog
// The rules are in core.js (state.crash is set by the step functions). Here: the effect, the dialog and the two answers.
// With reduced motion there is no shake, no flying dust and no tumble animation: the vehicle simply lies tilted.
const CRASH_FX_S = 0.9;
const dust = (() => {
  const N = 40, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const obj = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.4, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
  obj.frustumCulled = false; obj.visible = false; obj.renderOrder = 3; scene.add(obj);
  return { obj, geo, pos, col, vel: new Float32Array(N * 3), N };
})();
const tumbleQ = new THREE.Quaternion(), tumbleAxis = new THREE.Vector3(1, 0, 0);
function beginCrash() {
  const c = state.crash; down.clear(); endDrag();
  const vh = Math.hypot(c.v[0], c.v[2]);
  tumbleAxis.set(vh > 0.05 ? c.v[2] / vh : 1, 0, vh > 0.05 ? -c.v[0] / vh : 0).normalize();     // tip over, away from the way it came
  crashFx = { t: 0 };
  let seed = Math.floor(c.p[0] * 1000 + c.p[2] * 777) >>> 0; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const water = c.kind === 'water', tan = sceneId === 'mars' ? [0.8, 0.54, 0.38] : [0.64, 0.58, 0.46], spark = !water && c.kind !== 'ground';
  for (let i = 0; i < dust.N; i++) {
    const a = rnd() * 2 * Math.PI, up = 0.3 + rnd() * 0.9, sp = (10 + 40 * rnd()) * (1 + Math.min(c.speed, 4) * 0.25), n = c.n;
    dust.pos.set([c.p[0] * M, c.p[1] * M, c.p[2] * M], i * 3);
    dust.vel.set([Math.cos(a) * sp + n[0] * 30, up * sp * 0.8 + n[1] * 30, Math.sin(a) * sp + n[2] * 30], i * 3);
    const sp8 = spark && i < 10, rgb = sp8 ? [1, 0.78, 0.35] : water ? [0.86, 0.93, 1] : tan;
    dust.col.set(rgb, i * 3);
  }
  dust.geo.attributes.position.needsUpdate = true; dust.geo.attributes.color.needsUpdate = true;
  dust.obj.visible = !reduce;
  hud(true);
}
function crashFrame(dt) {
  crashFx.t += dt;
  if (!reduce) {
    const k = Math.exp(-2.2 * dt);
    for (let i = 0; i < dust.N; i++) {
      for (let a = 0; a < 3; a++) dust.pos[i * 3 + a] += dust.vel[i * 3 + a] * dt;
      dust.vel[i * 3 + 1] -= 420 * dt;
      for (let a = 0; a < 3; a++) dust.vel[i * 3 + a] *= k;
      const gy = world.heightAt(dust.pos[i * 3] / M, dust.pos[i * 3 + 2] / M) * M; if (dust.pos[i * 3 + 1] < gy) { dust.pos[i * 3 + 1] = gy; dust.vel[i * 3 + 1] = 0; }
    }
    dust.geo.attributes.position.needsUpdate = true;
    dust.obj.material.opacity = clamp(1.1 - crashFx.t / CRASH_FX_S, 0, 0.9);
  }
  if (crashFx.t >= (reduce ? 0.45 : CRASH_FX_S) && !crashOpen) openCrash();
}
// what the vehicle looks like while crashed: wings still, tipped over and dropped onto the surface below it
function crashPose(group, agl) {
  const t = crashFx.t, e = reduce ? 1 : 1 - Math.exp(-t * 3.5);
  tumbleQ.setFromAxisAngle(tumbleAxis, 1.35 * e); group.quaternion.premultiply(tumbleQ);
  group.position.y -= Math.max(0, Math.min(agl - 0.04, reduce ? 0 : 2.5 * t * t)) * M;
}
function openCrash() {
  const c = state.crash; if (!c) return;
  crashOpen = true; down.clear();
  $('crashReason').textContent = c.reason;
  $('crashDetail').textContent = `Impact speed ${c.speed.toFixed(1)} m/s. Your rings are kept.`;
  $('crash').hidden = false; $('crashContinue').focus();
}
function endCrash() {
  crashFx = null; dust.obj.visible = false;
  if (crashOpen) { crashOpen = false; $('crash').hidden = true; }
}
function continueCrash() {
  if (!state.crash || !crashOpen) return;
  core.continueFlight(state, world); clock.acc = 0; endCrash();
  look.yaw = 0; look.pitch = 0; cam.snap = true; canvas.focus(); last = performance.now();
  note('Continuing from here', 2.2); hud(true);
}
function restartCrash() {
  if (!state.crash || !crashOpen) return;
  resetFlight(); canvas.focus(); last = performance.now(); note('Back at the start'); hud(true);
}
$('crashContinue').addEventListener('click', continueCrash);
$('crashRestart').addEventListener('click', restartCrash);

// ---------------------------------------------------------------- camera
const CAMS = { chase: { d: 0.9, el: 0.33, up: 0.08 }, close: { d: 0.5, el: 0.25, up: 0.03 }, start: { d: 0.62, el: 0.2, up: 0.0 }, picture: { d: 0.47, el: 0.24, up: 0.0 } };
const cam = { yaw: state.yaw, pos: new THREE.Vector3(), tgt: new THREE.Vector3(), snap: true };
const vPos = new THREE.Vector3(), want = new THREE.Vector3(), wantT = new THREE.Vector3(), upV = new THREE.Vector3();
function updateCamera(dt) {
  const heading = state.mode === 'physics' ? core.yawOf(state.q) : state.yaw;
  const k = (rate) => (cam.snap ? 1 : 1 - Math.exp(-dt * rate));
  const posed = screen !== 'fly' || picturePose;                 // start screen, and the one frame for the certificate picture
  cam.yaw = wrap(cam.yaw + wrap(heading - cam.yaw) * k(state.mode === 'physics' ? 3.5 : 6));
  if (!look.drag && screen === 'fly') { const back = Math.exp(-dt * 2.2); look.yaw *= back; look.pitch *= back; }
  // start screen: a slow look around the vehicle; certificate picture: from the front, a little to one side, both wings in view
  const lookYaw = picturePose ? 2.8 : posed ? (reduce ? 2.5 : wrap(2.5 + time * 0.12)) : look.yaw, lookPitch = posed ? 0.05 : look.pitch, zoom = posed ? 1 : look.zoom;
  vPos.set(state.p[0], state.p[1], state.p[2]);
  if (settings.cam === 'top' && !posed) {
    want.set(vPos.x, vPos.y + 2.6 * zoom, vPos.z); wantT.copy(vPos);
    upV.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
  } else {
    const c = picturePose ? CAMS.picture : posed ? CAMS.start : CAMS[settings.cam] || CAMS.chase, a = cam.yaw + lookYaw, elv = clamp(c.el + lookPitch, -0.2, 1.45), d = c.d * zoom;
    want.set(vPos.x + d * Math.sin(a) * Math.cos(elv), vPos.y + d * Math.sin(elv), vPos.z + d * Math.cos(a) * Math.cos(elv));
    wantT.set(vPos.x, vPos.y + c.up, vPos.z);
    upV.set(0, 1, 0);
  }
  // keep the vehicle in view: if a tree, a rock or a wall stands between it and the camera, the camera comes closer
  const N = 16; let free = 1;
  for (let i = 2; i <= N && free === 1; i++) {
    const t = i / N;
    if (core.clearance(world, vPos.x + (want.x - vPos.x) * t, vPos.y + (want.y - vPos.y) * t, vPos.z + (want.z - vPos.z) * t, false) < 0.04) free = (i - 1) / N;
  }
  if (free < 1) want.lerpVectors(vPos, want, Math.max(free, 0.3));
  cam.pos.lerp(want, k(reduce ? 14 : 9)); cam.tgt.lerp(wantT, k(reduce ? 20 : 14));
  // never under the terrain or inside an obstacle
  for (const o of world.obstacles) {
    const c = core.obstacleSurface(o, cam.pos.x, cam.pos.y, cam.pos.z);
    if (c.d < 0.16) { const out = 0.16 - c.d; cam.pos.set(cam.pos.x + c.n[0] * out, cam.pos.y + c.n[1] * out, cam.pos.z + c.n[2] * out); }
  }
  const floor = world.heightAt(cam.pos.x, cam.pos.z) + 0.14; if (cam.pos.y < floor) cam.pos.y = floor;
  cam.snap = false;
  camera.position.copy(cam.pos).multiplyScalar(M);
  if (crashFx && !reduce) { const a = 3.5 * Math.exp(-crashFx.t * 5); camera.position.x += Math.sin(crashFx.t * 91) * a; camera.position.y += Math.sin(crashFx.t * 73 + 1) * a * 0.7; }   // a little shake
  camera.up.copy(upV);
  camera.lookAt(cam.tgt.x * M, cam.tgt.y * M, cam.tgt.z * M);
  // start screen: lens shift, so the vehicle sits beside the card instead of behind it
  const shift = screen === 'fly' || picturePose || innerWidth < 900 ? 0 : -0.45;
  if (camera.projectionMatrix.elements[8] !== shift) { camera.projectionMatrix.elements[8] = shift; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); if (!running()) draw(0); });
resize();

// ---------------------------------------------------------------- frame
function draw(dt) {
  if (vehicle) {
    vehicle.group.position.set(state.p[0] * M, state.p[1] * M, state.p[2] * M);
    const q = picturePose ? core.qFromYPR(state.mode === 'physics' ? core.yawOf(state.q) : state.yaw, 0, 0) : state.q;   // certificate picture: shown level
    vehicle.group.quaternion.set(q[0], q[1], q[2], q[3]);
    // wing animation follows the effort (slowed for display; with reduced motion a slow, constant stroke)
    const e = clamp(state.effort, 0, 1);
    if (!state.crash) flapPhase += dt * (reduce ? 1.2 : 4.5 + 5 * e);       // crashed: the wings stop
    vehicle.pose(flapPhase, state.crash ? 18 : reduce ? 55 : 40 + 30 * e);
  }
  const gy = world.heightAt(state.p[0], state.p[2]), agl = Math.max(0, state.p[1] - gy);
  if (vehicle && crashFx) crashPose(vehicle.group, agl);
  const onPad = Math.hypot(state.p[0], state.p[2]) < 0.76 ? 0.03 : 0;
  blob.position.set(state.p[0] * M, (gy + onPad) * M + 0.6, state.p[2] * M);
  blob.scale.setScalar(8 + 4 * Math.min(agl, 5));
  blob.material.opacity = clamp(0.8 - agl * 0.1, 0.3, 0.8);
  if (shadow.follow && vehicle) key.target.position.copy(vehicle.group.position); else key.target.position.set(0, 0, 0);
  key.position.copy(key.target.position).addScaledVector(KEY_DIR, shadow.distance);
  updateCamera(dt);
  place.update(time, reduce, cam.pos, picturePose ? 1.3 : 0.08);
  decor.update(time, reduce, cam.pos, picturePose ? 1.3 : 0.08);   // certificate picture: no ring right in front of the lens
  renderer.render(scene, camera);
}
let last = performance.now();
function frame(now) {
  if (document.hidden) { last = now; return; }
  const raw = (now - last) / 1000; last = now;
  if (!running()) return;                    // paused or a dialog is open: the last frame stays on screen
  const dt = clamp(raw, 0, core.MAX_FRAME_DT);
  time += dt; frames++;
  if (raw > 0) fps += (1 / raw - fps) * 0.05;
  if (screen === 'fly' && state.crash) {      // crashed: the effect runs, the simulation and the flight record stand still
    if (crashFx) crashFrame(dt);
    if (noteT > 0) { noteT -= dt; if (noteT <= 0) el.note.classList.remove('on'); }
    draw(dt); return;
  }
  core.advance(state, readInput(), world, env, dt, clock);
  if (screen === 'fly' && state.crash) { beginCrash(); draw(dt); return; }   // this frame's flight time is not counted
  if (screen === 'fly') {
    cert.update(flightRecord, dt, cert.flightSample(state, env, world));
    world.rings.forEach((r, i) => {
      if (ringTimers[i] > 0) { ringTimers[i] -= dt; if (ringTimers[i] <= 0) setRing(i, ringOpen(i)); return; }
      if (!core.ringHit(state.p, r)) return;
      rings++; ringTimers[i] = 14;
      const fresh = cert.onRing(flightRecord, i);              // every ring number counts once for the certificate
      setRing(i, false);
      note(fresh ? `Ring ${cert.ringCount(flightRecord)} of ${cert.RING_COUNT}` : 'Ring passed again', 1.2);
    });
    if (state.edge > 0.05 && !edgeShown) { edgeShown = true; note('Edge of the flight area: turning back', 2.2); } else if (state.edge === 0) edgeShown = false;
    hud(false);
  }
  if (noteT > 0) { noteT -= dt; if (noteT <= 0) el.note.classList.remove('on'); }
  draw(dt);
  if (screen === 'fly' && !certShown && cert.isFinished(flightRecord)) { certShown = true; hud(true); showCertificate(); }
}
function safeFrame(now) {
  try { frame(now); } catch (err) {
    console.error('[game]', err);
    renderer.setAnimationLoop(null);
    fail('Something went wrong while the game was running. Reload the page to try again.');
  }
}

// ---------------------------------------------------------------- flight certificate (game/certificate/)
// The picture of the scene: one frame with the start-screen camera (the vehicle is large and clear), copied from the
// WebGL canvas in the same task as the render, then the normal view is drawn again.
function pictureOfScene() {
  if (!vehicle) return null;
  picturePose = true; cam.snap = true; draw(0);
  const snap = cert.snapshotOf(canvas);
  picturePose = false; cam.snap = true; draw(0);
  return snap;
}
function showCertificate(linked) {
  if (certView) return;
  down.clear(); endDrag();
  certView = cert.mountCertificate($('cert'), {
    record: linked ? linked.record : flightRecord, name: linked ? linked.name : certName, fromLink: !!linked,
    snapshot: pictureOfScene(), festive, scene: sceneId, sceneCredit: sceneMod.meta.caption, siteLabel: 'myattoe.github.io',
    onClose: (r) => {
      certView = null;
      if (!linked && r) certName = r.name;                       // kept for this visit only, so the card can be opened again
      syncRings();
      if (screen === 'fly') canvas.focus(); else $('flyBtn').focus();
      last = performance.now();
    } });
}

// ---------------------------------------------------------------- load the vehicle, then show "Fly"
const loadTimer = setTimeout(() => { if (screen === 'loading') fail('The 3D model took too long to load. Check the connection and reload the page.'); }, 45000);
try {
  vehicle = await loadVehicle({ THREE, GLTFLoader, renderer, url: '../model/fwmav.glb' + (qs.has('nomodel') ? '.missing' : ''),   // ?nomodel: test of the failure message
    onProgress: (e) => { if (e.lengthComputable) $('pct').textContent = Math.round((100 * e.loaded) / e.total) + '%'; } });
} catch (err) {
  clearTimeout(loadTimer);
  console.info('[game] model not loaded:', err && err.message);
  fail('The 3D model could not be loaded. Reload the page to try again.');
  await new Promise(() => {});
}
clearTimeout(loadTimer);
if (!window.__gameFailed) {
  scene.add(vehicle.group);
  screen = 'start';
  $('loader').hidden = true; $('flyBtn').disabled = false; $('flyBtn').focus();
  hud(true);
  renderer.setAnimationLoop(safeFrame);
  // a personal certificate link (#cert=...): shown over the start screen, in the place the certificate names
  const linked = cert.readCertificateFromHash();
  if (linked) {
    const flown = cert.environments(linked.record);
    if (!flown.includes(sceneId)) switchScene(flown[0], false);
    showCertificate(linked);
  }
  window.__ready = true;
}

// Read-only handle for the tests (tests/game/run.mjs) and for curious visitors: no setters, copies only.
window.__game = {
  snapshot: () => ({ screen, paused, panel, mode: state.mode, cam: settings.cam, scene: sceneId, assist: env.assist, g: env.g, rho: env.rho, air: env.air, boost: env.boost,
    fHover: env.fHover, fLimit: env.fLimit, canHover: env.canHover, rings, fps: +fps.toFixed(1), frames,
    p: [...state.p], v: [...state.v], q: [...state.q], yaw: state.yaw, heading: state.mode === 'physics' ? core.yawOf(state.q) : state.yaw, grounded: state.grounded, edge: state.edge, effort: state.effort, fHz: state.fHz,
    steps: state.steps, resets: state.resets, agl: state.p[1] - world.heightAt(state.p[0], state.p[2]),
    camPos: [cam.pos.x, cam.pos.y, cam.pos.z], camGround: world.heightAt(cam.pos.x, cam.pos.z), vehClear: core.clearance(world, state.p[0], state.p[1], state.p[2], false), camClear: core.clearance(world, cam.pos.x, cam.pos.y, cam.pos.z),
    bounds: { rHard: world.rHard, ceilHard: world.ceilHard }, ringAt: world.rings.map((r) => [r.x, r.y, r.z, r.r]),
    festive, festiveDecor: decor.group.visible, festiveBulbs: decor.bulbCount, festiveTree: decor.hasTree, festiveSnow: decor.group.visible && sceneId === 'earth' && !reduce, festiveObstacles: world.obstacles.filter((o) => o.festive).length,
    crash: state.crash ? { kind: state.crash.kind, reason: state.crash.reason, speed: state.crash.speed, p: [...state.crash.p] } : null, crashOpen, crashes: state.crashes,
    record: { ...flightRecord }, ringsDone: cert.ringCount(flightRecord), certOpen: !!certView, certEarned: cert.isFinished(flightRecord) }),
};
