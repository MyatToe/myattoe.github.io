// Flight certificate: the picture. Draws onto a 2D canvas, in the visitor's browser only (no network, system fonts).
//
//   certificateText(record, name, { siteLabel, scene })   every word that appears on the certificate, as plain data
//                                                  (also used for the screen-reader text of the preview)
//   renderCertificate(canvas, { record, name, snapshot, scene, siteLabel, format, sceneCredit, focus, zoom })
//       format       'landscape' (1600 x 1000, default) or 'square' (1080 x 1080)
//       scene        'mars' | 'earth': the environment the picture shows (default: the first one the record names). It
//                    sets the label on the picture and the self-drawn backdrop; the sentence and the badges come from
//                    the record alone.
//       snapshot     optional picture of the live game view (canvas, ImageBitmap or loaded <img>); it is cropped to the
//                    scene window around `focus` ([0..1, 0..1], default the centre), `zoom` (1 to 3) enlarges it. Without
//                    it a self-drawn backdrop (Mars or Earth) and a generic flapping-wing silhouette are used.
//       sceneCredit  optional credit line for the snapshot (the caption of the scene that is shown)
//     returns the certificateText() object that was drawn.
//
// Honest by design: the label "ILLUSTRATIVE GAME", the foot line, no logo, seal, signature, crest or serial number,
// no university, lab or sponsor name. The name is drawn with fillText only (see text.js cleanName).
import { cleanName, fitText, wrapLines } from './text.js';
import { RING_COUNT, ringCount, totalTime, badges, environments, formatDay, formatTime, formatSpeed, formatHeight, dayOf } from './record.js';

export const SIZES = { landscape: [1600, 1000], square: [1080, 1080] };
export const DEFAULT_SITE = 'myattoe.github.io';
export const GUEST = 'Guest pilot';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Myanmar Text", "Noto Sans Myanmar", sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, "Roboto Mono", Menlo, monospace';
const COL = { bg: '#090e15', line: 'rgba(138, 165, 198, 0.30)', text: '#eef3fa', dim: '#9db4cd', accent: '#6aa9ea', accentDeep: '#1f4e79' };

const SENTENCES = {
  mars: 'who flew the flapping-wing vehicle over an illustrative Mars landscape.',
  earth: 'who flew the flapping-wing vehicle over an illustrative Earth landscape.',
  both: 'who flew the flapping-wing vehicle over illustrative Mars and Earth landscapes.',
};
export function certificateText(record, name = '', { siteLabel = DEFAULT_SITE, today = new Date(), scene } = {}) {
  const earned = badges(record).map((b) => b.label), flown = environments(record);
  const shown = scene === 'earth' || scene === 'mars' ? scene : flown[0];
  return {
    label: 'ILLUSTRATIVE GAME',
    heading: 'Flight certificate',
    intro: 'This playful souvenir goes to',
    name: cleanName(name) || GUEST,
    sentence: SENTENCES[flown.length === 2 ? 'both' : flown[0]],
    stats: [['RINGS', `${ringCount(record)} / ${RING_COUNT}`], ['FLIGHT TIME', formatTime(totalTime(record))],
      ['TOP SPEED', formatSpeed(record.topSpeed)], ['MAX HEIGHT', formatHeight(record.maxHeight)]],
    modesLabel: 'WHAT WAS FLOWN',
    badges: earned.length ? earned : ['A short flight, less than 20 s in any one mode or place'],
    date: formatDay(record.day) || formatDay(dayOf(today)),
    scene: shown,
    sceneLabel: shown === 'earth' ? 'ILLUSTRATIVE EARTH SCENE' : 'ILLUSTRATIVE MARS SCENE',
    foot: 'An illustrative browser game by Myat Toe — not the flight dynamics of the real vehicle',
    site: cleanName(String(siteLabel), 60) || DEFAULT_SITE,
  };
}

// The same words as one readable paragraph list (text alternative of the picture).
export function certificateLines(t) {
  return [`${t.heading}. ${t.label.charAt(0) + t.label.slice(1).toLowerCase()}.`, `${t.intro} ${t.name}, ${t.sentence}`,
    t.stats.map(([k, v]) => `${k.charAt(0) + k.slice(1).toLowerCase()}: ${v}`).join('. ') + '.',
    `What was flown: ${t.badges.join('; ')}.`, `Date: ${t.date}.`, `${t.foot}. ${t.site}`];
}

