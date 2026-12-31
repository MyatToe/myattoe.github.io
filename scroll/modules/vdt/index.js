// Module "vdt": Vehicle digital twin for virtual certification.
// Scroll-driven block diagram (hand-drawn SVG) that builds up in six stages as p goes 0..1.
// Contract: scroll/modules/README.md. All DOM is created inside `el`; styles live in style.css (.m-vdt).

import { makeZoom, autoOpen } from './zoom.js';

export const meta = { id: 'vdt', title: 'Vehicle digital twin for virtual certification', minHeightVh: 280 };

const NS = 'http://www.w3.org/2000/svg';
const STAGE_START = [0.03, 0.19, 0.35, 0.51, 0.67, 0.83]; // local p at which each stage starts to appear
const REVEAL = 0.06;                                       // p-range over which a stage fades/draws in
const ARROW = 9;                                           // arrowhead length in viewBox units
// 3D view of the KP2-c for the vehicle card: offline render of the project's own CAD (assets/render_kp2c.html →
// assets/kp2c_3d.webp, transparent, 3/4 view from above front-left, nacelles at 45°). Local file, no runtime CDN use.
const KP2_IMG = new URL('./assets/kp2c_3d.webp', import.meta.url).href;
const KP2_ALT = 'KP2-c scaled eVTOL, 3D view';

const STAGES = [
  { k: 'Physical vehicle',
    t: 'The 11.8 kg KP2-c scaled box-wing tiltrotor eVTOL flies real test missions; its logged states and actuator signals are the reference the twin has to reproduce.' },
  { k: 'Flight dynamics model',
    t: 'A six-degree-of-freedom model built from an aerodynamic database (CFD and low-order aero tools), a propulsion database from wind-tunnel tests and a wind/atmosphere model; it outputs virtual sensor data.' },
  { k: 'Flight controller in the loop',
    t: 'The flight controller runs against the model through a SITL/HILS bridge: virtual sensors go in, actuator commands come back over the flight-controller protocol; a ground control station uploads missions and watches telemetry.' },
  { k: 'Real-time 3D visualisation',
    t: 'Vehicle states drive an Unreal Engine scene of Seoul vertiports with cockpit instruments and main, top and front cameras, so a simulated flight can be watched as it happens.' },
  { k: 'Cloud-in-the-loop',
    t: 'One twin per vehicle runs on Linux nodes in an OpenStack cloud; an AAM portal connects the fleet operator, the PSU and the vertiport operator to the simulated fleet.' },
  { k: 'Validation loop',
    t: 'Simulated flights are compared with flight tests; agreement becomes evidence for virtual certification, and disagreement feeds model updates.' },
];

/* ------------------------------------------------------------------ layouts */
// Node: { id, st (stage), x,y,w,h, title (string|string[]), sub (string[]), inner?, glyph?, chips? }
// Link: { st, pts [[x,y]...], arrow ('end'|'both'|'none'), dashed?, pk (packets), labels [{x,y,t,a (anchor),rot?}] }

// v9: the wide layout is authored on a 1040-unit grid and stretched horizontally by KX so that the type can be
// ~24 % larger (titles 16 units) while every box keeps its proportions; at 1440×900 one unit renders at ≈ 1 px.
const KX = 1.23;
function stretchX(L, k) {
  const X = (v) => Math.round(v * k * 10) / 10;
  for (const n of L.nodes) { n.x = X(n.x); n.w = X(n.w); if (n.img) { n.img.dx = X(n.img.dx); n.img.dw = X(n.img.dw); } }
  for (const g of L.groups) { g.x = X(g.x); g.w = X(g.w); g.lx = X(g.lx); }
  for (const l of L.links) {
    l.pts = l.pts.map((p) => [X(p[0]), p[1]]);
    for (const lb of l.labels || []) lb.x = X(lb.x);
    if (l.dfn) l.d = l.dfn(X);
  }
  L.W = X(L.W);
  return L;
}

