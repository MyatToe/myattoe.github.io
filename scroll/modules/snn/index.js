// Module "snn": AI for flight dynamics — spiking neural networks (scroll-driven, 4 steps).
// Pure SVG + DOM (no three.js). KaTeX 0.16.9 loaded at mount for the equations.
// All drawings are illustrative animations with synthetic data, not results from the paper.

export const meta = { id: 'snn', title: 'AI for flight dynamics: spiking neural networks', minHeightVh: 350 };

const NS = 'http://www.w3.org/2000/svg';
const KATEX_BASE = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';
const C = { text: '#f1f3f5', muted: '#c9d3dd', steel: '#8ab4e0', navy: '#1f4e79', warm: '#e0a458', grid: 'rgba(241,243,245,0.10)', axis: 'rgba(241,243,245,0.28)' };
const VW = 720, VH = 440; // scene viewBox

// ---------- small helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function mulberry32(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Palette colours become classes (snn-f-<token> / snn-s-<token>) so that style.css can re-colour the SVG per theme.
const TOKEN = new Map([[C.text, 'text'], [C.muted, 'muted'], [C.steel, 'steel'], [C.navy, 'navy'], [C.warm, 'warm'], [C.grid, 'grid'], [C.axis, 'axis'],
  ['rgba(20,20,24,0.9)', 'ring'], ['rgba(20,20,24,0.8)', 'ring'], ['rgba(31,78,121,0.55)', 'boxfill'], ['rgba(224,164,88,0.16)', 'warmfill'],
  ['rgba(138,180,224,0.10)', 'chipfill'], ['rgba(138,180,224,0.35)', 'chipstroke']]);
function svg(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  let cls = '';
  for (const k in attrs) {
    const v = attrs[k]; if (v == null) continue;
    if ((k === 'fill' || k === 'stroke') && TOKEN.has(v)) { cls += ' snn-' + k[0] + '-' + TOKEN.get(v); continue; }
    e.setAttribute(k, v);
  }
  if (cls) e.setAttribute('class', cls.trim());
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, str, attrs = {}) {
  const t = svg('text', Object.assign({ x, y, fill: C.text, 'font-size': 16, 'font-family': 'Roboto, system-ui, sans-serif' }, attrs), parent);
  t.textContent = str;
  return t;
}
function dotted(parent, x, y, letter, attrs = {}) { // letter with a time-derivative dot drawn above it
  const t = text(parent, x, y, letter, Object.assign({ 'text-anchor': 'middle' }, attrs));
  svg('circle', { cx: x, cy: y - 14, r: 1.6, fill: attrs.fill || C.text }, parent);
  return t;
}
function html(tag, cls, parent, inner) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (inner != null) e.innerHTML = inner;
  if (parent) parent.appendChild(e);
  return e;
}
function polyline(pts) { return pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(''); }

let katexPromise = null;
function ensureKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (katexPromise) return katexPromise;
  katexPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-katex]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX_BASE + 'katex.min.css'; l.integrity = 'sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV'; l.crossOrigin = 'anonymous'; l.dataset.katex = '1';
      document.head.appendChild(l);
    }
    const s = document.createElement('script'); s.src = KATEX_BASE + 'katex.min.js'; s.integrity = 'sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8'; s.crossOrigin = 'anonymous'; s.async = true;
    s.onload = () => resolve(window.katex); s.onerror = reject;
    document.head.appendChild(s);
  });
  return katexPromise;
}
function renderMath(el, tex, fallback) {
  el.textContent = fallback; // readable even if the CDN is unreachable
  ensureKatex().then((k) => { if (k && el.isConnected) k.render(tex, el, { throwOnError: false, displayMode: true }); }).catch(() => {});
}

// ---------- synthetic signals (illustrative only) ----------
const SIG_N = 240, SIG_T = 4; // 4 "seconds", 240 samples
function makeSignals() {
  const tt = Array.from({ length: SIG_N }, (_, i) => i / (SIG_N - 1) * SIG_T);
  const n = (f) => tt.map(f);
  const sig = [
    { name: 'attitude φ', vals: n((t) => 0.5 * Math.sin(2 * Math.PI * 0.35 * t) + 0.25 * Math.sin(2 * Math.PI * 0.9 * t + 1)) },
    { name: 'pitch rate q', vals: n((t) => 0.6 * Math.cos(2 * Math.PI * 0.5 * t) * Math.exp(-0.25 * t) + 0.2 * Math.sin(2 * Math.PI * 1.4 * t)) },
    { name: 'rotor speed Ω', vals: n((t) => -0.3 + 0.9 * smooth((t - 0.6) / 1.4) - 0.5 * smooth((t - 2.6) / 1.0) + 0.08 * Math.sin(2 * Math.PI * 2.2 * t)) },
    { name: 'tilt angle δ', vals: n((t) => -0.8 + 1.6 * smooth((t - 1.0) / 2.0)) },
  ];
  // rate coding: larger (normalised) value -> more spikes. Sigma-delta style accumulator.
  for (const s of sig) {
    const mx = Math.max(...s.vals.map(Math.abs));
    s.vals = s.vals.map((v) => v / mx);
    const spikes = []; let acc = 0;
    for (let i = 0; i < SIG_N; i++) {
      const rate = 0.04 + 0.22 * (s.vals[i] + 1) / 2; // spikes per sample
      acc += rate; if (acc >= 1) { acc -= 1; spikes.push(i / (SIG_N - 1)); }
    }
    s.spikes = spikes;
  }
  return sig;
}