// ---------------------------------------------------------------- layouts (px in the picture's own coordinates)
const LAYOUT = {
  landscape: { inset: 24, scene: { x: 664, y: 56, w: 880, h: 800 }, col: { x: 72, y: 56, w: 528 }, headLines: ['Flight', 'certificate'], head: 88,
    gapHead: 30, gapBar: 26, gapIntro: 46, intro: 22, gapName: 62, name: 54, nameMin: 20, gapSent: 46, sent: 23, sentLead: 31, gapRule: 28,
    statCols: 2, statLabel: 13, statValue: 32, gapStatLabel: 30, gapStatValue: 37, gapStatRow: 12, gapModes: 46, chip: 15, chipH: 34, chipGap: 8,
    footRule: 884, footBase: 928, foot: 18, site: 20 },
  square: { inset: 20, scene: { x: 48, y: 48, w: 984, h: 400 }, col: { x: 64, y: 472, w: 952 }, headLines: ['Flight certificate'], head: 70,
    gapHead: 18, gapBar: 20, gapIntro: 38, intro: 20, gapName: 54, name: 46, nameMin: 20, gapSent: 40, sent: 21, sentLead: 28, gapRule: 24,
    statCols: 4, statLabel: 12, statValue: 28, gapStatLabel: 28, gapStatValue: 34, gapStatRow: 10, gapModes: 40, chip: 14, chipH: 32, chipGap: 8,
    footRule: 978, footBase: 1016, foot: 16, site: 18 },
};

const font = (ctx, weight, size, family = SANS) => { ctx.font = `${weight} ${size}px ${family}`; };
const measurer = (ctx, weight, family = SANS) => (text, size) => { font(ctx, weight, size, family); return ctx.measureText(text).width; };

// Capitals with letter spacing (ASCII labels only), drawn one character at a time so it works in every browser.
function spacedWidth(ctx, text, spacing) { let w = 0; for (const ch of text) w += ctx.measureText(ch).width + spacing; return w - spacing; }
function spaced(ctx, text, x, y, spacing, align = 'left') {
  let cx = align === 'right' ? x - spacedWidth(ctx, text, spacing) : x;
  ctx.textAlign = 'left';
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
}
const hline = (ctx, x, y, w, color = COL.line) => { ctx.fillStyle = color; ctx.fillRect(x, Math.round(y), w, 1); };

// ---------------------------------------------------------------- the Mars window
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function ridge(ctx, w, h, base, amp, seed, color) {
  const r = rng(seed), p = [r() * 6, r() * 6, r() * 6], f = [1.3 + r(), 3.1 + r() * 2, 7 + r() * 5];
  ctx.beginPath(); ctx.moveTo(0, h);
  for (let i = 0; i <= 96; i++) {
    const u = i / 96;
    const y = base - amp * (0.55 * Math.sin(u * f[0] * Math.PI + p[0]) + 0.3 * Math.sin(u * f[1] * Math.PI + p[1]) + 0.15 * Math.sin(u * f[2] * Math.PI + p[2]) + 0.4);
    ctx.lineTo(u * w, y);
  }
  ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}

function rock(ctx, x, y, s, r) {
  ctx.fillStyle = 'rgba(40, 18, 8, 0.35)';
  ctx.beginPath(); ctx.ellipse(x + s * 0.25, y + s * 0.05, s * 1.25, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  const pts = [];
  for (let i = 0; i < 7; i++) { const a = Math.PI + (i / 6) * Math.PI, k = 0.78 + r() * 0.3; pts.push([x + Math.cos(a) * s * k, y + Math.sin(a) * s * 0.72 * k]); }
  const path = (list) => { ctx.beginPath(); list.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); };
  path(pts); ctx.fillStyle = '#4b2817'; ctx.fill();
  path([pts[0], pts[1], pts[2], pts[3], [x - s * 0.05, y - s * 0.2], [x - s * 0.5, y]]); ctx.fillStyle = '#8a5030'; ctx.fill();   // lit side
}

