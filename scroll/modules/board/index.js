// Scroll module "board": the flight-control board (built from the lab's KiCad design by tools/kicad_pcb_to_glb.py),
// shown alone with callouts, then placed under the vehicle frame in model/fwmav.glb.
// Local-only draft. Contract: see scroll/modules/README.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const meta = { id: 'board', title: 'Flight-control board', minHeightVh: 220 };

const HERE = new URL('./', import.meta.url);
// Generic names only (owner's rule: no part numbers).
const LABELS = {
  imu: 'Inertial measurement unit (IMU)',
  mcu: 'Microcontroller (bottom side)',
  driver_left: 'H-bridge driver, left wing motor',
  driver_right: 'H-bridge driver, right wing motor',
  memory: 'Non-volatile memory (EEPROM)',
  regulator: '3.3 V regulator',
  receiver: 'Receiver serial pads',
  swd: 'Programming / debug header',
  battery: 'Battery input (2-cell Li-Po)',
  motor_left: 'Left motor output',
  motor_right: 'Right motor output',
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// Camera keyframes along the scroll (board frame, cm). pos/target are interpolated with smoothstep between keys.
const KEYS = [
  { p: 0.00, pos: V3(3.6, 3.4, 4.6), tgt: V3(0, 0, 0), labels: 0 },
  { p: 0.22, pos: V3(0.5, 7.6, 2.0), tgt: V3(0, 0, 0), labels: 1 },
  { p: 0.40, pos: V3(6.8, -1.0, 5.2), tgt: V3(0, 0, 0), labels: 1 },
  { p: 0.56, pos: V3(1.2, -7.2, 2.8), tgt: V3(0, 0, 0), labels: 1 },
  { p: 0.70, pos: V3(5.0, 2.6, 7.0), tgt: V3(0, -0.6, 0), labels: 0 },
  { p: 0.86, pos: V3(10.0, -5.0, 14.0), tgt: V3(0, -1.2, 0), labels: 0 },
  { p: 1.00, pos: V3(6.0, -6.5, 9.0), tgt: V3(0, -2.0, 0), labels: 0 },
];
const PLACE_P = [0.62, 0.78];        // board travels to its place under the frame; vehicle fades in
const CAMS = {                        // presets for the interactive demo
  iso: { pos: V3(3.6, 3.4, 4.6), tgt: V3(0, 0, 0) },
  top: { pos: V3(0.2, 6.4, 0.9), tgt: V3(0, 0, 0) },
  bottom: { pos: V3(0.8, -5.8, 2.0), tgt: V3(0, 0, 0) },
  side: { pos: V3(6.6, 1.0, 1.2), tgt: V3(0, 0, 0) },
  vehicle: { pos: V3(9.5, -5.5, 13.0), tgt: V3(0, -1.4, 0) },
  vehicle_below: { pos: V3(3.0, -13.0, 7.0), tgt: V3(0, -2.0, 0) },
};
const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export function mount(el, opts = {}) {
  const theme = opts.theme || 'dark';
  const reduced = !!opts.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches && opts.reducedMotion !== false);
  const interactive = !!opts.interactive;
  el.classList.add('m-board'); if (theme === 'light') el.classList.add('theme-light');

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  camera.position.copy(KEYS[0].pos);
  const target = KEYS[0].tgt.clone();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4a5a, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(3, 6, 4); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdde8ff, 0.5); fill.position.set(-4, -5, -2); scene.add(fill);

  // ---------- DOM: loader, labels, leaders, caption ----------
  const loader = document.createElement('div'); loader.className = 'm-board__loader'; loader.textContent = 'Loading board…'; el.appendChild(loader);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'm-board__leaders'); el.appendChild(svg);
  const labelBox = document.createElement('div'); labelBox.className = 'm-board__labels'; el.appendChild(labelBox);
  const caption = document.createElement('div'); caption.className = 'm-board__caption';
  caption.innerHTML = '<b>Flight-control board</b> of the MDD-FWMAVES. Microcontroller, inertial measurement unit (IMU), two H-bridge motor drivers, non-volatile memory, receiver input. ' +
    'Illustrative render from the lab\'s board layout; component bodies simplified. Source: CSRL, Konkuk University.';
  el.appendChild(caption);
  const lbl = {};   // key -> { el, line, dot, anchor(Vector3), side }

  // ---------- state ----------
  const boardRoot = new THREE.Group(); scene.add(boardRoot);
  const vehicleRoot = new THREE.Group(); vehicleRoot.visible = false; scene.add(vehicleRoot);
  let placement = { translation: [0, -2.324, 0.0325] };
  let boardGltf = null, vehicleGltf = null, vehicleLoading = false, vehicleMats = [];
  let labelsAlpha = 0, labelsOn = true, placeMix = 0, ghost = 0.22, visible = true, dirty = true, progress = 0;
  let mode = 'scroll';            // 'scroll' | 'board' | 'vehicle' (manual, demo)
  let controls = null;
  const gltfLoader = new GLTFLoader();

  function tryJSON(url, fallback) { return fetch(url).then((r) => r.json()).catch(() => fallback); }
  Promise.all([
    new Promise((res, rej) => gltfLoader.load(new URL('board.glb', HERE).href, res, undefined, rej)),
    tryJSON(new URL('anchors.json', HERE).href, { anchors: {} }),
    tryJSON(new URL('placement.json', HERE).href, placement),
  ]).then(([g, anchors, pl]) => {
    boardGltf = g; placement = pl;
    boardRoot.add(g.scene);
    for (const k in anchors.anchors) {
      if (!LABELS[k]) continue;
      const a = anchors.anchors[k];
      const d = document.createElement('div'); d.className = 'm-board__lbl'; d.innerHTML = '<b>' + LABELS[k] + '</b>'; labelBox.appendChild(d);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', '2.5');
      svg.append(line, dot);
      lbl[k] = { el: d, line, dot, anchor: new THREE.Vector3(...a.pos), side: a.side === 'bottom' ? -1 : 1 };
    }
    loader.classList.add('done'); setTimeout(() => loader.remove(), 500);
    dirty = true; el.dispatchEvent(new CustomEvent('board-ready'));
  }).catch((e) => { loader.textContent = 'Could not load board.glb (serve over http).'; console.error(e); });

  function loadVehicle() {
    if (vehicleGltf || vehicleLoading) return;
    vehicleLoading = true;
    const url = opts.vehicleUrl || (opts.assetsBase ? opts.assetsBase.replace(/\/?$/, '/') + 'model/fwmav.glb' : new URL('../../../model/fwmav.glb', HERE).href);
    gltfLoader.load(url, (g) => {
      vehicleGltf = g;
      const old = g.scene.getObjectByName('board'); if (old) old.visible = false;   // the simple placeholder board
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        const gm = m.clone(); gm.transparent = true; gm.depthWrite = false; gm.opacity = Math.min(m.opacity, ghost);
        vehicleMats.push({ mesh: o, solid: m, ghost: gm });
      });
      vehicleRoot.add(g.scene); applyGhost(); setPlace(placeMix);   // setPlace also makes vehicleRoot visible
      el.dispatchEvent(new CustomEvent('vehicle-ready'));
    }, undefined, (e) => { vehicleLoading = false; console.error(e); });
  }
  function applyGhost() {
    for (const r of vehicleMats) {
      r.ghost.opacity = Math.min(r.solid.opacity, ghost);
      r.mesh.material = ghost < 0.99 ? r.ghost : r.solid;
    }
  }

  // ---------- camera along the scroll ----------
  function camAt(p) {
    let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = smooth(clamp01((p - a.p) / (b.p - a.p)));
    return { pos: a.pos.clone().lerp(b.pos, t), tgt: a.tgt.clone().lerp(b.tgt, t), labels: a.labels + (b.labels - a.labels) * t };
  }
  function applyScroll(p) {
    progress = p;
    const c = reduced ? camAt(p < 0.6 ? 0.22 : 1.0) : camAt(p);
    camera.position.copy(c.pos); target.copy(c.tgt); camera.lookAt(target);
    labelsAlpha = labelsOn ? c.labels : 0;
    placeMix = reduced ? (p < 0.6 ? 0 : 1) : smooth(clamp01((p - PLACE_P[0]) / (PLACE_P[1] - PLACE_P[0])));
    if (p > 0.4) loadVehicle();
    setPlace(placeMix);
  }
  function setPlace(mix) {
    placeMix = mix;
    const t = placement.translation;
    boardRoot.position.set(t[0] * mix, t[1] * mix, t[2] * mix);
    vehicleRoot.visible = mix > 0.02 && !!vehicleGltf;
    for (const r of vehicleMats) r.ghost.opacity = Math.min(r.solid.opacity, ghost) * clamp01(mix);
    dirty = true;
  }

  // ---------- labels: two columns, sorted by screen height, leaders to the anchors ----------
  const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
  function layoutLabels() {
    const W = el.clientWidth, H = el.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const items = [];
    for (const k in lbl) {
      const L = lbl[k];
      tmp.copy(L.anchor).add(boardRoot.position).project(camera);
      const sx = (tmp.x + 1) * 0.5 * W, sy = (1 - tmp.y) * 0.5 * H;
      camDir.copy(camera.position).sub(L.anchor).sub(boardRoot.position);
      const facing = camDir.y * L.side > 0;        // the anchor's board face is turned towards the camera
      items.push({ k, L, sx, sy, facing });
    }
    const alpha = labelsAlpha;
    if (alpha <= 0.01) { for (const it of items) { it.L.el.style.opacity = 0; it.L.line.style.opacity = 0; it.L.dot.style.opacity = 0; } return; }
    const cx = W / 2;
    const cols = [items.filter((i) => i.sx < cx), items.filter((i) => i.sx >= cx)];
    const gap = Math.max(26, 0.034 * H);
    cols.forEach((col, side) => {
      col.sort((a, b) => a.sy - b.sy);
      // spread so that no two labels overlap, then centre the stack around its mean
      let ys = col.map((i) => i.sy);
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
      const shift = ys.length ? Math.max(0, ys[ys.length - 1] - (H - gap)) : 0;
      ys = ys.map((y) => Math.max(gap, y - shift));
      col.forEach((it, i) => {
        const e = it.L.el, w = e.offsetWidth, h = e.offsetHeight;
        const margin = Math.max(12, 0.04 * W);
        const x = side === 0 ? margin : W - margin - w;
        const y = ys[i] - h / 2;
        e.style.transform = `translate(${x}px, ${y}px)`;
        e.style.opacity = alpha * (it.facing ? 1 : 0.4);
        const ex = side === 0 ? x + w : x;
        it.L.line.setAttribute('x1', ex); it.L.line.setAttribute('y1', ys[i]);
        it.L.line.setAttribute('x2', it.sx); it.L.line.setAttribute('y2', it.sy);
        it.L.line.style.opacity = alpha * (it.facing ? 0.9 : 0.3);
        it.L.dot.setAttribute('cx', it.sx); it.L.dot.setAttribute('cy', it.sy); it.L.dot.style.opacity = alpha * (it.facing ? 1 : 0.3);
      });
    });
  }

  // ---------- loop ----------
  function resize() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
  }
  resize();
  let paused = false, raf = 0, continuous = false;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (paused || !visible) return;
    if (continuous) dirty = true;
    if (controls && controls.enabled) { controls.update(); dirty = true; }
    if (!dirty) return;
    dirty = !!(controls && controls.enabled);   // keep rendering only while the user can orbit
    renderer.render(scene, camera);
    layoutLabels();
  }
  raf = requestAnimationFrame(frame);
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; dirty = true; }) : null;
  if (io) io.observe(el);
  if (interactive) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reduced; controls.dampingFactor = 0.08; controls.target.copy(target);
    controls.minDistance = 2.5; controls.maxDistance = 40;
  }

  // ---------- API ----------
  const api = {
    update(p) { if (mode === 'scroll') applyScroll(clamp01(p)); dirty = true; },
    resize,
    setTheme(th, bg) { el.classList.toggle('theme-light', th === 'light'); dirty = true; },
    dispose() {
      cancelAnimationFrame(raf); if (io) io.disconnect(); if (controls) controls.dispose();
      pmrem.dispose(); renderer.dispose(); el.innerHTML = ''; el.classList.remove('m-board');
    },
    // extras used by demo.html
    setView(v) {                       // 'board' | 'vehicle' | 'scroll'
      mode = v;
      if (v === 'vehicle') { loadVehicle(); setPlace(1); labelsAlpha = labelsOn ? 1 : 0; api.setCamera('vehicle'); }
      else if (v === 'board') { setPlace(0); labelsAlpha = labelsOn ? 1 : 0; api.setCamera('iso'); }
      else applyScroll(progress);
    },
    setCamera(name) {
      const c = CAMS[name] || CAMS.iso;
      camera.position.copy(c.pos); target.copy(c.tgt); camera.lookAt(target);
      if (controls) { controls.target.copy(target); controls.update(); }
      dirty = true;
    },
    setLabels(on) { labelsOn = !!on; labelsAlpha = labelsOn ? (mode === 'scroll' ? camAt(progress).labels : 1) : 0; dirty = true; },
    setGhost(v) { ghost = v; applyGhost(); setPlace(placeMix); },
    setControls(on) { if (controls) { controls.enabled = !!on; dirty = true; } },
    pause() { paused = true; },
    resume() { paused = false; dirty = true; },
    setContinuous(on) { continuous = !!on; dirty = true; },   // render every frame (headless screenshots)
    renderOnce() { renderer.render(scene, camera); layoutLabels(); },
    isReady() { return !!boardGltf; },
    vehicleReady() { return !!vehicleGltf; },
    get scene() { return scene; }, get camera() { return camera; }, get renderer() { return renderer; },
  };
  applyScroll(0);
  return api;
}