// LIF simulation (normalised units): tau_m dV/dt = -(V - V_rest) + R I(t); V_rest = 0, V_th = 1
function simulateLIF() {
  const dt = 0.1, T = 200, tauM = 10, tauS = 4, Vth = 1, Vrest = 0;
  const rnd = mulberry32(7);
  const inSpikes = []; let t = 3;
  while (t < T) { inSpikes.push(t); t += 2 + rnd() * 9; }
  const V = [], tArr = [], fires = [], I = [];
  let v = Vrest, cur = 0, k = 0, refr = 0;
  for (let i = 0; i * dt <= T; i++) {
    const ti = i * dt;
    while (k < inSpikes.length && inSpikes[k] <= ti) { cur += 0.55; k++; }
    cur -= cur / tauS * dt;
    if (refr > 0) { refr -= dt; v = Vrest; }
    else { v += (-(v - Vrest) + cur) / tauM * dt; if (v >= Vth) { fires.push(ti); v = Vrest; refr = 2; } }
    tArr.push(ti); V.push(v); I.push(cur);
  }
  return { dt, T, t: tArr, V, I, fires, inSpikes, Vth, Vrest };
}

function makeComparison() {
  const N = 300, T = 10;
  const ref = (t) => 0.85 * (0.55 * Math.sin(2 * Math.PI * 0.25 * t) + 0.3 * Math.sin(2 * Math.PI * 0.7 * t + 0.8) + 0.15 * Math.sin(2 * Math.PI * 1.3 * t + 2.1));
  const snn = (t) => 0.96 * ref(t - 0.08) + 0.05 * Math.sin(2 * Math.PI * 0.45 * t + 1.0) + 0.025 * Math.sin(2 * Math.PI * 2.3 * t);
  const pts = Array.from({ length: N }, (_, i) => { const t = i / (N - 1) * T; return { t, r: ref(t), s: snn(t) }; });
  return { T, pts };
}