function layoutWide() {
  const fs = { t: 16, ti: 15.5, s: 13.5, si: 12.5, l: 13, g: 13.5 };
  const nodes = [
    { id: 'vehicle', st: 1, x: 20, y: 40, w: 180, h: 152, title: 'KP2-c scaled eVTOL', sub: ['box-wing tiltrotor · 11.8 kg'], glyph: 'aircraft', img: { dx: 6, dy: 50, dw: -12, dh: -56 } },
    { id: 'gcs', st: 3, x: 80, y: 220, w: 120, h: 70, title: ['Ground control', 'station'], sub: ['mission · telemetry'] },
    { id: 'ftest', st: 1, x: 20, y: 510, w: 180, h: 70, title: 'Flight test data', sub: ['logged states & actuators'] },

    { id: 'fdm', st: 2, x: 290, y: 40, w: 310, h: 230, title: 'Flight dynamics model', sub: [], container: true },
    { id: 'aero', st: 2, inner: true, x: 300, y: 75, w: 150, h: 50, title: 'Aerodynamic database', sub: ['CFD + low-order aero tools'] },
    { id: 'prop', st: 2, inner: true, x: 300, y: 135, w: 150, h: 50, title: 'Propulsion database', sub: ['wind-tunnel tests'] },
    { id: 'wind', st: 2, inner: true, x: 300, y: 195, w: 150, h: 50, title: 'Wind / atmosphere', sub: ['log wind profile'] },
    { id: 'eom', st: 2, inner: true, x: 460, y: 85, w: 130, h: 52, title: ['6-DOF equations', 'of motion'], sub: [] },
    { id: 'sens', st: 2, inner: true, x: 460, y: 168, w: 130, h: 72, title: 'Virtual sensors', sub: ['IMU, GPS, barometer,', 'magnetometer, airspeed'] },

    { id: 'bridge', st: 3, x: 290, y: 305, w: 310, h: 50, title: 'SITL/HILS bridge', sub: ['flight-controller protocol'] },
    { id: 'fc', st: 3, x: 290, y: 390, w: 310, h: 80, title: 'Flight controller', sub: ['position → attitude → rate control', 'control allocation / mixer'] },

    { id: 'viz', st: 4, x: 690, y: 40, w: 330, h: 140, title: 'Real-time 3D visualisation', sub: ['Unreal Engine'], chips: ['Seoul vertiport scene', 'cockpit instruments', 'main / top / front cameras'] },
    { id: 'cloud', st: 5, x: 690, y: 200, w: 330, h: 95, title: 'Cloud-in-the-loop', sub: ['one twin per vehicle', 'Linux nodes (OpenStack)'], glyph: 'stack' },
    { id: 'portal', st: 5, x: 690, y: 330, w: 330, h: 140, title: 'AAM portal', sub: [], glyph: 'portal' },

    { id: 'compare', st: 6, x: 290, y: 510, w: 310, h: 70, title: 'Compare simulation with flight test', sub: ['trajectory, attitude, rates, actuators'] },
    { id: 'cert', st: 6, x: 690, y: 510, w: 330, h: 70, title: 'Virtual certification', sub: ['validated twin → certification evidence'] },
  ];
  const groups = [{ st: 3, x: 280, y: 30, w: 330, h: 455, label: 'Digital twin · one vehicle', lx: 602, ly: 497, la: 'end' }];
  const links = [
    { st: 1, pts: [[50, 192], [50, 510]], arrow: 'end', pk: 1, labels: [{ x: 58, y: 340, t: 'flight logs', a: 'start' }] },
    { st: 2, pts: [[200, 100], [290, 100]], arrow: 'end', pk: 1, labels: [{ x: 245, y: 92, t: 'mass, inertia,', a: 'middle' }, { x: 245, y: 114, t: 'geometry', a: 'middle' }] },
    // inside the flight dynamics model: databases → EOM → virtual sensors
    { st: 2, thin: true, pts: [[450, 100], [455, 100], [455, 111], [460, 111]], arrow: 'end' },
    { st: 2, thin: true, pts: [[450, 160], [455, 160], [455, 111]], arrow: 'none' },
    { st: 2, thin: true, pts: [[450, 220], [455, 220], [455, 160]], arrow: 'none' },
    { st: 2, thin: true, pts: [[525, 137], [525, 168]], arrow: 'end' },

    { st: 3, pts: [[430, 270], [430, 305]], arrow: 'end', pk: 1, labels: [{ x: 422, y: 291, t: 'flight states', a: 'end' }] },
    { st: 3, pts: [[470, 305], [470, 270]], arrow: 'end', pk: 1, labels: [{ x: 478, y: 291, t: 'actuator commands', a: 'start' }] },
    { st: 3, pts: [[430, 355], [430, 390]], arrow: 'end', pk: 1, labels: [{ x: 422, y: 376, t: 'virtual sensor data', a: 'end' }] },
    { st: 3, pts: [[470, 390], [470, 355]], arrow: 'end', pk: 1, labels: [{ x: 478, y: 376, t: 'actuator outputs', a: 'start' }] },
    { st: 3, pts: [[200, 255], [240, 255], [240, 430], [290, 430]], arrow: 'both', pk: 1, labels: [{ x: 234, y: 338, t: 'mission ↓', a: 'end' }, { x: 234, y: 352, t: 'telemetry ↑', a: 'end' }] },

    { st: 4, pts: [[600, 100], [690, 100]], arrow: 'end', pk: 1, labels: [{ x: 645, y: 92, t: '6-DOF states', a: 'middle' }, { x: 645, y: 114, t: 'RPM, tilt, surfaces', a: 'middle' }] },

    { st: 5, dashed: true, pts: [[600, 330], [645, 330], [645, 247], [690, 247]], arrow: 'end', labels: [{ x: 604, y: 322, t: 'twin × N', a: 'start' }] },
    { st: 5, pts: [[820, 295], [820, 330]], arrow: 'end', pk: 1, labels: [{ x: 812, y: 316, t: 'fleet state', a: 'end' }] },
    { st: 5, pts: [[890, 330], [890, 295]], arrow: 'end', pk: 1, labels: [{ x: 898, y: 316, t: 'missions, commands', a: 'start' }] },

    { st: 6, pts: [[445, 470], [445, 510]], arrow: 'end', pk: 1, labels: [{ x: 437, y: 494, t: 'simulated flight', a: 'end' }] },
    { st: 6, pts: [[200, 562], [290, 562]], arrow: 'end', pk: 1, labels: [{ x: 245, y: 554, t: 'measured', a: 'middle' }, { x: 245, y: 576, t: 'flight', a: 'middle' }] },
    { st: 6, pts: [[600, 545], [690, 545]], arrow: 'end', pk: 1, labels: [{ x: 645, y: 537, t: 'agreement →', a: 'middle' }, { x: 645, y: 559, t: 'evidence', a: 'middle' }] },
    // model-update loop; hops over the ground-station link at y=430 with a small arc
    { st: 6, dashed: true, pts: [[290, 525], [265, 525], [265, 240], [290, 240]], dfn: (X) => `M${X(290)} 525 L${X(265)} 525 L${X(265)} 438 A8 8 0 0 1 ${X(265)} 422 L${X(265)} 240 L${X(282)} 240`, arrow: 'end', labels: [{ x: 258, y: 385, t: 'model update', a: 'middle', rot: -90 }] },
  ];
  return stretchX({ W: 1040, H: 600, fs, nodes, groups, links }, KX);
}

