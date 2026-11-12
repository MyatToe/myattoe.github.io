// Live 3D view of the flapping-wing vehicle. Loaded only by fwmav3d.js (after the block is near the viewport and
// the browser is idle), never from the page itself. Illustrative motion, not a simulation.
// Scene units: cm, Y up. Each wing strokes about its vertical shaft; the membrane pitches about the leading-edge spar.
import * as THREE from './three-0.160.0/build/three.module.min.js';
import { GLTFLoader } from './three-0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from './three-0.160.0/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from './meshoptimizer-1.3.0/meshopt_decoder_reference.js';

const D2R = Math.PI / 180;
const FLAP_HZ = 1.4;          // display rate only (slowed down so the stroke can be seen)
const STROKE = 60 * D2R, PITCH = 35 * D2R, PITCH_LAG = 0.03;
const PINION_TURNS = 10;      // pinion turns per spur-gear turn
const ASPECT = 2;             // design frame (same as the poster): the vehicle always fits a centred 2:1 box
const FOV_V = 20, FIT_R = 12.6;
const YAW0 = -28 * D2R, EL0 = 13 * D2R, EL_MIN = -6 * D2R, EL_MAX = 40 * D2R;
const SWAY = 26 * D2R, SWAY_RATE = 0.28;

// [colour, roughness, metalness, reflection strength, double sided]
const LOOK = {
  carbon: [0x1d1f23, 0.4, 0, 0.6, 1], vein: [0x23262b, 0.5, 0, 0, 1], plastic: [0xeeeeec, 0.6, 0, 0, 0],
  brass: [0xc9a25a, 0.35, 0.85, 1, 0], steel: [0xc6cbd0, 0.3, 0.9, 1.4, 0], motor: [0x3a3d42, 0.45, 0.7, 0.8, 0],
  metal: [0xb4b9bf, 0.35, 0.8, 0.9, 0], yawbias: [0xb0b3b6, 0.45, 0.8, 0.9, 1], cap: [0x4a4d52, 0.85, 0, 0, 0],
  pcb: [0x1f4a38, 0.6, 0, 0, 1],
};
// carbon veins on the membrane, blade coordinates (x = span from the shaft axis, y = height)
const VEINS = [[1.14, 1.746, 2.73, -2.094], [1.37, 1.746, 8.30, -2.094], [2.13, -2.094, 9.71, 1.720]];
// extension spring: hook hole on the wing cap, loop seat on the centre cap, loop centre as drawn in the model
const MODEL = new URL('./fwmav.glb', import.meta.url).href;
const SPRING = { hole: [1.4005, 1.866], loop: [0.738, 2.747], drawn: [0.2294, 2.385] };

function materials(env) {
  const M = {};
  for (const k in LOOK) {
    const [color, roughness, metalness, refl, two] = LOOK[k];
    M[k] = new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap: refl ? env : null, envMapIntensity: refl,
      side: two ? THREE.DoubleSide : THREE.FrontSide });
  }
  // mid-tone membrane: readable on a white page and on a dark page (the page background shows through)
  M.membrane = new THREE.MeshStandardMaterial({ color: 0xc8d4e0, roughness: 0.4, transparent: true, opacity: 0.5,
    side: THREE.DoubleSide, depthWrite: false });
  return M;
}

function rod(x0, y0, x1, y1, mat) {
  const a = new THREE.Vector3(x0, y0, 0), b = new THREE.Vector3(x1, y1, 0);
  const geo = new THREE.CylinderGeometry(0.03, 0.03, a.distanceTo(b), 6, 1);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
  return new THREE.Mesh(geo, mat);
}