// ---------- mount ----------
export function mount(el, opts = {}) {
  const reduce = !!opts.reducedMotion;
  el.classList.add('m-snn');
  el.dataset.theme = opts.theme || 'dark';
  el.dataset.bg = opts.bg || 'mars';

  const wrap = html('div', 'snn-wrap', el);
  const stage = html('section', 'snn-panel snn-stage', wrap);
  stage.setAttribute('aria-label', 'Illustrative animation of a spiking neural network for flight dynamics');
  const stepper = html('div', 'snn-stepper', stage);
  const STEPS = ['Encode', 'Spike', 'Decode', 'Train'];
  const pills = STEPS.map((s, i) => html('span', 'snn-pill', stepper, `<b>${i + 1}</b>${s}`));
  const scenes = html('div', 'snn-scenes', stage);
  const textPanel = html('aside', 'snn-panel snn-text', wrap);

  // text panel
  html('div', 'snn-eyebrow', textPanel, '08 · AI for flight dynamics');
  html('h2', 'snn-h2', textPanel, 'Spiking neural networks');
  const stepLbl = html('div', 'snn-steplabel', textPanel, '');
  const h3 = html('h3', 'snn-h3', textPanel, '');
  const body = html('p', 'snn-body', textPanel, '');
  const stepsUl = html('ol', 'snn-steps', textPanel);
  const stepLis = [['Encode', 'states and inputs → spike trains'], ['Spike', 'leaky integrate-and-fire layers'], ['Decode', 'spikes → predicted derivatives'], ['Train', 'Adam, nonlinear system identification']]
    .map((c) => html('li', '', stepsUl, `<b>${c[0]}</b><span>${c[1]}</span>`));
  const src = html('div', 'snn-source', textPanel,
    'Source: Myat Toe, 장민석, Tuan Anh Nguyen, 이재우, “SNN을 활용한 UAM Digital Twin 비행 동역학 모델 연구” ' +
    '(A study on a UAM digital-twin flight dynamics model using spiking neural networks), KSAS 2023 Fall Conference, Vivaldi Park, November 2023. ' +
    'Illustrative animation with synthetic data, not results from the paper.');
  const bar = html('div', 'snn-progress', textPanel); const barFill = html('i', '', bar);

  const COPY = [
    { t: 'Encoding flight states as spikes',
      b: 'The model takes the same quantities a flight-dynamics simulation works with: attitude, angular rates and the commands sent to the rotors, such as speed and tilt. Each continuous signal is turned into a train of discrete events, so a larger value produces more frequent spikes. Everything downstream then handles events rather than dense streams of numbers.' },
    { t: 'Leaky integrate-and-fire neurons',
      b: 'The spikes pass through a small layered network. Every neuron is a leaky integrator: an incoming spike pushes its membrane potential up, the potential leaks back toward rest, and when it reaches the threshold the neuron emits a spike of its own and resets. The plot follows the highlighted neuron; the equation is its membrane model.' },
    { t: 'Decoding the predicted dynamics',
      b: 'The output layer’s spike activity is read out as continuous values: the predicted state derivatives, i.e. how attitude and rates will change next. Comparing the decoded output with a reference flight-dynamics model is how the identified model is checked. The curves shown are synthetic and only illustrate the idea.' },
    { t: 'Training, and why spikes',
      b: 'The network was trained with the Adam optimiser on flight-dynamics data, a nonlinear system-identification task. The attraction for a vehicle digital twin is efficiency: a spiking model only computes when events arrive, which points toward low-power, event-driven computation that could run on board or next to the twin.' },
  ];

  // ---------- scene A: encoding ----------
  const signals = makeSignals();
  const A = buildScene(scenes, 'enc');
  {
    const g = A.svg;
    text(g, 16, 30, 'Vehicle states and control inputs', { 'font-size': 17, 'font-weight': 500 });
    text(g, 400, 30, 'Spike trains (rate coding)', { 'font-size': 17, 'font-weight': 500 });
    text(g, 16, 50, 'continuous signals, normalised', { 'font-size': 14, fill: C.muted });
    text(g, 400, 50, 'larger value → more frequent spikes', { 'font-size': 14, fill: C.muted });
    A.rows = signals.map((s, i) => {
      const y0 = 92 + i * 86, hh = 26;
      const row = svg('g', { class: 'snn-row' }, g);
      text(row, 16, y0 + 6, s.name, { 'font-size': 15 });
      const x0 = 128, x1 = 318, w = x1 - x0;
      svg('line', { x1: x0, y1: y0, x2: x1, y2: y0, stroke: C.grid, 'stroke-width': 1 }, row);
      const pts = s.vals.map((v, k) => [x0 + k / (SIG_N - 1) * w, y0 - v * hh]);
      const d = polyline(pts);
      svg('path', { d, fill: 'none', stroke: C.muted, 'stroke-opacity': 0.3, 'stroke-width': 2 }, row);
      const clipId = `snn-clipA${i}-${Math.random().toString(36).slice(2, 7)}`;
      const cp = svg('clipPath', { id: clipId }, row);
      const clipRect = svg('rect', { x: x0, y: y0 - 40, width: 0, height: 80 }, cp);
      svg('path', { d, fill: 'none', stroke: C.steel, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'clip-path': `url(#${clipId})` }, row);
      const dot = svg('circle', { r: 4.5, fill: C.steel, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, row);
      // arrow
      svg('path', { d: `M338 ${y0}H372M365 ${y0 - 6}L373 ${y0}L365 ${y0 + 6}`, fill: 'none', stroke: C.muted, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.7 }, row);
      // raster
      const rx0 = 400, rx1 = 700;
      svg('line', { x1: rx0, y1: y0 + 16, x2: rx1, y2: y0 + 16, stroke: C.axis, 'stroke-width': 1 }, row);
      const spikes = s.spikes.map((f) => svg('line', { x1: rx0 + f * (rx1 - rx0), x2: rx0 + f * (rx1 - rx0), y1: y0 - 16, y2: y0 + 16, stroke: C.text, 'stroke-width': 2, 'stroke-linecap': 'round' }, row));
      const cursor = svg('line', { x1: rx0, x2: rx0, y1: y0 - 24, y2: y0 + 24, stroke: C.warm, 'stroke-width': 1.5, opacity: 0.9 }, row);
      return { row, clipRect, dot, pts, spikes, cursor, rx0, rx1, w, x0, y0 };
    });
    text(g, 400, 432, 'time →', { 'font-size': 14, fill: C.muted });
    text(g, 128, 432, 'time →', { 'font-size': 14, fill: C.muted });
    A.caption.textContent = 'Illustrative animation: synthetic signals, not flight data.';
  }

  // ---------- scene B: network + LIF ----------
  const lif = simulateLIF();
  const B = buildScene(scenes, 'net');
  {
    const g = B.svg;
    text(g, 16, 30, 'Spikes travelling through a small layered network', { 'font-size': 17, 'font-weight': 500 });
    const layers = [4, 6, 5, 3], LX = [50, 140, 230, 320], cy = 235, sp = 46;
    const nodes = layers.map((n, l) => Array.from({ length: n }, (_, k) => ({ x: LX[l], y: cy + (k - (n - 1) / 2) * sp, l, k })));
    const edgesG = svg('g', {}, g);
    const edges = [];
    for (let l = 0; l < layers.length - 1; l++) for (const a of nodes[l]) for (const b of nodes[l + 1]) {
      edges.push({ a, b, el: svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: C.steel, 'stroke-opacity': 0.18, 'stroke-width': 1 }, edgesG) });
    }
    const HL = nodes[2][2]; // highlighted LIF neuron
    const nodeG = svg('g', {}, g);
    const nodeEls = [];
    nodes.flat().forEach((n) => {
      const c = svg('circle', { cx: n.x, cy: n.y, r: 10, fill: C.navy, stroke: C.steel, 'stroke-width': 1.5 }, nodeG);
      n.el = c; nodeEls.push(n);
    });
    svg('circle', { cx: HL.x, cy: HL.y, r: 16, fill: 'none', stroke: C.warm, 'stroke-width': 2.5 }, nodeG);
    const inNames = ['φ', 'q', 'Ω', 'δ'];
    nodes[0].forEach((n, i) => text(g, n.x - 22, n.y + 5, inNames[i], { 'font-size': 15, 'text-anchor': 'middle', fill: C.muted }));
    nodes[3].forEach((n, i) => dotted(g, n.x + 26, n.y + 5, ['φ', 'q', 'Ω'][i], { 'font-size': 15, fill: C.muted }));
    ['input', 'hidden', 'hidden', 'output'].forEach((s, l) => text(g, LX[l], 412, s, { 'font-size': 14, fill: C.muted, 'text-anchor': 'middle' }));
    // leader from highlighted neuron to plot
    svg('path', { d: `M${HL.x + 16} ${HL.y - 10}Q300 150 390 118`, fill: 'none', stroke: C.warm, 'stroke-width': 1, 'stroke-dasharray': '3 4', opacity: 0.8 }, g);
    text(g, 300, 335, 'LIF neuron', { 'font-size': 14, fill: C.warm, 'text-anchor': 'middle' });

    // spike packets
    const rnd = mulberry32(42);
    const packets = Array.from({ length: 30 }, () => {
      const e = edges[Math.floor(rnd() * edges.length)];
      return { e, phase: rnd(), speed: 0.35 + rnd() * 0.25, el: svg('circle', { r: 3.5, fill: C.text, stroke: 'rgba(20,20,24,0.8)', 'stroke-width': 1.5 }, g) };
    });

    // LIF plot
    const px0 = 420, px1 = 700, py0 = 95, py1 = 330;
    text(g, px0, 64, 'Membrane potential of the LIF neuron', { 'font-size': 15, 'font-weight': 500 });
    const yOf = (v) => py1 - (v + 0.15) / 1.45 * (py1 - py0);
    const xOf = (t) => px0 + t / lif.T * (px1 - px0);
    [0, 0.5, 1].forEach((v) => { svg('line', { x1: px0, x2: px1, y1: yOf(v), y2: yOf(v), stroke: C.grid, 'stroke-width': 1 }, g); text(g, px0 - 8, yOf(v) + 4, v.toString(), { 'font-size': 13, fill: C.muted, 'text-anchor': 'end' }); });
    [0, 50, 100, 150, 200].forEach((t) => text(g, xOf(t), py1 + 18, t.toString(), { 'font-size': 13, fill: C.muted, 'text-anchor': 'middle' }));
    svg('line', { x1: px0, x2: px1, y1: py1, y2: py1, stroke: C.axis, 'stroke-width': 1 }, g);
    svg('line', { x1: px0, x2: px0, y1: py0, y2: py1, stroke: C.axis, 'stroke-width': 1 }, g);
    svg('line', { x1: px0, x2: px1, y1: yOf(1), y2: yOf(1), stroke: C.warm, 'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0.8 }, g);
    text(g, px1, yOf(1) - 5, 'V_th', { 'font-size': 13, fill: C.warm, 'text-anchor': 'end' });
    text(g, px1, yOf(0) - 5, 'V_rest', { 'font-size': 13, fill: C.muted, 'text-anchor': 'end' });
    text(g, px1, py1 + 34, 't (ms)', { 'font-size': 13, fill: C.muted, 'text-anchor': 'end' });
    text(g, px0 - 8, py0 - 8, 'V (normalised)', { 'font-size': 13, fill: C.muted, 'text-anchor': 'start' });
    // input spike ticks (what arrives at the neuron)
    lif.inSpikes.forEach((t) => svg('line', { x1: xOf(t), x2: xOf(t), y1: py1 + 2, y2: py1 - 6, stroke: C.text, 'stroke-width': 1.5, opacity: 0.6 }, g));
    text(g, px0 + 4, py1 - 10, 'incoming spikes', { 'font-size': 13, fill: C.muted });
    const clipId = 'snn-clipB-' + Math.random().toString(36).slice(2, 7);
    const cp = svg('clipPath', { id: clipId }, g);
    const clipB = svg('rect', { x: px0, y: py0 - 20, width: 0, height: py1 - py0 + 30 }, cp);
    const pg = svg('g', { 'clip-path': `url(#${clipId})` }, g);
    // trace: break at resets so the drop is drawn as a vertical line but spikes drawn separately
    const pts = lif.t.map((t, i) => [xOf(t), yOf(lif.V[i])]);
    svg('path', { d: polyline(pts), fill: 'none', stroke: C.steel, 'stroke-width': 2, 'stroke-linejoin': 'round' }, pg);
    lif.fires.forEach((t) => svg('line', { x1: xOf(t), x2: xOf(t), y1: yOf(1), y2: py0 + 2, stroke: C.warm, 'stroke-width': 2, 'stroke-linecap': 'round' }, pg));
    text(g, px0 + 4, py0 + 12, 'fires → reset', { 'font-size': 13, fill: C.warm, opacity: 0 });
    const cursorB = svg('line', { x1: px0, x2: px0, y1: py0 - 10, y2: py1, stroke: C.warm, 'stroke-width': 1.2, opacity: 0.9 }, g);
    const fireLbl = text(g, xOf(lif.fires[0] || 30) + 6, py0 + 14, 'spike, then reset', { 'font-size': 13, fill: C.warm, opacity: 0 });
    Object.assign(B, { nodeEls, packets, clipB, cursorB, xOf, px0, px1, fireLbl, HL });
    B.caption.className += ' snn-math';
    renderMath(B.caption, '\\tau_m \\frac{dV}{dt} = -\\left(V - V_{\\mathrm{rest}}\\right) + R\\,I(t), \\qquad V \\ge V_{\\mathrm{th}} \\;\\Rightarrow\\; \\text{spike},\\; V \\leftarrow V_{\\mathrm{rest}}',
      'τm dV/dt = −(V − Vrest) + R I(t);  spike when V ≥ Vth, then V ← Vrest');
  }

  // ---------- scene C: comparison ----------
  const cmp = makeComparison();
  const Cs = buildScene(scenes, 'cmp');
  {
    const g = Cs.svg;
    text(g, 16, 30, 'Decoded output: predicted state derivative vs reference model', { 'font-size': 17, 'font-weight': 500 });
    text(g, 16, 50, 'illustrative synthetic data, not results from the paper', { 'font-size': 14, fill: C.warm });
    const px0 = 64, px1 = 700, py0 = 92, py1 = 370;
    const xOf = (t) => px0 + t / cmp.T * (px1 - px0);
    const yOf = (v) => py1 - (v + 1) / 2 * (py1 - py0);
    [-1, -0.5, 0, 0.5, 1].forEach((v) => { svg('line', { x1: px0, x2: px1, y1: yOf(v), y2: yOf(v), stroke: v === 0 ? C.axis : C.grid, 'stroke-width': 1 }, g); text(g, px0 - 8, yOf(v) + 4, v.toString(), { 'font-size': 13, fill: C.muted, 'text-anchor': 'end' }); });
    [0, 2, 4, 6, 8, 10].forEach((t) => { svg('line', { x1: xOf(t), x2: xOf(t), y1: py1, y2: py1 + 5, stroke: C.axis }, g); text(g, xOf(t), py1 + 20, t.toString(), { 'font-size': 13, fill: C.muted, 'text-anchor': 'middle' }); });
    svg('line', { x1: px0, x2: px1, y1: py1, y2: py1, stroke: C.axis, 'stroke-width': 1 }, g);
    text(g, px1, py1 + 38, 'time (s)', { 'font-size': 13, fill: C.muted, 'text-anchor': 'end' });
    text(g, px0 - 8, py0 - 12, 'dq/dt (normalised)', { 'font-size': 13, fill: C.muted, 'text-anchor': 'start' });
    // legend
    const lg = svg('g', { transform: 'translate(392 66)' }, g);
    svg('line', { x1: 0, x2: 26, y1: 0, y2: 0, stroke: C.steel, 'stroke-width': 2 }, lg);
    text(lg, 32, 4, 'reference flight-dynamics model', { 'font-size': 13, fill: C.text });
    svg('line', { x1: 0, x2: 26, y1: 16, y2: 16, stroke: C.warm, 'stroke-width': 2, 'stroke-dasharray': '6 4' }, lg);
    text(lg, 32, 20, 'SNN prediction', { 'font-size': 13, fill: C.text });
    const clipId = 'snn-clipC-' + Math.random().toString(36).slice(2, 7);
    const cp = svg('clipPath', { id: clipId }, g);
    const clipC = svg('rect', { x: px0, y: py0 - 10, width: 0, height: py1 - py0 + 20 }, cp);
    const pg = svg('g', { 'clip-path': `url(#${clipId})` }, g);
    svg('path', { d: polyline(cmp.pts.map((p) => [xOf(p.t), yOf(p.r)])), fill: 'none', stroke: C.steel, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, pg);
    svg('path', { d: polyline(cmp.pts.map((p) => [xOf(p.t), yOf(p.s)])), fill: 'none', stroke: C.warm, 'stroke-width': 2, 'stroke-dasharray': '6 4', 'stroke-linejoin': 'round' }, pg);
    const dotR = svg('circle', { r: 4.5, fill: C.steel, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, g);
    const dotS = svg('circle', { r: 4.5, fill: C.warm, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, g);
    // hover layer
    const hover = svg('g', { opacity: 0, 'pointer-events': 'none' }, g);
    const hx = svg('line', { y1: py0, y2: py1, stroke: C.text, 'stroke-opacity': 0.45, 'stroke-width': 1 }, hover);
    const hR = svg('circle', { r: 4.5, fill: C.steel, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, hover);
    const hS = svg('circle', { r: 4.5, fill: C.warm, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, hover);
    const hit = svg('rect', { x: px0, y: py0, width: px1 - px0, height: py1 - py0, fill: 'transparent' }, g);
    const tip = html('div', 'snn-tip', Cs.el);
    const toLocal = (ev) => { const m = g.getScreenCTM(); if (!m) return null; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return p; };
    hit.addEventListener('pointermove', (ev) => {
      const p = toLocal(ev); if (!p) return;
      const f = clamp((p.x - px0) / (px1 - px0), 0, 1);
      const maxF = Cs.drawn || 0; if (f > maxF) { hover.setAttribute('opacity', 0); tip.style.opacity = 0; return; }
      const i = Math.round(f * (cmp.pts.length - 1)), q = cmp.pts[i];
      hx.setAttribute('x1', xOf(q.t)); hx.setAttribute('x2', xOf(q.t));
      hR.setAttribute('cx', xOf(q.t)); hR.setAttribute('cy', yOf(q.r)); hS.setAttribute('cx', xOf(q.t)); hS.setAttribute('cy', yOf(q.s));
      hover.setAttribute('opacity', 1);
      tip.innerHTML = `<b>t = ${q.t.toFixed(2)} s</b><span><i class="snn-bg-steel"></i>reference ${q.r.toFixed(3)}</span><span><i class="snn-bg-warm"></i>SNN ${q.s.toFixed(3)}</span><span class="snn-tip-d">difference ${(q.s - q.r).toFixed(3)}</span>`;
      const r = Cs.el.getBoundingClientRect();
      const left = ev.clientX - r.left, top = ev.clientY - r.top;
      tip.style.left = Math.min(left + 14, r.width - 180) + 'px'; tip.style.top = Math.max(0, top - 70) + 'px'; tip.style.opacity = 1;
    });
    hit.addEventListener('pointerleave', () => { hover.setAttribute('opacity', 0); tip.style.opacity = 0; });
    Object.assign(Cs, { clipC, dotR, dotS, xOf, yOf, px0, px1 });
    Cs.caption.textContent = 'Output spikes are decoded (e.g. by rate or membrane readout) into continuous derivatives. Illustrative synthetic curves.';
  }

  // ---------- scene D: training ----------
  const D = buildScene(scenes, 'train');
  {
    const g = D.svg;
    text(g, 16, 30, 'Training loop: nonlinear system identification', { 'font-size': 17, 'font-weight': 500 });
    text(g, 450, 30, 'Why spiking?', { 'font-size': 17, 'font-weight': 500 });
    const box = (x, y, w, h, l1, l2, warm) => {
      svg('rect', { x, y, width: w, height: h, rx: 10, fill: warm ? 'rgba(224,164,88,0.16)' : 'rgba(31,78,121,0.55)', stroke: warm ? C.warm : C.steel, 'stroke-width': 1.5 }, g);
      text(g, x + w / 2, y + (l2 ? h / 2 - 4 : h / 2 + 5), l1, { 'font-size': 15, 'font-weight': 500, 'text-anchor': 'middle' });
      if (l2) text(g, x + w / 2, y + h / 2 + 15, l2, { 'font-size': 13, fill: C.muted, 'text-anchor': 'middle' });
    };
    const arrow = (d, dashed) => svg('path', { d, fill: 'none', stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': dashed ? '5 4' : null, 'marker-end': 'url(#snn-arr)' }, g);
    const defs = svg('defs', {}, g);
    const mk = svg('marker', { id: 'snn-arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    svg('path', { d: 'M0 0L10 5L0 10z', fill: C.muted }, mk);
    box(16, 90, 126, 64, 'Flight-dynamics', 'data: states, inputs');
    box(170, 90, 126, 64, 'SNN model', 'predicts derivatives');
    box(324, 90, 110, 64, 'Prediction', 'error vs. data');
    box(170, 250, 126, 64, 'Adam optimiser', 'weight update', true);
    arrow('M142 122H166'); arrow('M296 122H320');
    arrow('M379 154V282H300'); // error -> Adam
    arrow('M233 250V158'); // Adam -> SNN
    text(g, 240, 212, 'updated weights', { 'font-size': 13, fill: C.muted });
    text(g, 230, 62, 'recorded derivatives as targets', { 'font-size': 13, fill: C.muted, 'text-anchor': 'middle' });
    arrow('M79 90V68H379V86', true);
    // loop path for the travelling token
    const loop = svg('path', { d: 'M233 122H379V282H300M233 250V158', fill: 'none', stroke: 'none' }, g);
    const token = svg('circle', { r: 5, fill: C.warm, stroke: 'rgba(20,20,24,0.9)', 'stroke-width': 2 }, g);
    text(g, 16, 350, 'Training minimises the error between decoded SNN output and', { 'font-size': 13, fill: C.muted });
    text(g, 16, 368, 'recorded derivatives; Adam adapts the step size of each weight.', { 'font-size': 13, fill: C.muted });
    // three equal cards in the right column (x 452..708); icon column + text column, subtitle wrapped on two lines
    const CX = 452, CW = 256, CH = 100, GAP = 14, CY0 = 48;
    const callouts = [
      ['Event-driven', ['computes only when', 'a spike arrives']],
      ['Sparse activity', ['low power; suited to', 'neuromorphic hardware']],
      ['Lightweight model', ['runs onboard or beside', 'the vehicle digital twin']],
    ].map((c, i) => {
      const y = CY0 + i * (CH + GAP), grp = svg('g', { opacity: 0 }, g);
      svg('rect', { x: CX, y, width: CW, height: CH, rx: 12, fill: 'rgba(138,180,224,0.10)', stroke: 'rgba(138,180,224,0.35)', 'stroke-width': 1 }, grp);
      svg('circle', { cx: CX + 24, cy: y + CH / 2, r: 9, fill: C.navy, stroke: C.steel, 'stroke-width': 1.5 }, grp);
      svg('circle', { cx: CX + 24, cy: y + CH / 2, r: 3, fill: C.warm }, grp);
      const tx = CX + 46, maxW = CW - 46 - 12;
      const lines = [text(grp, tx, y + 36, c[0], { 'font-size': 15, 'font-weight': 500 })];
      c[1].forEach((l, k) => lines.push(text(grp, tx, y + 60 + k * 18, l, { 'font-size': 13, fill: C.muted })));
      // safety net: never let a line run past the card edge (e.g. a wider fallback font)
      lines.forEach((t) => { try { if (t.getComputedTextLength() > maxW) t.setAttribute('textLength', maxW), t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); } catch (e) { /* not rendered yet */ } });
      return grp;
    });
    Object.assign(D, { loop, token, callouts, loopLen: 0 });
    try { D.loopLen = loop.getTotalLength(); } catch (e) { D.loopLen = 0; }
    D.caption.className += ' snn-math';
    renderMath(D.caption, '\\theta \\leftarrow \\theta - \\eta\\,\\frac{\\hat m}{\\sqrt{\\hat v} + \\epsilon} \\quad \\text{(Adam update, schematic)}', 'θ ← θ − η m̂ / (√v̂ + ε)   (Adam update, schematic)');
  }

  const SC = [A, B, Cs, D];

  // ---------- animation state ----------
  let p = 0, t0 = performance.now(), raf = 0, visible = true, dirty = true, disposed = false;
  let curStep = -1;
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible && !reduce) loop(); }, { threshold: 0 }) : null;
  if (io) io.observe(el);

  function setStep(step) {
    if (step === curStep) return;
    curStep = step;
    pills.forEach((pl, i) => pl.classList.toggle('on', i === step));
    stepLis.forEach((li, i) => { li.classList.toggle('on', i === step); li.classList.toggle('done', i < step); });
    stepLbl.textContent = `Step ${step + 1} of 4`;
    h3.textContent = COPY[step].t; body.textContent = COPY[step].b;
    textPanel.classList.remove('snn-fade'); void textPanel.offsetWidth; textPanel.classList.add('snn-fade');
  }

  function render(now) {
    const tsec = reduce ? 1e4 : Math.max(0, (now - t0) / 1000);   // rAF timestamps can precede t0 slightly (never negative)
    const step = Math.min(3, Math.floor(p * 4)), s = clamp(p * 4 - step, 0, 1);
    setStep(step);
    barFill.style.transform = `scaleX(${p})`;
    // crossfade scenes around boundaries
    SC.forEach((sc, i) => {
      // fade out just before the boundary, fade in just after it (no overlap of two scenes)
      const lo = i / 4, hi = (i + 1) / 4, fw = 0.03;
      let o = 1;
      if (i > 0) o = Math.min(o, smooth((p - lo + 0.4 * fw) / fw));
      if (i < 3) o = Math.min(o, 1 - smooth((p - (hi - fw)) / fw));
      sc.el.style.opacity = o.toFixed(3);
      sc.el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    });
    const sweep = reduce ? 1 : Math.min(1, (tsec * 0.16) % 1.18); // sweep 0..1 then hold

    // A
    A.rows.forEach((r, i) => {
      const rev = step > 0 ? 1 : smooth(s * 5 - i * 1.1);
      r.row.setAttribute('opacity', rev.toFixed(3));
      const f = sweep;
      r.clipRect.setAttribute('width', (f * r.w).toFixed(1));
      const k = Math.min(SIG_N - 1, Math.round(f * (SIG_N - 1)));
      r.dot.setAttribute('cx', r.pts[k][0]); r.dot.setAttribute('cy', r.pts[k][1]);
      r.cursor.setAttribute('x1', r.rx0 + f * (r.rx1 - r.rx0)); r.cursor.setAttribute('x2', r.rx0 + f * (r.rx1 - r.rx0));
      r.spikes.forEach((sp, j) => sp.setAttribute('opacity', (j / r.spikes.length) <= f + 0.002 ? 1 : 0.08));
    });
    // B
    {
      const act = new Map();
      B.packets.forEach((pk) => {
        const u = (tsec * pk.speed + pk.phase) % 1;
        const x = lerp(pk.e.a.x, pk.e.b.x, u), y = lerp(pk.e.a.y, pk.e.b.y, u);
        pk.el.setAttribute('cx', x.toFixed(1)); pk.el.setAttribute('cy', y.toFixed(1));
        pk.el.setAttribute('opacity', reduce ? 0.9 : (0.4 + 0.6 * Math.sin(u * Math.PI)).toFixed(2));
        if (u > 0.85) act.set(pk.e.b, 1 - (1 - u) / 0.15);
      });
      B.nodeEls.forEach((n) => { const a = act.get(n) || 0; n.el.classList.toggle('snn-f-steel', a > 0); n.el.classList.toggle('snn-f-navy', !(a > 0)); n.el.setAttribute('fill-opacity', a > 0 ? (0.45 + 0.55 * a).toFixed(2) : 1); });
      const f = step > 1 ? 1 : (step < 1 ? 0 : Math.min(sweep, 0.15 + 0.85 * smooth(s * 1.4)));
      const xw = f * (B.px1 - B.px0);
      B.clipB.setAttribute('width', xw.toFixed(1));
      B.cursorB.setAttribute('x1', (B.px0 + xw).toFixed(1)); B.cursorB.setAttribute('x2', (B.px0 + xw).toFixed(1));
      B.fireLbl.setAttribute('opacity', f > 0.3 ? 1 : 0);
    }
    // C
    {
      const f = step > 2 ? 1 : (step < 2 ? 0 : smooth(s * 1.25));
      Cs.drawn = f;
      Cs.clipC.setAttribute('width', (f * (Cs.px1 - Cs.px0)).toFixed(1));
      const i = Math.round(f * (cmp.pts.length - 1)), q = cmp.pts[i];
      Cs.dotR.setAttribute('cx', Cs.xOf(q.t)); Cs.dotR.setAttribute('cy', Cs.yOf(q.r)); Cs.dotS.setAttribute('cx', Cs.xOf(q.t)); Cs.dotS.setAttribute('cy', Cs.yOf(q.s));
      Cs.dotR.setAttribute('opacity', f > 0 ? 1 : 0); Cs.dotS.setAttribute('opacity', f > 0 ? 1 : 0);
    }
    // D
    {
      D.callouts.forEach((c, i) => c.setAttribute('opacity', (step < 3 ? 0 : smooth(s * 4 - i * 1.1)).toFixed(3)));
      if (D.loopLen > 0) {
        const u = reduce ? 0.35 : (tsec * 0.12) % 1;
        const pt = D.loop.getPointAtLength(u * D.loopLen);
        D.token.setAttribute('cx', pt.x.toFixed(1)); D.token.setAttribute('cy', pt.y.toFixed(1));
      }
    }
    dirty = false;
  }

  function loop() {
    if (raf || disposed) return;
    raf = requestAnimationFrame(function frame(now) {
      raf = 0;
      if (disposed) return;
      render(now);
      if (visible && !reduce) raf = requestAnimationFrame(frame);
    });
  }
  if (!reduce) loop(); else render(performance.now());

  return {
    update(np) { p = clamp(np, 0, 1); dirty = true; if (reduce) render(performance.now()); else if (!raf && visible) loop(); },
    resize() {},
    setTheme(theme, bg) { el.dataset.theme = theme; el.dataset.bg = bg; },
    dispose() { disposed = true; if (raf) cancelAnimationFrame(raf); raf = 0; if (io) io.disconnect(); el.innerHTML = ''; el.classList.remove('m-snn'); },
  };
}

function buildScene(parent, key) {
  const el = html('div', 'snn-scene snn-scene-' + key, parent);
  const s = svg('svg', { viewBox: `0 0 ${VW} ${VH}`, preserveAspectRatio: 'xMidYMid meet', role: 'img' }, el);
  const caption = html('div', 'snn-caption', el);
  return { el, svg: s, caption };
}