function ring(ctx, x, y, rx, ry, lw, col = ['rgba(96, 170, 255, 0.22)', '#4f9df0', 'rgba(214, 235, 255, 0.9)']) {
  ctx.save();
  ctx.lineWidth = lw * 2.6; ctx.strokeStyle = col[0];
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = lw; ctx.strokeStyle = col[1];
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = lw * 0.3; ctx.strokeStyle = col[2];
  ctx.beginPath(); ctx.ellipse(x - lw * 0.15, y - lw * 0.15, rx, ry, 0, Math.PI * 0.95, Math.PI * 1.75); ctx.stroke();
  ctx.restore();
}

// A generic flapping-wing vehicle: a slim upright frame and two wings. Not a drawing of the real vehicle.
function vehicle(ctx, cx, cy, u) {
  const wing = (side, lift, alpha) => {
    ctx.save(); ctx.translate(cx + side * 0.06 * u, cy - 0.6 * u); ctx.scale(side, 1); ctx.rotate(-lift);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1.08 * u, -0.08 * u);
    ctx.bezierCurveTo(1.16 * u, 0.12 * u, 0.98 * u, 0.44 * u, 0.56 * u, 0.5 * u);
    ctx.bezierCurveTo(0.3 * u, 0.54 * u, 0.08 * u, 0.42 * u, 0, 0.2 * u); ctx.closePath();
    ctx.fillStyle = `rgba(244, 248, 253, ${alpha})`; ctx.fill();
    ctx.lineWidth = Math.max(1, u * 0.012); ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.5)})`; ctx.stroke();
    ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(16, 22, 31, ${Math.min(1, alpha * 2)})`;
    ctx.lineWidth = u * 0.034; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1.08 * u, -0.08 * u); ctx.stroke();           // leading edge
    ctx.lineWidth = u * 0.014; ctx.beginPath(); ctx.moveTo(0, 0.02 * u); ctx.lineTo(0.6 * u, 0.48 * u); ctx.stroke();       // root vein
    ctx.restore();
  };
  wing(-1, 0.52, 0.13); wing(1, 0.52, 0.13);                                       // an earlier stroke position, faint
  wing(-1, 0.14, 0.66); wing(1, 0.14, 0.66);
  ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const bar = (x1, y1, x2, y2, lw, color = '#121922') => { ctx.strokeStyle = color; ctx.lineWidth = lw * u; ctx.beginPath(); ctx.moveTo(x1 * u, y1 * u); ctx.lineTo(x2 * u, y2 * u); ctx.stroke(); };
  bar(-0.12, -0.6, -0.07, 0.42, 0.04); bar(0.12, -0.6, 0.07, 0.42, 0.04);          // slim upright frame
  bar(-0.1, -0.1, 0.1, -0.1, 0.03); bar(-0.2, 0.44, 0.2, 0.44, 0.045);             // cross member and foot
  ctx.fillStyle = '#121922'; roundRect(ctx, -0.18 * u, -0.72 * u, 0.36 * u, 0.2 * u, 0.04 * u); ctx.fill();     // top block
  ctx.fillStyle = '#1b2532'; roundRect(ctx, -0.06 * u, -0.5 * u, 0.12 * u, 0.3 * u, 0.03 * u); ctx.fill();      // body
  bar(-0.115, -0.58, -0.068, 0.4, 0.012, 'rgba(160, 190, 225, 0.55)');             // light on the left edge
  ctx.restore();
}

