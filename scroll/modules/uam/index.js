// Module "uam": UAM tiltrotor — flight dynamics, control and digital twin (2022–2025, Konkuk University).
// Vehicle: the project's own CAD of the KP-2A eVTOL (assets/kp2a.glb, full scale, converted from the owner's reference
// assembly, see NOTES.md; two tilting front rotors, two fixed rear lift rotors that stop in cruise) with a hand-built KP2-c fallback model if the GLB fails to load.
// Illustrative animation, not a physics simulation. Contract: see ../README.md. Everything is built inside `el` only.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { seoulClock } from '../../../lib/seoul_time.js';
import { festiveOn, onFestive } from '../../../lib/festive.js';
import { TOD_ENV, SEASON_ENV, HAZE, TERRAIN_TEX, fetchBin, skyDir, hazePatch, loadTerrain, makeSky, makeNamsanTower, makeLotteTower, makeNamsanHill, makeSkyline, makeSnow, makeBillboard, makeXmasTree, makeCityLights } from './seoul_env.js';

// Self-hosted open-data assets (see assets/SOURCES.md): no runtime requests to third-party servers
const ASSET = (f) => new URL('./assets/' + f, import.meta.url).href;
const CREDITS = [
  'Vehicle: the project’s own CAD (KP-2A eVTOL).',
  'Map data © OpenStreetMap contributors (ODbL).',
  'Imagery: Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0.',
  'Sky: “Kloofendal 48d Partly Cloudy (Pure Sky)” HDRI by Greg Zaal / Jarod Guest, Poly Haven, CC0.',
  'Terrain: Terrain Tiles (Mapzen, AWS Open Data); SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey; ETOPO1, NOAA.',
  'Facade texture: “Facade 018 A”, ambientCG, CC0.',
  'Photos of the Lotte World Tower (mauveine.kim) and N Seoul Tower (TWNB), both CC0, Wikimedia Commons (cut out, enlarged).',
  'Landmarks enlarged, not to scale. Vertiport location illustrative; animation illustrative, not a physics simulation.'
].join(' ');

export const meta = { id: 'uam', title: 'KP-2A eVTOL: virtual certification with a digital twin (2022–2025, Konkuk University)', minHeightVh: 260 };

// ---------- small maths helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (p, a, b) => { const t = clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (p, a, b) => Math.sin(Math.PI * clamp((p - a) / (b - a), 0, 1));  // 0→1→0 over [a,b]
const DEG = Math.PI / 180;
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------- phase timeline (scroll progress p in 0..1) ----------
const PH = { hoverEnd: 0.25, transEnd: 0.55, cruiseEnd: 0.75 };
function phaseOf(p) { return p < PH.hoverEnd ? 'hover' : p < PH.transEnd ? 'transition' : p < PH.cruiseEnd ? 'cruise' : 'crosswind'; }
function speedOf(p) { return smooth(p, 0.26, 0.52); }                       // 0 in hover → 1 wing-borne
function tiltOf(p) { return smooth(p, 0.27, 0.50) * 90 * DEG; }             // nacelle tilt: 0 (vertical) → 90° (forward)
const PAD_TOP = 0.20, GEAR_Y = -1.741, VEH_SCALE = 4.36;                      // pad plinth top; KP-2A wheel bottoms (vehicle frame); KP-2A/KP2-c size ratio
// gy = wheel bottom in the vehicle frame (from the GLB's ground_y extra, scaled; GEAR_Y only until the model is loaded)
function altOf(p, gy = GEAR_Y) { return PAD_TOP - gy + smooth(p, 0.03, 0.22) * 10 + smooth(p, 0.29, 0.56) * 60; }   // resting on the pad → ~72 m cruise
function gustOf(p) {                                                         // crosswind intensity: light (0.5) then moderate (1.0)
  const q = (p - PH.cruiseEnd) / (1 - PH.cruiseEnd);
  return q <= 0 ? 0 : 0.5 * smooth(q, 0.04, 0.28) + 0.5 * smooth(q, 0.5, 0.72);
}
// travelled distance d(p): integral of the speed profile (table built once)
const DIST_K = 1100, DTAB = new Float32Array(401);   // metres travelled over the river corridor (passes the Jamsil Bridge)
(function () { let acc = 0; for (let i = 1; i <= 400; i++) { acc += 0.5 * (speedOf((i - 1) / 400) + speedOf(i / 400)) / 400; DTAB[i] = acc * DIST_K; } })();
function distOf(p) { const x = clamp(p, 0, 1) * 400, i = Math.floor(x), f = x - i; return i >= 400 ? DTAB[400] : lerp(DTAB[i], DTAB[i + 1], f); }

// chase-camera keyframes: offset from the vehicle in the heading frame (x forward, y up, z starboard)
// p = 0: establishing view (ahead-port, looking across the pad to the port side: the Jamsil skyline and the Lotte World Tower),
// then the chase camera closes in during the hover; cruise rides higher behind the vehicle so the river corridor and the
// bridges ahead stay in view; crosswind returns to the close front-quarter view
const CAM = [
  [0.00, 8, 5.2, 14], [0.13, 4.6, 1.1, 4.2], [0.24, 3.4, 1.3, 5.4], [0.42, -3.2, 1.7, 5.4],
  [0.62, -8.4, 3.2, 3.8], [0.78, 4.6, 1.8, 6.6], [1.00, 5.4, 1.4, 5.6]
].map(([p, x, y, z]) => [p, x * VEH_SCALE, y * VEH_SCALE, z * VEH_SCALE]);   // offsets were tuned for the 2 m KP2-c
function camOffset(p, out) {
  let i = 0; while (i < CAM.length - 2 && p > CAM[i + 1][0]) i++;
  const a = CAM[i], b = CAM[i + 1], t = smooth(p, a[0], b[0]);
  return out.set(lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t));
}

// ---------- palettes ----------
const PAL = {   // city = building silhouettes, river = Han River plane, road = major roads
  mars: { fog: 0xd9b48e, ground: 0xb8784c, grid: null, pad: 0x8d8780, padRing: 0xd6d9dc, city: 0xc9b39b, river: 0x55687a, road: 0xe6d3bf, streak: 0xf4e6d6, apron: 0xa06a44 },
  light: { fog: 0xf3f6fa, ground: 0xdfe6ed, grid: 0xc9d3dd, pad: 0xc9d3dd, padRing: 0x1f4e79, city: 0xd3dae2, river: 0x24527c, road: 0x8ab4e0, streak: 0x1f4e79, apron: 0xd3dce5 },
  dark: { fog: 0x232527, ground: 0x2a2e33, grid: 0x3a4148, pad: 0x3a4148, padRing: 0x8ab4e0, city: 0x3e4855, river: 0x16293c, road: 0x5b6b80, streak: 0x8ab4e0, apron: 0x30353b }
};

// ---------- KaTeX (optional, pinned) ----------
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';
let katexPromise = null;
function loadKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (katexPromise) return katexPromise;
  katexPromise = new Promise((res, rej) => {
    if (!document.querySelector('link[href^="' + KATEX + '"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX + 'katex.min.css'; l.integrity = 'sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV'; l.crossOrigin = 'anonymous'; document.head.appendChild(l);
    }
    const s = document.createElement('script'); s.src = KATEX + 'katex.min.js'; s.integrity = 'sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8'; s.crossOrigin = 'anonymous'; s.defer = true;
    s.onload = () => res(window.katex); s.onerror = rej; document.head.appendChild(s);
  });
  return katexPromise;
}