// Spring between a fixed loop seat and the hook hole that strokes with the wing cap: the drawn mesh is turned about
// its loop to point at the hole and stretched along its own axis. Returns update(tip).
function springRig(node, s, vehicle) {
  const V = (p) => new THREE.Vector3(p[0] * s, p[1], 0);
  const hole = V(SPRING.hole), C = V(SPRING.loop), Cd = V(SPRING.drawn);
  const ang = (P) => Math.atan2(hole.y - P.y, s * (hole.x - P.x));
  const u0 = hole.clone().sub(C).normalize(), len0 = hole.distanceTo(Cd);
  const aim = new THREE.Group(), toAxis = new THREE.Group(), stretch = new THREE.Group(), fromAxis = new THREE.Group(), rest = new THREE.Group();
  aim.position.copy(C);
  toAxis.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), u0);
  fromAxis.quaternion.copy(toAxis.quaternion).invert();
  rest.matrixAutoUpdate = false;
  rest.matrix.makeRotationZ(s * (ang(C) - ang(Cd))).multiply(new THREE.Matrix4().makeTranslation(-Cd.x, -Cd.y, -Cd.z));
  vehicle.add(aim); aim.add(toAxis); toAxis.add(stretch); stretch.add(fromAxis); fromAxis.add(rest); rest.add(node);
  const u1 = new THREE.Vector3();
  return (tip) => {
    const L = u1.copy(tip).sub(C).length();
    aim.quaternion.setFromUnitVectors(u0, u1.divideScalar(L));
    stretch.scale.z = L / len0;
  };
}

function build(root, M) {
  root.updateMatrixWorld(true);
  const get = (name) => root.getObjectByName(name);
  root.traverse((o) => {
    if (!o.isMesh) return;
    let inBlade = false; for (let q = o; q; q = q.parent) if (/blade/.test(q.name)) inBlade = true;
    if (!o.geometry.attributes.normal) { o.geometry = o.geometry.toNonIndexed(); o.geometry.computeVertexNormals(); }   // flat CAD faces
    const name = o.material.name;
    o.material = name === 'carbon' && inBlade ? M.vein : M[name] || M.metal;
    if (o.material === M.membrane) o.renderOrder = 1;
  });
  const sides = [];
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    const shaft = get('shaft_' + side), blade = get('wing_' + side + '_blade');
    const pivot = shaft.position.clone();
    // stroke: spur gear, shaft (with the wing cap) and blade turn together about the shaft axis
    const stroke = new THREE.Group(); stroke.position.copy(pivot); root.add(stroke);
    for (const n of [get('gear_' + side), shaft, blade]) { n.position.set(0, 0, 0); stroke.add(n); }
    stroke.updateMatrixWorld(true);
    // passive pitch: membrane and veins turn about the spar; the spar itself only strokes
    const sparY = new THREE.Box3().setFromObject(blade).max.y - pivot.y - 0.05;
    const pitch = new THREE.Group(); pitch.position.y = sparY; blade.add(pitch); pitch.updateMatrixWorld(true);
    const skins = []; blade.traverse((o) => { if (o.isMesh && o.material === M.membrane) skins.push(o); });
    for (const o of skins) pitch.attach(o);
    const veins = new THREE.Group(); veins.position.y = -sparY; pitch.add(veins);
    for (const [x0, y0, x1, y1] of VEINS) veins.add(rod(s * x0, y0, s * x1, y1, M.vein));
    const spring = springRig(get('spring_' + side), s, root);
    sides.push({ s, stroke, pitch, pivot, pinion: get('pinion_' + side), spring,
      holeArm: new THREE.Vector3(s * SPRING.hole[0] - pivot.x, 0, -pivot.z), holeY: SPRING.hole[1], tip: new THREE.Vector3() });
  }
  const yAxis = new THREE.Vector3(0, 1, 0);
  return (phase) => {
    const phi = STROKE * Math.sin(2 * Math.PI * phase);
    const c = Math.cos(2 * Math.PI * (phase - PITCH_LAG));
    const psi = PITCH * Math.tanh(3 * c) / Math.tanh(3);
    for (const r of sides) {
      const a = -r.s * phi;
      r.stroke.rotation.y = a;
      r.pitch.rotation.x = psi;
      r.pinion.rotation.y = -a * PINION_TURNS;
      r.tip.copy(r.holeArm).applyAxisAngle(yAxis, a).add(r.pivot); r.tip.y = r.holeY;
      r.spring(r.tip);
    }
  };
}