function proceduralMars(ctx, w, h) {
  const hz = h * 0.6;
  const sky = ctx.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#8f5632'); sky.addColorStop(0.55, '#c88c5c'); sky.addColorStop(1, '#ecc79d');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hz + 2);
  const sx = w * 0.2, sy = h * 0.2, sr = Math.min(w, h) * 0.03;
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 7);
  glow.addColorStop(0, 'rgba(255, 244, 226, 0.75)'); glow.addColorStop(0.2, 'rgba(255, 232, 200, 0.28)'); glow.addColorStop(1, 'rgba(255, 232, 200, 0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, hz);
  ctx.fillStyle = '#fff6e8'; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
  ridge(ctx, w, h, hz - h * 0.02, h * 0.11, 11, '#cf9a6c');
  ridge(ctx, w, h, hz + h * 0.015, h * 0.075, 23, '#b47a4c');
  ridge(ctx, w, h, hz + h * 0.05, h * 0.05, 37, '#9a5f38');
  const gr = ctx.createLinearGradient(0, hz + h * 0.04, 0, h);
  gr.addColorStop(0, '#a4663c'); gr.addColorStop(1, '#5a2c17');
  ctx.fillStyle = gr; ctx.fillRect(0, hz + h * 0.06, w, h);
  const r = rng(5);
  ctx.strokeStyle = 'rgba(60, 26, 10, 0.16)';                                       // dune lines, closer = wider apart
  for (let i = 1; i <= 9; i++) {
    const k = i / 9, y = hz + h * 0.07 + (h - hz) * 0.93 * k * k, a = h * 0.012 * (0.4 + k), ph = r() * 6;
    ctx.lineWidth = 1 + k * 2; ctx.beginPath();
    for (let j = 0; j <= 40; j++) { const x = (j / 40) * w, yy = y + a * Math.sin(j * 0.5 + ph); if (j) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); }
    ctx.stroke();
  }
  const s = Math.min(w, h);
  for (const [x, y, k] of [[0.08, 0.7, 0.03], [0.93, 0.68, 0.024], [0.6, 0.66, 0.014], [0.3, 0.665, 0.012], [0.86, 0.9, 0.085], [0.13, 0.93, 0.06], [0.52, 0.97, 0.035]]) rock(ctx, x * w, y * h, k * s * 1.4, r);
  const u = Math.min(w * 0.15, h * 0.23), vx = w * 0.38, vy = h * 0.43, gy = hz + (h - hz) * 0.42;
  ring(ctx, w * 0.77, h * 0.4, u * 0.66, u * 1.2, u * 0.11);
  ctx.save(); ctx.translate(vx, gy); ctx.scale(1, 0.18);                              // soft shadow on the ground below the vehicle
  const sh = ctx.createRadialGradient(0, 0, u * 0.1, 0, 0, u * 0.9);
  sh.addColorStop(0, 'rgba(40, 18, 8, 0.5)'); sh.addColorStop(1, 'rgba(40, 18, 8, 0)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, u * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  vehicle(ctx, vx, vy, u);
}