// ---------- DOM ----------
const PHOTO = new URL('../../assets/photos/v22_osprey.jpg', import.meta.url).href;
function buildDom(el) {
  el.innerHTML = `
  <canvas class="gl" aria-hidden="true"></canvas>
  <div class="hud" aria-live="polite">
    <div class="hud-row"><span class="hud-k">Phase</span><b class="hud-phase">Hover</b></div>
    <div class="hud-row"><span class="hud-k">Nacelle tilt</span><b class="hud-tilt">0°</b></div>
    <div class="hud-row hud-wind"><span class="hud-k">Crosswind</span><b class="hud-windv">none</b></div>
    <div class="hud-bars">
      <div class="bar"><span>yaw rate</span><i><u class="b-yaw"></u></i></div>
      <div class="bar"><span>sideslip β</span><i><u class="b-beta"></u></i></div>
    </div>
    <div class="hud-twin">
      <div class="hud-row"><span class="hud-k">Digital twin</span><b class="hud-twinv">overlay · tracking</b></div>
      <div class="bar"><span>simulation</span><i><u class="b-sim"></u></i></div>
      <div class="bar"><span>flight test</span><i><u class="b-fly"></u></i></div>
      <p class="hud-note">Simulation vs flight-test match · ILLUSTRATIVE, no data</p>
    </div>
    <p class="hud-note">Illustrative animation · not a physics simulation</p>
    <p class="hud-note hud-map">Jamsil, Seoul · vertiport location illustrative<br>Map data © OpenStreetMap contributors (ODbL)<br>Photos: mauveine.kim, TWNB (CC0), Wikimedia Commons<br>Landmarks enlarged, not to scale</p>
  </div>
  <article class="panel" data-phase="hover">
    <p class="kicker">06 · 2022–2025 · Konkuk University</p>
    <h2>KP-2A eVTOL: virtual certification with a digital twin</h2>
    <p class="intro">The KP-2A is a multi-passenger (more than four occupants) box-wing tiltrotor eVTOL concept for urban air mobility (UAM): it takes off and hovers on four rotors; for cruise the two front rotors tilt forward, the two rear lift rotors stop, and it flies on its wings. I worked on its vehicle digital twin — flight dynamics, control and real-time visualisation — and compared simulation with flight tests of the 11.8 kg KP2-c, the scaled flight-test vehicle of the same family, as a step towards virtual certification.</p>
    <ul>
      <li data-ph="hover"><b>Flight dynamics and flight control:</b> six-degree-of-freedom tiltrotor flight dynamics from hover through transition to cruise, with LQR-based attitude control.</li>
      <li data-ph="transition"><b>Simulation-first testing:</b> flight dynamics simulation with software-in-the-loop (SITL) and hardware-in-the-loop (HILS) testing of the flight controller before every flight.</li>
      <li data-ph="cruise"><b>Vehicle digital twin:</b> real-time Unreal Engine visualisation — six-degree-of-freedom motion, control surfaces, rotor speed and tilt angle over vertiports and flight corridors.</li>
      <li data-ph="crosswind"><b>Systems engineering:</b> simulation-based verification and validation against flight tests, a step towards virtual certification. Steady-crosswind cases: a stronger crosswind gives a larger yaw rate and a larger sideslip angle.</li>
      <li data-ph="flight"><b>Flight tests</b> with the 11.8 kg KP2-c scaled box-wing tiltrotor (span 2.0 m, length 1.4 m).</li>
    </ul>
    <p class="eq-line"><span class="eq-k">LQR attitude control:</span> <span class="eq">J = ∫ (xᵀQx + uᵀRu) dt,  u = −Kx</span></p>
    <figure class="inset">
      <img src="${PHOTO}" alt="Myat Toe standing in front of a V-22 Osprey tiltrotor at an air show" loading="lazy" decoding="async">
      <figcaption>At an air show with a V-22 Osprey tiltrotor</figcaption>
    </figure>
    <p class="papers-k">First-author papers</p>
    <ul class="papers">
      <li>M. Toe et al., “Vehicle Digital Twin System: Integration and Flight Simulation under Steady Wind Condition”, <a href="https://ksas.or.kr/UploadData/Editor/Conference/202503/F3F627EFF4174F3BBA9915A18B7DAA65.pdf" rel="noopener">KSAS 2025 Spring Conference</a>, Jeju.</li>
      <li>M. Toe et al., “AAM Vehicle Digital Twin: Advanced ePropulsion and S/W Integration Strategy for Virtual Certification”, <a href="https://sase.or.kr/UploadData/Editor/Conference/202410/25B01986711C4552AC81F9B3BA86A406.pdf#page=33" rel="noopener">SASE 2024 Fall Conference</a>, Jeju.</li>
    </ul>
    <p class="src">Source: the two papers above (KP2-c: span 2.0 m, length 1.4 m, 11.8 kg). Vehicle model from the project's own CAD (KP-2A eVTOL, full scale); illustrative animation, not a physics simulation. City: Jamsil, Seoul, built from OpenStreetMap data and open aerial imagery (credits below); the vertiport location is illustrative.</p>
  </article>`;
  const credits = document.createElement('p'); credits.className = 'src credits'; credits.textContent = CREDITS;   // fine print built with textContent
  el.querySelector('.panel').appendChild(credits);
  return {
    canvas: el.querySelector('.gl'), panel: el.querySelector('.panel'), eq: el.querySelector('.eq'),
    phase: el.querySelector('.hud-phase'), tilt: el.querySelector('.hud-tilt'), windv: el.querySelector('.hud-windv'),
    hud: el.querySelector('.hud'), bYaw: el.querySelector('.b-yaw'), bBeta: el.querySelector('.b-beta'),
    bSim: el.querySelector('.b-sim'), bFly: el.querySelector('.b-fly')
  };
}

// ---------- 3D: vehicle from the project's CAD (assets/kp2c.glb) ----------
// The GLB (tools/kp2_step_to_glb.py) is in metres, x forward, y up, z starboard, origin mid-fuselage at deck level.
// Node names: body_* (white shell), boom_*/servo_*/gear_* (carbon), mount_*/motor_* (dark), prop_* (tan, spins about
// its local y), wheel_* (tyres), nacelle_{FL,FR,RL,RR} = empty tilt-pivot nodes at the boom ends (rotate about local z: 0 = thrust up,
// -90° = thrust forward). Returns the same shape as makeVehicle() so the two are interchangeable.
const VEHICLE_GLB = new URL('./assets/kp2a.glb', import.meta.url).href;   // KP-2A (full scale); kp2c.glb = the scaled KP2-c (used by the vdt card)
export function loadVehicle(mats, url = VEHICLE_GLB) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, (gltf) => {
      const g = gltf.scene, nacelles = [], blades = [], discs = [], old = new Set();
      g.traverse((o) => {
        if (!o.isMesh) return;
        const k = o.name.split('_')[0];
        old.add(o.material);
        o.material = (k === 'body' || k === 'wing' || k === 'vtail') ? mats.shell : k === 'window' ? mats.glass : k === 'tipplate' ? mats.navy
          : (k === 'cockpit' || k === 'seat') ? mats.interior : k === 'prop' ? mats.prop : (k === 'motor' || k === 'mount') ? mats.motor
          : k === 'wheel' ? mats.tyre : (k === 'boom' || k === 'nacelle' || k === 'gear') ? mats.metal : mats.carbon;
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        o.frustumCulled = false;
      });
      old.forEach((m) => m && m.dispose && m.dispose());
      const extras = (gltf.scene.userData && (gltf.scene.userData.kp2a || gltf.scene.userData.kp2c)) || {};
      for (const key of ['FL', 'FR', 'RL', 'RR']) {
        const n = g.getObjectByName('nacelle_' + key), p = g.getObjectByName('prop_' + key);
        if (!n || !p) { reject(new Error('vehicle GLB: missing node ' + key)); return; }
        const pb = new THREE.Box3().setFromObject(p), ps = pb.getSize(new THREE.Vector3()), r = 0.5 * Math.max(ps.x, ps.z);
        const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48), mats.disc); d.rotation.x = -Math.PI / 2; d.position.copy(p.position); n.add(d);
        nacelles.push(n); blades.push(p); discs.push(d);
      }
      resolve({ group: g, nacelles, blades, discs, fromCad: true, groundY: extras.ground_y != null ? extras.ground_y : GEAR_Y });
    }, undefined, reject);
  });
}

// ---------- 3D: fallback vehicle (hand-built KP2-c-like model, used only if the GLB cannot be loaded) ----------
// Proportions follow the owner's publications (span 2.0 m, length 1.4 m, four tilting motors on booms, hexagonal
// box wing: low swept-back front wing, high forward-swept rear wing with anhedral from a fin-top apex, slanted tip
// plates, bulbous nose pod blended into a flat centre body, curved skid legs). Own geometry, no CAD or figures embedded.
// Units: metres; x forward, y up, z starboard.

