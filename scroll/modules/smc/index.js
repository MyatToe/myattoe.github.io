// Module "smc": Control theory — robust sliding-mode tracking (scroll section).
// Four illustrative stages revealed as p goes 0→1:
//   1 phase portrait (reaching → sliding), 2 chattering vs super-twisting, 3 architecture of the
//   Automatica 2021 method as a block diagram, 4 key equations (KaTeX).
// All simulations are tiny JavaScript models run at mount (sim.js) — not the paper's results.
import { phasePortrait, compare, LAMBDA } from './sim.js';
import { makeZoom, autoOpen } from './zoom.js';

export const meta = { id: 'smc', title: 'Control theory: robust sliding-mode tracking', minHeightVh: 220 };

const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';
// Default (Mars / dark) palette; at mount and on setTheme the canvas colours are re-read from the --smc-* CSS variables.
const C0 = { accent: '#8ab4e0', navy: '#1f4e79', grey: '#c9d3dd', warm: '#e0a458', text: '#f1f3f5', muted: '#c4c9d0', grid: 'rgba(255,255,255,0.1)', axis: 'rgba(255,255,255,0.22)', ring: 'rgba(20,20,24,0.9)', cross: 'rgba(255,255,255,0.45)' };
const REVEAL = [0, 0.28, 0.55, 0.82];   // p at which stage i becomes visible (fades in over FADE)
const FADE = 0.05;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const SVG = 'http://www.w3.org/2000/svg';