function layoutNarrow() {
  const fs = { t: 17, ti: 15.5, s: 13.5, si: 12.5, l: 13.5, g: 13.5 };
  const nodes = [
    { id: 'vehicle', st: 1, x: 30, y: 20, w: 560, h: 90, title: 'KP2-c scaled eVTOL', sub: ['box-wing tiltrotor · 11.8 kg'], glyph: 'aircraft', img: { dx: 400, dy: 5, dw: -408, dh: -10 } },

    { id: 'fdm', st: 2, x: 30, y: 150, w: 560, h: 230, title: 'Flight dynamics model', sub: [], container: true },
    { id: 'aero', st: 2, inner: true, x: 40, y: 185, w: 170, h: 52, title: 'Aerodynamic database', sub: ['CFD + low-order aero tools'] },
    { id: 'prop', st: 2, inner: true, x: 40, y: 247, w: 170, h: 52, title: 'Propulsion database', sub: ['wind-tunnel tests'] },
    { id: 'wind', st: 2, inner: true, x: 40, y: 309, w: 170, h: 52, title: 'Wind / atmosphere', sub: ['log wind profile'] },
    { id: 'eom', st: 2, inner: true, x: 232, y: 240, w: 160, h: 62, title: ['6-DOF equations', 'of motion'], sub: [] },
    { id: 'sens', st: 2, inner: true, x: 415, y: 228, w: 165, h: 86, title: 'Virtual sensors', sub: ['IMU, GPS, barometer,', 'magnetometer, airspeed'] },

    { id: 'bridge', st: 3, x: 30, y: 410, w: 560, h: 50, title: 'SITL/HILS bridge', sub: ['flight-controller protocol'] },
    { id: 'fc', st: 3, x: 30, y: 495, w: 360, h: 80, title: 'Flight controller', sub: ['position → attitude → rate', 'control allocation / mixer'] },
    { id: 'gcs', st: 3, x: 420, y: 495, w: 170, h: 80, title: ['Ground control', 'station'], sub: ['mission · telemetry'] },

    { id: 'cloud', st: 5, x: 30, y: 625, w: 250, h: 105, title: 'Cloud-in-the-loop', sub: ['one twin per vehicle', 'Linux nodes (OpenStack)'], glyph: 'stack' },
    { id: 'portal', st: 5, x: 340, y: 625, w: 250, h: 105, title: 'AAM portal', sub: [], glyph: 'portal' },

    { id: 'viz', st: 4, x: 30, y: 770, w: 560, h: 100, title: 'Real-time 3D visualisation', sub: ['Unreal Engine'], chips: ['Seoul vertiport scene', 'cockpit instruments', 'main / top / front cameras'] },

    { id: 'ftest', st: 1, x: 30, y: 915, w: 180, h: 70, title: 'Flight test data', sub: ['logged states & actuators'] },
    { id: 'compare', st: 6, x: 250, y: 915, w: 340, h: 70, title: 'Compare simulation', sub: ['with flight test'] },
    { id: 'cert', st: 6, x: 30, y: 1030, w: 560, h: 55, title: 'Virtual certification', sub: ['validated twin → certification evidence'] },
  ];
  const groups = [{ st: 3, x: 20, y: 140, w: 580, h: 450, label: 'Digital twin · one vehicle', lx: 592, ly: 604, la: 'end' }];
  const links = [
    { st: 1, pts: [[30, 65], [16, 65], [16, 950], [30, 950]], arrow: 'end', pk: 1, labels: [{ x: 36, y: 905, t: 'flight logs', a: 'start' }] },
    { st: 2, pts: [[300, 110], [300, 150]], arrow: 'end', pk: 1, labels: [{ x: 310, y: 134, t: 'mass, inertia, geometry', a: 'start' }] },
    { st: 2, thin: true, pts: [[210, 211], [220, 211], [220, 271], [232, 271]], arrow: 'end' },
    { st: 2, thin: true, pts: [[210, 273], [220, 273], [220, 271]], arrow: 'none' },
    { st: 2, thin: true, pts: [[210, 335], [220, 335], [220, 273]], arrow: 'none' },
    { st: 2, thin: true, pts: [[392, 271], [415, 271]], arrow: 'end' },

    { st: 3, pts: [[280, 380], [280, 410]], arrow: 'end', pk: 1, labels: [{ x: 272, y: 399, t: 'flight states', a: 'end' }] },
    { st: 3, pts: [[320, 410], [320, 380]], arrow: 'end', pk: 1, labels: [{ x: 328, y: 399, t: 'actuator commands', a: 'start' }] },
    { st: 3, pts: [[180, 460], [180, 495]], arrow: 'end', pk: 1, labels: [{ x: 172, y: 482, t: 'virtual sensors', a: 'end' }] },
    { st: 3, pts: [[220, 495], [220, 460]], arrow: 'end', pk: 1, labels: [{ x: 228, y: 482, t: 'actuator outputs', a: 'start' }] },
    { st: 3, pts: [[390, 535], [420, 535]], arrow: 'both', pk: 1, labels: [{ x: 405, y: 482, t: 'mission / telemetry', a: 'middle' }] },

    { st: 4, pts: [[590, 300], [604, 300], [604, 820], [590, 820]], arrow: 'end', pk: 1, labels: [{ x: 584, y: 760, t: '6-DOF states, RPM, tilt', a: 'end' }] },

    { st: 5, dashed: true, pts: [[150, 575], [150, 625]], arrow: 'end', labels: [{ x: 158, y: 605, t: 'twin × N', a: 'start' }] },
    { st: 5, pts: [[280, 655], [340, 655]], arrow: 'end', pk: 1, labels: [{ x: 310, y: 616, t: 'fleet state', a: 'middle' }] },
    { st: 5, pts: [[340, 700], [280, 700]], arrow: 'end', pk: 1, labels: [{ x: 310, y: 750, t: 'missions, commands', a: 'middle' }] },

    { st: 6, pts: [[604, 820], [604, 950], [590, 950]], arrow: 'end', pk: 1, labels: [{ x: 584, y: 905, t: 'simulated flight', a: 'end' }] },
    { st: 6, pts: [[210, 950], [250, 950]], arrow: 'end', pk: 1, labels: [{ x: 230, y: 905, t: 'measured flight', a: 'middle' }] },
    { st: 6, pts: [[420, 985], [420, 1030]], arrow: 'end', pk: 1, labels: [{ x: 428, y: 1012, t: 'agreement → evidence', a: 'start' }] },
  ];
  return { W: 620, H: 1095, fs, nodes, groups, links };
}

