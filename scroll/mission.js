// Mission-control inset for the Mars background (vehicle sections only): a small console window that "monitors" the
// vehicle. Purely decorative (aria-hidden) and illustrative. It shows what an Earth ground station could honestly show:
// attitude stabilisation runs ONBOARD (the Earth–Mars light delay, 3–22 min one way, rules out stick control from Earth);
// mission control only uplinks high-level commands (hover, waypoint).
//
// Driven from scroll/main.js:
//   update({ alpha, dt, mobile, obstacles })  every frame. alpha 0..1 = how much the frame should show (0 in Studio
//       mode or outside #s-vehicle / #s-closing); obstacles = viewport rects {l,t,r,b} of visible text panels etc.
//   renderPip()  before the main render: renders the chase camera into a corner of the shared WebGL canvas at low
//       resolution (about 15 fps) and copies it into the inset's own 2D canvas. Does nothing while the frame is hidden.
// Data: roll/pitch/altitude are read from the vehicle group (the same rotations main.js animates); the wingbeat trace
// follows the shared phase clock window.__fwmavClock. Text is written with textContent only.
export function createMission({ THREE, renderer, scene, vehicle, groundY, reduce, flapHz = 1.4 }) {
  const el = document.getElementById('mc');
  if (!el) return { update() {}, renderPip() {} };
  const $ = (s) => el.querySelector(s);
  const out = {}; el.querySelectorAll('[data-mc]').forEach((n) => { out[n.dataset.mc] = n; });
  const adi = $('.mc-adi'), trace = $('.mc-trace'), pip = $('.mc-pip');
  const DPR = Math.min(devicePixelRatio || 1, 2);
  const R2D = 180 / Math.PI;

  // 2D canvases at device resolution (the chase camera stays deliberately low-res: about 1x CSS pixels)
  const setup = (c, w, h, dpr) => { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g; };
  const gA = setup(adi, 78, 78, DPR), gT = setup(trace, 150, 14, DPR);
  const PIP_W = 120, PIP_H = 78, PIP_S = Math.min(DPR, 1.25);
  pip.width = Math.round(PIP_W * PIP_S); pip.height = Math.round(PIP_H * PIP_S);
  const gP = pip.getContext('2d', { alpha: false });
  const cam = el.querySelector('.mc-cam');

  // chase camera: low, behind-right of the vehicle, looking slightly up so the Mars horizon is in frame
  const pipCam = new THREE.PerspectiveCamera(30, PIP_W / PIP_H, 0.5, 6000);
  const look = new THREE.Vector3(0, 0.4, 0), size = new THREE.Vector2();

  let filled = false, shown = 0, corner = '', want = '', on = false, sizeKey = '', fw = 300, fh = 196, camOn = true, lastPip = -1e9, tText = 0, tDraw = 0;
  const hist = new Float32Array(150); let hi = 0;
  const now = () => performance.now();

  // ---------- attitude indicator (artificial horizon), deg ----------
  function drawAdi(roll, pitch) {
    const g = gA, c = 39, r = 37, k = 3.2;   // k: px per degree of pitch (the hover motion is only a few degrees)
    g.clearRect(0, 0, 78, 78);
    g.save(); g.beginPath(); g.arc(c, c, r, 0, 2 * Math.PI); g.clip();
    g.translate(c, c); g.rotate(-roll / R2D); g.translate(0, pitch * k);
    g.fillStyle = '#2f6596'; g.fillRect(-80, -160, 160, 160);   // sky
    g.fillStyle = '#7b4a2b'; g.fillRect(-80, 0, 160, 160);       // ground
    g.strokeStyle = '#f1f5fa'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-80, 0); g.lineTo(80, 0); g.stroke();
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(241, 245, 250, 0.8)';
    for (const d of [-10, -5, 5, 10]) { const w = Math.abs(d) === 10 ? 12 : 7; g.beginPath(); g.moveTo(-w, -d * k); g.lineTo(w, -d * k); g.stroke(); }
    g.restore();
    // bezel, roll scale and pointer
    g.strokeStyle = '#46607e'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, r, 0, 2 * Math.PI); g.stroke();
    g.strokeStyle = 'rgba(230, 238, 248, 0.85)'; g.lineWidth = 1;
    for (const d of [-30, -20, -10, 0, 10, 20, 30]) {
      const a = (d - 90) / R2D, l = d === 0 ? 6 : 4;
      g.beginPath(); g.moveTo(c + (r - 1) * Math.cos(a), c + (r - 1) * Math.sin(a)); g.lineTo(c + (r - 1 - l) * Math.cos(a), c + (r - 1 - l) * Math.sin(a)); g.stroke();
    }
    g.save(); g.translate(c, c); g.rotate(-roll / R2D); g.fillStyle = '#f2b45c';
    g.beginPath(); g.moveTo(0, -r + 8); g.lineTo(-3, -r + 13); g.lineTo(3, -r + 13); g.closePath(); g.fill(); g.restore();
    // fixed aircraft symbol
    g.strokeStyle = '#f2b45c'; g.lineWidth = 2; g.beginPath();
    g.moveTo(c - 20, c); g.lineTo(c - 8, c); g.lineTo(c - 4, c + 4); g.moveTo(c + 20, c); g.lineTo(c + 8, c); g.lineTo(c + 4, c + 4); g.stroke();
    g.fillStyle = '#f2b45c'; g.fillRect(c - 1, c - 1, 2, 2);
  }

  // ---------- wingbeat trace (stroke angle, normalised), newest sample at the right ----------
  function drawTrace() {
    const g = gT, n = hist.length;
    g.clearRect(0, 0, 150, 14);
    g.strokeStyle = 'rgba(120, 150, 185, 0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 7); g.lineTo(150, 7); g.stroke();
    g.strokeStyle = '#3fd47e'; g.lineWidth = 1.2; g.beginPath();
    for (let i = 0; i < n; i++) { const v = hist[(hi + i) % n], x = (i / (n - 1)) * 150, y = 7 - v * 5.5; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }

  const fmt = (d) => (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1) + '°';
  const set = (n, t) => { if (n && n.textContent !== t) n.textContent = t; };

  // rect of the frame at a corner (CSS px), from its current size
  function rectAt(c, w, h, mobile) {
    const m = 16;
    if (mobile) return { l: 8, t: 9, r: 8 + w, b: 9 + h };
    if (c === 'tl') return { l: m, t: m, r: m + w, b: m + h };
    if (c === 'tr') return { l: innerWidth - m - w, t: 58, r: innerWidth - m, b: 58 + h };
    return { l: m, t: innerHeight - m - h, r: m + w, b: innerHeight - m };
  }
  const hit = (a, b, pad) => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;

  function update({ alpha, dt, mobile, obstacles }) {
    // pick the first corner that does not cover a visible text panel (none on a phone without room: hide)
    let target = alpha;
    if (alpha > 0.001) {
      if (sizeKey !== innerWidth + 'x' + innerHeight) { sizeKey = innerWidth + 'x' + innerHeight; fw = el.offsetWidth; fh = el.offsetHeight; camOn = cam.offsetParent !== null; }
      const w = fw, h = fh;
      const corners = mobile ? ['bl'] : ['bl', 'tl', 'tr'];
      want = corners.find((c) => !obstacles.some((o) => hit(rectAt(c, w, h, mobile), o, 12))) || '';
      if (!want) target = 0;
      else if (want !== corner) { if (shown < 0.02 || !corner) { el.classList.remove('bl', 'tl', 'tr'); el.classList.add(want); corner = want; } else target = 0; }
    }
    shown += (target - shown) * Math.min(1, dt * 6);
    if (Math.abs(target - shown) < 0.004) shown = target;
    const vis = shown > 0.004;
    if (vis !== on) { on = vis; el.classList.toggle('on', vis); }
    el.style.opacity = vis ? shown.toFixed(3) : '0';
    if (!vis) { filled = false; return; }

    const clk = window.__fwmavClock || { phase: 0 };
    const t = now();
    // wingbeat samples at a fixed rate (~37 Hz); with reduced motion a static trace
    if (reduce) { if (!hist.static) { for (let i = 0; i < hist.length; i++) hist[i] = Math.sin((2 * Math.PI * i) / 30); hist.static = true; } }
    else if (!filled) {   // on (re)appearing: back-fill the trace from the clock so it starts full
      filled = true; tDraw = 0;
      for (let i = 0; i < hist.length; i++) hist[(hi + i) % hist.length] = Math.sin(2 * Math.PI * (clk.phase - (hist.length - 1 - i) * 0.0334 * flapHz));
    } else if (t - tDraw >= 27) { hist[hi] = Math.sin(2 * Math.PI * clk.phase); hi = (hi + 1) % hist.length; }
    if (t - tDraw >= 27 || tDraw === 0) {   // canvases at ~30 fps
      tDraw = t;
      const roll = vehicle.rotation.z * R2D, pitch = vehicle.rotation.x * R2D;
      drawAdi(roll, pitch); drawTrace();
      if (t - tText >= 100) {   // text at 10 Hz
        tText = t;
        set(out.roll, fmt(roll)); set(out.pitch, fmt(pitch));
        set(out.alt, ((vehicle.position.y - groundY) / 100).toFixed(3) + ' m');
      }
    }
  }

  // chase camera into the bottom-left corner of the shared canvas, then copied into the inset (same frame, so the
  // drawing buffer is still valid). Shadows are not recomputed for this small view.
  function renderPip() {
    if (!on || shown < 0.05 || !camOn) return;
    const t = now();
    if (t - lastPip < 66 && lastPip > 0) return;   // ~15 fps
    lastPip = t;
    const pr = renderer.getPixelRatio(), w = pip.width, h = pip.height, cvs = renderer.domElement;
    const tt = (window.__fwmavClock && window.__fwmavClock.time) || 0, az = (145 + (reduce ? 0 : 8 * Math.sin(tt * 0.15))) * Math.PI / 180, el_ = 9 * Math.PI / 180, dist = 25;
    pipCam.position.set(dist * Math.cos(el_) * Math.sin(az), 0.4 + dist * Math.sin(el_), dist * Math.cos(el_) * Math.cos(az));
    pipCam.lookAt(look); pipCam.updateProjectionMatrix();
    renderer.getSize(size);
    const au = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, w / pr, h / pr); renderer.setScissor(0, 0, w / pr, h / pr);
    renderer.render(scene, pipCam);
    gP.drawImage(cvs, 0, cvs.height - h, w, h, 0, 0, w, h);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.shadowMap.autoUpdate = au;
  }

  return { update, renderPip, get visible() { return on; } };
}