/** Closed airfoil loop (NACA-4-like thickness, mild camber): trailing edge → over the top → nose → under → back. */
function airfoilLoop(n = 14, tc = 0.12, camber = 0.025) {
  const top = [], bot = [];
  for (let i = 0; i <= n; i++) {
    const xc = 1 - i / n;                                                             // chord fraction from the nose
    const yt = 5 * tc * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
    const yc = camber * 4 * xc * (1 - xc);
    top.push([xc, yc + yt]); bot.push([xc, yc - yt]);
  }
  return top.concat(bot.reverse().slice(1, -1));
}
/** One wing station → world-space ring: leading-edge x, vertical y, lateral z, chord, thickness scale, camber scale. */
function station(loop, xle, y, z, chord, tcScale = 1, camberScale = 1) {
  return loop.map(([xc, yc]) => new THREE.Vector3(xle - xc * chord, y + yc * chord * tcScale * camberScale, z));
}
/** Lofts equal-length point rings into a smooth closed surface with capped ends. */
function loft(rings, cap = true) {
  const n = rings[0].length, pos = [], idx = [];
  rings.forEach((r) => r.forEach((p) => pos.push(p.x, p.y, p.z)));
  for (let s = 0; s < rings.length - 1; s++) for (let i = 0; i < n; i++) {
    const a = s * n + i, b = s * n + (i + 1) % n, c = (s + 1) * n + i, d = (s + 1) * n + (i + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  if (cap) {
    for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i);
    const o = (rings.length - 1) * n; for (let i = 1; i < n - 1; i++) idx.push(o, o + i, o + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Straight tube between two points (carbon boom, skid). */
function tube(a, b, r, mat, parent, seg = 10) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  parent.add(m); return m;
}
function roundedPlate(x0, y0, x1, y1, r, chamferFront = 0, chamferRear = 0) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r - chamferFront, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r + chamferFront);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r + chamferRear, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r - chamferRear);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

export function vehicleMaterials() {
  return {
    // DoubleSide: the CAD shells are open surfaces (skins), not solids
    shell: new THREE.MeshPhysicalMaterial({ color: 0xf2f3f4, roughness: 0.38, metalness: 0.0, clearcoat: 0.55, clearcoatRoughness: 0.35, side: THREE.DoubleSide }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.55, metalness: 0.15 }),
    motor: new THREE.MeshStandardMaterial({ color: 0x343a44, roughness: 0.28, metalness: 0.82 }),   // anodised bells
    ghost: new THREE.MeshBasicMaterial({ color: 0x8ab4e0, transparent: true, opacity: 0.0, wireframe: true, depthWrite: false }),  // digital-twin overlay: thin wire edges on the vehicle's own surface (co-located)
    tyre: new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.9, metalness: 0.0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1016, roughness: 0.12, metalness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.08, side: THREE.DoubleSide }),   // dark tinted canopy
    navy: new THREE.MeshPhysicalMaterial({ color: 0x1b2a52, roughness: 0.35, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),      // navy accents (tip plates)
    interior: new THREE.MeshStandardMaterial({ color: 0x7d848c, roughness: 0.85, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcfd4d9, roughness: 0.3, metalness: 0.75 }),
    prop: new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }),   // black rotors as in the KP-2A renders
    disc: new THREE.MeshBasicMaterial({ color: 0x3a3d40, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    puck: new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.5 }),
  };
}

export function makeVehicle(mats) {
  const g = new THREE.Group();
  const add = (geo, mat, parent = g) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const loop = airfoilLoop(14, 0.12, 0.03), thin = airfoilLoop(8, 0.08, 0.02);

  // nose pod + tail spine: lathe about the x axis (pod diameter ≈ 0.34 m, blends into the centre body)
  const prof = [[0.75, 0], [0.725, 0.045], [0.68, 0.095], [0.61, 0.14], [0.51, 0.166], [0.38, 0.172], [0.24, 0.166], [0.08, 0.148], [-0.08, 0.118], [-0.24, 0.088], [-0.40, 0.062], [-0.54, 0.04], [-0.63, 0.02], [-0.66, 0]];
  const pod = add(new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r, x)), 36), mats.shell);
  pod.rotation.z = -Math.PI / 2; pod.position.y = -0.085;

  // front wing: low, swept back about 35 deg, slight dihedral; thick blended centre section (stations z = -1 … +1)
  const front = [];
  for (const sgn of [-1, 1]) front.push([sgn * 1.00, -0.06, 0.005, 0.24, 0.95], [sgn * 0.36, 0.40, -0.09, 0.32, 1.0], [sgn * 0.31, 0.50, -0.05, 0.80, 1.6], [sgn * 0.12, 0.53, -0.04, 0.84, 1.75]);
  front.sort((a, b) => a[0] - b[0]);
  add(loft(front.map(([z, xle, y, c, t]) => station(loop, xle, y, z, c, t))), mats.shell);

  // rear wing: high, forward-swept, anhedral from the apex on the fin
  const rear = [[-1.0, -0.28, 0.30, 0.25], [-0.14, -0.49, 0.535, 0.27], [0, -0.52, 0.56, 0.28], [0.14, -0.49, 0.535, 0.27], [1.0, -0.28, 0.30, 0.25]];
  add(loft(rear.map(([z, xle, y, c]) => station(loop, xle, y, z, c, 1.0, 0.7))), mats.shell);

  // fin carrying the rear-wing apex (swept, thin)
  const finShape = new THREE.Shape([new THREE.Vector2(-0.24, 0.0), new THREE.Vector2(-0.63, 0.0), new THREE.Vector2(-0.73, 0.50), new THREE.Vector2(-0.49, 0.50)]);
  const fin = add(new THREE.ExtrudeGeometry(finShape, { depth: 0.032, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), mats.shell);
  fin.position.z = -0.016;

  // tip plates joining the two wings (slanted rounded plates), one per side
  for (const sgn of [-1, 1]) {
    const plate = add(new THREE.ExtrudeGeometry(roundedPlate(-0.58, -0.035, 0.02, 0.335, 0.07, 0.08, 0.06), { depth: 0.022, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }), mats.shell);
    plate.position.z = sgn * 1.0 - 0.011;
  }

  // GPS puck on the centre body
  const puck = add(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 20), mats.puck); puck.position.set(0.02, 0.078, 0);

  // booms (carbon tubes) with tilting motors at their ends; servo box fixed to the boom
  const nacelles = [], blades = [], discs = [];
  const bladeGeo = (() => {
    const st = [];
    for (let i = 0; i <= 5; i++) {
      const u = i / 5, r = 0.028 + u * 0.142, c = 0.032 - u * 0.014, tw = (24 - u * 17) * DEG;
      st.push(thin.map(([xc, yc]) => { const px = (0.3 - xc) * c, py = yc * c; return new THREE.Vector3(px * Math.cos(tw) - py * Math.sin(tw), px * Math.sin(tw) + py * Math.cos(tw), r); }));
    }
    return loft(st);
  })();
  const motorGeo = new THREE.CylinderGeometry(0.028, 0.03, 0.04, 18), bellGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.016, 18), hubGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.03, 10);
  const servoGeo = new THREE.BoxGeometry(0.06, 0.036, 0.042), discGeo = new THREE.CircleGeometry(0.17, 40);
  const booms = [
    { a: [-0.04, -0.105, 0.40], b: [0.70, -0.105, 0.40] }, { a: [-0.04, -0.105, -0.40], b: [0.70, -0.105, -0.40] },   // front pair, ahead of the nose
    { a: [-0.10, 0.04, 0.28], b: [-0.62, 0.22, 0.44] }, { a: [-0.10, 0.04, -0.28], b: [-0.62, 0.22, -0.44] },         // rear pair, higher, beside the fin
  ];
  booms.forEach((bm, i) => {
    const A = new THREE.Vector3(...bm.a), B = new THREE.Vector3(...bm.b);
    tube(A, B, 0.012, mats.carbon, g);
    const servo = add(servoGeo, mats.carbon); servo.position.copy(B).add(new THREE.Vector3(i < 2 ? -0.05 : 0.05, 0.012, 0));
    // tilt pivot at the boom end: local +y is the thrust axis in hover; rotation about z tilts it forward to +x
    const n = new THREE.Group(); n.position.copy(B); g.add(n);
    const mot = add(motorGeo, mats.motor, n); mot.position.y = 0.038;
    const bell = add(bellGeo, mats.carbon, n); bell.position.y = 0.064;
    const hub = add(hubGeo, mats.motor, n); hub.position.y = 0.082;
    const rot = new THREE.Group(); rot.position.y = 0.09; n.add(rot);
    for (let k = 0; k < 2; k++) { const bl = add(bladeGeo, mats.prop, rot); bl.rotation.y = k * Math.PI; }
    const d = add(discGeo, mats.disc, n); d.rotation.x = -Math.PI / 2; d.position.y = 0.09;
    rot.rotation.y = i * 0.9;
    nacelles.push(n); blades.push(rot); discs.push(d);
  });

  // curved skid legs (two pairs) with short skids
  for (const [x, sgn] of [[0.30, 1], [0.30, -1], [-0.22, 1], [-0.22, -1]]) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, -0.17, sgn * 0.05), new THREE.Vector3(x, -0.31, sgn * 0.17), new THREE.Vector3(x, -0.31, sgn * 0.23));
    add(new THREE.TubeGeometry(curve, 10, 0.008, 8, false), mats.carbon);
    tube(new THREE.Vector3(x - 0.07, -0.31, sgn * 0.23), new THREE.Vector3(x + 0.07, -0.31, sgn * 0.23), 0.008, mats.carbon, g);
  }
  return { group: g, nacelles, blades, discs };
}