let katexPromise = null;
function loadKatex() {
  if (katexPromise) return katexPromise;
  katexPromise = new Promise((resolve) => {
    if (window.katex) return resolve(window.katex);
    if (!document.querySelector('link[data-smc-katex]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX + 'katex.min.css'; l.integrity = 'sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV'; l.crossOrigin = 'anonymous'; l.dataset.smcKatex = '1';
      document.head.appendChild(l);
    }
    const s = document.createElement('script'); s.src = KATEX + 'katex.min.js'; s.integrity = 'sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8'; s.crossOrigin = 'anonymous'; s.async = true;
    s.onload = () => resolve(window.katex || null); s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return katexPromise;
}

function h(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function sv(tag, attrs) { const n = document.createElementNS(SVG, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; }

/** HiDPI canvas helper: returns ctx sized to the element's CSS box, DPR capped at 2. */
function fitCanvas(cv) {
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h: hh };
}

export function mount(el, opts = {}) {
  const reduced = !!opts.reducedMotion || (matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  el.dataset.theme = opts.theme || 'dark'; el.dataset.bg = opts.bg || 'mars';
  const C = { ...C0 };
  function readPalette() {
    if (!el.isConnected) return;
    const cs = getComputedStyle(el);
    for (const k of Object.keys(C0)) { const v = cs.getPropertyValue('--smc-' + k).trim(); if (v) C[k] = v; }
  }
  readPalette();

  // ---------- DOM ----------
  const wrap = h('div', 'smc-wrap'); el.appendChild(wrap);
  const text = h('aside', 'smc-text'); wrap.appendChild(text);
  text.appendChild(h('p', 'smc-kicker', '09 · Control theory'));
  text.appendChild(h('h2', null, 'Robust sliding-mode tracking'));
  const intro = h('p', 'smc-intro', 'M.Tech research at IIT Bombay (2016–2018, advisor ');
  const adv = h('a', null, 'Prof. Bijnan Bandyopadhyay'); adv.href = 'https://scee.iitmandi.ac.in/faculty_personal.php?id=4jqlmgx'; adv.target = '_blank'; adv.rel = 'noopener'; intro.appendChild(adv);
  intro.appendChild(document.createTextNode('): tracking arbitrary references with a system that has more actuators than outputs, unstable zero dynamics (non-minimum phase) and bounded, unknown disturbances.'));
  text.appendChild(intro);
  const steps = h('ol', 'smc-steps'); text.appendChild(steps);
  const stepText = [
    ['Reach, then slide.', ' A switching control drives the error onto the line s = 0 in finite time; on the line it decays on its own.'],
    ['Remove the chattering.', ' A sign-function controller switches at every step; the super-twisting algorithm keeps the same robustness with a continuous control.'],
    ['Resolve redundancy and zero dynamics.', ' Transform the plant to virtual inputs, stabilise the unstable zero dynamics virtually, design a reduced-order controller, then allocate the control across the actuators within their limits.'],
    ['The key equations.', ' Sliding variable, super-twisting control and the gain condition.'],
  ];
  const stepEls = stepText.map(([b, t]) => { const li = h('li'); li.appendChild(h('b', null, b)); li.appendChild(h('span', 'smc-step-body', t)); steps.appendChild(li); return li; });
  const cite = h('p', 'smc-cite'); cite.appendChild(document.createTextNode('Source: M. D. Patil, B. Bandyopadhyay, D. Khimani, M. Toe, "Robust output tracking for the non-minimum phase over-actuated systems", Automatica 131 (2021) 109726, '));
  const a = h('a', null, 'doi:10.1016/j.automatica.2021.109726'); a.href = 'https://doi.org/10.1016/j.automatica.2021.109726'; a.target = '_blank'; a.rel = 'noopener';
  cite.appendChild(a); cite.appendChild(document.createTextNode('. Plots: illustrative simulations, not the paper\'s results.'));
  text.appendChild(cite);

  const grid = h('div', 'smc-grid'); wrap.appendChild(grid);
  function card(title, sub, capText) {
    const c = h('section', 'smc-card'); const t = h('h3', null, title);
    if (sub) { t.appendChild(document.createTextNode(' ')); t.appendChild(h('small', null, sub)); }
    c.appendChild(t); const fig = h('div', 'smc-fig'); c.appendChild(fig);
    if (capText) c.appendChild(h('p', 'smc-cap', capText));
    grid.appendChild(c); return { c, fig };
  }

  // ---------- stage 1: phase portrait ----------
  const s1 = card('1 · Phase portrait', 'e vs ė', 'Illustrative animation of a 2nd-order uncertain plant with a first-order sliding-mode controller — not a physics simulation. Markers: start points; the head dot travels the trajectory.');
  const cv1 = h('canvas'); s1.fig.appendChild(cv1);
  const traj = phasePortrait();
  const PP = { lim: 3, T: traj[0].t[traj[0].t.length - 1] };

  function drawPhase(frac) {
    const { ctx, w, h: hh } = fitCanvas(cv1);
    ctx.clearRect(0, 0, w, hh);
    const m = { l: 30, r: 10, t: 10, b: 22 };
    const pw = w - m.l - m.r, ph = hh - m.t - m.b;
    const X = (e) => m.l + (e + PP.lim) / (2 * PP.lim) * pw;
    const Y = (de) => m.t + (PP.lim - de) / (2 * PP.lim) * ph;
    ctx.font = '500 10px Roboto, system-ui, sans-serif'; ctx.textBaseline = 'middle';
    // grid
    ctx.lineWidth = 1; ctx.strokeStyle = C.grid; ctx.beginPath();
    for (let v = -2; v <= 2; v += 1) { ctx.moveTo(X(v) + 0.5, m.t); ctx.lineTo(X(v) + 0.5, m.t + ph); ctx.moveTo(m.l, Y(v) + 0.5); ctx.lineTo(m.l + pw, Y(v) + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(X(0) + 0.5, m.t); ctx.lineTo(X(0) + 0.5, m.t + ph); ctx.moveTo(m.l, Y(0) + 0.5); ctx.lineTo(m.l + pw, Y(0) + 0.5); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.textAlign = 'center';
    for (const v of [-2, 0, 2]) ctx.fillText(String(v), X(v), m.t + ph + 11);
    ctx.textAlign = 'right'; for (const v of [-2, 2]) ctx.fillText(String(v), m.l - 4, Y(v));
    ctx.fillStyle = C.text; ctx.textAlign = 'right'; ctx.fillText('e', m.l + pw - 3, Y(0) + 10);
    ctx.textAlign = 'left'; ctx.fillText('ė', X(0) + 6, m.t + 8);
    // sliding line  ė = −λ e  (clipped to the box), labelled along its upper-left end
    const eEdge = Math.min(PP.lim, PP.lim / LAMBDA);
    ctx.strokeStyle = C.warm; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(-eEdge), Y(LAMBDA * eEdge)); ctx.lineTo(X(eEdge), Y(-LAMBDA * eEdge)); ctx.stroke();
    ctx.save(); ctx.translate(X(-1.55), Y(1.55 * LAMBDA)); ctx.rotate(Math.atan2(ph * LAMBDA, pw));
    ctx.fillStyle = C.warm; ctx.textAlign = 'center'; ctx.fillText('s = ė + λe = 0', 0, -9); ctx.restore();
    // trajectories
    ctx.strokeStyle = C.accent; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const heads = [];
    for (const tr of traj) {
      const n = tr.t.length, upto = Math.max(1, Math.min(n - 1, Math.floor(frac * (n - 1))));
      ctx.beginPath(); ctx.moveTo(X(tr.e[0]), Y(tr.de[0]));
      const stride = Math.max(1, Math.floor(n / 900));
      for (let i = stride; i <= upto; i += stride) ctx.lineTo(X(tr.e[i]), Y(tr.de[i]));
      if (upto % stride) ctx.lineTo(X(tr.e[upto]), Y(tr.de[upto]));
      ctx.stroke();
      heads.push([X(tr.e[upto]), Y(tr.de[upto])]);
      // start marker (hollow, 2px surface ring)
      ctx.beginPath(); ctx.arc(X(tr.e[0]), Y(tr.de[0]), 4, 0, Math.PI * 2);
      ctx.fillStyle = C.ring; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.grey; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = C.accent;
    }
    if (frac < 1) for (const [x, y] of heads) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = C.warm; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.ring; ctx.stroke(); }
    // phase labels
    ctx.fillStyle = C.muted; ctx.textAlign = 'left'; ctx.font = '400 10px Roboto, system-ui, sans-serif';
    ctx.fillText('reaching phase: s → 0 in finite time', X(-2.9), Y(-2.7));
    ctx.textAlign = 'right'; ctx.fillText('sliding along s = 0: e → 0', X(2.9), Y(2.7));
  }

  // ---------- stage 2: chattering vs super-twisting ----------
  const s2 = card('2 · Chattering', 'first-order SMC vs super-twisting', 'Same plant, same start, same disturbance. The sign-function control switches at every step (chattering); the super-twisting control is continuous. Illustrative.');
  const leg = h('ul', 'smc-legend');
  for (const [name, k] of [['first-order SMC (sign)', 'smc-k-warm'], ['super-twisting', 'smc-k-accent']]) { const li = h('li'); const i = h('i', k); li.appendChild(i); li.appendChild(document.createTextNode(name)); leg.appendChild(li); }
  s2.c.insertBefore(leg, s2.fig);
  const cv2 = h('canvas', 'smc-hover'); s2.fig.appendChild(cv2);
  const tip = h('div', 'smc-tip'); s2.fig.appendChild(tip);
  const cmp = compare();
  const cmpN = cmp.fo.t.length, cmpT = cmp.fo.t[cmpN - 1];
  let hoverIdx = -1;
  const panels = [];
  function drawCompare() {
    const { ctx, w, h: hh } = fitCanvas(cv2);
    ctx.clearRect(0, 0, w, hh);
    panels.length = 0;
    const gap = 14, m = { l: 30, r: 8, t: 20, b: 20 };
    const pw = (w - gap) / 2;
    const specs = [
      { x0: 0, key: 'u', label: 'control u(t)', lo: -4, hi: 4, ticks: [-4, 0, 4] },
      { x0: pw + gap, key: 'e', label: 'error e(t)', lo: -1, hi: 2, ticks: [-1, 0, 1, 2] },
    ];
    ctx.font = '500 10px Roboto, system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const sp of specs) {
      const l = sp.x0 + m.l, r = sp.x0 + pw - m.r, t = m.t, b = hh - m.b;
      const X = (tt) => l + (tt / cmpT) * (r - l), Y = (v) => t + (sp.hi - v) / (sp.hi - sp.lo) * (b - t);
      panels.push({ l, r, t, b, X, Y, sp });
      ctx.lineWidth = 1; ctx.strokeStyle = C.grid; ctx.beginPath();
      for (const v of sp.ticks) { ctx.moveTo(l, Y(v) + 0.5); ctx.lineTo(r, Y(v) + 0.5); }
      ctx.stroke();
      ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(l, Y(0) + 0.5); ctx.lineTo(r, Y(0) + 0.5); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.textAlign = 'right'; for (const v of sp.ticks) ctx.fillText(String(v), l - 4, Y(v));
      ctx.textAlign = 'center'; for (const tt of [0, 2, 4, 6]) ctx.fillText(tt + ' s', X(tt), b + 10);
      ctx.fillStyle = C.text; ctx.textAlign = 'left'; ctx.fillText(sp.label, l + 14, t - 11);
      ctx.save(); ctx.beginPath(); ctx.rect(l, t - 1, r - l, b - t + 2); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const [ser, col, lw] of [[cmp.fo, C.warm, sp.key === 'u' ? 1 : 2], [cmp.st, C.accent, 2]]) {
        const arr = ser[sp.key]; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = lw === 1 ? 0.8 : 1; ctx.beginPath();
        for (let i = 0; i < cmpN; i++) { const x = X(ser.t[i]), y = Y(clamp(arr[i], sp.lo - 1, sp.hi + 1)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    if (hoverIdx >= 0) {
      const tt = cmp.fo.t[hoverIdx];
      ctx.strokeStyle = C.cross; ctx.lineWidth = 1;
      for (const pn of panels) {
        const x = Math.round(pn.X(tt)) + 0.5; ctx.beginPath(); ctx.moveTo(x, pn.t); ctx.lineTo(x, pn.b); ctx.stroke();
        for (const [ser, col] of [[cmp.fo, C.warm], [cmp.st, C.accent]]) {
          const y = pn.Y(clamp(ser[pn.sp.key][hoverIdx], pn.sp.lo, pn.sp.hi));
          ctx.beginPath(); ctx.arc(pn.X(tt), y, 4, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.ring; ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = C.cross;
        }
      }
    }
  }
  function setTip(idx, px) {
    hoverIdx = idx;
    if (idx < 0) { tip.classList.remove('is-on'); drawCompare(); return; }
    tip.replaceChildren();
    const head = h('div'); head.appendChild(h('span', null, 't = ')); head.appendChild(h('b', null, cmp.fo.t[idx].toFixed(2) + ' s')); tip.appendChild(head);
    for (const [ser, col, name] of [[cmp.fo, 'smc-k-warm', 'first-order'], [cmp.st, 'smc-k-accent', 'super-twisting']]) {
      const row = h('div'); const i = h('i', col); row.appendChild(i);
      row.appendChild(h('b', null, 'u ' + ser.u[idx].toFixed(2) + '  e ' + ser.e[idx].toFixed(3))); row.appendChild(h('span', null, '  ' + name)); tip.appendChild(row);
    }
    const r = cv2.getBoundingClientRect();
    tip.style.left = clamp(px, 70, r.width - 70) + 'px'; tip.style.top = '0.2rem'; tip.classList.add('is-on');
    drawCompare();
  }
  function onMove(ev) {
    const r = cv2.getBoundingClientRect(); const x = ev.clientX - r.left;
    const pn = panels.find((p) => x >= p.l - 6 && x <= p.r + 6) || panels[0];
    if (!pn) return;
    const tt = clamp((x - pn.l) / (pn.r - pn.l), 0, 1) * cmpT;
    setTip(Math.round(tt / cmpT * (cmpN - 1)), x);
  }
  cv2.addEventListener('pointermove', onMove); cv2.addEventListener('pointerleave', () => setTip(-1, 0));
  cv2.tabIndex = 0; cv2.setAttribute('role', 'img');
  cv2.setAttribute('aria-label', 'Two time plots. Control u(t): the first-order sliding-mode control switches rapidly between about plus and minus 2.5 (chattering); the super-twisting control is a smooth curve. Error e(t): both decay from 1.8 to near zero in about three seconds.');
  cv2.addEventListener('keydown', (ev) => { const d = ev.key === 'ArrowRight' ? 25 : ev.key === 'ArrowLeft' ? -25 : 0; if (!d) return; ev.preventDefault(); const i = clamp((hoverIdx < 0 ? 0 : hoverIdx) + d, 0, cmpN - 1); const pn = panels[0]; setTip(i, pn ? pn.X(cmp.fo.t[i]) : 0); });
  cv2.addEventListener('blur', () => setTip(-1, 0));
  cv1.setAttribute('role', 'img'); cv1.setAttribute('aria-label', 'Phase portrait of error e against its rate. Six trajectories start at different points, bend onto the diagonal sliding line s = 0 and then slide along it into the origin.');

  // ---------- stage 3: architecture block diagram ----------
  const s3 = card('3 · Architecture of the method', 'Automatica 2021', 'Redrawn block diagram (own drawing). Transformations are design steps applied to the plant model; the loop runs through the controller, allocation and actuators. Click the diagram to enlarge it.');
  const svg = sv('svg', { class: 'smc-diagram', 'aria-label': 'Block diagram: reference and measured states enter an input transformation that resolves redundancy with virtual inputs, then a virtual stabilisation of the unstable zero dynamics, then a reduced-order super-twisting controller; its virtual control goes through redistributed pseudo-inverse control allocation within actuator limits, to the actuators, into the uncertain non-minimum-phase over-actuated plant; outputs and states are fed back; a disturbance enters at the actuators.', role: 'img' });
  s3.fig.appendChild(svg);
  s3.fig.classList.add('smc-fig-dia');
  const enlargeBtn = h('button', 'smc-enlarge'); enlargeBtn.type = 'button'; enlargeBtn.setAttribute('aria-label', 'Enlarge the architecture diagram');
  const enlargeIcon = h('span', null, '⤢'); enlargeIcon.setAttribute('aria-hidden', 'true'); enlargeBtn.appendChild(enlargeIcon); enlargeBtn.appendChild(document.createTextNode(' Enlarge'));
  s3.c.insertBefore(enlargeBtn, s3.fig);
  // full-screen dialog: the live SVG moves into the dialog's stage and is re-laid out for the larger box
  const zoom = makeZoom({
    id: 'smc', el, title: 'Architecture of the method (enlarged)',
    onOpen(stage) { stage.appendChild(svg); buildDiagram(); render(true); },
    onClose() { s3.fig.appendChild(svg); buildDiagram(); render(true); },
  });
  enlargeBtn.addEventListener('click', () => zoom.open(enlargeBtn));
  svg.addEventListener('click', () => { if (!zoom.isOpen()) zoom.open(enlargeBtn); });
  const BLOCKS = [
    { id: 'tr', lines: ['Input transformation', 'redundancy → virtual inputs'] },
    { id: 'zd', lines: ['Virtual stabilisation of', 'unstable zero dynamics'] },
    { id: 'stc', lines: ['Reduced-order', 'super-twisting controller'] },
    { id: 'ca', lines: ['Redistributed pseudo-inverse', 'control allocation', '(within actuator limits)'] },
    { id: 'act', lines: ['Actuators', 'p inputs > m outputs'] },
    { id: 'pl', lines: ['Uncertain non-minimum-phase', 'over-actuated plant'], plant: true },
  ];
  let dia = null;   // { route: SVGPathElement, len, blocks: [{g, x,y,w,h}], dot }
  function buildDiagram() {
    svg.replaceChildren();
    const r = svg.getBoundingClientRect();
    const tall = r.width < r.height * 1.15;
    let W, H, pos = [];
    const bw = tall ? 200 : 160, bh = tall ? 44 : 50;
    if (!tall) {
      // 3 rows x 2 columns, snake: row 1 left→right, row 2 right→left, row 3 left→right
      W = 410; H = 300;
      const xs = [18, 232], ys = [24, 124, 224];
      pos = [[xs[0], ys[0]], [xs[1], ys[0]], [xs[1], ys[1]], [xs[0], ys[1]], [xs[0], ys[2]], [xs[1], ys[2]]];
    } else {
      W = 260; H = 350;
      for (let i = 0; i < 6; i++) pos.push([30, 8 + i * 56]);
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const defs = sv('defs', {});
    for (const [id, cls] of [['smc-ah', 'smc-arrow'], ['smc-ah-fb', 'smc-arrow is-fb'], ['smc-ah-d', 'smc-arrow is-dist']]) {
      const mk = sv('marker', { id, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
      mk.appendChild(sv('path', { d: 'M0,0.5 L8,4 L0,7.5 z', class: cls })); defs.appendChild(mk);
    }
    svg.appendChild(defs);
    const blocks = BLOCKS.map((b, i) => {
      const [x, y] = pos[i]; const g = sv('g', { class: 'smc-blk' + (b.plant ? ' is-plant' : '') });
      g.appendChild(sv('rect', { x, y, width: bw, height: bh, rx: 6 }));
      b.lines.forEach((ln, k) => { const t = sv('text', { x: x + bw / 2, y: y + bh / 2 + (k - (b.lines.length - 1) / 2) * 11, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }); t.textContent = ln; g.appendChild(t); });
      svg.appendChild(g); return { g, x, y, w: bw, h: bh };
    });
    const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + b.h / 2;
    // signal route through all blocks (centre to centre, orthogonal turns) — used to animate the dot
    let d;
    if (!tall) {
      const [b0, b1, b2, b3, b4, b5] = blocks;
      d = `M${cx(b0)},${b0.y - 16} V${cy(b0)} H${cx(b1)} V${cy(b2)} H${cx(b3)} V${cy(b4)} H${cx(b5)} H${b5.x + b5.w + 16}`;
    } else {
      d = `M${cx(blocks[0])},${blocks[0].y - 4} ` + blocks.map((b) => `V${cy(b)}`).join(' ') + ` V${blocks[5].y + blocks[5].h + 6}`;
    }
    const route = sv('path', { d, fill: 'none', stroke: 'none' }); svg.appendChild(route);
    // visible wires between consecutive blocks
    const wire = (dd, cls, mk) => svg.appendChild(sv('path', { d: dd, class: 'smc-wire' + (cls ? ' ' + cls : ''), 'marker-end': `url(#${mk || 'smc-ah'})` }));
    const label = (x, y, txt, cls, anchor) => { const t = sv('text', { x, y, class: 'smc-lbl' + (cls ? ' ' + cls : ''), 'text-anchor': anchor || 'start' }); t.textContent = txt; svg.appendChild(t); };
    if (!tall) {
      const [b0, b1, b2, b3, b4, b5] = blocks;
      wire(`M${b0.x + b0.w},${cy(b0)} H${b1.x - 1}`);                 // tr → zd
      wire(`M${cx(b1)},${b1.y + b1.h} V${b2.y - 1}`);                 // zd ↓ stc
      wire(`M${b2.x},${cy(b2)} H${b3.x + b3.w + 1}`);                 // stc ← ca (leftwards)
      wire(`M${cx(b3)},${b3.y + b3.h} V${b4.y - 1}`);                 // ca ↓ act
      wire(`M${b4.x + b4.w},${cy(b4)} H${b5.x - 1}`);                 // act → plant
      // reference in (top), output out (right)
      wire(`M${cx(b0)},${b0.y - 18} V${b0.y - 1}`); label(cx(b0) + 6, b0.y - 9, 'r(t)');
      wire(`M${b5.x + b5.w},${cy(b5)} H${b5.x + b5.w + 16}`); label(b5.x + b5.w + 2, cy(b5) + 14, 'y(t)', null, 'start');
      // feedback: plant bottom → bottom edge → left edge → into the transformation block
      const yb = b5.y + b5.h + 18, xl = 6;
      wire(`M${cx(b5)},${b5.y + b5.h} V${yb} H${xl} V${cy(b0) + 12} H${b0.x - 1}`, 'is-fb', 'smc-ah-fb');
      label(b4.x, yb - 4, 'states x(t) / outputs', 'is-fb-lbl');
      // disturbance into the actuators (between allocation and actuators)
      const xd = b4.x + b4.w - 22;
      wire(`M${xd},${b4.y - 24} V${b4.y - 1}`, 'is-dist', 'smc-ah-d'); label(xd + 6, b4.y - 16, 'disturbance δ', 'is-warm');
      // virtual control label under the stc → allocation wire (two short lines fit the gap)
      const xm = (b2.x + b3.x + b3.w) / 2;
      label(xm, cy(b2) + 12, 'virtual', null, 'middle'); label(xm, cy(b2) + 22, 'control', null, 'middle');
    } else {
      for (let i = 0; i < 5; i++) wire(`M${cx(blocks[i])},${blocks[i].y + blocks[i].h} V${blocks[i + 1].y - 1}`);
      wire(`M${cx(blocks[0])},${blocks[0].y - 10} V${blocks[0].y - 1}`); label(cx(blocks[0]) + 6, blocks[0].y - 4, 'r(t)');
      const b5 = blocks[5]; wire(`M${cx(b5)},${b5.y + b5.h} V${b5.y + b5.h + 12}`); label(cx(b5) + 6, b5.y + b5.h + 11, 'y(t)');
      const yb = b5.y + b5.h + 4;
      wire(`M${b5.x + b5.w},${yb - 14} H${b5.x + b5.w + 16} V${blocks[0].y + 10} H${blocks[0].x + blocks[0].w + 1}`, 'is-fb', 'smc-ah-fb');
      const ft = sv('text', { x: b5.x + b5.w + 12, y: (yb + blocks[0].y) / 2, class: 'smc-lbl', transform: `rotate(-90 ${b5.x + b5.w + 12} ${(yb + blocks[0].y) / 2})`, 'text-anchor': 'middle' }); ft.textContent = 'states x(t) / outputs'; svg.appendChild(ft);
      const b4 = blocks[4]; wire(`M${b4.x - 18},${cy(b4)} H${b4.x - 1}`, 'is-dist', 'smc-ah-d'); label(b4.x - 2, cy(b4) - 9, 'δ', 'is-warm', 'end');
      label(cx(blocks[2]) + 6, blocks[2].y + blocks[2].h + 11, 'virtual control');
    }
    const dot = sv('circle', { r: 4, class: 'smc-dot', visibility: 'hidden' }); svg.appendChild(dot);
    dia = { route, len: route.getTotalLength(), blocks, dot, tall };
  }
  function drawDiagram(phase) {   // phase 0..1 along the route; <0 = static (all blocks lit, no dot)
    if (!dia) return;
    if (phase < 0) { dia.blocks.forEach((b) => b.g.classList.remove('is-hot')); dia.dot.setAttribute('visibility', 'hidden'); return; }
    const pt = dia.route.getPointAtLength(phase * dia.len);
    dia.dot.setAttribute('cx', pt.x); dia.dot.setAttribute('cy', pt.y); dia.dot.setAttribute('visibility', 'visible');
    for (const b of dia.blocks) b.g.classList.toggle('is-hot', pt.x >= b.x - 2 && pt.x <= b.x + b.w + 2 && pt.y >= b.y - 2 && pt.y <= b.y + b.h + 2);
  }

  // ---------- stage 4: equations ----------
  const s4 = card('4 · Key equations', 'sliding variable, super-twisting, gains', 'In the paper the surface uses only the integrator-chain error states (e₁ … e_q); the stable and virtually stabilised zero-dynamics states are left out. Δ bounds the rate of the lumped disturbance; the control is continuous, yet s and ṡ reach zero in finite time.');
  const eqs = h('div', 'smc-eqs'); s4.fig.replaceWith(eqs);
  const EQ = [
    ['Sliding variable (λ > 0)', 's = \\dot e + \\lambda e', 's = ė + λe'],
    ['Reduced-order surface (paper)', '\\sigma = K\\,e_{1} + e_{q}', 'σ = K e₁ + e_q'],
    ['Super-twisting control', '\\begin{aligned} u &= -k_1\\,|s|^{1/2}\\,\\mathrm{sign}(s) + v \\\\ \\dot v &= -k_2\\,\\mathrm{sign}(s) \\end{aligned}', 'u = −k₁|s|^{1/2} sign(s) + v,  v̇ = −k₂ sign(s)'],
    ['Gain condition', 'k_2 > 1.1\\,\\Delta, \\qquad k_1 > 1.5\\sqrt{\\Delta}', 'k₂ > 1.1Δ,  k₁ > 1.5√Δ'],
  ];
  const eqEls = EQ.map(([k, tex, plain]) => {
    const row = h('div', 'smc-eq'); row.appendChild(h('div', 'smc-eq-k', k));
    const m = h('div', 'smc-eq-m'); m.appendChild(h('span', 'smc-eq-fallback', plain)); row.appendChild(m); eqs.appendChild(row);
    return { row, m, tex };
  });
  loadKatex().then((katex) => { if (!katex || disposed) return; for (const e of eqEls) { try { katex.render(e.tex, e.m, { throwOnError: false, displayMode: true }); } catch (_) { /* keep fallback */ } } });

  // ---------- state ----------
  const cards = [s1.c, s2.c, s3.c, s4.c];
  let disposed = false, lastP = 0, active = 0, built = false;
  const t0 = performance.now();
  const mq = matchMedia('(max-width: 767px)');
  const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => resize()) : null;
  if (ro) { ro.observe(el); for (const c of [s1.c, s2.c, s3.c]) ro.observe(c); }   // cards change size when the featured card changes

  function resize() {
    if (disposed) return;
    buildDiagram(); drawCompare(); render(true);
  }
  function render(force) {
    const now = (performance.now() - t0) / 1000;
    // stage 1: trajectories grow over 5 s, hold 1.5 s, repeat
    if (reduced) { if (force) drawPhase(1); }
    else if (active === 0 || force) { const c = now % 6.5; drawPhase(clamp(c / 5, 0, 1)); }
    // stage 3: signal dot along the route (7 s loop)
    if (reduced) drawDiagram(-1); else if (active === 2 || force || zoom.isOpen()) drawDiagram((now % 7) / 7);
    // stage 4: highlight equations one at a time
    if (!reduced) { const k = Math.floor(now / 2.2) % eqEls.length; eqEls.forEach((e, i) => e.row.classList.toggle('is-hot', i === k)); }
  }
  function update(p) {
    p = clamp(p, 0, 1); lastP = p;
    if (!built) { built = true; readPalette(); buildDiagram(); drawCompare(); requestAnimationFrame(() => requestAnimationFrame(() => { if (!disposed) el.classList.add('smc-live'); })); }
    let a = 0;
    for (let i = 0; i < 4; i++) { const on = p >= REVEAL[i]; cards[i].classList.toggle('is-on', on); stepEls[i].classList.toggle('is-on', on); if (on) a = i; }
    active = a;
    grid.dataset.active = a;   // featured layout: the active card takes the top row (style.css)
    cards.forEach((c, i) => c.classList.toggle('is-active', i === a)); stepEls.forEach((s, i) => s.classList.toggle('is-active', i === a));
    // scroll-linked fade-in; on narrow screens only the active card is shown
    const narrow = mq.matches;
    for (let i = 0; i < 4; i++) {
      const f = clamp((p - REVEAL[i]) / FADE, 0, 1);
      cards[i].style.opacity = narrow ? (i === a ? String(f) : '0') : (i === 0 ? '' : String(f));
    }
    render(false);
  }
  function setTheme(theme, bg) { el.dataset.theme = theme || 'dark'; el.dataset.bg = bg || 'mars'; zoom.syncTheme(); readPalette(); if (built) { drawCompare(); render(true); } }
  function dispose() {
    disposed = true; zoom.dispose(); if (ro) ro.disconnect();
    cv2.removeEventListener('pointermove', onMove); el.replaceChildren(); el.classList.remove('smc-live');
  }
  autoOpen(zoom, 'smc', enlargeBtn, () => { if (!disposed && !built) update(lastP); return !disposed; });
  return { update, resize, setTheme, dispose, openZoom: () => zoom.open(enlargeBtn) };
}