// Self-drawn Earth backdrop: sky, soft clouds, hills, a meadow with a small lake and a few trees. Not a real place.
function proceduralEarth(ctx, w, h) {
  const hz = h * 0.56, r = rng(9), s = Math.min(w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#3f84d6'); sky.addColorStop(0.6, '#8fc3ee'); sky.addColorStop(1, '#d3eaf8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hz + 2);
  const sx = w * 0.2, sy = h * 0.17, sr = s * 0.035;
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 6);
  glow.addColorStop(0, 'rgba(255, 252, 235, 0.85)'); glow.addColorStop(0.25, 'rgba(255, 250, 225, 0.3)'); glow.addColorStop(1, 'rgba(255, 250, 225, 0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, hz);
  ctx.fillStyle = '#fffbea'; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
  for (const [cx, cy, cs] of [[0.62, 0.14, 1], [0.9, 0.27, 0.75], [0.36, 0.3, 0.6], [0.08, 0.36, 0.55]]) {           // soft clouds
    for (let i = 0; i < 7; i++) {
      const px = cx * w + (r() - 0.5) * s * 0.2 * cs, py = cy * h + (r() - 0.5) * s * 0.035 * cs, pr = s * (0.035 + r() * 0.04) * cs;
      const g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.8)'); g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    }
  }
  ridge(ctx, w, h, hz - h * 0.015, h * 0.12, 41, '#9dbfd0');
  ridge(ctx, w, h, hz + h * 0.02, h * 0.085, 53, '#6fa27a');
  ridge(ctx, w, h, hz + h * 0.055, h * 0.05, 67, '#4f8c4c');
  const gr = ctx.createLinearGradient(0, hz + h * 0.04, 0, h);
  gr.addColorStop(0, '#6aa847'); gr.addColorStop(1, '#3d7a34');
  ctx.fillStyle = gr; ctx.fillRect(0, hz + h * 0.065, w, h);
  ctx.fillStyle = '#d9c990'; ctx.beginPath(); ctx.ellipse(w * 0.76, h * 0.735, w * 0.3, h * 0.05, -0.04, 0, Math.PI * 2); ctx.fill();   // shore
  const lake = ctx.createLinearGradient(0, h * 0.69, 0, h * 0.78);
  lake.addColorStop(0, '#7fbfe6'); lake.addColorStop(1, '#3b86b8');
  ctx.fillStyle = lake; ctx.beginPath(); ctx.ellipse(w * 0.76, h * 0.735, w * 0.28, h * 0.04, -0.04, 0, Math.PI * 2); ctx.fill();
  const tree = (x, y, k, round) => {
    ctx.fillStyle = 'rgba(20, 50, 20, 0.28)'; ctx.beginPath(); ctx.ellipse(x + k * 0.5, y, k * 0.9, k * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4a31'; ctx.fillRect(x - k * 0.07, y - k * 0.55, k * 0.14, k * 0.55);
    if (round) {
      ctx.fillStyle = '#3f7f38'; ctx.beginPath(); ctx.arc(x, y - k * 1.05, k * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6aa646'; ctx.beginPath(); ctx.arc(x - k * 0.16, y - k * 1.2, k * 0.42, 0, Math.PI * 2); ctx.fill();
    } else for (let i = 0; i < 3; i++) {
      const b = y - k * (0.4 + i * 0.5), half = k * (0.55 - i * 0.13);
      ctx.fillStyle = i % 2 ? '#3d8246' : '#2f6b3c'; ctx.beginPath(); ctx.moveTo(x - half, b); ctx.lineTo(x + half, b); ctx.lineTo(x, b - k * 0.85); ctx.closePath(); ctx.fill();
    }
  };
  for (const [x, y, k, round] of [[0.07, 0.69, 0.05, 0], [0.15, 0.675, 0.04, 0], [0.5, 0.665, 0.035, 1], [0.95, 0.67, 0.045, 0], [0.1, 0.9, 0.13, 1], [0.93, 0.93, 0.15, 0]]) tree(x * w, y * h, k * s * 1.4, round);
  ctx.strokeStyle = 'rgba(30, 70, 25, 0.16)';                                         // mown lines, closer = wider apart
  for (let i = 1; i <= 7; i++) {
    const k = i / 7, y = hz + h * 0.2 + (h - hz) * 0.8 * k * k, a = h * 0.008 * (0.4 + k), ph = r() * 6;
    ctx.lineWidth = 1 + k * 2; ctx.beginPath();
    for (let j = 0; j <= 40; j++) { const x = (j / 40) * w, yy = y + a * Math.sin(j * 0.45 + ph); if (j) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); }
    ctx.stroke();
  }
  const u = Math.min(w * 0.15, h * 0.23), vx = w * 0.38, vy = h * 0.43, gy = hz + (h - hz) * 0.5;
  ring(ctx, w * 0.77, h * 0.4, u * 0.66, u * 1.2, u * 0.11, ['rgba(255, 176, 60, 0.25)', '#f59a1f', 'rgba(255, 236, 196, 0.9)']);
  ctx.save(); ctx.translate(vx, gy); ctx.scale(1, 0.18);
  const sh = ctx.createRadialGradient(0, 0, u * 0.1, 0, 0, u * 0.9);
  sh.addColorStop(0, 'rgba(15, 45, 15, 0.45)'); sh.addColorStop(1, 'rgba(15, 45, 15, 0)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, u * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  vehicle(ctx, vx, vy, u);
}

function drawScene(ctx, box, snapshot, focus, zoom, t, credit) {
  const { x, y, w, h } = box;
  ctx.save();
  roundRect(ctx, x, y, w, h, 6); ctx.clip();
  ctx.translate(x, y);
  let drawn = false;
  if (snapshot) {
    try {
      const sw = snapshot.naturalWidth || snapshot.videoWidth || snapshot.width, sh = snapshot.naturalHeight || snapshot.videoHeight || snapshot.height;
      if (sw > 8 && sh > 8) {
        const scale = Math.max(w / sw, h / sh) * zoom, cw = w / scale, ch = h / scale;
        const fx = Math.min(1, Math.max(0, focus[0])), fy = Math.min(1, Math.max(0, focus[1]));
        const cx = Math.min(sw - cw, Math.max(0, sw * fx - cw / 2)), cy = Math.min(sh - ch, Math.max(0, sh * fy - ch / 2));
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(snapshot, cx, cy, cw, ch, 0, 0, w, h);
        drawn = true;
      }
    } catch (e) { drawn = false; }                    // a picture that cannot be drawn: use the self-drawn scene
  }
  if (!drawn) (t.scene === 'earth' ? proceduralEarth : proceduralMars)(ctx, w, h);
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  top.addColorStop(0, 'rgba(9, 14, 21, 0.5)'); top.addColorStop(1, 'rgba(9, 14, 21, 0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, w, h * 0.22);
  const bot = ctx.createLinearGradient(0, h * 0.8, 0, h);
  bot.addColorStop(0, 'rgba(9, 14, 21, 0)'); bot.addColorStop(1, 'rgba(9, 14, 21, 0.55)');
  ctx.fillStyle = bot; ctx.fillRect(0, h * 0.8, w, h * 0.2);
  ctx.textBaseline = 'alphabetic';
  font(ctx, 700, 13, MONO); ctx.fillStyle = 'rgba(244, 236, 226, 0.92)';
  spaced(ctx, t.sceneLabel, 20, 34, 1.6);
  if (drawn && credit) {
    const c = fitText(measurer(ctx, 400), credit, w - 40, { max: 13, min: 10, step: 1 });
    font(ctx, 400, c.size); ctx.fillStyle = 'rgba(244, 236, 226, 0.85)'; ctx.textAlign = 'left'; ctx.fillText(c.text, 20, h - 16);
  }
  ctx.restore();
  ctx.save(); roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 6); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(190, 210, 235, 0.38)'; ctx.stroke(); ctx.restore();
}

// ---------------------------------------------------------------- the whole certificate
export function renderCertificate(canvas, { record, name = '', snapshot = null, scene, siteLabel = DEFAULT_SITE, format = 'landscape', sceneCredit = '', focus = [0.5, 0.5], zoom = 1, today, festive = false } = {}) {
  const key = format === 'square' ? 'square' : 'landscape', L = LAYOUT[key], [W, H] = SIZES[key];
  const t = certificateText(record, name, { siteLabel, today, scene });
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 1; ctx.strokeStyle = COL.line; ctx.strokeRect(L.inset + 0.5, L.inset + 0.5, W - 2 * L.inset - 1, H - 2 * L.inset - 1);

  drawScene(ctx, L.scene, snapshot, Array.isArray(focus) && focus.length === 2 && focus.every(Number.isFinite) ? focus : [0.5, 0.5],
    Number.isFinite(zoom) ? Math.min(3, Math.max(1, zoom)) : 1, t, cleanName(String(sceneCredit), 160));

  const { x, w } = L.col, right = x + w;
  let y = L.col.y;
  // label and date
  font(ctx, 700, 14, MONO);
  const lw = spacedWidth(ctx, t.label, 2.2);
  ctx.strokeStyle = COL.accent; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, lw + 24, 29);
  ctx.fillStyle = COL.accent; spaced(ctx, t.label, x + 12.5, y + 20, 2.2);
  font(ctx, 500, 15, MONO); ctx.fillStyle = COL.dim; ctx.textAlign = 'right'; ctx.fillText(t.date, right, y + 20); ctx.textAlign = 'left';
  y += 30 + L.gapHead;
  // heading
  const head = Math.min(...L.headLines.map((l) => fitText(measurer(ctx, 800), l, w, { max: L.head, min: 40 }).size));
  font(ctx, 800, head); ctx.fillStyle = COL.text;
  for (const l of L.headLines) { ctx.fillText(l, x - head * 0.04, y + head * 0.82); y += head; }
  y += L.gapBar; ctx.fillStyle = COL.accent; ctx.fillRect(x, y, 64, 4); y += 4;
  // who
  y += L.gapIntro; font(ctx, 400, L.intro); ctx.fillStyle = COL.dim; ctx.fillText(t.intro, x, y);
  y += L.gapName;
  const nm = fitText(measurer(ctx, 700), t.name, w, { max: L.name, min: L.nameMin });
  font(ctx, 700, nm.size);
  let size = nm.size;
  const m = ctx.measureText(nm.text), up = L.gapName - 16, below = L.gapSent - L.sent - 7;                 // room above and below the baseline
  const over = Math.max((m.actualBoundingBoxAscent || 0) / up, (m.actualBoundingBoxDescent || 0) / below);
  if (over > 1) { size = Math.max(12, Math.floor(size / over)); font(ctx, 700, size); }                   // tall scripts stay inside their band
  ctx.save(); ctx.beginPath(); ctx.rect(x - 4, y - up - 2, w + 8, up + below + 4); ctx.clip();
  ctx.fillStyle = COL.text; ctx.fillText(nm.text, x, y); ctx.restore();
  y += L.gapSent;
  font(ctx, 400, L.sent); ctx.fillStyle = COL.text;
  const lines = wrapLines(measurer(ctx, 400), t.sentence, w, L.sent, 2);
  lines.forEach((l, i) => { font(ctx, 400, L.sent); ctx.fillText(l, x, y + i * L.sentLead); });
  y += (lines.length - 1) * L.sentLead + L.gapRule;
  hline(ctx, x, y, w);
  // the record
  const cw = w / L.statCols;
  for (let i = 0; i < t.stats.length; i += L.statCols) {
    const ly = y + L.gapStatLabel, vy = ly + L.gapStatValue;
    t.stats.slice(i, i + L.statCols).forEach(([k, v], j) => {
      font(ctx, 700, L.statLabel, MONO); ctx.fillStyle = COL.dim; spaced(ctx, k, x + j * cw, ly, 1.4);
      const f = fitText(measurer(ctx, 700), v, cw - 16, { max: L.statValue, min: 16 });
      font(ctx, 700, f.size); ctx.fillStyle = COL.text; ctx.fillText(f.text, x + j * cw, vy);
    });
    y = vy + L.gapStatRow;
  }
  // modes
  y += L.gapModes - L.gapStatRow;
  font(ctx, 700, L.statLabel, MONO); ctx.fillStyle = COL.dim; spaced(ctx, t.modesLabel, x, y, 1.4);
  y += 14;
  let cx = x;
  for (const b of t.badges) {
    const f = fitText(measurer(ctx, 500), b, w - 44, { max: L.chip, min: 11, step: 1 });
    font(ctx, 500, f.size);
    const bw = ctx.measureText(f.text).width + 44;
    if (cx > x && cx + bw > right) { cx = x; y += L.chipH + L.chipGap; }
    roundRect(ctx, cx + 0.5, y + 0.5, bw - 1, L.chipH - 1, (L.chipH - 1) / 2);
    ctx.fillStyle = 'rgba(31, 78, 121, 0.38)'; ctx.fill(); ctx.strokeStyle = 'rgba(106, 169, 234, 0.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = COL.accent; ctx.beginPath(); ctx.arc(cx + 17, y + L.chipH / 2, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COL.text; ctx.fillText(f.text, cx + 29, y + L.chipH / 2 + f.size * 0.35);
    cx += bw + L.chipGap;
  }
  // foot
  const fx = L.col.x, fr = L.scene.x + L.scene.w;
  hline(ctx, fx, L.footRule, fr - fx);
  const site = fitText(measurer(ctx, 700), t.site, (fr - fx) * 0.4, { max: L.site, min: 12 });
  font(ctx, 700, site.size); const sw = ctx.measureText(site.text).width;
  ctx.fillStyle = COL.accent; ctx.textAlign = 'right'; ctx.fillText(site.text, fr, L.footBase); ctx.textAlign = 'left';
  const foot = fitText(measurer(ctx, 400), t.foot, fr - fx - sw - 32, { max: L.foot, min: 11, step: 1 });
  font(ctx, 400, foot.size); ctx.fillStyle = COL.dim; ctx.fillText(foot.text, fx, L.footBase);
  if (festive === true) festiveBorder(ctx, W, H, L.inset);
  ctx.restore();
  return t;
}

// Christmas theme (shared switch, lib/festive.js): a thin red and green dashed border just inside the frame, gold dots in the corners.
function festiveBorder(ctx, W, H, inset) {
  const o = inset + 7, w = W - 2 * o, h = H - 2 * o;
  ctx.save(); ctx.lineWidth = 4; ctx.setLineDash([22, 22]);
  ctx.strokeStyle = '#d8261f'; ctx.strokeRect(o, o, w, h);
  ctx.lineDashOffset = -22; ctx.strokeStyle = '#1f9d4a'; ctx.strokeRect(o, o, w, h);
  ctx.setLineDash([]); ctx.fillStyle = '#ffc83a';
  for (const [cx, cy] of [[o, o], [o + w, o], [o, o + h], [o + w, o + h]]) { ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