// Landmarks (scene frame: x = flight heading, z = starboard, metres). Sizes and positions are illustrative and NOT to scale:
// the Lotte World Tower (real 555 m, ~1.8 km behind the pad) is drawn 1.2x (~666 m) and moved ~3 km to the port side of the take-off view;
// N Seoul Tower (real 236.7 m on Namsan, ~9.5 km ahead) is drawn 2.4x on a 300 m hill ~3.1 km ahead of the pad.
const LOTTE = { x: -1200, z: -2800, scale: 1.2 };
const NAMSAN = { x: 3300, z: -450, top: 300, scale: 2.0 };
const LOTTE_CRUISE = { x: 3100, z: -1150, height: 640 };      // photo impostor in cruise (real 555 m, drawn 1.15x)
const NAMSAN_PHOTO = { height: 473 };                          // photo impostor on the hill (real 236.7 m, drawn 2x)

// ---------- 3D: city (Jamsil, Seoul, from OpenStreetMap; assets/jamsil_city.bin packed by tools/osm_jamsil_pack.py) ----------
// Binary: uint32 header length + JSON header + Int16 (0.1 m) / Uint32 sections. Frame: metres, origin at the illustrative
// vertiport pad, x = flight heading, y up, z starboard. Buildings are extruded footprints with unshared vertices per wall
// (flat normals), water polygons are triangulated, roads are line-segment pairs. Map data © OpenStreetMap contributors (ODbL).
const CITY_BIN = new URL('./assets/jamsil_city.bin', import.meta.url).href;
export async function loadCity(url = CITY_BIN) {
  const buf = await fetchBin(url, 'city'), dv = new DataView(buf), hl = dv.getUint32(0, true);
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl, q = hdr.quant_m;
  const sec = (name) => { const s = hdr.sections[name]; return s.type === 'uint32' ? new Uint32Array(buf, base + s.offset, s.bytes / 4) : new Int16Array(buf, base + s.offset, s.bytes / 2); };
  const toF = (a, comp) => {                       // Int16 (x,y,z) or (x,z) -> Float32 (x,y,z) in metres
    const n = a.length / comp, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { out[i * 3] = a[i * comp] * q; out[i * 3 + 1] = comp === 3 ? a[i * 3 + 1] * q : 0; out[i * 3 + 2] = a[i * comp + comp - 1] * q; }
    return out;
  };
  const geo = (pos, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (idx) g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); return g; };
  const col = (name) => { const s = hdr.sections[name]; return new THREE.BufferAttribute(new Uint8Array(buf, base + s.offset, s.bytes), 3, true); };
  // the OSM Lotte World Tower parts are replaced by the procedural landmark (makeLotteTower): find the tower (roof vertices above
  // 500 m) and drop every triangle taller than 60 m within 150 m of it; `tower` = its real position in the scene frame
  const tower = { x: 0, z: 0, found: false };
  const dropTower = (pos, idx) => {
    if (!tower.found) { let sx = 0, sz = 0, n = 0; for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > 500) { sx += pos[i]; sz += pos[i + 2]; n++; } if (n) { tower.x = sx / n; tower.z = sz / n; tower.found = true; } }
    if (!tower.found) return idx;
    const out = []; for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ym = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
      const cx = (pos[a] + pos[b] + pos[c]) / 3 - tower.x, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - tower.z;
      if (ym > 60 && cx * cx + cz * cz < 150 * 150) continue; out.push(idx[i], idx[i + 1], idx[i + 2]);
    } return new Uint32Array(out);
  };
  const bp = toF(sec('bld_pos'), 3), wp = hdr.sections.wall_pos ? toF(sec('wall_pos'), 3) : null;
  const buildings = geo(bp, dropTower(bp, sec('bld_idx'))); buildings.computeVertexNormals();   // roofs
  if (hdr.sections.bld_col) buildings.setAttribute('color', col('bld_col'));
  let walls = null;
  if (hdr.sections.wall_pos) {
    walls = geo(wp, dropTower(wp, sec('wall_idx'))); walls.computeVertexNormals();
    const u = sec('wall_uv'), uv = new Float32Array(u.length); for (let i = 0; i < u.length; i++) uv[i] = u[i] * q;   // metres
    walls.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); walls.setAttribute('color', col('wall_col'));
  }
  const water = geo(toF(sec('wat_pos'), 2), sec('wat_idx')); water.computeVertexNormals();
  const roads = geo(toF(sec('road_pos'), 2), null);
  let bridges = null;
  if (hdr.sections.br_pos) { bridges = geo(toF(sec('br_pos'), 3), sec('br_idx')); bridges.computeVertexNormals(); }
  return { hdr, buildings, walls, water, roads, bridges, tower };
}