/* ------------------------------------------------------------------ svg helpers */
function S(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function T(parent, x, y, str, cls, size, anchor, extra) {
  const t = S('text', Object.assign({ x, y, class: cls, 'font-size': size, 'text-anchor': anchor || 'start' }, extra || {}), parent);
  t.textContent = str;
  return t;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const arr = (v) => (Array.isArray(v) ? v : [v]);

function glyphAircraft(g, x, y) {
  // Fallback only (used if the 3D render cannot be loaded): top view of a box-wing tiltrotor, not to scale.
  const a = S('g', { class: 'glyph', transform: `translate(${x},${y})` }, g);
  S('rect', { x: 0, y: 12, width: 110, height: 6, rx: 2 }, a);   // front wing
  S('rect', { x: 0, y: 40, width: 110, height: 6, rx: 2 }, a);   // rear wing
  S('rect', { x: 0, y: 12, width: 4, height: 34 }, a);           // tip plates
  S('rect', { x: 106, y: 12, width: 4, height: 34 }, a);
  S('rect', { x: 49, y: 0, width: 12, height: 56, rx: 5 }, a);   // fuselage
  for (const [cx, cy] of [[26, 15], [84, 15], [26, 43], [84, 43]]) {
    S('circle', { cx, cy, r: 8, class: 'rotor' }, a);
    S('line', { x1: cx - 7, y1: cy, x2: cx + 7, y2: cy }, a);
    S('line', { x1: cx, y1: cy - 7, x2: cx, y2: cy + 7 }, a);
  }
}
function glyphStack(g, n, fs) {
  const w = Math.min(88, n.w * 0.32), h = 24, off = 6;
  const x0 = n.x + n.w - w - 12 - 2 * off, y0 = n.y + n.h - h - 10;
  for (let i = 2; i >= 0; i--) S('rect', { x: x0 + i * off, y: y0 - i * off, width: w, height: h, rx: 4, class: 'stack' }, g);
  T(g, x0 + w / 2, y0 + h / 2 + 4, 'twin ×N', 'si', fs.si, 'middle');
}
function glyphPortal(g, n, fs) {
  const rows = ['Fleet operator', 'PSU (UAM service provider)', 'Vertiport operator'];
  const avail = n.h - 30, rh = Math.min(26, (avail - 2 * 6) / 3), gap = (avail - 3 * rh) / 2;
  rows.forEach((r, i) => {
    const y = n.y + 26 + i * (rh + gap);
    S('rect', { x: n.x + 14, y, width: n.w - 28, height: rh, rx: rh / 2, class: 'pill' }, g);
    T(g, n.x + n.w / 2, y + rh / 2 + fs.si * 0.36, r, 'si', fs.si, 'middle');
  });
}
function chips(g, n, fs) {
  const px = 10, gap = 6, y0 = n.y + 56 * (fs.t / 12.5), ch = fs.si * 1.9;
  let x = n.x + 12, y = Math.min(y0, n.y + n.h - ch - 8);
  for (const c of n.chips) {
    const w = c.length * fs.si * 0.56 + 2 * px;
    if (x + w > n.x + n.w - 12) { x = n.x + 12; y += ch + gap; }
    S('rect', { x, y, width: w, height: ch, rx: ch / 2, class: 'chip' }, g);
    T(g, x + w / 2, y + ch / 2 + fs.si * 0.36, c, 'si', fs.si, 'middle');
    x += w + gap;
  }
}

/* ------------------------------------------------------------------ build */
function buildSvg(L) {
  const svg = S('svg', { viewBox: `0 0 ${L.W} ${L.H}`, role: 'img', 'aria-label': 'Block diagram of the vehicle digital twin: physical vehicle and flight-test data, flight dynamics model, flight controller through a SITL/HILS bridge, Unreal Engine visualisation, cloud-in-the-loop with an AAM portal, and a validation loop toward virtual certification.' });
  const gGroups = S('g', { class: 'groups' }, svg);
  const gLinks = S('g', { class: 'links' }, svg);
  const gNodes = S('g', { class: 'nodes' }, svg);
  const gPk = S('g', { class: 'packets' }, svg);
  const fs = L.fs;

  const groups = L.groups.map((gr) => {
    const g = S('g', { class: 'grp', 'data-st': gr.st }, gGroups);
    S('rect', { x: gr.x, y: gr.y, width: gr.w, height: gr.h, rx: 12 }, g);
    T(g, gr.lx, gr.ly, gr.label, 'gl', fs.g, gr.la || 'start');
    return { st: gr.st, g };
  });

  const labels = [];   // { t, max }: node labels measured by fit() and condensed if they would leave their box
  const nodes = L.nodes.map((n) => {
    const g = S('g', { class: 'nd' + (n.inner ? ' inner' : '') + (n.container ? ' container' : ''), 'data-st': n.st, 'data-id': n.id }, gNodes);
    S('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: n.inner ? 6 : 9, class: 'bx' }, g);
    const tsz = n.inner ? fs.ti : fs.t, ssz = n.inner ? fs.si : fs.s;
    const titles = arr(n.title), lh = tsz * 1.18;
    const centre = !n.container && !n.glyph && !n.chips;
    let y = n.y + (centre ? (n.h - (titles.length * lh + n.sub.length * ssz * 1.25)) / 2 + tsz * 0.9 : tsz + 8);
    const anchor = centre ? 'middle' : 'start';
    const ax = centre ? n.x + n.w / 2 : n.x + 14;
    const max = centre ? n.w - 16 : n.w - 22;
    for (const t of titles) { labels.push({ t: T(g, ax, y, t, 't', tsz, anchor), max }); y += lh; }
    for (const s of n.sub) { labels.push({ t: T(g, ax, y, s, 's', ssz, anchor), max }); y += ssz * 1.25; }
    if (n.glyph === 'aircraft') {
      // 3D view of the vehicle (offline render, see KP2_IMG); falls back to the flat glyph if the file is missing
      const r = { x: n.x + n.img.dx, y: n.y + n.img.dy, w: n.w + n.img.dw, h: n.h + n.img.dh };
      const im = S('image', { x: r.x, y: r.y, width: r.w, height: r.h, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': KP2_ALT, class: 'kp2' }, g);
      im.setAttribute('href', KP2_IMG);
      S('title', {}, im).textContent = KP2_ALT;
      im.addEventListener('error', () => { im.remove(); glyphAircraft(g, n.x + Math.round((n.w - 110) / 2), n.y + 62); }, { once: true });
    }
    if (n.glyph === 'stack') glyphStack(g, n, fs);
    if (n.glyph === 'portal') glyphPortal(g, n, fs);
    if (n.chips) chips(g, n, fs);
    return { st: n.st, g };
  });

  const links = L.links.map((lk) => {
    const g = S('g', { class: 'lk' + (lk.dashed ? ' dashed' : '') + (lk.thin ? ' thin' : ''), 'data-st': lk.st }, gLinks);
    const pts = lk.pts.map((p) => p.slice());
    // shorten the drawn line so it stops at the arrowhead base
    const heads = [];
    const shorten = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1; return [b[0] - (dx / len) * (ARROW - 1), b[1] - (dy / len) * (ARROW - 1)]; };
    if (lk.arrow === 'end' || lk.arrow === 'both') {
      const n = pts.length; const a = pts[n - 2], b = lk.pts[n - 1];
      heads.push({ at: b, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) });
      pts[n - 1] = shorten(a, b);
    }
    if (lk.arrow === 'both') {
      const a = pts[1], b = lk.pts[0];
      heads.push({ at: b, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) });
      pts[0] = shorten(a, b);
    }
    const d = lk.d || pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
    const path = S('path', { d, pathLength: 1 }, g);
    const polys = heads.map((h) => S('polygon', { points: `0,0 ${-ARROW},${-ARROW * 0.42} ${-ARROW},${ARROW * 0.42}`, transform: `translate(${h.at[0]},${h.at[1]}) rotate(${(h.ang * 180) / Math.PI})` }, g));
    const labels = (lk.labels || []).map((lb) => T(g, lb.x, lb.y, lb.t, 'lb', fs.l, lb.a, lb.rot ? { transform: `rotate(${lb.rot} ${lb.x} ${lb.y})` } : null));
    // packets: full-path geometry (unshortened) for positioning
    const geom = S('path', { d: lk.pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ') });
    const pk = [];
    if (lk.pk) {
      const len = Math.hypot(lk.pts[lk.pts.length - 1][0] - lk.pts[0][0], lk.pts[lk.pts.length - 1][1] - lk.pts[0][1]) + lk.pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - lk.pts[i][0], p[1] - lk.pts[i][1]), 0);
      const count = len > 250 ? 3 : len > 120 ? 2 : 1;
      for (let i = 0; i < count; i++) pk.push({ c: S('circle', { r: 3.6, class: 'pk' }, gPk), off: i / count, dir: 1 });
      if (lk.arrow === 'both') for (let i = 0; i < count; i++) pk.push({ c: S('circle', { r: 3.6, class: 'pk' }, gPk), off: i / count + 0.5 / count, dir: -1 });
    }
    return { st: lk.st, g, path, polys, labels, geom, pk, dashed: !!lk.dashed, total: 0 };
  });
  for (const l of links) { l.geom.setAttribute('class', 'geom'); svg.appendChild(l.geom); }
  function fit() {
    if (!svg.isConnected) return;
    for (const { t, max } of labels) {
      t.removeAttribute('textLength'); t.removeAttribute('lengthAdjust');
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) { len = 0; }
      if (len > max) { t.setAttribute('textLength', max.toFixed(1)); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
    }
  }
  return { svg, groups, nodes, links, fit };
}

/* ------------------------------------------------------------------ module */
export function mount(el, opts) {
  opts = opts || {};
  const reduced = !!opts.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const assets = opts.assetsBase || new URL('../../assets', import.meta.url).href.replace(/\/$/, '');
  el.classList.add('m-vdt');
  el.dataset.theme = opts.theme || 'light';
  el.dataset.bg = opts.bg || 'studio';
  if (reduced) el.dataset.reduced = '1';

  el.innerHTML = `
    <div class="vdt-wrap">
      <header class="vdt-head">
        <div class="vdt-intro">
          <p class="vdt-kicker">07 · Vehicle digital twin · Konkuk University, 2024–2025</p>
          <h2 class="vdt-h2">Vehicle digital twin for virtual certification</h2>
          <p class="vdt-lead">A digital copy of a real eVTOL that is flown against the same flight controller, watched in 3D and checked against flight tests, so that part of the certification evidence can come from simulation.</p>
        </div>
        <div class="vdt-photos" aria-label="Presenting the vehicle digital twin">
          <img src="${assets}/photos/talk_vdt_1.jpg" alt="Myat Toe presenting the vehicle digital twin at a conference" loading="lazy" decoding="async">
          <img src="${assets}/photos/talk_vdt_2.jpg" alt="Myat Toe presenting digital twin technology at a conference" loading="lazy" decoding="async">
          <span class="vdt-photocap">Presenting the vehicle digital twin</span>
        </div>
      </header>
      <figure class="vdt-fig">
        <button type="button" class="vdt-enlarge" aria-label="Enlarge the digital-twin architecture diagram"><span aria-hidden="true">⤢</span> Enlarge</button>
        <div class="vdt-svg"></div>
      </figure>
      <div class="vdt-capbar" aria-live="polite">
        <span class="vdt-dots" aria-hidden="true">${STAGES.map(() => '<i></i>').join('')}</span>
        <p class="vdt-cap"><b class="vdt-capk"></b><span class="vdt-capt"></span></p>
      </div>
      <p class="vdt-src">Source: M. Toe et al., “AAM Vehicle Digital Twin: Advanced ePropulsion and S/W Integration Strategy for Virtual Certification”, SASE 2024 Fall; M. Toe et al., “Vehicle Digital Twin System: Integration and Flight Simulation under Steady Wind Condition”, KSAS 2025 Spring. Diagram redrawn by the author; data-packet animation is illustrative, not a physics simulation.</p>
    </div>`;

  const fig = el.querySelector('.vdt-svg');
  const enlargeBtn = el.querySelector('.vdt-enlarge');
  const dots = el.querySelectorAll('.vdt-dots i');
  const capK = el.querySelector('.vdt-capk');
  const capT = el.querySelector('.vdt-capt');

  let built = null, narrow = null, lastP = 0, lastStage = -1, t0 = (typeof performance !== 'undefined' ? performance.now() : 0), disposed = false;

  // full-screen dialog: the live SVG is moved into the dialog's stage and back (stage reveal / packets keep running)
  const zoom = makeZoom({
    id: 'vdt', el, title: 'Vehicle digital twin architecture (enlarged)',
    onOpen(stage) { if (built) stage.appendChild(built.svg); },
    onClose() { if (built) fig.appendChild(built.svg); },
  });
  const svgHolder = () => (zoom.isOpen() ? zoom.stage() : fig);
  enlargeBtn.addEventListener('click', () => zoom.open(enlargeBtn));
  fig.addEventListener('click', () => zoom.open(enlargeBtn));

  function build() {
    const wantNarrow = el.clientWidth > 0 && el.clientWidth < 760;
    if (built && wantNarrow === narrow) return;
    narrow = wantNarrow;
    if (built) built.svg.remove();
    fig.innerHTML = '';
    built = buildSvg(narrow ? layoutNarrow() : layoutWide());
    svgHolder().appendChild(built.svg);
    for (const l of built.links) l.total = l.geom.getTotalLength();
    built.fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!disposed && built) built.fit(); });
    lastStage = -1;
    apply(lastP, true);
  }

  function apply(p, force) {
    if (!built) return;
    const a = STAGE_START.map((s) => clamp01((p - s) / REVEAL));
    let cur = 0;
    for (let i = 0; i < a.length; i++) if (a[i] > 0) cur = i + 1;
    const now = reduced ? 0 : (performance.now() - t0) / 1000;

    for (const n of built.nodes) {
      const v = a[n.st - 1];
      n.g.style.opacity = v;
      n.g.setAttribute('transform', v < 1 ? `translate(0,${(1 - v) * 10})` : '');
      n.g.classList.toggle('hl', n.st === cur);
    }
    for (const gr of built.groups) gr.g.style.opacity = a[gr.st - 1];
    for (const l of built.links) {
      const v = a[l.st - 1];
      if (l.dashed) { l.g.style.opacity = v; }
      else { l.g.style.opacity = v > 0 ? 1 : 0; l.path.style.strokeDashoffset = (1 - v).toFixed(3); }
      const headOn = v > 0.92 ? (v - 0.92) / 0.08 : 0;
      for (const pg of l.polys) pg.style.opacity = headOn;
      for (const lb of l.labels) lb.style.opacity = v;
      l.g.classList.toggle('hl', l.st === cur);
      // packets travel once the link is drawn
      const hot = l.st === cur;
      for (const k of l.pk) {
        if (v < 1) { k.c.style.opacity = 0; continue; }
        const speed = 0.22; // path lengths per second
        const frac = reduced ? ((p * 10 + k.off) % 1) : ((now * speed + k.off) % 1);
        const f = k.dir > 0 ? frac : 1 - frac;
        const pt = l.geom.getPointAtLength(f * l.total);
        k.c.setAttribute('cx', pt.x.toFixed(1));
        k.c.setAttribute('cy', pt.y.toFixed(1));
        // fade in/out at the ends so packets do not pop on the boxes
        const edge = Math.min(frac, 1 - frac);
        k.c.style.opacity = Math.min(1, edge / 0.06);
        k.c.classList.toggle('hot', hot);
      }
    }
    if (cur !== lastStage || force) {
      lastStage = cur;
      const s = STAGES[Math.max(0, cur - 1)];
      capK.textContent = cur ? `${cur} · ${s.k}` : 'Scroll';
      capT.textContent = cur ? s.t : ' to build the twin step by step.';
      dots.forEach((d, i) => d.classList.toggle('on', i < cur));
      el.dataset.stage = cur;
    }
  }

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => build()); ro.observe(el); }
  build();
  autoOpen(zoom, 'vdt', enlargeBtn, () => !disposed);

  return {
    update(p) { lastP = clamp01(p); apply(lastP, false); },
    resize() { build(); },
    setTheme(theme, bg) { el.dataset.theme = theme || 'light'; if (bg) el.dataset.bg = bg; zoom.syncTheme(); },
    openZoom() { zoom.open(enlargeBtn); },
    dispose() { disposed = true; zoom.dispose(); if (ro) ro.disconnect(); el.innerHTML = ''; el.classList.remove('m-vdt'); built = null; },
  };
}
