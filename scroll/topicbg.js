// Topic backdrops for the sections after the Mars part of the page (KUBeetle ... Profile).
// One fixed, opaque layer per topic, stacked in section order behind the page content. A layer fades IN while its section
// slides into view (main.js passes the 0..1 amount); the layer below stays opaque until the next one covers it, so the
// cross-fade never shows a gap. The Mars backdrop is the page background itself (body) and the 3D Mars scene: both are
// simply covered by the first layer.
// Cheap by design: CSS gradients, plus two small canvases (spiking network, phase plane) drawn at 1x pixel ratio.
// The spiking-network pulses animate at ~20 fps only while that layer is visible; reduced motion draws one still frame.
// Colours come from the --tb-* tokens in style.css (light / dark / Mars-dark), re-read by refresh().

const NS_LAYERS = [
  { id: 'kubeetle', cls: 'tb-lab' },
  { id: 'vdt', cls: 'tb-blueprint' },
  { id: 'snn', cls: 'tb-snn', canvas: 'snn' },
  { id: 'smc', cls: 'tb-smc', canvas: 'smc' },
  { id: 'profile', cls: 'tb-studio' },
];

// small deterministic random numbers: the same picture on every load
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

export function createTopicBg({ reduce = () => false } = {}) {
  const root = document.createElement('div');
  root.id = 'topicbg'; root.setAttribute('aria-hidden', 'true');
  document.body.prepend(root);
  const layers = NS_LAYERS.map((d) => {
    const el = document.createElement('div'); el.className = 'tb ' + d.cls; el.style.visibility = 'hidden';
    let cv = null;
    if (d.canvas) { cv = document.createElement('canvas'); el.append(cv); }
    root.append(el);
    return { ...d, el, cv, o: -1, w: 0, h: 0, base: null };
  });
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  const tok = {};
  let spikes = [], net = null, lastT = 0;

  function readTokens() {
    const cs = getComputedStyle(document.documentElement);
    tok.ink = cs.getPropertyValue('--tb-ink').trim() || '31, 78, 121';
    tok.warm = cs.getPropertyValue('--tb-warm').trim() || '200, 120, 40';
  }
  const rgba = (c, a) => `rgba(${c}, ${a})`;

  function sizeCanvas(l) {
    // 1x pixel ratio and capped size: the backdrop is soft and far behind the content
    const w = Math.max(2, Math.round(Math.min(innerWidth, 1600))), h = Math.max(2, Math.round(innerHeight * (w / innerWidth)));
    if (l.cv.width !== w || l.cv.height !== h) { l.cv.width = w; l.cv.height = h; }
    l.w = w; l.h = h; return l.cv.getContext('2d');
  }

  // ---- spiking network: layered nodes, sparse edges, a few pulses travelling along them
  function buildNet(l) {
    const g = sizeCanvas(l), { w, h } = l, r = rng(7);
    const cols = w < 700 ? 5 : 8, nodes = [], edges = [];
    for (let c = 0; c < cols; c++) {
      const n = 5 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) nodes.push({ c, x: (c + 0.5) / cols * w + (r() - 0.5) * w / cols * 0.5, y: ((i + 0.5) / n) * h + (r() - 0.5) * h / n * 0.6 });
    }
    for (const a of nodes) for (const b of nodes) if (b.c === a.c + 1 && r() < 0.32) edges.push({ a, b });
    net = { nodes, edges };
    spikes = []; for (let i = 0; i < 14; i++) spikes.push({ e: Math.floor(r() * edges.length), t: r(), v: 0.18 + r() * 0.3 });
    // static part is drawn once into an off-screen canvas
    const st = document.createElement('canvas'); st.width = w; st.height = h; const s = st.getContext('2d');
    s.lineWidth = 1;
    for (const e of edges) { s.strokeStyle = rgba(tok.ink, 0.11); s.beginPath(); s.moveTo(e.a.x, e.a.y); s.lineTo(e.b.x, e.b.y); s.stroke(); }
    for (const n of nodes) { s.fillStyle = rgba(tok.ink, 0.20); s.beginPath(); s.arc(n.x, n.y, 2.6, 0, 6.2832); s.fill(); s.strokeStyle = rgba(tok.ink, 0.12); s.beginPath(); s.arc(n.x, n.y, 6, 0, 6.2832); s.stroke(); }
    // spike raster along the bottom: short ticks on a few rows
    for (let row = 0; row < 4; row++) for (let i = 0; i < 90; i++) if (r() < 0.16) { const x = (i / 90) * w, y = h * 0.86 + row * 9; s.strokeStyle = rgba(tok.ink, 0.16); s.beginPath(); s.moveTo(x, y); s.lineTo(x, y + 5); s.stroke(); }
    l.base = st;
    drawSnn(0);
  }
  function drawSnn(dt) {
    const l = byId.snn, g = l.cv.getContext('2d'), { w, h } = l;
    g.clearRect(0, 0, w, h); if (l.base) g.drawImage(l.base, 0, 0);
    if (!net) return;
    for (const s of spikes) {
      s.t += s.v * dt; if (s.t > 1) { s.t = 0; s.e = (s.e + 1 + Math.floor(Math.random() * 7)) % net.edges.length; }
      const e = net.edges[s.e], x = e.a.x + (e.b.x - e.a.x) * s.t, y = e.a.y + (e.b.y - e.a.y) * s.t;
      const gr = g.createRadialGradient(x, y, 0, x, y, 14); gr.addColorStop(0, rgba(tok.warm, 0.55)); gr.addColorStop(1, rgba(tok.warm, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 14, 0, 6.2832); g.fill();
    }
  }
  let running = false;
  function tick(t) {
    if (byId.snn.o <= 0.001 || document.hidden || reduce()) { running = false; return; }
    const dt = Math.min(0.1, (t - lastT) / 1000 || 0.05); lastT = t;
    drawSnn(dt);
    setTimeout(() => requestAnimationFrame(tick), 50);   // ~20 fps is plenty for a soft backdrop
  }
  function startSnn() { if (!running && !reduce() && byId.snn.o > 0.001) { running = true; lastT = performance.now(); requestAnimationFrame(tick); } }

  // ---- phase plane: grid, axes, the sliding line s = e' + c e = 0 and trajectories that reach it and slide to the origin
  function drawSmc(l) {
    const g = sizeCanvas(l), { w, h } = l; g.clearRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.52, k = Math.min(w, h * 1.5) / 10;   // pixels per grid cell
    g.lineWidth = 1;
    for (let x = cx % k; x < w; x += k) { g.strokeStyle = rgba(tok.ink, 0.06); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = cy % k; y < h; y += k) { g.strokeStyle = rgba(tok.ink, 0.06); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = rgba(tok.ink, 0.22); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, cy); g.lineTo(w, cy); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke();
    // sliding line (slope -1 in the picture) with a faint boundary layer around it
    const L = Math.max(w, h);
    g.strokeStyle = rgba(tok.warm, 0.10); g.lineWidth = 18; g.beginPath(); g.moveTo(cx - L, cy - L); g.lineTo(cx + L, cy + L); g.stroke();
    g.strokeStyle = rgba(tok.warm, 0.45); g.lineWidth = 1.8; g.setLineDash([10, 7]); g.beginPath(); g.moveTo(cx - L, cy - L); g.lineTo(cx + L, cy + L); g.stroke(); g.setLineDash([]);
    // trajectories: reaching phase (curve toward the line), then sliding along it into the origin
    g.lineWidth = 1.6;
    const starts = [[-4.3, 0.6], [-3.4, -2.2], [4.2, -0.6], [3.4, 2.2], [-1.2, 3.4], [1.4, -3.4]];   // (e, e')
    for (const [e0, v0] of starts) {
      g.strokeStyle = rgba(tok.ink, 0.30); g.beginPath();
      let e = e0, v = v0; g.moveTo(cx + e * k, cy - v * k);
      for (let i = 0; i < 1200; i++) {
        const sl = v + e;                                         // sliding variable: zero on the dashed line
        v += -9 * Math.max(-1, Math.min(1, sl / 0.3)) * 0.01;  // switching law with a boundary layer
        e += v * 0.01;
        g.lineTo(cx + e * k, cy - v * k);
        if (Math.abs(e) < 0.04 && Math.abs(v) < 0.04) break;
      }
      g.stroke();
      g.fillStyle = rgba(tok.ink, 0.35); g.beginPath(); g.arc(cx + e0 * k, cy - v0 * k, 3, 0, 6.2832); g.fill();
    }
    g.fillStyle = rgba(tok.warm, 0.6); g.beginPath(); g.arc(cx, cy, 4, 0, 6.2832); g.fill();
  }

  function redraw() {
    readTokens();
    for (const l of layers) if (l.cv) l.cv.width = 0;   // force re-size
    buildNet(byId.snn); drawSmc(byId.smc);
  }
  let rsz = 0;
  addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(redraw, 200); });
  redraw();

  return {
    refresh: redraw,
    // amounts: { kubeetle: 0..1, vdt: ..., snn: ..., smc: ..., profile: ... }
    update(amounts) {
      for (const l of layers) {
        const o = Math.round(Math.min(1, Math.max(0, amounts[l.id] || 0)) * 1000) / 1000;
        if (o === l.o) continue;
        l.o = o; l.el.style.opacity = String(o); l.el.style.visibility = o > 0 ? 'visible' : 'hidden';
      }
      startSnn();
    },
  };
}