// ---------- 3D: streamlines (relative wind in the vehicle frame) ----------
function makeStreaks(n, mat, S = 1) {
  const pos = new Float32Array(n * 2 * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const r = rng(7);
  const base = new Float32Array(n * 3), phase = new Float32Array(n);
  for (let i = 0; i < n; i++) { base[i * 3] = S * (-2.4 + r() * 4.8); base[i * 3 + 1] = S * (-1.0 + r() * 2.3); base[i * 3 + 2] = S * (-2.4 + r() * 4.8); phase[i] = r(); }
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false;
  const dir = new THREE.Vector3();
  return {
    obj: lines,
    update(t, wind, len) {   // wind = lateral component (0..1) relative to a unit headwind; t = flow phase
      dir.set(-1, 0, -wind).normalize();
      const span = 5.2 * S, half = span / 2; len *= S;
      for (let i = 0; i < n; i++) {
        const s = ((phase[i] + t) % 1 + 1) % 1;                   // 0..1 along the flow box
        const along = -half + s * span;                            // flow coordinate
        const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        // base point moved along the flow direction, lateral position from base
        const x0 = bx + dir.x * along, z0 = bz + dir.z * along;
        pos[i * 6] = x0; pos[i * 6 + 1] = by; pos[i * 6 + 2] = z0;
        pos[i * 6 + 3] = x0 + dir.x * len; pos[i * 6 + 4] = by; pos[i * 6 + 5] = z0 + dir.z * len;
      }
      geo.attributes.position.needsUpdate = true;
    }
  };
}

// ---------- mount ----------
export function mount(el, opts = {}) {
  let theme = opts.theme || 'light', bg = opts.bg || 'mars';
  const reduced = !!opts.reducedMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  el.classList.add('m-uam'); el.dataset.theme = theme; el.dataset.bg = bg;
  const dom = buildDom(el);

  // KaTeX equation (plain-text fallback already in place)
  loadKatex().then(k => { try { k.render('J=\\int_0^{\\infty}\\left(x^{\\mathsf T}Qx+u^{\\mathsf T}Ru\\right)\\,dt,\\quad u=-Kx', dom.eq, { throwOnError: false }); } catch (e) { /* keep text */ } }).catch(() => {});

  // renderer / scene / camera
  // logarithmicDepthBuffer: the scene spans ~5 km; with a plain 24-bit depth buffer coplanar ground layers (imagery / water /
  // roads / pad) and shared building walls z-fight at distance and flicker as the camera moves (see NOTES.md, flicker fix)
  const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 1.0, 60000);             // far: the mountains around Seoul (up to ~26 km)
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.6); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(10, 24, 14); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8f2, 0.8); fill.position.set(-12, 6, -10); scene.add(fill);

  // tone mapping + image-based lighting from a CC0 sky HDRI (Poly Haven), background sky in the studio-light theme
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  let skyTex = null, envTex = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  new RGBELoader().load(ASSET('sky_kloofendal_48d_puresky_1k.hdr'), (t) => {
    if (disposed) { t.dispose(); return; }
    t.mapping = THREE.EquirectangularReflectionMapping; skyTex = t;
    envTex = pmrem.fromEquirectangular(t).texture; scene.environment = envTex; sky.mat.uniforms.sky.value = t; applyTheme(theme, bg);
    console.debug('uam: sky HDRI loaded', t.image.width + 'x' + t.image.height);
  }, undefined, (e) => console.warn('uam: sky HDRI failed to load', e));

  // textures (self-hosted): tiled CC0 facade for the building walls, CC BY 4.0 Sentinel-2 cloudless mosaic for the ground
  const texLoader = new THREE.TextureLoader();
  // Building walls: a Korean apartment slab (아파트) facade drawn here on a canvas, no image file. One tile = 6 bays x 8
  // floors = 27 m x 22.4 m (floor height 2.8 m; uv in metres): pale painted concrete, a continuous band of wide balcony
  // glazing on every floor, a light spandrel below it, and a slim pier between flats. A second canvas holds only the
  // windows, some of them lit, for dusk and night (a fixed pseudo-random pattern, so it is the same on every visit).
  const APT = { bays: 6, floors: 8, w: 27, h: 22.4, px: 512 };
  function apartmentCanvas(lit) {
    const cv = document.createElement('canvas'); cv.width = cv.height = APT.px; const c = cv.getContext('2d');
    const bw = APT.px / APT.bays, fh = APT.px / APT.floors;
    let seed = 20261231; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    c.fillStyle = lit ? '#000' : '#eceae4'; c.fillRect(0, 0, APT.px, APT.px);                    // wall: warm off-white paint
    for (let f = 0; f < APT.floors; f++) {
      const y = f * fh;
      if (!lit) { c.fillStyle = '#d9d6ce'; c.fillRect(0, y + fh * 0.80, APT.px, fh * 0.20); }     // spandrel / balcony front below the glazing
      for (let b = 0; b < APT.bays; b++) {
        const x = b * bw, wx = x + bw * 0.09, ww = bw * 0.82, wy = y + fh * 0.20, wh = fh * 0.58;
        if (lit) {
          const r = rnd(); if (r < 0.48) { c.fillStyle = r < 0.30 ? '#ffd9a0' : r < 0.40 ? '#fff1d6' : '#cfe0ff'; c.globalAlpha = 0.55 + 0.45 * rnd(); c.fillRect(wx, wy, ww * (rnd() < 0.3 ? 0.5 : 1), wh); c.globalAlpha = 1; }
          continue;
        }
        c.fillStyle = b % 2 ? '#51616f' : '#5b6c7b'; c.fillRect(wx, wy, ww, wh);                    // balcony glazing, slightly different per flat
        c.fillStyle = '#8fa1b0'; c.fillRect(wx, wy, ww, wh * 0.12);                                  // sky reflection along the top of the glass
        c.fillStyle = '#f4f3ef'; for (const k of [0.33, 0.66]) c.fillRect(wx + ww * k - 1, wy, 2, wh);   // sliding-window frames
        c.fillRect(wx, wy + wh * 0.62, ww, 2);                                                         // balcony rail
      }
    }
    if (!lit) { c.fillStyle = '#f7f6f2'; for (let b = 0; b < APT.bays; b += 2) c.fillRect(b * bw - 3, 0, 6, APT.px); }   // pier between flats (every two bays)
    return cv;
  }
  const aptTexture = (lit) => {
    const t = new THREE.CanvasTexture(apartmentCanvas(lit)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / APT.w, 1 / APT.h);
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t;
  };
  const facadeTex = aptTexture(false), facadeLitTex = aptTexture(true);
  const aerialTex = texLoader.load(ASSET('eox_s2cloudless_2016_jamsil.jpg'), () => { needsRender = true; });
  aerialTex.colorSpace = THREE.SRGBColorSpace; aerialTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // Han River water. The outline is the OpenStreetMap water polygon (jamsil_city.bin); this is only its surface. A flat
  // mirror gave one large white highlight under the sun or the moon, so the normal is tilted by small irregular ripples
  // (three octaves of value noise in world metres, drifting slowly, stretched across the wind) and the highlight breaks
  // into a soft glitter path. The ripples fade out with distance (no shimmer far away), and grazing views take the
  // horizon colour (Fresnel), as open water does.
  const WATER = { t: { value: 0 }, hor: { value: new THREE.Color(0xc4d6e8) }, amp: { value: 1 } };
  function riverMaterial(color) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0 });
    m.customProgramCacheKey = () => 'hanRiverWater2';
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uWaterT: WATER.t, uWaterHor: WATER.hor, uWaterAmp: WATER.amp });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWaterPos;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWaterPos; uniform float uWaterT, uWaterAmp; uniform vec3 uWaterHor;
float waterHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float waterNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float waterHeight(vec2 p) {   // metres in, relative height out; ripples lie across the wind (longer in x)
  vec2 q = vec2(p.x * 0.45 + p.y * 0.2, p.y - p.x * 0.1);
  return 0.55 * waterNoise(q / 7.0 + vec2(uWaterT * 0.05, uWaterT * 0.11))
       + 0.30 * waterNoise(q / 2.9 + vec2(-uWaterT * 0.09, uWaterT * 0.17) + 17.3)
       + 0.15 * waterNoise(q / 1.2 + vec2(uWaterT * 0.21, -uWaterT * 0.13) + 41.7);
}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec2 wp = vWaterPos.xz;
    float wd = length(vWaterPos - cameraPosition);
    float fade = uWaterAmp / (1.0 + wd * wd / 160000.0);              // full nearby, almost flat beyond ~1.5 km
    float e = 0.35 + wd * 0.004;                                        // wider sampling far away: no sparkle noise
    vec2 sl = vec2(waterHeight(wp + vec2(e, 0.0)) - waterHeight(wp - vec2(e, 0.0)), waterHeight(wp + vec2(0.0, e)) - waterHeight(wp - vec2(0.0, e))) / (2.0 * e);
    vec3 nW = normalize(vec3(-sl.x * 0.38 * fade, 1.0, -sl.y * 0.38 * fade));
    normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
  }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 vDirW = normalize(cameraPosition - vWaterPos);
    float fr = pow(1.0 - clamp(vDirW.y, 0.0, 1.0), 4.0);               // grazing view: the water takes the horizon colour
    diffuseColor.rgb = mix(diffuseColor.rgb, uWaterHor * 0.55, fr * 0.75);
  }`);
    };
    return m;
  }

  // materials
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...extra });
  const mats = {
    ...vehicleMaterials(),
    ground: std(PAL.mars.ground, { roughness: 1 }), aerial: std(0xffffff, { roughness: 1, map: aerialTex }),
    apron: std(PAL.mars.apron, { roughness: 1 }), pad: std(PAL.mars.pad, { roughness: 0.9 }),
    padRing: std(PAL.mars.padRing, { roughness: 0.6 }),
    city: std(PAL.mars.city, { roughness: 0.85, vertexColors: true, map: facadeTex }),              // building walls: Korean apartment facade (canvas), per-building tint
    roof: std(PAL.mars.city, { roughness: 0.95, vertexColors: true }),
    river: riverMaterial(PAL.mars.river),   // Han River: rippled water (see riverMaterial)
    road: new THREE.LineBasicMaterial({ color: PAL.mars.road, transparent: true, opacity: 0.45 }),
    ribbon: new THREE.MeshBasicMaterial({ color: PAL.mars.streak, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
    streak: new THREE.LineBasicMaterial({ color: PAL.mars.streak, transparent: true, opacity: 0.0 }),
    terminal: std(0xc9d3dd, { roughness: 0.9 }), light: std(0xe0a458, { emissive: 0xe0a458, emissiveIntensity: 0.6 })
  };

  mats.discRear = mats.disc.clone();
  hazePatch(mats.aerial, { lights: true, tint: true });                      // night city lights, season tint, haze like the terrain

  // vehicle: CAD GLB, hand-built fallback only if it fails to load; plus a wireframe clone as the "digital twin" overlay
  let veh = null, gearY = GEAR_Y, rearAng = 0, lastT = 0;
  loadVehicle(mats).catch((e) => { console.warn('uam: kp2c.glb failed, using the fallback model', e); return makeVehicle(mats); })
    .then((v) => {
      if (disposed) return;
      veh = v; if (!v.fromCad) v.group.scale.setScalar(VEH_SCALE);   // hand-built KP2-c fallback is 2 m span: scale to the KP-2A size
      // wheel / skid bottom in the scene frame: the GLB's ground_y extra times the group scale (fallback: its skids at -0.318 m)
      gearY = (v.groundY != null ? v.groundY : -0.318) * v.group.scale.y;
      scene.add(veh.group);
      v.discs.slice(2).forEach((d) => { d.material = mats.discRear; });          // rear lift rotors: their own disc (they stop in cruise)
      needsRender = true;
    });

  // soft contact shadow under the vehicle (radial gradient sprite; fades with height)
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t;
  })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6 * VEH_SCALE, 3.6 * VEH_SCALE), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; scene.add(shadow);

  // ground (static; the city is at 1:1 scale around the pad): aerial imagery plane (lat/lon-aligned square of +-4400 m
  // around the pad, equirectangular like the city pack) rotated into the heading frame, over a plain far plane
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), mats.ground); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.5; scene.add(ground);   // only beyond the imagery (hidden in fog)
  const AERIAL = { half: 4400, lat: 37.51858, heading: 290 };                                   // must match tools/dl + osm_jamsil_pack.py
  const kx = 111320 * Math.cos(AERIAL.lat * DEG), ky = 110574, dlon = AERIAL.half / kx, dlat = AERIAL.half / ky;
  const aerial = new THREE.Mesh(new THREE.PlaneGeometry(2 * dlon * kx, 2 * dlat * ky), mats.aerial);
  { // plane local +x = east, local +y = north (after the -90° x-rotation, local +y points to world -z);
    // scene x = e·sin h + n·cos h, z = e·cos h − n·sin h  →  rotate about y so that east → (sin h, 0, cos h)
    // with rotation.y = θ (applied after the x-rotation, order YXZ) a local +x vector maps to (cos θ, 0, −sin θ);
    // we need east → (sin h, 0, cos h) → θ = atan2(−cos h, sin h); north then maps to (cos h, 0, −sin h) as required
    const h = AERIAL.heading * DEG; aerial.rotation.order = 'YXZ'; aerial.rotation.x = -Math.PI / 2; aerial.rotation.y = Math.atan2(-Math.cos(h), Math.sin(h));
  }
  scene.add(aerial);
  // Seoul around Jamsil: real terrain (mountains) to ~26 km, N Seoul Tower on Namsan, sky dome, snowfall (seoul_env.js)
  const sky = makeSky(); scene.add(sky.mesh);
  const snow = makeSnow(); scene.add(snow.pts);
  let terrainTexReady = null;
  const terrainImg = new Promise((res) => { terrainTexReady = res; });
  const terrainTex = texLoader.load(TERRAIN_TEX, (t) => { needsRender = true; terrainTexReady(t.image); });
  terrainTex.colorSpace = THREE.SRGBColorSpace; terrainTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const terrainMat = hazePatch(new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 1, metalness: 0 }), { lights: true, snow: true, tint: true });
  let terrain = null, tower = null, lotte = null, hill = null, skyline = null, lotteC = null, photoL = null, photoN = null, xmas = null, cityLights = null;
  photoL = makeBillboard({ url: ASSET('lotte_world_tower_cc0.webp'), height: LOTTE_CRUISE.height, at: [LOTTE_CRUISE.x, -3, LOTTE_CRUISE.z], onLoad: () => { needsRender = true; } }); scene.add(photoL.group);
  Promise.all([loadTerrain(), terrainImg]).then(([{ hdr, geo, heightAt }, img]) => {
    if (disposed) { geo.dispose(); return; }
    terrain = new THREE.Mesh(geo, terrainMat); terrain.frustumCulled = false; scene.add(terrain);
    ground.visible = false;                                                    // the terrain is the ground beyond the imagery now
    // landmarks, deliberately NOT to scale (see NOTES.md): N Seoul Tower x2.0 on a near Namsan-like hill, ahead of the cruise
    hill = makeNamsanHill({ x: NAMSAN.x, z: NAMSAN.z, rx: 1500, rz: 1000, rot: 0.5, top: NAMSAN.top }); scene.add(hill.mesh);
    tower = makeNamsanTower(hdr.tower, { scale: NAMSAN.scale, at: [NAMSAN.x, NAMSAN.top - 4 * NAMSAN.scale, NAMSAN.z] }); scene.add(tower.group);
    photoN = makeBillboard({ url: ASSET('n_seoul_tower_cc0.webp'), height: NAMSAN_PHOTO.height, at: [NAMSAN.x, NAMSAN.top - 10, NAMSAN.z], onLoad: () => { needsRender = true; } }); scene.add(photoN.group);
    try { skyline = makeSkyline({ img, wide: hdr.wide, heading: hdr.heading, heightAt }); scene.add(skyline.mesh); } catch (e) { console.warn('uam: far skyline skipped', e); }
    applyTheme(theme, bg);
  }).catch((e) => console.warn('uam: seoul_terrain.bin failed to load (mountains omitted)', e));
  const grid = new THREE.GridHelper(6000, 300, 0xc9d3dd, 0xc9d3dd); grid.position.y = 0.01; grid.material.transparent = true; grid.material.opacity = 0.25; scene.add(grid);

  // city: Jamsil, Seoul (Han River, Lotte World Tower, apartment blocks) from OpenStreetMap, loaded asynchronously
  lotte = makeLotteTower({ scale: LOTTE.scale, at: [LOTTE.x, -2, LOTTE.z] }); scene.add(lotte.group);
  lotteC = lotte.group.clone(); lotteC.position.set(LOTTE_CRUISE.x, -2, LOTTE_CRUISE.z); lotteC.scale.setScalar(LOTTE_CRUISE.height / 555); lotteC.visible = false; scene.add(lotteC);   // night: the lit 3D tower replaces the photo (shares geometry + materials)
  xmas = makeXmasTree({ at: [-85, 0, -62], size: 26 }); scene.add(xmas.group);   // procedural landmark (the OSM parts are dropped below)
  const city = new THREE.Group(); scene.add(city);
  loadCity().then((c) => {
    if (disposed) { c.buildings.dispose(); c.walls && c.walls.dispose(); c.water.dispose(); c.roads.dispose(); c.bridges && c.bridges.dispose(); return; }
    const b = new THREE.Mesh(c.buildings, mats.roof); b.frustumCulled = false; city.add(b);
    if (c.walls) { const wl = new THREE.Mesh(c.walls, mats.city); wl.frustumCulled = false; city.add(wl); }
    const w = new THREE.Mesh(c.water, mats.river); w.position.y = 0.3; w.frustumCulled = false; city.add(w);      // layers kept apart: imagery 0, water 0.3, roads 0.7
    const r = new THREE.LineSegments(c.roads, mats.road); r.position.y = 0.7; r.frustumCulled = false; city.add(r);
    if (!cityLights) { cityLights = makeCityLights(c.buildings.getAttribute('position').array, { max: 2600 }); cityLights.group.forEach((o) => scene.add(o)); }
    if (c.bridges) { const br = new THREE.Mesh(c.bridges, mats.pad); br.frustumCulled = false; city.add(br); }
    needsRender = true;
  }).catch((e) => console.warn('uam: jamsil_city.bin failed to load (city omitted)', e));

  // flight corridor ribbon over the river (illustrative), a little below the cruise altitude
  // (removed in v5: the translucent corridor plane read as a pale strip running to the horizon)

  // vertiport pad at the origin (illustrative location: riverside park at Jamsil) + a generic terminal block
  const PAD_SCALE = 3.4;                                                       // FATO sized for the 8.7 m KP-2A (plinth radius about 12 m)
  const pad = new THREE.Group(); pad.scale.set(PAD_SCALE, 1, PAD_SCALE); scene.add(pad);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(14, 0.06, 14), mats.apron); apron.position.y = 0.06; pad.add(apron);   // bottom face 3 cm above the imagery
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.14, 48), mats.pad); plinth.position.y = 0.13; pad.add(plinth);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.05, 8, 64), mats.padRing); ring.rotation.x = Math.PI / 2; ring.position.y = 0.205; pad.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.035, 8, 48), mats.padRing); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.205; pad.add(ring2);
  for (let i = 0; i < 4; i++) {   // TLOF: 4 short bars forming a generic square outline
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.02, 0.07), mats.padRing);
    if (i % 2 === 0) { b.position.set(0, 0.21, (i ? -1 : 1) * 0.8); } else { b.position.set((i === 1 ? 1 : -1) * 0.8, 0.21, 0); b.rotation.y = Math.PI / 2; }
    pad.add(b);
  }
  for (const [sx, sz, rx, rz] of [[0.09, 0.7, -0.28, 0], [0.09, 0.7, 0.28, 0], [0.56, 0.09, 0, 0]]) {   // generic "H" marker (reads from the approach side)
    const b = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.02, sz), mats.padRing); b.position.set(rx, 0.212, rz); pad.add(b);
  }
  for (let i = 0; i < 8; i++) {   // FATO edge lights around the plinth
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mats.light); const a = i * Math.PI / 4;
    l.position.set(Math.cos(a) * 3.85, 0.1, Math.sin(a) * 3.85); pad.add(l);
  }

  // streamlines
  const streaks = makeStreaks(72, mats.streak, VEH_SCALE); scene.add(streaks.obj);

  // ---------- look: Seoul season + time of day (visitor's clock; the ☀ / ☾ toggle overrides it for the visit) ----------
  // Both page backgrounds (Mars / Studio) show the real Seoul sky here: this section is a Seoul scene.
  const clock = seoulClock(opts, () => { applyTheme(theme, bg); });
  const tmpC = new THREE.Color(), sunV = new THREE.Vector3();
  const cur = { T: TOD_ENV.day, S: SEASON_ENV.autumn, tod: 'day' };
  let snowBase = 0;
  // festive theme (lib/festive.js): visitor toggle, off by default; festK fades 0..1 (no fade with reduced motion)
  let festTarget = festiveOn() ? 1 : 0, festK = reduced ? festTarget : 0;
  const offFestive = onFestive((on) => { festTarget = on ? 1 : 0; if (reduced) festK = festTarget; needsRender = true; });
  const PHOTO_LOOK = { day: [1, 1, 1], dusk: [0.78, 0.6, 0.62] };
  function applyTheme(th, b) {
    if (th !== theme) clock.toggle(th);                                       // a press on the toggle: light = day, dark = night
    theme = th; bg = b; el.dataset.theme = th; el.dataset.bg = b;
    const season = clock.season, tod = clock.tod, T = TOD_ENV[tod], S = SEASON_ENV[season];
    el.dataset.season = season; el.dataset.tod = tod;
    const pal = T.dark ? PAL.dark : PAL.light;
    // sky + haze: the horizon takes the season's haze colour by day (yellow dust in spring, humid summer, crisp autumn)
    const hz = T.dark ? S.hazeK * 0.3 : S.hazeK;
    const hor = new THREE.Color(T.hor).lerp(tmpC.set(S.haze), hz);
    const u = sky.mat.uniforms;
    u.zen.value.set(T.zen); u.hor.value.copy(hor); u.hdri.value = skyTex ? T.hdri : 0; u.stars.value = T.stars;
    u.cloudTint.value.set(T.cloud); if (season === 'winter' && tod === 'day') u.cloudTint.value.multiplyScalar(0.92);
    const sunEl = T.sunEl != null ? T.sunEl : S.sunEl;
    skyDir(290, T.sunAz, sunEl, sunV); u.sunDir.value.copy(sunV); u.sunCol.value.set(T.sunCol);
    scene.background = null;
    WATER.hor.value.copy(hor);   // the river reflects the horizon of this time of day and season
    scene.fog = new THREE.Fog(hor.getHex(), 260, S.far);                       // the city recedes into the haze; the ridges use the longer visibility
    HAZE.vis.value = S.vis; HAZE.snow.value = S.snow; HAZE.snowFlat.value = S.snowFlat;
    HAZE.lights.value = T.lights; HAZE.tint.value.setRGB(...S.tint);
    if (T.dark) HAZE.tint.value.multiplyScalar(tod === 'night' ? 0.35 : 0.7);
    // ground layers and the pad follow day / night
    mats.ground.color.set(pal.ground); mats.apron.color.set(pal.apron); mats.pad.color.set(pal.pad); mats.padRing.color.set(pal.padRing);
    mats.streak.color.set(pal.streak); mats.terminal.color.set(T.dark ? 0x4a5563 : 0xc9d3dd);
    mats.city.color.set(tod === 'night' ? 0x6f7987 : tod === 'dusk' ? 0xaab2bd : 0xe6e9ec); mats.roof.color.set(pal.city); mats.river.color.set(pal.river); mats.road.color.set(pal.road);
    mats.aerial.color.set(0xffffff);
    // lit windows at dusk and night (the facade texture as a warm glow)
    mats.city.emissiveMap = facadeLitTex; mats.city.emissive.set(0xffc27a); mats.city.emissiveIntensity = T.win; mats.city.needsUpdate = true;
    cur.T = T; cur.S = S; cur.tod = tod;
    const nk = tod === 'night' ? 1 : tod === 'dusk' ? 0.5 : 0;
    if (tower) tower.setNight(nk);
    if (lotte) lotte.setNight(nk);
    if (skyline) skyline.setNight(T.win);
    snowBase = S.fall ? (T.dark ? 0.7 : 0.9) : 0;
    grid.visible = false;
    const envI = T.env;
    scene.traverse((o) => { if (o.isMesh && o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = envI; });
    Object.values(mats).forEach((m) => { if ('envMapIntensity' in m) m.envMapIntensity = envI; });
    terrainMat.envMapIntensity = envI;
    hemi.color.set(T.hemiSky); hemi.groundColor.set(T.hemiGnd); hemi.intensity = T.hemi;
    key.color.set(T.keyCol); key.intensity = T.key; key.position.copy(sunV).multiplyScalar(30);
    fill.color.set(T.dark ? 0x8aa0d0 : 0xdfe8f2); fill.intensity = T.dark ? 0.35 : 0.6;
    needsRender = true;
  }

  // ---------- sizing ----------
  let W = 1, H = 1;
  function resize() {
    const r = el.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); needsRender = true;
  }
  const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => resize()) : null; ro && ro.observe(el);

  // ---------- per-frame state ----------
  let lastF = 0, p = 0, t0 = performance.now(), visible = true, needsRender = true, raf = 0, lastPhase = '', disposed = false;
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); if (visible) needsRender = true; }, { threshold: 0 }) : null;
  io && io.observe(el);
  const vPos = new THREE.Vector3(), off = new THREE.Vector3(), target = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();

  function frame(now) {
    const t = reduced ? 0 : (now - t0) / 1000, dtF = clamp(t - lastF, 0, 0.1); lastF = t;
    WATER.t.value = t;
    const d = distOf(p), alt = altOf(p, gearY), tilt = tiltOf(p), spd = speedOf(p), w = gustOf(p), ph = phaseOf(p);

    // vehicle pose
    vPos.set(d, alt, 0);
    const hoverAmt = 1 - smooth(p, 0.22, 0.34);
    vPos.y += hoverAmt * 0.05 * VEH_SCALE * Math.sin(t * 1.3) * (p > 0.04 ? 1 : 0);
    vPos.z += (-w * 0.9 + w * 0.12 * Math.sin(t * 0.9)) * VEH_SCALE;          // downwind drift
    const airborne = smooth(p, 0.03, 0.08);                                     // on the pad the vehicle stands level on its wheels
    let pitch = -4.5 * DEG * bump(p, 0.26, 0.40) + 4 * DEG * bump(p, 0.36, 0.54) + airborne * hoverAmt * 0.6 * DEG * Math.sin(t * 0.7);
    let roll = airborne * hoverAmt * 0.8 * DEG * Math.sin(t * 0.9 + 1) + spd * 1.2 * DEG * Math.sin(t * 0.5);
    let yaw = 0;
    if (w > 0) {                                                                // weathercock into the wind (+z side), larger with intensity
      const q = (p - PH.cruiseEnd) / (1 - PH.cruiseEnd);
      yaw = -(w * 7 * DEG) - w * 2.6 * DEG * Math.sin(2 * Math.PI * (2.4 * q) + t * 0.6);
      roll += w * 3 * DEG * Math.sin(2 * Math.PI * (2.4 * q) + 0.8 + t * 0.6);
      pitch += w * 0.8 * DEG * Math.sin(2 * Math.PI * 1.7 * q);
      vPos.y += w * 0.25 * VEH_SCALE * Math.sin(2 * Math.PI * 1.3 * q);
    }
    const spool = smooth(p, 0.005, 0.04);                                       // rotors spool up before lift-off
    if (veh) {
      veh.group.position.copy(vPos);
      veh.group.rotation.set(roll, yaw, pitch, 'YZX');
      // KP-2A rotors: the front pair (FL, FR) tilts forward for cruise; the rear pair (RL, RR) are fixed lift rotors, always
      // pointing up, spinning for take-off, hover and transition and stopped once the vehicle is wing-borne (they spin down
      // over the scroll range, integrated in time so they slow down instead of jumping)
      const rearRun = 1 - smooth(p, 0.46, 0.56), dt = clamp(t - lastT, 0, 0.1); lastT = t;
      rearAng += dt * 38 * spool * rearRun;
      veh.nacelles.forEach((n, i) => { n.rotation.z = i < 2 ? -tilt : 0; });
      const spin = (t * 38 + p * 60) * spool;
      veh.blades.forEach((b, i) => { b.rotation.y = (i < 2 ? spin : rearAng) * (i % 2 ? -1 : 1) + i; });
      mats.disc.opacity = 0.16 * spool;                                         // translucent rotor discs only at speed
      mats.discRear.opacity = 0.16 * spool * rearRun;
    }
    // digital-twin overlay near the end: a thin wire-edge skin drawn exactly on the vehicle (same pose; only a few mm of
    // illustrative jitter) so it reads as one aircraft with a "scanned" twin, not as a second aircraft
    const twin = smooth(p, 0.78, 0.86);                                         // HUD only (simulation vs flight-test bars); no wireframe overlay
    // contact shadow: on the pad plinth while over it, else on the ground/water; fades and spreads with height
    const overPad = Math.abs(vPos.x) < 6.5 * PAD_SCALE && Math.abs(vPos.z) < 6.5 * PAD_SCALE, gy = overPad ? PAD_TOP : 0.35;
    const hAbove = Math.max(0, vPos.y + gearY - gy) / VEH_SCALE;
    shadow.position.set(vPos.x, gy + 0.04, vPos.z); shadow.material.opacity = clamp(0.95 / (1 + 1.4 * hAbove), 0, 0.95);
    const ss = 1 + 0.18 * hAbove; shadow.scale.set(ss, ss, 1); shadow.visible = shadow.material.opacity > 0.03;

    // world (static city; only the streamlines follow the vehicle)
    const flowOn = smooth(p, 0.56, 0.64);
    mats.streak.opacity = 0.16 * flowOn + 0.3 * w;
    streaks.obj.visible = mats.streak.opacity > 0.01;
    if (streaks.obj.visible) {
      streaks.obj.position.copy(vPos);
      streaks.update((t * 0.45 + p * 9) % 1, 0.42 * w, 0.7 + 0.4 * w);
    }

    // camera: chase offset with a gentle orbit in hover; frame the vehicle off-centre so the text panel has room
    camOffset(p, off);
    if (W / H < 1.05) off.multiplyScalar(1.45);                                // portrait: narrower horizontal FOV, pull back
    const orb = hoverAmt * 0.18 * Math.sin(t * 0.25);
    const ox = off.x * Math.cos(orb) - off.z * Math.sin(orb), oz = off.x * Math.sin(orb) + off.z * Math.cos(orb);
    camera.position.set(vPos.x + ox, Math.max(0.6, vPos.y + off.y), vPos.z + oz);
    camera.lookAt(vPos);
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    const dist = off.length(), wide = W / H > 1.05;
    target.copy(vPos).addScaledVector(right, wide ? 0.30 * dist : 0).addScaledVector(up, wide ? 0.02 * dist : -0.2 * dist);
    // cruise: aim a little higher so the skyline ahead (Namsan and N Seoul Tower, the mountains) sits inside the frame
    { const cr = smooth(p, 0.42, 0.58) * (1 - smooth(p, 0.72, 0.80));
      target.addScaledVector(up, (wide ? 0.17 : 0.38) * dist * cr).addScaledVector(right, (wide ? 0.08 : -0.04) * dist * cr); }
    // take-off / hover / transition: aim a little higher so the Lotte World Tower (port side) fits in the frame
    target.addScaledVector(up, (wide ? 0.19 - 0.06 * smooth(p, 0, 0.15) : 0.06) * dist * (1 - smooth(p, 0.40, 0.55)));
    camera.lookAt(target);

    // HUD / panel state
    if (ph !== lastPhase) { lastPhase = ph; dom.panel.dataset.phase = ph; dom.hud.dataset.phase = ph;
      dom.phase.textContent = ph === 'hover' ? 'Hover' : ph === 'transition' ? 'Transition' : ph === 'cruise' ? 'Cruise · wing-borne' : 'Crosswind'; }
    const tiltDeg = Math.round(tilt / DEG); if (dom.tilt._v !== tiltDeg) { dom.tilt._v = tiltDeg; dom.tilt.textContent = tiltDeg + '°'; }
    const wl = w < 0.05 ? 'none' : w < 0.75 ? 'light' : 'moderate'; if (dom.windv._v !== wl) { dom.windv._v = wl; dom.windv.textContent = wl; }
    const yb = Math.round(100 * clamp(w * 0.95, 0, 1)), bb = Math.round(100 * clamp(w * 0.85, 0, 1));
    if (dom.bYaw._v !== yb) { dom.bYaw._v = yb; dom.bYaw.style.width = yb + '%'; }
    if (dom.bBeta._v !== bb) { dom.bBeta._v = bb; dom.bBeta.style.width = bb + '%'; }
    const twinOn = twin > 0.5 ? 'on' : 'off'; if (dom.hud.dataset.twin !== twinOn) dom.hud.dataset.twin = twinOn;
    if (twinOn === 'on') {   // illustrative "simulation vs flight test" bars: same quantity, the flight trace a little noisier; no numbers shown
      const sb = Math.round(100 * clamp(0.3 + 0.6 * w, 0, 1)), fb = Math.round(100 * clamp(0.3 + 0.6 * w + 0.05 * Math.sin(t * 2.3 + p * 40), 0, 1));
      if (dom.bSim._v !== sb) { dom.bSim._v = sb; dom.bSim.style.width = sb + '%'; }
      if (dom.bFly._v !== fb) { dom.bFly._v = fb; dom.bFly.style.width = fb + '%'; }
    }

    // landmarks: 3D Lotte near the pad for take-off / hover; in cruise real photo cut-outs (day / dusk) or the lit 3D models (night)
    {
      const T = cur.T, night = cur.tod === 'night', cr = smooth(p, 0.38, 0.5);
      if (lotte) lotte.group.visible = p < 0.46;
      const photoOn = !night && cr > 0.01;
      if (photoL) { photoL.group.visible = photoL.loaded && photoOn; photoL.face(camera); photoL.mat.opacity = cr; photoL.mat.color.setRGB(...(PHOTO_LOOK[cur.tod] || PHOTO_LOOK.day)); }
      if (photoN) { photoN.group.visible = photoN.loaded && photoOn; photoN.face(camera); photoN.mat.opacity = cr; photoN.mat.color.setRGB(...(PHOTO_LOOK[cur.tod] || PHOTO_LOOK.day)); }
      if (lotteC) lotteC.visible = (night || !(photoL && photoL.loaded)) && p >= 0.4;
      if (tower) tower.group.visible = night || !(photoN && photoN.loaded) || cr < 0.5;
      // festive
      if (festK !== festTarget) { festK = reduced ? festTarget : festK + clamp(festTarget - festK, -1, 1) * Math.min(1, 0.06 + dtF * 1.6); if (Math.abs(festK - festTarget) < 0.01) festK = festTarget; }
      const tt = reduced ? 0 : t;
      if (xmas) xmas.setLevel(festK, T.dark, tt, reduced);
      if (cityLights) cityLights.setLevel(festK, T.dark, tt, reduced);
      if (lotte) lotte.setFestive(festK, tt);
      if (tower) tower.setFestive(festK, tt);
      const fallOn = cur.S.fall ? snowBase : festK * (T.dark ? 0.45 : 0.55);
      snow.mat.uniforms.op.value = fallOn; snow.pts.visible = fallOn > 0.01;
      if (festK !== festTarget) needsRender = true;
    }
    sky.mesh.position.copy(camera.position);                                   // the sky dome follows the camera
    if (snow.pts.visible) { const su = snow.mat.uniforms; su.time.value = reduced ? 3 : t; su.cam.value.copy(camera.position); su.ppm.value = H * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * DEG / 2)); }
    renderer.render(scene, camera);
    needsRender = false;
  }

  function loop(now) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (!visible) return;
    if (reduced && !needsRender) return;       // reduced motion: render only when something changed
    frame(now);
  }

  applyTheme(theme, bg); resize(); raf = requestAnimationFrame(loop);

  return {
    update(np) { const v = clamp(+np || 0, 0, 1); if (v !== p) { p = v; needsRender = true; } },
    resize,
    setTheme(th, b) { applyTheme(th || theme, b || bg); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); ro && ro.disconnect(); io && io.disconnect();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      Object.values(mats).forEach(m => m.dispose()); grid.material.dispose(); grid.geometry.dispose(); shadow.material.dispose(); shadowTex.dispose();
      clock.dispose(); snow.dispose(); sky.mat.dispose(); terrainMat.dispose(); terrainTex.dispose(); tower && tower.dispose(); lotte && lotte.dispose(); hill && hill.dispose(); skyline && skyline.dispose(); photoL && photoL.dispose(); photoN && photoN.dispose(); xmas && xmas.dispose(); cityLights && cityLights.dispose(); offFestive();
      facadeTex.dispose(); facadeLitTex.dispose(); aerialTex.dispose(); skyTex && skyTex.dispose(); envTex && envTex.dispose(); pmrem.dispose();
      renderer.dispose(); el.innerHTML = ''; el.classList.remove('m-uam');
    }
  };
}