// Mounts the live view inside the figure. Resolves true when the first frame is on screen; false keeps the poster.
export default async function mount(fig) {
  const stage = fig.querySelector('.fwmav3d__stage');
  const poster = fig.querySelector('.fwmav3d__poster');
  const canvas = document.createElement('canvas');
  canvas.className = 'fwmav3d__canvas';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return false; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV_V, ASPECT, 1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.8));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(12, 30, 18); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8f2, 0.9); fill.position.set(-15, 8, -10); scene.add(fill);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // reflections for the metal parts
  pmrem.dispose();

  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL)
    .catch((e) => { renderer.dispose(); throw e; });   // the starter keeps the poster
  const vehicle = gltf.scene;
  const pose = build(vehicle, materials(env));
  scene.add(vehicle);

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let yaw = YAW0, el = EL0, swayT = 0, swayGain = 1, phase = 0, hold = 0;
  let onScreen = true, dragging = false, lost = false, raf = 0, last = 0, dirty = true;

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || h > w * 4) return;   // no layout yet (or the block's CSS is missing): keep the last size
    renderer.setSize(w, h, false);
    const a = w / h, t = Math.tan(FOV_V * D2R / 2);
    camera.aspect = a;
    camera.fov = a >= ASPECT ? FOV_V : 2 * Math.atan(t * ASPECT / a) / D2R;   // narrower than the design frame: keep the width
    camera.updateProjectionMatrix();
    dirty = true; wake();
  }
  function draw() {
    const d = FIT_R / (Math.tan(FOV_V * D2R / 2) * ASPECT);
    camera.position.set(0, d * Math.sin(el), d * Math.cos(el));
    camera.lookAt(0, 0, 0);
    vehicle.rotation.y = yaw + SWAY * swayGain * Math.sin(swayT * SWAY_RATE);
    pose(phase);
    renderer.render(scene, camera);
    dirty = false;
  }
  function frame(now) {
    raf = 0;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
    const still = reduce.matches;
    if (!still) {
      phase += FLAP_HZ * dt;
      hold = Math.max(0, hold - dt);
      const want = dragging || hold > 0 ? 0 : 1;
      swayGain += (want - swayGain) * Math.min(1, dt * 2);
      if (want) swayT += dt;
    }
    if (!still || dirty) draw();
    wake(true);
  }
  // one loop, running only while it has something to show: on screen, tab visible, and moving (or a redraw is due)
  function wake(running) {
    if (raf || lost || !onScreen || document.hidden) return;
    if (reduce.matches && !dirty) return;
    if (running !== true) last = performance.now();   // resuming after a pause: do not jump ahead
    raf = requestAnimationFrame(frame);
  }

  // drag to rotate. Touch: sideways only (touch-action: pan-y in the CSS leaves vertical swipes to the page).
  let px = 0, py = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    dragging = true; px = e.clientX; py = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    fig.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    yaw += (e.clientX - px) * 0.008;
    if (e.pointerType !== 'touch') el = Math.min(EL_MAX, Math.max(EL_MIN, el + (e.clientY - py) * 0.005));
    px = e.clientX; py = e.clientY; dirty = true; wake();
  });
  const drop = () => { if (!dragging) return; dragging = false; hold = 4; fig.classList.remove('is-dragging'); };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('lostpointercapture', drop);
  // keyboard: left/right arrows turn the model; every other key (Tab, up/down, space) keeps its normal job
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    yaw += (e.key === 'ArrowLeft' ? -1 : 1) * 12 * D2R; hold = 4; dirty = true; wake();
  });
  // graphics context lost (driver reset, too many contexts): go back to the poster for good
  canvas.addEventListener('webglcontextlost', () => {
    lost = true; fig.classList.remove('is-live'); fig.dataset.state = 'poster'; canvas.remove();
    if (poster) poster.removeAttribute('aria-hidden');
  });

  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver((en) => { onScreen = en[en.length - 1].isIntersecting; wake(); }).observe(stage);
  document.addEventListener('visibilitychange', () => wake());
  reduce.addEventListener('change', () => { dirty = true; wake(); });

  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', fig.dataset.label || '');
  stage.appendChild(canvas);
  resize();
  draw();                       // first frame before the swap, so the poster is never replaced by an empty canvas
  if (poster) poster.setAttribute('aria-hidden', 'true');
  fig.classList.add('is-live');
  wake();
  return true;
}
