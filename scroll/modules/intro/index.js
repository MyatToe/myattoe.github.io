// Module "intro": Gwanghwamun Gate (Seoul, a real photograph, ground level) -> tilt up and rise -> real satellite view of
// Seoul -> through a cloud deck -> Earth (over Seoul) -> pull back -> stylised solar system -> transfer to Mars -> descent ->
// the hero frame of the shared vehicle canvas. Scroll-driven (p = 0..1), one WebGL canvas, three.js scenes:
//   "photo"  : full-screen shader that animates a real blue-hour photo of Gwanghwamun (dolly, tilt-up, bloom, grading)
//   "leaves" : falling ginkgo and maple leaves over the photo (one instanced draw call)
//   "city"   : the satellite view of Seoul (Sentinel-2 mosaic on a ground plane, units of 5 m) + lights for the vehicle
//   "clouds" : a procedural sprite cloud deck rendered as an overlay with a virtual "city camera" (so it continues
//              over the globe after the scene switch)
//   "space"  : textured Earth (NASA Blue Marble + Black Marble + clouds), Moon, Sun, orbits, planets, textured Mars
//   "ground" : the same Mars environment and vehicle rig as scroll/main.js (lib/extras.js helpers), hero framing
// Everything is illustrative (not to scale, not a trajectory computation). Contract: see ../README.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { festiveOn, onFestive } from '../../../lib/festive.js';
import { makeMaterials, matFor, addBoxUVs, springRig, createMars, MARS, TWIST, addWingVeins, refineAlongX, RIM_LIGHTS, RIM_COLOR } from '../../../lib/extras.js';

export const meta = { id: 'intro', title: 'From Seoul to Mars', minHeightVh: 550 };

// ---------- helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);            // easeInOutCubic
const ramp = (p, a, b) => ease(clamp((p - a) / (b - a), 0, 1));                                 // eased 0..1 over [a, b]
const lin = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
const sstep = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------- assets (NASA public domain, see ../../assets/nasa/SOURCES.md) ----------
// Smaller pictures on small screens. A phone or a small tablet shows the globe and the photographs at a fraction of the
// pixels a desktop does, so it gets half-size files (about 2 MB less to download). Also used when the visitor's browser
// asks for less data (Save-Data). Decided once at load, from the screen and not from the window, so that resizing a
// desktop window never changes the files.
const LITE = (() => {
  try {
    const sd = navigator.connection && navigator.connection.saveData;
    return !!sd || Math.min(screen.width, screen.height) <= 820;
  } catch (e) { return false; }
})();
const here = (f) => new URL(f, import.meta.url).href;
const photo = (name, big, small) => { const w = LITE ? small : big; return [here(`./assets/photo/${name}_${w}.webp`), here(`./assets/photo/${name}_${w}.jpg`)]; };
const A = {
  earthDay: here(LITE ? '../../assets/nasa/earth_day_2048.jpg' : '../../assets/nasa/earth_day_4096.jpg'),
  earthNight: here('../../assets/nasa/earth_night_2048.jpg'),
  earthClouds: here(LITE ? '../../assets/nasa/earth_clouds_1024.jpg' : '../../assets/nasa/earth_clouds_2048.jpg'),
  mars: here('../../assets/nasa/mars_viking_1440.jpg'),
  horizon: here('../../../assets/nasa/jezero_horizon_strip.png'),
  model: here('../../../model/fwmav.glb'),
  // Seoul opening (self-hosted; credits in ./assets/photo/SOURCES.md): WebP first, JPEG fallback
  gateDusk: photo('gate_dusk', 3200, 1600),
  gateDay: photo('gate_day', 3200, 1600),
  seoul: photo('seoul_s2', 2560, 1280),
  board: new URL('../board/board.glb', import.meta.url).href,
  boardPlacement: new URL('../board/placement.json', import.meta.url).href,
};

// ---------- geography / layout constants ----------
const GATE = { lat: 37.5759, lon: 126.9768 };                  // Gwanghwamun Gate, Seoul (deg N, deg E)
// The Blue Marble texture is equirectangular with 180 W at u = 0. On a three.js SphereGeometry, u = 0 is at -x and
// u = 0.25 at +z, so a point at (lon, lat) is at (cos lon cos lat, sin lat, -sin lon cos lat). Rotating the globe by
// 3pi/2 - lon about y brings that meridian to +z (towards the camera).
const earthYaw = (lonDeg) => 1.5 * Math.PI - lonDeg * D2R;
// The Blue Marble cloud mask is a separate composite; it is shifted in longitude so that Korea is not under a cloud band
// (mean cloud cover in a 16 x 10 deg window around Seoul: 0.29 unshifted, 0.01 at this offset). Illustrative.
const CLOUD_U0 = -0.20;
// Stylised solar system (local frame: orbits in the xz plane, not to scale). Earth and Mars are highlighted.
const ORBITS = {
  mercury: { r: 3.4, size: 0.055, color: 0x9d9a94, ang: 1.15 },
  venus: { r: 5.1, size: 0.095, color: 0xd8c7a0, ang: 2.55 },
  earth: { r: 8.0, size: 0.16, ang: 3.55 },                 // textured Earth (the same globe as the close-up)
  mars: { r: 11.4, size: 0.12, ang: 3.55 + Math.PI },        // textured Mars, opposite Earth: a Hohmann-type half-ellipse
  jupiter: { r: 16.4, size: 0.36, color: 0xc7a98a, ang: 4.35 },
  saturn: { r: 21.0, size: 0.30, color: 0xd9c7a2, ang: 5.75, ring: true },
};
const EARTH_L = new THREE.Vector3(ORBITS.earth.r * Math.cos(ORBITS.earth.ang), 0, ORBITS.earth.r * Math.sin(ORBITS.earth.ang));
const MARS_L = new THREE.Vector3(ORBITS.mars.r * Math.cos(ORBITS.mars.ang), 0, ORBITS.mars.r * Math.sin(ORBITS.mars.ang));
const SUN_DIR = new THREE.Vector3(0.74, 0.22, 0.64).normalize();   // world: Sun as seen from Earth in the close-up (Korea in daylight, terminator on the left)
// Transfer arc Earth -> Mars: half ellipse with periapsis at Earth's orbit and apoapsis at Mars' (local frame).
const ARC_A = (ORBITS.earth.r + ORBITS.mars.r) / 2, ARC_E = (ORBITS.mars.r - ORBITS.earth.r) / (ORBITS.mars.r + ORBITS.earth.r);
function arcLocal(u, out) {                                   // u = 0 at Earth .. 1 at Mars
  const nu = u * Math.PI, r = (ARC_A * (1 - ARC_E * ARC_E)) / (1 + ARC_E * Math.cos(nu)), a = ORBITS.earth.ang + nu;
  return out.set(r * Math.cos(a), 0, r * Math.sin(a));
}
// Hero framing of the shared vehicle canvas (scroll/main.js KEYS_DESKTOP[0] / KEYS_MOBILE[0]); target (0, 0.6, 0) cm.
const HERO_D = { az: -32, el: 14, dist: 33, sx: 0.30, sy: 0.00, fov: 35 };
const HERO_M = { az: -25, el: 16, dist: 52, sx: 0.00, sy: 0.36, fov: 42 };
const HERO_TARGET = new THREE.Vector3(0, 0.6, 0);
const FLAP_HZ = 1.4, PITCH_LAG = 0.03, GEAR_RATIO = 70 / 7;
// ---------- timeline ----------
// Opening in p: 0..0.12 the Gwanghwamun photo (dolly), 0.12..0.158 tilt up into the sky, 0.148..0.168 cross-fade to the
// satellite view of Seoul, rise to the cloud deck, scene switch under the white-out at P.switchAt, Earth revealed by
// P.riseEnd. The former storyboard (q) is mapped onto p >= P.switchAt; its last quarter (arrival, descent, hero hand-off
// at 0.875 / 0.95 / 0.955-0.99) is left as identity so scroll/main.js' hand-off hook is unchanged.
const P = { gateEnd: 0.12, tiltEnd: 0.158, aerialIn: 0.148, photoOut: 0.168, switchAt: 0.225, riseEnd: 0.26 };
const SEG = [[P.switchAt, 0.42, 0, 0.30], [0.42, 0.60, 0.30, 0.55], [0.60, 0.75, 0.55, 0.75], [0.75, 1, 0.75, 1]];
function toQ(p) { if (p <= P.switchAt) return 0; for (const [a, b, c, d] of SEG) if (p <= b) return c + ((d - c) * (p - a)) / (b - a); return 1; }
// Stage boundaries in q (the former storyboard)
const S = { earthEnd: 0.15, pullEnd: 0.30, sysEnd: 0.55, travelEnd: 0.75, switchAt: 0.875, heroAt: 0.95 };
// cloud deck (units of AER.k = 5 m above the ground, i.e. ~6-10 km; deck centre 1600 is reached at p = P.switchAt);
// after the switch the virtual camera races up so the deck shrinks away under the globe
const DECK = { lo: 1250, hi: 1950 };

// ---------- shaders ----------
const EARTH_VS = `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
const EARTH_FS = `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  uniform sampler2D dayMap, nightMap, cloudMap; uniform vec3 sunDir; uniform float cloudShift;
  void main(){
    vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP);
    float ndl = dot(n, sunDir);
    float day = smoothstep(-0.10, 0.22, ndl);
    float sun = 0.12 + 1.05 * max(ndl, 0.0);
    vec3 dayC = texture2D(dayMap, vUv).rgb * sun;
    vec3 nightC = texture2D(nightMap, vUv).rgb * 1.7 + vec3(0.004, 0.006, 0.012);
    float cl = texture2D(cloudMap, vUv + vec2(cloudShift, 0.0)).r;
    vec3 surf = mix(nightC, dayC, day);
    vec3 cloudC = vec3(1.0, 0.99, 0.97) * (0.06 + 1.0 * max(ndl, 0.0));
    vec3 c = mix(surf, cloudC, cl * (0.88 * day + 0.05));
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.2);
    c += vec3(0.30, 0.52, 0.95) * fres * (0.22 + 0.78 * day) * 0.75;      // in-disc atmosphere rim
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;
const GLOW_VS = `varying vec3 vNv; varying vec3 vNw; void main(){ vNv = normalize(normalMatrix * normal); vNw = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GLOW_FS = `varying vec3 vNv; varying vec3 vNw; uniform vec3 color, sunDir; uniform float strength, width;
  void main(){
    float d = -dot(normalize(vNv), vec3(0.0, 0.0, 1.0));              // 0 at the outer limb .. ~width at the planet limb
    float a = smoothstep(0.0, width, d);
    float lit = clamp(dot(normalize(vNw), sunDir) * 1.6 + 0.55, 0.0, 1.0);
    gl_FragColor = vec4(color * a * lit * strength, 1.0);
    #include <colorspace_fragment>
  }`;
function glowSphere(radius, color, strength, width, sunDir) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.ShaderMaterial({
    vertexShader: GLOW_VS, fragmentShader: GLOW_FS, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    uniforms: { color: { value: new THREE.Color(color) }, sunDir: { value: sunDir }, strength: { value: strength }, width: { value: width } },
  }));
  m.renderOrder = 2; return m;
}
function radialSprite(inner, outer, size) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1); return s;
}

// value-noise cloud blob (white tops, bluish-grey shaded bottoms, soft alpha)
function cloudTexture(seed) {
  const N = 192, r = rng(seed), lat = [];
  for (let o = 0; o < 4; o++) { const n = 6 << o, a = new Float32Array((n + 1) * (n + 1)); for (let i = 0; i < a.length; i++) a[i] = r(); lat.push([n, a]); }
  const sm = (x) => x * x * (3 - 2 * x);
  const sample = (o, u, v) => {
    const [n, a] = lat[o], x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = sm(x - i), fy = sm(y - j);
    const g = (ii, jj) => a[Math.min(n, jj) * (n + 1) + Math.min(n, ii)];
    return lerp(lerp(g(i, j), g(i + 1, j), fx), lerp(g(i, j + 1), g(i + 1, j + 1), fx), fy);
  };
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    let n = 0, amp = 0.5, tot = 0; for (let o = 0; o < 4; o++) { n += amp * sample(o, u, v); tot += amp; amp *= 0.5; } n /= tot;
    const dx = u - 0.5, dy = (v - 0.52) * 1.4, shape = clamp(1 - Math.sqrt(dx * dx + dy * dy) * 2, 0, 1);
    const a = clamp((n * 1.2 + shape * 0.9 - 0.85) * 2.6, 0, 1) * clamp(shape * 2.2, 0, 1);       // full body, noise-torn edges
    const lit = clamp((n - 0.35) * 2.0 + (0.5 - v) * 0.9, 0, 1), k = 4 * (y * N + x);
    img.data[k] = 255 * lerp(0.60, 1, lit); img.data[k + 1] = 255 * lerp(0.66, 1, lit); img.data[k + 2] = 255 * lerp(0.78, 1, lit); img.data[k + 3] = 255 * a;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- the Seoul opening: a real photograph of Gwanghwamun, then real satellite imagery of Seoul ----------
// Photo: "경복궁 광화문 (2012)" by the Korea Heritage Service (문화재청), KOGL Type 1 (공공누리 제1유형), Wikimedia Commons:
// the gate at blue hour. People, their long-exposure ghosts and the vehicle light trails were digitally removed (LaMa
// inpainting), see assets/photo/SOURCES.md. PHOTO_FS draws it full-screen and makes the still move like a camera shot:
//   - a dolly: the gate/wall plane scales about the gate centre while the plaza in front (a ground plane below the gate
//     base line) expands faster, as it does when the camera moves forward (exact ground homography, no seam)
//   - a tilt-up past the top edge of the photo into the evening sky (the photo's top row, blurred, towards a deeper zenith)
//   - a soft bloom on the lit roof, beams and wall (from a blurred mip of the photo), breathing very slowly
//   - a natural cinematic grade (cool shadows, warm highlights, gentle contrast), vignette and fine grain
// Studio LIGHT uses a daytime photo instead ("Kwanghwamun" by Pulgasari, public domain, people/vehicles/signal pole removed);
// the theme switch cross-fades between the two (setTheme). Each photo has its own gate alignment numbers so the label,
// the vehicle and the framing line up in both.
// Image coordinates: X = u * aspect, Y = 1 - v (0 at the top .. 1 at the bottom), in image heights.
//   gateX / horizon / base / roofTop / archY: gate centre, eye-level horizon, gate base line, roof top, arch middle
//   h / mobH: window height on desktop / mobile; fx: gate position across the screen (desktop); mirror: how far (image
//   units) the window may reach past the left/right edge (mirrored), up: how far above the photo (continued sky)
//   base is the line below which the image is treated as ground (the day photo's planters stand above it, so they scale
//   with the gate instead of being stretched); the dolly is normalised by (base - horizon) so the gate grows the same
const PHOTOS = {
  dusk: { urls: 'gateDusk', aspect: 4000 / 2385, gateX: 0.509 * (4000 / 2385), horizon: 0.775, base: 0.807, roofTop: 0.470, archY: 0.745,
    h: 0.86, mobH: 1.32, fx: 0.645, mirror: 0, up: 0.4, zenith: [0.010, 0.065, 0.27], bloom: 0.35, grade: 1,
    credit: 'Gwanghwamun photo: Korea Heritage Service (문화재청), KOGL Type 1, via Wikimedia Commons (people and vehicles removed).' },
  day: { urls: 'gateDay', aspect: 4 / 3, gateX: 0.530 * (4 / 3), horizon: 0.700, base: 0.885, roofTop: 0.300, archY: 0.672,
    h: 1.15, mobH: 1.85, fx: 0.68, mirror: 0.56, up: 0.9, zenith: [0.17, 0.39, 0.78], bloom: 0, grade: 0,
    credit: 'Gwanghwamun photo: Pulgasari, public domain, via Wikimedia Commons (people, vehicles and a signal pole removed).' },
};
// ---------- season and time of day: from the visitor's own clock (shared with the UAM scene: lib/seoul_time.js) ----------
import { SEASONS, TODS, seasonOf, timeOfDay } from '../../../lib/seoul_time.js';
export { SEASONS, TODS, seasonOf, timeOfDay };
// photo look per season: tint, saturation, snow on the plaza, summer sun glow (daytime photo only)
const SEASON_LOOK = {
  spring: { tint: [1.02, 0.995, 1.0], sat: 1.05, snow: 0, sun: 0.35 },
  summer: { tint: [1.04, 1.015, 0.95], sat: 1.14, snow: 0, sun: 1 },
  autumn: { tint: [1, 1, 1], sat: 1, snow: 0, sun: 0 },
  winter: { tint: [0.95, 0.985, 1.05], sat: 0.8, snow: 0.75, sun: 0 },
};
// particles over the photo: kinds [kind, cumulative share] (0 ginkgo, 1 maple, 2 cherry petal, 3 soft dot), size and
// fall-speed factors, hover (drift in place instead of falling), dot colour / alpha / glow (pulsing), counts [desktop, mobile, reduced motion]
const PARTICLES = {
  autumn: { kinds: [[0, 0.62], [1, 1]], size: 1, speed: 1, hover: 0, n: [96, 30, 14] },
  spring: { kinds: [[2, 1]], size: 0.55, speed: 0.6, hover: 0, n: [160, 54, 18] },
  winter: { kinds: [[3, 1]], size: 0.5, speed: 0.45, hover: 0, n: [480, 170, 30], dot: [0.97, 0.98, 1.0], dotA: 1, glow: 0 },
  summerDay: { kinds: [[3, 1]], size: 0.3, speed: 0, hover: 1, n: [40, 16, 6], dot: [1.0, 0.95, 0.78], dotA: 0.55, glow: 0.5 },      // pollen in the sun
  festive: { kinds: [[3, 1]], size: 0.5, speed: 0.45, hover: 0, n: [300, 110, 30], dot: [0.97, 0.98, 1.0], dotA: 1, glow: 0 },   // Christmas toggle: gentle snow in any season
  summerNight: { kinds: [[3, 1]], size: 0.55, speed: 0, hover: 1, n: [55, 22, 8], dot: [0.80, 1.0, 0.42], dotA: 1, glow: 1 },      // fireflies
};

const PHOTO_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PHOTO_FS = `varying vec2 vUv;
  uniform sampler2D photo; uniform vec4 win, geo; uniform vec3 zenith; uniform float dolly, time, whiten, fade, ready, grain, bloom, grade;
  uniform vec3 tint, snowCol; uniform float sat, snow, sun, night, xmas, xlit;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main(){
    // window point (image units, before the dolly): win = (centre X, centre Y, height, viewport aspect)
    vec2 Q = vec2(win.x + (vUv.x - 0.5) * win.w * win.z, win.y + (0.5 - vUv.y) * win.z);
    float ASPECT = geo.x, GX = geo.y, HZ = geo.z, VB = geo.w;
    vec2 P = vec2(GX, HZ), d = Q - P;
    float yB = VB / (1.0 - dolly * VB);                          // the gate base line after the dolly
    vec2 src = d.y > yB ? P + d / (1.0 + dolly * d.y) : P + d * (1.0 - dolly * VB);
    vec3 col;
    float mx = src.x < 0.0 ? -src.x : (src.x > ASPECT ? 2.0 * ASPECT - src.x : src.x);   // mirrored past the side edges
    float sx = clamp(mx / ASPECT, 0.002, 0.998);
    // the evening sky continued above the photo: the photo's top rows (row-averaged by a high mip) deepening to the zenith;
    // blended into the photo over its top 8 % so there is no edge
    // (only computed near and above the top edge: saves 7 texture reads on most pixels)
    vec3 ext = zenith;
    if (src.y < 0.08) {
      vec3 top = vec3(0.0);
      for (int k = -3; k <= 3; k++) top += texture2D(photo, vec2(clamp(sx + float(k) * 0.07, 0.01, 0.99), 0.97), 7.0).rgb;
      ext = mix(top / 7.0, zenith, smoothstep(-0.03, 0.9, -src.y));
    }
    if (src.y < 0.0) col = ext;
    else {
      vec2 uv = vec2(sx, 1.0 - min(src.y, 0.998));
      col = texture2D(photo, uv).rgb;
      if (bloom > 0.0) {                                           // soft glow of the lit parts (the daytime photo has none: skip 2 reads)
        vec3 g1 = texture2D(photo, uv, 3.5).rgb, g2 = texture2D(photo, uv, 5.5).rgb;
        vec3 glow = max(g1 - 0.80, 0.0) + 0.6 * max(g2 - 0.72, 0.0);
        col += glow * bloom * vec3(1.0, 0.82, 0.55);
      }
      // winter: snow on the plaza (below the horizon line), keeping the photo's texture in it
      if (snow > 0.0) col = mix(col, snowCol * (0.78 + 0.45 * dot(col, vec3(0.333))), snow * smoothstep(HZ + 0.012, HZ + 0.05, src.y));   // starts just below the wall foot
      if (src.y < 0.08) col = mix(ext, col, smoothstep(0.0, 0.08, src.y));
    }
    if (ready < 0.5) col = mix(vec3(0.06, 0.20, 0.62), vec3(0.30, 0.22, 0.18), step(HZ, src.y));
    // season look (saturation, tint); night: darker, most in the sky, with a few stars above the photo
    col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, sat) * tint;
    if (night > 0.0) {
      col *= 1.0 - night * mix(0.55, 0.22, smoothstep(-0.2, HZ, src.y));
      if (src.y < 0.0) { vec2 sc = floor(src * 260.0); col += night * step(0.997, hash(sc)) * (0.45 + 0.5 * hash(sc + 7.1)) * smoothstep(0.0, -0.15, src.y); }
    }
    if (sun > 0.0) {                                               // summer: the sun just out of frame, top right
      float r = length((vUv - vec2(0.86, 0.94)) * vec2(win.w, 1.0));
      col += sun * vec3(1.0, 0.86, 0.62) * (0.5 * exp(-r * 9.0) + 0.16 * exp(-r * 2.2));
    }
    col = mix(col, vec3(0.80, 0.84, 0.92), whiten);
    // grade: cool shadows, warm highlights, gentle S-curve, vignette, grain
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col += grade * (vec3(-0.004, 0.003, 0.022) * (1.0 - l) * (1.0 - l) + vec3(0.010, 0.004, -0.010) * l * l)
         + (1.0 - grade) * (vec3(0.0, 0.004, 0.012) * (1.0 - l) * (1.0 - l) + vec3(0.012, 0.008, 0.0) * l * l);   // daylight: barely warm
    col = clamp(col, 0.0, 1.0); col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);
    vec2 vq = (vUv - 0.5) * vec2(1.0, 0.8);
    col *= 1.0 - 0.26 * pow(clamp(length(vq) * 1.3, 0.0, 1.0), 2.2);
    if (xmas > 0.0) {
      // Christmas: a subtle warm grade, then a string of fairy lights in swags along the top edge (screen space, so the dolly does not move it)
      col *= mix(vec3(1.0), vec3(1.05, 0.985, 0.94), xmas);
      float X = vUv.x * win.w, SW = 0.62, BS = SW / 6.0;
      float u = fract(X / SW), wy = 1.0 - (0.03 + 0.06 * 4.0 * u * (1.0 - u));
      col *= 1.0 - 0.55 * xmas * (1.0 - whiten) * smoothstep(0.0035, 0.0008, abs(vUv.y - wy));          // the thin wire
      float bi = floor(X / BS + 0.5), bx = bi * BS, ub = fract(bx / SW), by = 1.0 - (0.03 + 0.06 * 4.0 * ub * (1.0 - ub)) - 0.008;
      vec2 dv = vec2(X - bx, vUv.y - by); float r2 = dot(dv, dv);
      float m4 = mod(bi, 4.0);
      vec3 bc = m4 < 0.5 ? vec3(1.0, 0.30, 0.22) : m4 < 1.5 ? vec3(1.0, 0.72, 0.28) : m4 < 2.5 ? vec3(0.45, 0.95, 0.50) : vec3(1.0, 0.90, 0.68);
      float tw = 0.7 + 0.3 * sin(time * 2.1 + bi * 1.9);
      float core = exp(-r2 / 0.00012);
      float halo = exp(-r2 / 0.0007);
      float k = xmas * (1.0 - whiten);
      col = mix(col, bc, clamp(core * 0.9, 0.0, 1.0) * k);
      col += bc * (halo * 0.6 * tw * xlit) * k;
    }
    col += (hash(gl_FragCoord.xy + fract(time * 7.13) * 91.7) - 0.5) * grain;
    gl_FragColor = vec4(col, fade);
  }`;

// ---------- falling autumn leaves (late October in Seoul): ginkgo (yellow fans) and maple (red stars) ----------
// One InstancedBufferGeometry draw call; all motion is computed in the vertex shader from per-instance seeds (fall,
// wind drift with wrap-around, sway, 3D tumble), so the CPU only updates a few uniforms. The leaves live in camera space
// of a fixed "leaf camera" (same fov/aspect as the photo-stage camera). Depth: a few near and soft (depth of field via
// mip bias), most far. Textures are drawn here on a canvas (own shapes, no third-party sprites).
// Season (see PARTICLES): autumn leaves, spring cherry petals, winter snow, summer pollen (day) / fireflies (night).
const LEAF_N = 480;
const LEAF_VS = `attribute vec4 aA; attribute vec4 aB;
  uniform float time, tanH, aspect, shift, wind, sizeK, speedK, hover;
  varying vec2 vUv; varying float vKind, vShade, vDepth, vPulse;
  mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
  void main(){
    float depth = aA.z, kind = floor(aA.w), size = (fract(aA.w) * 0.05 + 0.05) * sizeK;  // leaves 5..10 cm
    float Hh = depth * tanH, Wh = Hh * aspect * 1.15, span = 2.5 * Hh + 0.3;
    float speed = (0.45 + 0.35 * aB.w) * speedK;                                       // m/s
    float y = 1.25 * Hh - mod(aA.y * span + time * speed, span) + shift * Hh;
    float x = (fract(aA.x * 0.5 + 0.5 + time * wind / (2.0 * Wh)) * 2.0 - 1.0) * Wh + sin(time * aB.y + aB.w * 6.283) * aB.z;
    if (hover > 0.5) {                     // summer: drift around its own spot (low over the plaza) instead of falling
      y = (aA.y * 1.4 - 0.9 + 0.12 * sin(time * 0.35 * aB.y + aB.w * 6.283)) * Hh + shift * Hh;
      x = (aA.x + 0.08 * sin(time * 0.27 * aB.x + aB.w * 9.0)) * Wh;
    }
    vPulse = 0.5 + 0.5 * sin(time * (1.2 + 0.8 * aB.x) + aB.w * 40.0);
    mat3 R = rotZ(sin(time * aB.y * 0.7 + aB.w * 3.0) * 1.1 + aB.w * 6.283) * rotX(time * aB.x + aB.w * 9.0) * rotY(time * aB.x * 0.63 + 1.7);
    if (kind > 2.5) R = mat3(1.0);                   // snow / pollen / fireflies are round: always face the camera (no edge-on streaks)
    vec3 n = R * vec3(0.0, 0.0, 1.0);
    vShade = abs(n.z); vKind = kind; vDepth = depth; vUv = uv;
    vec3 p = vec3(x, y, -depth) + R * vec3(position.xy * size, 0.0);
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }`;
const LEAF_FS = `uniform sampler2D atlas; uniform float fade, day, glow, dotA; uniform vec3 dotCol;
  varying vec2 vUv; varying float vKind, vShade, vDepth, vPulse;
  void main(){
    float bias = clamp((1.6 - vDepth) * 2.2, 0.0, 2.2) + clamp((vDepth - 8.0) * 0.25, 0.0, 1.0);   // near: soft (out of focus)
    vec4 t = texture2D(atlas, vec2((vUv.x + vKind) * 0.25, vUv.y), bias);
    vec3 c; float a = t.a * fade * mix(0.55, 1.0, smoothstep(0.8, 1.8, vDepth));
    if (vKind > 2.5) {                     // snowflake / pollen / firefly: a soft round dot, no edge-on shading
      c = dotCol * mix(mix(0.78, 1.0, day), 0.55 + 0.9 * vPulse, glow);
      a *= dotA * mix(1.0, 0.25 + 0.75 * vPulse, glow);
    } else {
      float lit = mix(0.38, 0.55, day) + mix(0.62, 0.45, day) * vShade;                   // edge-on leaves go darker
      c = t.rgb * lit * mix(vec3(1.0, 0.93, 0.82), vec3(1.04, 1.0, 0.94), day)              // warm lamp light / warm daylight
        + mix(vec3(0.02, 0.03, 0.07), vec3(0.06, 0.07, 0.09), day) * (1.0 - lit);           // blue ambient
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(c, a);
  }`;
function leafAtlas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');   // 4 cells of 128 px
  // ginkgo: a fan from the stem, slightly notched at the top, yellow with fine radiating veins
  g.save(); g.translate(64, 116);
  g.beginPath(); g.moveTo(0, 0);
  for (let i = 0; i <= 40; i++) { const a = (-62 + (124 * i) / 40) * D2R, notch = 1 - 0.16 * Math.exp(-Math.pow(i - 20, 2) / 3), r = 92 * notch * (0.96 + 0.04 * Math.sin(i * 1.7)); g.lineTo(Math.sin(a) * r, -Math.cos(a) * r * 0.98 - 6); }
  g.closePath();
  let gr = g.createRadialGradient(0, -10, 6, 0, -40, 96); gr.addColorStop(0, '#d9a21c'); gr.addColorStop(0.55, '#f2c63a'); gr.addColorStop(1, '#e8b52a');
  g.fillStyle = gr; g.fill();
  g.strokeStyle = 'rgba(150,100,20,0.28)'; g.lineWidth = 1;
  for (let i = 0; i < 22; i++) { const a = (-56 + (112 * i) / 21) * D2R; g.beginPath(); g.moveTo(0, -6); g.lineTo(Math.sin(a) * 84, -Math.cos(a) * 82 - 6); g.stroke(); }
  g.strokeStyle = '#a77a1c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -6); g.lineTo(2, 10); g.stroke();
  g.restore();
  // maple: five pointed, toothed lobes, red with darker veins
  g.save(); g.translate(192, 70);
  const lobes = [[0, 58], [52, 54], [-52, 54], [108, 40], [-108, 40]];
  g.beginPath();
  const pts = [];
  for (let i = 0; i < 360; i += 2) {
    const a = i * D2R; let r = 16;
    for (const [la, lr] of lobes) { let da = Math.abs(((i - la + 540) % 360) - 180); r = Math.max(r, lr * Math.max(0, 1 - da / 24) ** 1.3); }
    r += 2.5 * Math.sin(i * 0.9);                                               // teeth
    pts.push([Math.sin(a) * r, -Math.cos(a) * r]);
  }
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  gr = g.createRadialGradient(0, 0, 4, 0, 0, 60); gr.addColorStop(0, '#e2532a'); gr.addColorStop(0.6, '#c8321e'); gr.addColorStop(1, '#9c2416');
  g.fillStyle = gr; g.fill();
  g.strokeStyle = 'rgba(90,15,8,0.45)'; g.lineWidth = 1.4;
  for (const [la, lr] of lobes) { const a = la * D2R; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * lr * 0.92, -Math.cos(a) * lr * 0.92); g.stroke(); }
  g.strokeStyle = '#7a1c10'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 6); g.lineTo(0, 52); g.stroke();
  g.restore();
  // cherry-blossom petal: an oval with the small notch at its tip, pale pink, deeper at the base
  g.save(); g.translate(320, 64);
  g.beginPath(); g.moveTo(0, 44);
  g.bezierCurveTo(-40, 20, -36, -34, -9, -46); g.lineTo(0, -35); g.lineTo(9, -46);
  g.bezierCurveTo(36, -34, 40, 20, 0, 44); g.closePath();
  gr = g.createRadialGradient(0, 36, 3, 0, -6, 58); gr.addColorStop(0, '#ec9bb3'); gr.addColorStop(0.45, '#f8d3de'); gr.addColorStop(1, '#fde9ef');
  g.fillStyle = gr; g.fill();
  g.restore();
  // soft round dot (snowflake, pollen, firefly): white, coloured in the shader
  gr = g.createRadialGradient(448, 64, 0, 448, 64, 60); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(384, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function buildLeaves() {
  const base = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
  const A1 = new Float32Array(LEAF_N * 4), B1 = new Float32Array(LEAF_N * 4), kindR = new Float32Array(LEAF_N), sizeF = new Float32Array(LEAF_N), r = rng(1021);
  for (let i = 0; i < LEAF_N; i++) {
    const u = r(), depth = u < 0.06 ? 0.7 + 0.7 * r() : u < 0.45 ? 1.8 + 3.5 * r() : 5.5 + 9 * r();   // near / mid / far
    const x = r() * 2 - 1, y = r(); kindR[i] = r(); sizeF[i] = r() * 0.999;                      // same draw order as before: autumn looks unchanged
    A1.set([x, y, depth, sizeF[i]], 4 * i);
    B1.set([1.2 + 2.6 * r(), 0.8 + 1.4 * r(), 0.04 + 0.12 * r(), r()], 4 * i);
  }
  const aA = new THREE.InstancedBufferAttribute(A1, 4);
  geo.setAttribute('aA', aA); geo.setAttribute('aB', new THREE.InstancedBufferAttribute(B1, 4));
  geo.instanceCount = LEAF_N;
  const mat = new THREE.ShaderMaterial({ vertexShader: LEAF_VS, fragmentShader: LEAF_FS, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { atlas: { value: leafAtlas() }, time: { value: 0 }, tanH: { value: Math.tan(20 * D2R) }, aspect: { value: 1.6 }, shift: { value: 0 }, wind: { value: 0.35 }, fade: { value: 1 }, day: { value: 0 },
      sizeK: { value: 1 }, speedK: { value: 1 }, hover: { value: 0 }, glow: { value: 0 }, dotA: { value: 1 }, dotCol: { value: new THREE.Vector3(1, 1, 1) } } });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  let cfg = PARTICLES.autumn;
  // switch the particle kind (season): rewrites only the kind of each instance, once per change
  function set(c) {
    cfg = c;
    for (let i = 0; i < LEAF_N; i++) { let k = c.kinds[c.kinds.length - 1][0]; for (const [kk, upTo] of c.kinds) if (kindR[i] < upTo) { k = kk; break; } A1[4 * i + 3] = k + sizeF[i]; }
    aA.needsUpdate = true;
    const U = mat.uniforms; U.sizeK.value = c.size; U.speedK.value = c.speed; U.hover.value = c.hover;
    U.glow.value = c.glow || 0; U.dotA.value = c.dotA ?? 1; U.dotCol.value.set(...(c.dot || [1, 1, 1]));
  }
  return { scene, mesh, geo, mat, set, count: (mobile, reduced) => cfg.n[reduced ? 2 : mobile ? 1 : 0] };
}
// Seoul from above: a 20 km x 20 km crop of a Sentinel-2 mosaic (Sentinel Hub, CC BY 2.0, contains modified Copernicus
// Sentinel data 2019) centred on Gwanghwamun, laid on the ground plane of the "city" scene. Units: 1 = 5 m (AER.k), so
// the cloud deck below (1250..1950 units) sits at ~6-10 km and the photo's ground resolution (~8 m) holds up from ~2.5 km.
const AER = { k: 5, size: 20000 / 5, alt0: 520 };
const GROUND_VS = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const GROUND_FS = `varying vec2 vUv; varying vec3 vW; uniform sampler2D map; uniform vec3 hazeC; uniform float hazeAmt, ready, dusk;
  void main(){
    vec3 c = ready > 0.5 ? texture2D(map, vUv).rgb : vec3(0.32, 0.33, 0.34);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 cd = pow(c, vec3(0.9)) * 1.16; cd = mix(vec3(dot(cd, vec3(0.299, 0.587, 0.114))), cd, 0.92);   // daylight: lift the dark winter mosaic
    vec3 cn = mix(vec3(l), c, 0.85) * vec3(0.62, 0.70, 0.98) * 0.95 + vec3(0.0, 0.012, 0.04);         // blue hour below the clouds
    cn += vec3(1.0, 0.72, 0.38) * smoothstep(0.30, 0.55, l) * 0.35;                                      // brightest patches glow warm
    c = mix(cd, cn, dusk);
    float hz = 1.0 - exp(-length(cameraPosition - vW) / 5200.0);   // aerial perspective (units of 5 m)
    float edge = smoothstep(0.60, 0.97, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0);
    gl_FragColor = vec4(mix(c, hazeC, clamp(0.55 * hz + hazeAmt + edge, 0.0, 1.0)), 1.0);
  }`;
const AER_HAZE = new THREE.Color(0.30, 0.40, 0.62);   // evening haze (set per frame between HAZE_DAY and HAZE_DUSK)
const HAZE_DAY = new THREE.Color(0.74, 0.80, 0.86), HAZE_DUSK = new THREE.Color(0.30, 0.40, 0.62);

// the "city" scene now holds only the satellite ground and the lights for the vehicle (camera-attached holder)
function buildCity(groundMap) {
  const city = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0x8fa6d8, 0x6a4a2a, 1.25); city.add(hemi);                      // blue-hour sky, warm ground bounce
  const key = new THREE.DirectionalLight(0xffcf96, 2.3); key.position.set(-30, -12, 80); city.add(key);   // the gate's warm floodlights, from the front and below
  const rim = new THREE.DirectionalLight(0x9db8ff, 1.3); rim.position.set(40, 70, -60); city.add(rim);    // cool rim from the evening sky
  const groundMat = new THREE.ShaderMaterial({ vertexShader: GROUND_VS, fragmentShader: GROUND_FS, depthWrite: true,
    uniforms: { map: { value: groundMap }, hazeC: { value: AER_HAZE }, hazeAmt: { value: 0 }, ready: { value: 0 }, dusk: { value: 1 } } });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(AER.size, AER.size), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.visible = false; city.add(ground);           // image north = -z, Gwanghwamun at the origin
  return { city, ground, groundMat, lights: { hemi, key, rim } };
}

// ---------- the cloud deck (overlay scene, rendered with the virtual city camera) ----------
function buildClouds() {
  const scene = new THREE.Scene(), maps = [cloudTexture(101), cloudTexture(202), cloudTexture(303)], r = rng(77), list = [];
  const add = (x, y, z, size, base, deck) => {
    const m = new THREE.SpriteMaterial({ map: maps[Math.floor(r() * 3)], transparent: true, depthWrite: false, depthTest: false, opacity: 0 });
    const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.set(size * (0.9 + r() * 0.2), size * 0.55, 1); scene.add(s);
    list.push({ s, m, base, deck });
  };
  for (let i = 0; i < 40; i++) add((r() * 2 - 1) * 3000, lerp(DECK.lo + 100, DECK.hi, r()), -2600 + r() * 6200, 280 + r() * 260, 0.78 + r() * 0.22, true);   // the main deck
  for (let i = 0; i < 18; i++) add((r() * 2 - 1) * 3000, DECK.lo - 220 + r() * 320, -2600 + r() * 6200, 160 + r() * 160, 0.5 + r() * 0.3, true);         // scattered wisps below it
  for (let i = 0; i < 30; i++) add((r() * 2 - 1) * 420, DECK.lo - 100 + r() * 600, 250 + r() * 1000, 320 + r() * 280, 0.85 + r() * 0.15, true);        // a dense cluster ahead on the camera's path (x 0, z 200..420 -> the camera flies into it)
  for (let i = 0; i < 28; i++) add((r() * 2 - 1) * 1500, 620 + r() * 480, -1300 + r() * 2300, 200 + r() * 220, 0.45 + r() * 0.3, true);         // low wisps (3-5 km) over the satellite view
  for (let i = 0; i < 12; i++) add((r() * 2 - 1) * 7000, 2600 + r() * 1200, -6500 - r() * 3500, 900 + r() * 900, 0.55 + r() * 0.3, false);              // distant morning clouds over the hills
  return { scene, list };
}

// ---------- DOM ----------
const CREDIT_SEOUL = ' Seoul from above: Sentinel Hub, CC BY 2.0, contains modified Copernicus Sentinel data 2019.';
const CREDIT_NASA = 'Illustrative animation (not to scale). Earth and Mars imagery: NASA (public domain). Not endorsed by NASA.';
function buildDom(el) {
  el.innerHTML = `
  <canvas class="gl" aria-hidden="true"></canvas>
  <div class="haze" aria-hidden="true"></div>
  <div class="title">
    <h1>Myat Toe</h1>
    <p class="lead">From Seoul to Mars: flight control for flapping-wing micro air vehicles</p>
    <p class="hint"><span class="mouse" aria-hidden="true"></span>Scroll to rise above Seoul</p>
  </div>
  <span class="lbl gate" aria-hidden="true"><b>Gwanghwamun</b><small>Seoul</small></span>
  <span class="lbl seoul" aria-hidden="true"><b>Gwanghwamun</b><small>· Seoul</small></span>
  <span class="lbl earth" aria-hidden="true"><b>Earth</b><small>Seoul</small></span>
  <span class="lbl mars" aria-hidden="true"><b>Mars</b><small>destination</small></span>
  <p class="stage" aria-live="polite"></p>
  <p class="caption"><span class="cap-photo"></span><span class="cap-nasa"></span><span class="cap-xmas" lang="ko">Merry Christmas · 메리 크리스마스</span></p>`;
  // credit lines are plain text (textContent, never parsed as HTML)
  el.querySelector('.cap-nasa').textContent = CREDIT_NASA;
  return { canvas: el.querySelector('.gl'), haze: el.querySelector('.haze'), title: el.querySelector('.title'), lblGate: el.querySelector('.lbl.gate'),
    capPhoto: el.querySelector('.cap-photo'), lblEarth: el.querySelector('.lbl.earth'), lblMars: el.querySelector('.lbl.mars'), lblSeoul: el.querySelector('.lbl.seoul'), stage: el.querySelector('.stage') };
}

// ---------- vehicle rig (same structure as scroll/main.js, without the exploded view) ----------
function buildVehicle(root, MAT, onChange = () => {}) {
  root.updateMatrixWorld(true);
  const get = (name) => root.getObjectByName(name);
  root.traverse((o) => {
    if (!o.isMesh) return;
    let isWing = false; for (let q = o; q; q = q.parent) if (/blade/.test(q.name)) isWing = true;
    if (!o.geometry.attributes.normal) { o.geometry = o.geometry.toNonIndexed(); o.geometry.computeVertexNormals(); }
    o.material = matFor(MAT, o.material.name, isWing);
    if (o.material === MAT.carbon) addBoxUVs(o.geometry, 1.2);
    if (o.material === MAT.membrane) o.geometry = refineAlongX(refineAlongX(o.geometry, 0.25), 0.3, 1);
    o.castShadow = o.material !== MAT.membrane;
  });
  const vehicle = new THREE.Group(); vehicle.name = 'fwmav';
  vehicle.add(get('body'));
  const rig = {};
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const shaft = get('shaft_' + side), gear = get('gear_' + side), blade = get('wing_' + side + '_blade');
    const pinion = get('pinion_' + side), motorN = get('motor_' + side), springN = get('spring_' + side);
    const pivot = shaft.position.clone();
    const wingRoot = new THREE.Group(); wingRoot.position.copy(pivot); vehicle.add(wingRoot);
    const strokeGear = new THREE.Group(); wingRoot.add(strokeGear);
    gear.position.set(0, 0, 0); strokeGear.add(gear);
    const strokeAssy = new THREE.Group(); wingRoot.add(strokeAssy);
    shaft.position.set(0, 0, 0); strokeAssy.add(shaft);
    blade.position.set(0, 0, 0);
    const bb = new THREE.Box3().setFromObject(blade);
    const sparY = bb.max.y - 0.05; TWIST.sparY.value = sparY;
    const pitch = new THREE.Group(); pitch.position.set(0, sparY, 0); shaft.add(pitch);
    blade.position.set(0, -sparY, 0); pitch.add(blade);
    const veins = addWingVeins(pitch, blade, side, MAT.vein, sparY);
    vehicle.add(motorN); vehicle.add(pinion);
    vehicle.add(springN);
    const spring = springRig(springN, side, shaft, pivot.x);
    rig[side] = { sign, strokeGear, strokeAssy, pinion, veins, spring };
  }
  vehicle.add(get('cap'));
  vehicle.add(get('yaw_bar')); vehicle.add(get('yaw_bias'));
  const placeholder = get('board'); const board = new THREE.Group(); board.add(placeholder); vehicle.add(board);
  // detailed flight-control board (modules/board), as on the main page; falls back to the placeholder plate
  const env = MAT.steel.envMap;
  fetch(A.boardPlacement).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((pl) => {
    new GLTFLoader().load(A.board, (g) => {
      const t = (pl && pl.translation) || [0, -2.324, 0.0325], q = (pl && pl.rotation_quaternion_xyzw) || [0, 0, 0, 1], sc = (pl && pl.scale) || [1, 1, 1];
      const b = g.scene; b.position.fromArray(t); b.quaternion.fromArray(q); b.scale.fromArray(sc);
      b.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material && 'envMap' in o.material) { o.material.envMap = env; o.material.envMapIntensity = 0.5; o.material.needsUpdate = true; } } });
      placeholder.visible = false; board.add(b); onChange();
    }, undefined, () => { /* keep the placeholder */ });
  });
  function pose(phase, bobT, bob) {
    const phi = 60 * D2R * Math.sin(2 * Math.PI * phase), c = Math.cos(2 * Math.PI * (phase - PITCH_LAG));
    const psi = 35 * D2R * (Math.tanh(3 * c) / Math.tanh(3));
    TWIST.angle.value = psi;
    for (const side of ['left', 'right']) {
      const r = rig[side];
      r.veins.rotation.x = psi; r.strokeGear.rotation.y = r.sign * phi; r.strokeAssy.rotation.y = r.sign * phi;
      r.pinion.rotation.y = -r.sign * GEAR_RATIO * phi;
    }
    vehicle.rotation.z = 2.0 * D2R * bob * Math.sin(2 * Math.PI * 0.21 * bobT);
    vehicle.rotation.x = 1.2 * D2R * bob * Math.sin(2 * Math.PI * 0.16 * bobT + 1);
    vehicle.updateMatrixWorld(true);
    for (const side of ['left', 'right']) rig[side].spring(vehicle, 0, 0);   // (vehicle, lift, detach): assembled, hooked in both holes
  }
  return { vehicle, pose };
}

// ---------- mount ----------
export function mount(el, opts = {}) {
  let theme = opts.theme || 'light', bg = opts.bg || 'mars';
  const reduced = !!opts.reducedMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const handoff = opts.handoff !== false;                 // fade the canvas out at the very end so the shared vehicle canvas shows through
  el.classList.add('m-intro'); el.dataset.theme = theme; el.dataset.bg = bg; el.dataset.reduced = String(reduced);
  const dom = buildDom(el);

  // renderer (DPR <= 2), one camera for the three main scenes, a second one for the cloud overlay
  const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.screenshot });
  const maxDpr = Math.min(2, window.devicePixelRatio || 1);
  let dpr = maxDpr; renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.02, 1200);
  const camC = new THREE.PerspectiveCamera(50, 1, 2, 80000);
  const texLoader = new THREE.TextureLoader();
  const kick = () => { needsRender = true; frozen = false; frames = 0; };     // something changed: render again (also un-freezes screenshot mode)
  const tex = (url, srgb = true) => { const t = texLoader.load(url, kick); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; return t; };   // wrapS: the cloud layer drifts in u

  // self-hosted image with a fallback list (WebP, then JPEG); raw values (NoColorSpace): the shaders output display values
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const imgTex = (urls, onReady) => {
    const t = new THREE.Texture(); t.anisotropy = maxAniso; let i = 0;
    const img = new Image(); img.decoding = 'async';
    img.onload = () => { t.image = img; t.needsUpdate = true; onReady(); kick(); };
    img.onerror = () => { if (++i < urls.length) img.src = urls[i]; else console.warn('[intro] image not loaded', urls[0]); };
    img.src = urls[0]; return t;
  };

  // ======== scene 0a: the Gwanghwamun photo (full-screen shader) ========
  // one full-screen layer per photo; the texture of a photo is requested only when that photo is first needed
  const layers = {};
  for (const key of Object.keys(PHOTOS)) {
    const ph = PHOTOS[key];
    const mat = new THREE.ShaderMaterial({ vertexShader: PHOTO_VS, fragmentShader: PHOTO_FS, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { photo: { value: null }, win: { value: new THREE.Vector4(ph.gateX, 0.6, 0.8, 1.6) }, geo: { value: new THREE.Vector4(ph.aspect, ph.gateX, ph.horizon, ph.base - ph.horizon) },
        zenith: { value: new THREE.Vector3(...ph.zenith) }, dolly: { value: 0 }, time: { value: 0 }, whiten: { value: 0 }, fade: { value: 1 }, ready: { value: 0 },
        grain: { value: 0.012 }, bloom: { value: ph.bloom }, grade: { value: ph.grade },
        tint: { value: new THREE.Vector3(1, 1, 1) }, snowCol: { value: new THREE.Vector3(...(key === 'day' ? [0.92, 0.94, 0.97] : [0.60, 0.65, 0.80])) },
        sat: { value: 1 }, snow: { value: 0 }, sun: { value: 0 }, night: { value: 0 }, xmas: { value: 0 }, xlit: { value: key === 'day' ? 0.6 : 1 } } });
    const scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; scene.add(q);
    layers[key] = { ph, mat, scene, ready: false, requested: false, win: { x: 0, y: 0, h: 0.8, a: 1.6, dolly: 0 } };
  }
  // season + time of day from the visitor's clock; the address bar may fix them (only the known words are accepted)
  const qs = new URLSearchParams(window.location.search);
  const pick = (v, list) => (list.includes(v) ? v : null);
  const fixedSeason = pick(opts.season || qs.get('season'), SEASONS);
  let todPick = pick(opts.tod || qs.get('tod'), TODS);                     // also set by the ☀ / ☾ toggle (for this visit)
  const now0 = new Date();
  let season = fixedSeason || seasonOf(now0), tod = todPick || timeOfDay(now0);
  const photoKeyFor = (td) => (td === 'day' ? 'day' : 'dusk');             // daytime photo by day, blue-hour photo at dusk and night
  // Christmas toggle (lib/festive.js): festK fades the grade + lights (0..1), partK dips while the particle kind is swapped
  let festOn = festiveOn(), festK = festOn ? 1 : 0, partK = 1, partCfg = null, festLast = 0;
  el.dataset.festive = festOn ? 'on' : 'off';
  const wantedCfg = () => (festOn && season !== 'winter' ? PARTICLES.festive : season === 'summer' ? (tod === 'day' ? PARTICLES.summerDay : PARTICLES.summerNight) : PARTICLES[season]);
  let shown = photoKeyFor(tod), fadeFrom = null, fadeStart = 0, wanted = shown;
  function requestPhoto(key) {
    const L = layers[key]; if (L.requested) return; L.requested = true;
    L.mat.uniforms.photo.value = imgTex(A[L.ph.urls], () => { L.ready = true; L.mat.uniforms.ready.value = 1; if (wanted === key && shown !== key) startFade(key); });
  }
  function startFade(key) {
    fadeFrom = shown; shown = key; fadeStart = performance.now();
    dom.capPhoto.textContent = layers[key].ph.credit + CREDIT_SEOUL;          // credit the photo now on screen (plain text)
    kick();
  }
  function wantPhoto(key) {
    wanted = key; requestPhoto(key);
    if (key !== shown && layers[key].ready) startFade(key);
  }
  dom.capPhoto.textContent = layers[shown].ph.credit + CREDIT_SEOUL;
  requestPhoto(shown);
  const leaves = buildLeaves(), leafCam = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  const photoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // apply season + time of day: photo look (both photos, so a cross-fade matches), particles, which photo
  function applyLook() {
    const look = SEASON_LOOK[season];
    for (const [key, L] of Object.entries(layers)) {
      const u = L.mat.uniforms;
      u.tint.value.set(...look.tint); u.sat.value = look.sat; u.snow.value = look.snow;
      u.sun.value = key === 'day' ? look.sun : 0;
      u.night.value = key === 'dusk' && tod === 'night' ? 1 : 0;
    }
    partCfg = wantedCfg(); leaves.set(partCfg);
    el.dataset.season = season; el.dataset.tod = tod; el.dataset.photo = photoKeyFor(tod);
    wantPhoto(photoKeyFor(tod));
  }
  function readClock() {
    const d = new Date(), s = fixedSeason || seasonOf(d), td = todPick || timeOfDay(d);
    if (s === season && td === tod) return false;
    season = s; tod = td; applyLook(); return true;
  }
  applyLook();
  const offFestive = onFestive((on) => { festOn = on; el.dataset.festive = on ? 'on' : 'off'; kick(); });
  const clockTimer = fixedSeason && todPick ? 0 : setInterval(() => { if (readClock()) kick(); }, 60000);   // dusk falls while the page is open

  // ======== scene 0b: Seoul from above (satellite ground, units of 5 m) + the cloud overlay ========
  const { city, ground: aerGround, groundMat, lights: cityLights } = buildCity(null);
  groundMat.uniforms.map.value = imgTex(A.seoul, () => { groundMat.uniforms.ready.value = 1; });
  const clouds = buildClouds();

  // ======== scene 1: space ========
  const space = new THREE.Scene(); space.add(camera);
  space.add(new THREE.HemisphereLight(0x5a6f8c, 0x0a0a0c, 0.35));
  // short-range fill that only reaches the vehicle in front of the camera (the Moon and the planets keep their sun shading)
  const camFill = new THREE.PointLight(0xdfe8f2, 1.1, 1.5, 1); camFill.position.set(0.18, 0.26, -0.22); camera.add(camFill);

  // stars
  {
    const N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), r = rng(11);
    for (let i = 0; i < N; i++) {
      const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), R = 600;
      pos[3 * i] = R * s * Math.cos(th); pos[3 * i + 1] = R * u; pos[3 * i + 2] = R * s * Math.sin(th);
      const b = 0.35 + 0.65 * Math.pow(r(), 2.2), w = r();
      col[3 * i] = b * (w < 0.15 ? 0.85 : 1); col[3 * i + 1] = b * (w < 0.15 ? 0.9 : 0.97); col[3 * i + 2] = b * (w < 0.15 ? 1 : 0.9);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    space.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false })));
  }

  // Earth (radius 1 at the close-up; scaled down for the system view), Moon, atmosphere
  const earth = new THREE.Group(); space.add(earth);
  const sunDirNow = SUN_DIR.clone();                    // world direction Earth -> Sun (follows the slight rotation of the system)
  const earthMat = new THREE.ShaderMaterial({ vertexShader: EARTH_VS, fragmentShader: EARTH_FS, uniforms: {
    dayMap: { value: tex(A.earthDay) }, nightMap: { value: tex(A.earthNight) }, cloudMap: { value: tex(A.earthClouds, false) },
    sunDir: { value: sunDirNow }, cloudShift: { value: 0 } } });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), earthMat); globe.rotation.y = earthYaw(GATE.lon); earth.add(globe);
  // pin at Gwanghwamun: a small warm dot on the globe at (lat, lon), in the globe's own frame (see the mapping note above)
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 12, 8), new THREE.MeshBasicMaterial({ color: 0xe0a458 }));
  { const la = GATE.lat * D2R, lo = GATE.lon * D2R; pin.position.set(Math.cos(lo) * Math.cos(la), Math.sin(la), -Math.sin(lo) * Math.cos(la)).multiplyScalar(1.004); }
  globe.add(pin);
  earth.add(glowSphere(1.05, 0x5f9cff, 1.15, 0.30, sunDirNow));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.27, 40, 28), new THREE.MeshStandardMaterial({ color: 0xa09c96, roughness: 1 }));
  moon.position.set(2.7, 0.6, -2.1); earth.add(moon);      // on the sunlit side; out of frame in the close-up, visible during the pull-back

  // the solar system, placed so that its Earth position coincides with the globe and its Sun lies along SUN_DIR.
  // sysPivot turns the whole system slightly about the Earth (world origin), so the globe never leaves its orbit position.
  const sysPivot = new THREE.Group(); space.add(sysPivot);
  const sys = new THREE.Group(); sysPivot.add(sys);
  {
    const a1 = EARTH_L.clone().negate().normalize(), a2 = new THREE.Vector3(0, 1, 0), a3 = new THREE.Vector3().crossVectors(a1, a2);
    const b1 = SUN_DIR.clone(), b2 = new THREE.Vector3(0, 1, 0).addScaledVector(b1, -b1.y).normalize(), b3 = new THREE.Vector3().crossVectors(b1, b2);
    const Am = new THREE.Matrix4().makeBasis(a1, a2, a3), Bm = new THREE.Matrix4().makeBasis(b1, b2, b3);
    sys.quaternion.setFromRotationMatrix(Bm.multiply(Am.transpose()));
    sys.position.copy(EARTH_L).applyQuaternion(sys.quaternion).negate();
  }
  const sysFade = [];                                   // [material, base opacity]: everything that fades with the system view
  const fadeMat = (m, base) => { m.transparent = true; m.opacity = 0; sysFade.push([m, base]); return m; };
  const sunLight = new THREE.PointLight(0xfff4e0, 2.6, 0, 0); space.add(sunLight);   // at the Sun (kept outside `sys`, which is hidden before the system view)
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 28), fadeMat(new THREE.MeshBasicMaterial({ color: 0xfff3d6 }), 1)); sys.add(sun);
  const sunGlow = radialSprite('rgba(255,236,190,0.9)', 'rgba(255,190,110,0)', 3.6); fadeMat(sunGlow.material, 0.7); sys.add(sunGlow);
  const planets = {};
  for (const [name, o] of Object.entries(ORBITS)) {
    const pts = []; for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(o.r * Math.cos(a), 0, o.r * Math.sin(a))); }
    const hi = name === 'earth' || name === 'mars';
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fadeMat(new THREE.LineBasicMaterial({ color: hi ? (name === 'mars' ? 0xe0a458 : 0x8ab4e0) : 0x8ab4e0 }), hi ? 0.85 : 0.28));
    sys.add(line);
    if (name === 'earth' || name === 'mars') continue;                          // textured bodies are built separately
    const m = new THREE.Mesh(new THREE.SphereGeometry(o.size, 28, 20), fadeMat(new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.9 }), 1));
    m.position.set(o.r * Math.cos(o.ang), 0, o.r * Math.sin(o.ang)); sys.add(m); planets[name] = m;
    if (o.ring) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(o.size * 1.35, o.size * 2.2, 64), fadeMat(new THREE.MeshStandardMaterial({ color: 0xcdbb95, roughness: 0.8, side: THREE.DoubleSide }), 0.75));
      ring.rotation.x = -Math.PI / 2 + 0.45; ring.rotation.y = 0.2; m.add(ring);
    }
  }
  // highlight rings around Earth and Mars (in the orbital plane)
  const markRing = (center, radius, color, base) => {
    const pts = []; for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2; pts.push(new THREE.Vector3(center.x + radius * Math.cos(a), 0, center.z + radius * Math.sin(a))); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fadeMat(new THREE.LineBasicMaterial({ color }), base)); sys.add(l); return l;
  };
  markRing(EARTH_L, 0.55, 0x8ab4e0, 0.9); markRing(MARS_L, 0.5, 0xe0a458, 0.9);
  // Mars: textured, radius 1 (scaled to the system size, grows to fill the view on arrival)
  const marsG = new THREE.Group(); marsG.position.copy(MARS_L); sys.add(marsG);
  const marsMat = new THREE.MeshStandardMaterial({ map: tex(A.mars), roughness: 1, metalness: 0 });
  const marsMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), marsMat); marsMesh.rotation.y = 2.4; marsG.add(marsMesh);
  const sunDirMars = new THREE.Vector3();               // world direction Mars -> Sun (set each frame)
  marsG.add(glowSphere(1.04, 0xe0a458, 0.9, 0.22, sunDirMars));
  // transfer arc (dashed), drawn progressively
  const arcPts = []; for (let i = 0; i <= 120; i++) arcPts.push(arcLocal(i / 120, new THREE.Vector3()));
  const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPts), new THREE.LineDashedMaterial({ color: 0xe0a458, dashSize: 0.32, gapSize: 0.18, transparent: true, opacity: 0.95 }));
  arc.computeLineDistances(); sys.add(arc);
  // speed streaks (camera space, additive): short segments in a tube ahead of the camera
  const streakN = 180, streakPos = new Float32Array(streakN * 6), streakBase = [];
  {
    const r = rng(5);
    for (let i = 0; i < streakN; i++) { const a = r() * Math.PI * 2, rad = 0.55 + 2.4 * Math.sqrt(r()); streakBase.push([Math.cos(a) * rad, Math.sin(a) * rad, r()]); }
  }
  const streakGeo = new THREE.BufferGeometry(); streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const streakMat = new THREE.LineBasicMaterial({ color: 0xdfe8f2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const streaks = new THREE.LineSegments(streakGeo, streakMat); streaks.frustumCulled = false; streaks.visible = false; camera.add(streaks);

  // ======== scene 2: Mars ground (hero look) ========
  const ground = new THREE.Scene();
  const gHemi = new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.8); ground.add(gHemi);
  const gKey = new THREE.DirectionalLight(0xffffff, 2.2); gKey.position.set(12, 30, 18); ground.add(gKey);
  gKey.castShadow = true; gKey.shadow.mapSize.set(2048, 2048); gKey.shadow.bias = -0.0004;
  Object.assign(gKey.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 5, far: 90 });
  const gFill = new THREE.DirectionalLight(0xdfe8f2, 0.9); gFill.position.set(-15, 8, -10); ground.add(gFill);
  // Studio + dark only: the same rim lights as the page's vehicle scene (scroll/main.js), so the hand-off does not jump
  const gRims = RIM_LIGHTS.map(([x, y, z, k]) => { const l = new THREE.DirectionalLight(RIM_COLOR, k); l.position.set(x, y, z); l.visible = false; ground.add(l); return l; });
  const mars = createMars({ horizon: A.horizon }); ground.add(mars);

  // ======== vehicle (shared GLB + rig) ========
  const MAT = makeMaterials(renderer);
  const holder = new THREE.Group(); camera.add(holder);           // carries the vehicle in front of the camera (at the gate, through the clouds, over Earth)
  let veh = null;
  new GLTFLoader().load(A.model, (gltf) => { veh = buildVehicle(gltf.scene, MAT, kick); place(true); kick(); }, undefined, (e) => { console.warn('[intro] vehicle model not loaded', e); });

  // ---------- theme ----------
  const hazeColor = () => (bg === 'mars' ? '#d9b48e' : theme === 'dark' ? '#232527' : '#f3f6fa');
  const CLOUD_WHITE = '#f2f6fa';
  let hazeNow = '';
  function applyTheme(th, b) {
    // the visitor's clock picks day or night; pressing the ☀ / ☾ toggle is a choice and overrides it for this visit
    const toggled = th !== theme;
    theme = th; bg = b; el.dataset.theme = th; el.dataset.bg = b;
    if (toggled) { todPick = th === 'light' ? 'day' : 'night'; readClock(); }
    const m = b === 'mars', dark = th === 'dark';
    mars.visible = m;
    ground.fog = m ? new THREE.Fog(MARS.haze, 250, 3400) : null;
    if (m) { gHemi.color.set(0xf3d2b0); gHemi.groundColor.set(0x8a4a2a); gHemi.intensity = 1.5; gKey.color.set(0xfff0de); gKey.intensity = 2.6; gFill.color.set(0xe8b98f); gFill.intensity = 0.55; }
    else { gHemi.color.set(0xffffff); gHemi.groundColor.set(dark ? 0x5a6472 : 0xb8c2cc); gHemi.intensity = dark ? 1.9 : 1.8; gKey.color.set(0xffffff); gKey.intensity = 2.2; gFill.color.set(0xdfe8f2); gFill.intensity = 0.9; }
    for (const l of gRims) l.visible = !m && dark;
    hazeNow = ''; needsRender = true;
  }

  // ---------- sizing ----------
  let W = 1, H = 1, mobile = false;
  function resize() {
    const r = el.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    mobile = W < 768 || W / H < 1.0;
    renderer.setSize(W, H, false); camera.aspect = camC.aspect = W / H; needsRender = true;
  }
  const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => resize()) : null; ro && ro.observe(el);

  // ---------- camera paths ----------
  const polar = (az, elv, dist, target, out) => out.set(target.x + dist * Math.cos(elv * D2R) * Math.sin(az * D2R), target.y + dist * Math.sin(elv * D2R), target.z + dist * Math.cos(elv * D2R) * Math.cos(az * D2R));
  const V = Array.from({ length: 14 }, () => new THREE.Vector3());
  const mkCam = () => ({ pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 35, sx: 0, sy: 0, up: new THREE.Vector3(0, 1, 0) });
  const cam = mkCam(), ccam = mkCam();
  const sysN = new THREE.Vector3(0, 1, 0).applyQuaternion(sys.quaternion);                // world normal of the orbital plane (pivot axis)
  const tmpM = new THREE.Vector3(), tmpT = new THREE.Vector3(), tmpC = new THREE.Color();
  function arcWorld(u, out) { return sys.localToWorld(arcLocal(u, out)); }
  // Gwanghwamun (photo stage): a level camera at eye height looking north; only the vehicle is rendered with it (the
  // photo is a full-screen pass). From P.aerialIn: above Seoul, looking north and down at the satellite ground, rising
  // to the cloud deck (units of 5 m); after the switch the virtual camera keeps racing up and tilts to the nadir so the
  // deck recedes under the globe (only the cloud overlay follows it then).
  function cityCamera(p, c) {
    const mob = mobile;
    if (p < P.aerialIn) { c.pos.set(0, 1.6, 0); c.target.set(0, 1.6, -100); c.fov = mob ? 50 : 40; c.sx = 0; c.sy = 0; return; }
    const ta = lin(p, P.aerialIn, P.switchAt);
    const alt = p <= P.switchAt ? lerp(AER.alt0, 1600, Math.pow(ta, 1.5)) : 1600 * (1 + 5 * ramp(p, P.switchAt, 0.30));
    const pitch = (p <= P.switchAt ? lerp(54, 70, ease(ta)) : lerp(70, 88, ramp(p, P.switchAt, 0.28))) * D2R;
    const tz = lerp(-150, -20, ease(ta));                                   // aim point: the palace, then the gate
    c.target.set(0, 0, tz); c.pos.set(0, alt, tz + alt / Math.tan(pitch));
    c.fov = mob ? 60 : 50; c.sx = 0; c.sy = 0;
  }
  // photo window for the current viewport: the gate right of the title panel on desktop, in the upper half on mobile;
  // then the tilt-up (the window moves above the photo into the synthesised sky). Returns the dolly too.
  function photoWindow(p, t, L) {
    const ph = L.ph, win = L.win, a = W / H, mob = mobile;
    // desktop: gate right of the title panel; mobile (portrait): the window may extend above the photo into the
    // continued sky so the whole gate fits the width, with the gate in the lower half under the (top) title
    let h = mob ? ph.mobH : ph.h; const fx = mob ? 0.5 : ph.fx, roofY = mob ? 0.52 : 0.33;
    if (a * h > ph.aspect + 2 * ph.mirror) h = (ph.aspect + 2 * ph.mirror) / a;
    const w = a * h;
    let x = ph.gateX - (fx - 0.5) * w, y = ph.roofTop - (roofY - 0.5) * h;
    x = clamp(x, w / 2 - ph.mirror, ph.aspect + ph.mirror - w / 2);
    y = Math.min(y, 1 - h / 2); y = Math.max(y, h / 2 - ph.up);
    const live = reduced ? 0 : 1;                                           // a hovering camera: tiny sway and breathing
    x += live * 0.003 * Math.sin(t * 0.13); y += live * 0.002 * Math.sin(t * 0.11 + 1);
    y -= 1.0 * ramp(p, P.gateEnd, P.tiltEnd);                                // tilt up into the sky
    win.x = x; win.y = y; win.h = h; win.a = a;
    win.dolly = (lerp(0.3, 4.6, ease(lin(p, 0, P.gateEnd))) + 1.6 * ramp(p, P.gateEnd, P.tiltEnd) + live * 0.18 * (0.5 + 0.5 * Math.sin(t * 0.09)))
      * 0.032 / (ph.base - ph.horizon);                                      // same gate growth for every photo
    return win;
  }
  // image point (gate plane, above the base line) -> screen fraction (0..1, y down) through the dolly and the window
  function photoToScreen(X, Y, out, L = layers[shown]) {
    const ph = L.ph, win = L.win, s = 1 / (1 - win.dolly * (ph.base - ph.horizon));
    const ox = ph.gateX + (X - ph.gateX) * s, oy = ph.horizon + (Y - ph.horizon) * s;
    out.x = (ox - win.x) / (win.a * win.h) + 0.5; out.y = (oy - win.y) / win.h + 0.5; return out;
  }
  function spaceCamera(q) {
    const mob = mobile, k = mob ? 1.3 : 1;             // portrait: pull back a little
    // stage 1-2: Earth close-up over Gwanghwamun (low orbit, north up), then pull back (Korea keeps facing the camera)
    const t1 = ramp(q, 0, S.earthEnd), t2 = ramp(q, S.earthEnd, S.pullEnd);
    const dist = lerp(lerp(0.78, 1.9, t1), 11.5, t2) * (mob ? 1.45 : 1), elv = lerp(lerp(GATE.lat, 33, t1), 22, t2), az = lerp(lerp(0, -4, t1), -16, t2);
    const la = GATE.lat * D2R, ray = lerp(0.607, 0, t2);
    V[0].set(0, ray * Math.sin(la), ray * Math.cos(la));                                 // target: on the ray through the pin, then the centre
    polar(az, elv, dist, V[0], cam.pos); cam.target.copy(V[0]);
    cam.fov = lerp(38, 35, t2); cam.sx = 0; cam.sy = mob ? 0.1 : 0;
    // stage 3: to the system overview (in the system frame: elevated, Earth on the near side), reached before the arc draws
    const t3 = ramp(q, S.pullEnd, S.sysEnd - 0.08);
    if (t3 > 0) {
      const azS = ORBITS.earth.ang / D2R + 24 + 8 * ramp(q, S.pullEnd, S.sysEnd);     // slight rotation of the view around the Sun
      polar(azS, mob ? 56 : 50, mob ? 56 : 42, V[1].set(0, 0, 0), V[2]); sys.localToWorld(V[2]);
      sys.localToWorld(V[3].set(0, 0, 0)); V[3].addScaledVector(sys.localToWorld(V[4].copy(EARTH_L)).sub(V[3]), 0.10);   // look a little towards Earth
      cam.pos.lerp(V[2], t3); cam.target.lerp(V[3], t3); cam.fov = lerp(cam.fov, 35, t3); cam.sy = lerp(cam.sy, 0, t3);
    }
    // stage 4: along the transfer arc to Mars (fast), then settle in front of Mars
    const t4 = lin(q, S.sysEnd + 0.01, S.travelEnd - 0.03), u = ease(t4);
    if (t4 > 0) {
      arcWorld(u, V[5]); arcWorld(Math.min(1, u + 0.02), V[6]); V[7].copy(V[6]).sub(V[5]).normalize();           // point + tangent
      V[8].copy(V[5]).addScaledVector(sysN, 1.1 * k).addScaledVector(V[7], -2.2 * k);                             // behind and above the arc
      arcWorld(Math.min(1, u + 0.10), V[9]);
      const blendIn = ramp(q, S.sysEnd, S.sysEnd + 0.05);
      cam.pos.lerp(V[8], blendIn); cam.target.lerp(V[9], blendIn); cam.fov = lerp(cam.fov, mob ? 52 : 46, blendIn);
    }
    const tArr = ramp(q, S.travelEnd - 0.07, S.travelEnd);                             // arrival: face Mars from its sunlit side
    const marsW = sys.localToWorld(V[10].copy(MARS_L)), sunW = sys.localToWorld(V[11].set(0, 0, 0));
    const side = V[1].crossVectors(sysN, tmpM.copy(sunW).sub(marsW).normalize()).normalize();      // sideways in the orbital plane
    const arriveDir = (out, turn) => out.copy(sunW).sub(marsW).normalize().multiplyScalar(0.42).addScaledVector(sysN, 0.5).addScaledVector(side, 0.62).normalize().applyAxisAngle(sysN, turn);
    if (tArr > 0) {
      arriveDir(tmpM, 0);                                                            // sunlit side seen obliquely: a visible terminator
      tmpT.copy(marsW).addScaledVector(tmpM, 3.1 * k);
      cam.pos.lerp(tmpT, tArr); cam.target.lerp(marsW, tArr); cam.fov = lerp(cam.fov, 38, tArr);
    }
    // stage 5: descend towards the surface (closer, a slow turn), the dusty veil takes over at S.switchAt
    const t5 = ramp(q, S.travelEnd, S.switchAt);
    if (t5 > 0) {
      const d = lerp(3.1, 1.13, t5) * k;
      arriveDir(tmpM, 14 * D2R * t5);
      cam.pos.copy(marsW).addScaledVector(tmpM, d);
      cam.target.copy(marsW).addScaledVector(tmpM, 0.9 * t5);                       // look at the ground point below the camera
      cam.fov = lerp(38, mob ? 52 : 46, t5);
    }
  }
  function groundCamera(q, drift) {
    const hero = mobile ? HERO_M : HERO_D, t = ramp(q, S.switchAt, S.heroAt);
    const az = lerp(hero.az - 34, hero.az, t) + drift * t, elv = lerp(52, hero.el, t), dist = lerp(mobile ? 520 : 420, hero.dist, Math.pow(t, 1.15));
    polar(az, elv, dist, HERO_TARGET, cam.pos); cam.target.copy(HERO_TARGET);
    cam.fov = hero.fov; cam.sx = hero.sx * t; cam.sy = hero.sy * t;
  }
  function applyCamera(camObj, c, near, far) {
    camObj.fov = c.fov; camObj.aspect = W / H; camObj.near = near; camObj.far = far;
    camObj.updateProjectionMatrix();
    camObj.position.copy(c.pos); camObj.up.copy(c.up); camObj.lookAt(c.target);
    camObj.projectionMatrix.elements[8] = -c.sx; camObj.projectionMatrix.elements[9] = -c.sy;   // lens shift (as in main.js)
    camObj.projectionMatrixInverse.copy(camObj.projectionMatrix).invert();
    camObj.updateMatrixWorld(true);
  }

  // ---------- per-frame state ----------
  let p = 0, t0 = performance.now(), visible = true, needsRender = true, raf = 0, disposed = false, frames = 0, frozen = false;
  let stage = '';
  // smooth frames: write a style only when its value changes (each write makes the browser recompute styles)
  const styleCache = new WeakMap();
  function css(e, k, v) { let c = styleCache.get(e); if (!c) styleCache.set(e, (c = {})); if (c[k] !== v) { c[k] = v; e.style[k] = v; } }
  let fadeNow = '';
  // smooth frames: if the device keeps missing frames (> 24 ms for most of ~1 s), render at a lower resolution
  // (2 -> 1.75 -> ... -> 1 device pixel per CSS pixel). Only steps down, so it never oscillates.
  let lastNow = 0, slow = 0;
  function adapt(now) {
    const dt = now - lastNow; lastNow = now;
    if (reduced || opts.screenshot || dt <= 0 || dt > 120 || dpr <= 1) return;   // > 120 ms: tab switch or a load hitch, not the GPU
    slow = dt > 24 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45) { slow = 0; dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); }
  }
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) needsRender = true; }, { threshold: 0 }) : null;
  io && io.observe(el);
  const proj = new THREE.Vector3();
  function placeLabel(lbl, world, a) {
    if (a <= 0.01) { css(lbl, 'opacity', '0'); return; }
    proj.copy(world).project(camera);
    if (proj.z > 1) { css(lbl, 'opacity', '0'); return; }
    css(lbl, 'opacity', a.toFixed(3));
    css(lbl, 'transform', `translate(${((proj.x + 1) * 0.5 * W).toFixed(1)}px, ${((1 - proj.y) * 0.5 * H).toFixed(1)}px) translate(-50%, 0.9rem)`);
  }
  // vehicle placement: in front of the camera (city + space; the camera itself moves between those scenes) or in the ground scene (hero pose)
  function place(force) {
    const inCity = p < P.switchAt, onGround = p >= S.switchAt;
    const camScene = inCity ? city : space;
    if (camera.parent !== camScene) { camScene.add(camera); camFill.distance = inCity ? 5 : 1.5; camFill.intensity = inCity ? 0.5 : 1.1; }
    if (!veh) return;
    const st = onGround ? 'ground' : 'cam';
    if (st !== veh.where || force) {
      veh.where = st;
      if (onGround) { ground.add(veh.vehicle); veh.vehicle.scale.setScalar(1); veh.vehicle.rotation.set(0, 0, 0); veh.vehicle.position.set(0, -0.3, 0); }
      else { holder.add(veh.vehicle); veh.vehicle.position.set(0, 0, 0); }
    }
  }
  let lastStageText = '';
  const STAGE_TEXT = [[0, ''], [P.gateEnd, 'Rising over Seoul'], [P.switchAt + 0.01, 'Earth'], [0.32, 'Leaving Earth'], [0.42, 'The inner solar system'], [0.60, 'Transfer to Mars'], [S.travelEnd, 'Arrival at Mars'], [S.switchAt, 'Descent'], [S.heroAt, '']];

  function frame(now) {
    // clock: the page's shared clock (scroll/main.js sets window.__fwmavClock = { phase, time, frozen } every frame) keeps the
    // wing phase and the hover bob identical to the hero vehicle at the hand-off; standalone, the module uses its own clock
    const ck = window.__fwmavClock || null;
    const dtMs = festLast ? Math.min(100, now - festLast) : 16; festLast = now;
    // Christmas fade (600 ms; instant with reduced motion) and the particle swap (old kind out, new kind in)
    const festTarget = festOn ? 1 : 0;
    if (festK !== festTarget) festK = reduced ? festTarget : festK < festTarget ? Math.min(festTarget, festK + dtMs / 600) : Math.max(festTarget, festK - dtMs / 600);
    const wc = wantedCfg();
    if (wc !== partCfg) { partK = reduced ? 1 : Math.max(0, partK - dtMs / 250); if (partK <= 0 || reduced) { partCfg = wc; leaves.set(wc); } }
    else if (partK < 1) partK = Math.min(1, partK + dtMs / 450);
    const t = reduced ? 0 : (now - t0) / 1000;
    const phase = ck ? ck.phase : reduced ? 0.12 : 0.12 + FLAP_HZ * t, bobT = ck ? ck.time : t;
    const drift = ck && !ck.frozen && !reduced ? 5 * Math.sin(ck.time * 0.22) : 0;        // hero camera azimuth drift of main.js
    const q = toQ(p), inCity = p < P.switchAt, onGround = q >= S.switchAt;
    place(false);

    // --- space scene layout first (the camera path reads world positions from the system group)
    const sysRot = (q > S.pullEnd ? 0.10 * ramp(q, S.pullEnd, S.travelEnd) : 0) + (reduced ? 0 : 0.012 * Math.sin(t * 0.3));
    sysPivot.quaternion.setFromAxisAngle(sysN, sysRot);   // slight rotation of the whole system about the Earth (scroll-linked, plus a tiny drift when motion is allowed)
    const mScale = lerp(ORBITS.mars.size, 1.0, ramp(q, S.sysEnd + 0.09, S.travelEnd - 0.01));
    marsG.scale.setScalar(mScale);
    sysPivot.updateMatrixWorld(true);
    sys.localToWorld(sunLight.position.set(0, 0, 0));
    sunDirNow.copy(sunLight.position).normalize();

    // --- Seoul opening: photo window (dolly / tilt) and the haze the satellite view emerges from
    // photo cross-fade (theme switch): k = 0..1 over 400 ms, instant with reduced motion; dusk = 1 blue hour .. 0 daylight
    let fadeK = 1;
    if (fadeFrom) { fadeK = reduced ? 1 : clamp((now - fadeStart) / 400, 0, 1); if (fadeK >= 1) fadeFrom = null; }
    const duskAmt = lerp(fadeFrom ? (fadeFrom === 'dusk' ? 1 : 0) : (shown === 'dusk' ? 1 : 0), shown === 'dusk' ? 1 : 0, fadeK);
    if (inCity) {
      photoWindow(p, t, layers[shown]); if (fadeFrom) photoWindow(p, t, layers[fadeFrom]);
      const gu = groundMat.uniforms; gu.hazeAmt.value = 0.6 * (1 - ramp(p, P.aerialIn, 0.19)); gu.dusk.value = duskAmt;
      AER_HAZE.copy(HAZE_DAY).lerp(HAZE_DUSK, duskAmt);
      const { hemi, key, rim } = cityLights;                                   // vehicle light: daylight sun / floodlights + sky rim
      hemi.color.setRGB(lerp(0.87, 0.56, duskAmt), lerp(0.91, 0.65, duskAmt), lerp(0.96, 0.85, duskAmt));
      hemi.groundColor.setRGB(lerp(0.44, 0.42, duskAmt), lerp(0.42, 0.29, duskAmt), lerp(0.40, 0.16, duskAmt)); hemi.intensity = lerp(1.15, 1.25, duskAmt);
      key.color.setRGB(1, lerp(0.95, 0.81, duskAmt), lerp(0.87, 0.59, duskAmt)); key.intensity = lerp(2.4, 2.3, duskAmt);
      key.position.set(lerp(-45, -30, duskAmt), lerp(62, -12, duskAmt), lerp(65, 80, duskAmt));
      rim.intensity = lerp(0.35, 1.3, duskAmt);
    }

    // --- cameras: the virtual city camera always (it drives the cloud overlay); the main camera per stage
    cityCamera(p, ccam); applyCamera(camC, ccam, 2, 80000);
    if (onGround) groundCamera(q, drift); else if (inCity) { cam.pos.copy(ccam.pos); cam.target.copy(ccam.target); cam.fov = ccam.fov; cam.sx = ccam.sx; cam.sy = ccam.sy; } else spaceCamera(q);
    applyCamera(camera, cam, onGround ? 0.5 : inCity ? 0.05 : 0.02, onGround ? 6000 : inCity ? 80000 : 1500);   // cm on the ground, metres in the city, scene units in space

    // --- cloud deck: sprites fade near the camera (no pops), vanish once the globe has been revealed
    const cloudA = reduced ? (p < 0.205 ? 1 : 0) : 1 - ramp(p, 0.232, 0.262);
    const cloudPass = cloudA > 0.001 && !onGround && p >= P.aerialIn;     // no sprites over the photo
    const dusk = 1 - ramp(p, 0.214, 0.236);
    if (cloudPass) for (const c of clouds.list) {
      const d = c.s.position.distanceTo(camC.position), far = c.deck ? sstep(d, 1400, 5200) : 0;      // deck clouds melt into the haze with distance
      c.m.opacity = c.base * cloudA * sstep(d, 40, 220) * (1 - 0.6 * far);
      c.m.color.setRGB(lerp(1, 0.91, far), lerp(1, 0.93, far), lerp(1, 0.96, far));
      if (dusk * duskAmt > 0) c.m.color.multiply(tmpC.setRGB(lerp(1, 0.80, dusk * duskAmt), lerp(1, 0.80, dusk * duskAmt), lerp(1, 0.92, dusk * duskAmt)));   // blue hour below the deck
    }

    // --- space scene state
    const eScale = lerp(1, ORBITS.earth.size, ramp(q, S.pullEnd + 0.02, S.sysEnd - 0.04));
    earth.scale.setScalar(eScale); moon.visible = eScale > 0.45;
    earthMat.uniforms.cloudShift.value = CLOUD_U0 + (reduced ? 0 : (t * 0.0012) % 1);
    const sysA = ramp(q, S.pullEnd + 0.05, S.sysEnd - 0.08) * (1 - ramp(q, S.travelEnd - 0.09, S.travelEnd - 0.02));
    for (const [m, base] of sysFade) m.opacity = base * sysA;
    sys.visible = sysA > 0.001 || q > S.pullEnd;                     // Mars itself must stay visible after the system fades
    sun.visible = sunGlow.visible = sysA > 0.001; for (const m of Object.values(planets)) m.visible = sysA > 0.001;
    earth.visible = q < S.travelEnd - 0.02;
    const arcA = ramp(q, 0.40, 0.55);
    arc.visible = arcA > 0.001 && sysA > 0.001; arc.material.opacity = 0.95 * sysA; arc.geometry.setDrawRange(0, Math.max(0, Math.round(arcA * 121)));
    sys.localToWorld(sunDirMars.set(0, 0, 0)).sub(marsG.getWorldPosition(tmpM)).normalize();
    // streaks while travelling
    const stA = ramp(q, S.sysEnd + 0.02, S.sysEnd + 0.07) * (1 - ramp(q, S.travelEnd - 0.07, S.travelEnd - 0.02));
    streaks.visible = stA > 0.001; streakMat.opacity = 0.42 * stA;
    if (streaks.visible) {
      const flow = reduced ? q * 40 : t * 9 + q * 40, len = 1.6 + 2.4 * stA;
      for (let i = 0; i < streakN; i++) {
        const [x, y, ph] = streakBase[i], z = -(((ph + flow * 0.08) % 1 + 1) % 1) * 16 - 1.8;
        streakPos[6 * i] = x; streakPos[6 * i + 1] = y; streakPos[6 * i + 2] = z; streakPos[6 * i + 3] = x; streakPos[6 * i + 4] = y; streakPos[6 * i + 5] = z - len;
      }
      streakGeo.attributes.position.needsUpdate = true;
    }

    // --- vehicle
    if (veh) {
      if (!onGround) {
        // in front of the camera: at the gate (metres) and over Earth (scene units) with the same angular size and screen
        // position, so nothing jumps at the scene switch; then it dives towards Korea and shrinks away
        const shrink = 1 - ramp(q, S.earthEnd, S.earthEnd + 0.10);
        const bob = reduced ? 0 : 1;
        if (inCity) {
          // over the photo: at a screen point in front of the gate (left of the central arch, under the lower eave), about
          // 1 m from the camera at true size (~15 cm span); during the tilt-up / rise it moves to just below the centre
          { const ph = layers[shown].ph; photoToScreen(ph.gateX - (mobile ? 0.03 : 0.10) * ph.aspect / PHOTOS.dusk.aspect, ph.archY - 0.02, V[12]); }
          const mv = ramp(p, P.gateEnd - 0.01, P.tiltEnd + 0.01), dV = 1.0, ty = Math.tan(camera.fov * D2R / 2);
          const nx = lerp(2 * V[12].x - 1, mobile ? 0 : 0.05, mv), ny = lerp(1 - 2 * V[12].y, -0.22, mv);
          holder.position.set(nx * dV * ty * camera.aspect, ny * dV * ty + 0.012 * bob * Math.sin(t * 1.9), -dV);
          holder.rotation.set(0.22 + 0.03 * bob * Math.sin(t * 1.1), -0.62, 0.10 + 0.04 * bob * Math.sin(t * 0.8 + 1), 'YXZ');
          holder.scale.setScalar(0.0034 / 0.62 * dV * (mobile ? 1.15 : 1.6));
        } else {
          holder.position.set(-0.03, (mobile ? -0.012 : -0.045) - 0.35 * (1 - shrink) + 0.006 * bob * Math.sin(t * 1.9), -0.62 - 0.9 * (1 - shrink));
          holder.rotation.set(0.25 + 0.03 * bob * Math.sin(t * 1.1), -0.65 + 0.9 * (1 - shrink), 0.12 + 0.04 * bob * Math.sin(t * 0.8 + 1), 'YXZ');
          holder.scale.setScalar(0.0034 * shrink);
        }
        veh.vehicle.visible = shrink > 0.01;
        holder.updateMatrixWorld(true);
        veh.pose(phase, bobT, 0);
      } else {
        veh.vehicle.visible = true;
        veh.vehicle.position.y = -0.3 + 0.35 * (reduced ? 0 : 1) * Math.sin(2 * Math.PI * 0.3 * bobT);
        veh.pose(phase, bobT, reduced ? 0 : 1);
      }
    }

    // --- overlays
    const titleA = 1 - ramp(p, 0.095, 0.14);
    css(dom.title, 'opacity', titleA.toFixed(3)); css(dom.title, 'visibility', titleA < 0.01 ? 'hidden' : 'visible');
    if (!reduced) css(dom.title, 'transform', (mobile ? '' : 'translateY(-50%) ') + `translateY(${(-1.5 * (1 - titleA)).toFixed(2)}rem)`);
    {
      const a = inCity ? ramp(p, 0.005, 0.03) * (1 - ramp(p, P.gateEnd - 0.02, P.gateEnd + 0.005)) : 0;
      if (a <= 0.01) css(dom.lblGate, 'opacity', '0');
      else {
        photoToScreen(layers[shown].ph.gateX, layers[shown].ph.roofTop, V[13]);
        css(dom.lblGate, 'opacity', a.toFixed(3));
        css(dom.lblGate, 'transform', `translate(${(V[13].x * W).toFixed(1)}px, ${(V[13].y * H).toFixed(1)}px) translate(-50%, -2.4rem)`);
      }
    }
    const lblA = ramp(q, 0.40, 0.46) * (1 - ramp(q, S.sysEnd + 0.06, S.sysEnd + 0.12));
    placeLabel(dom.lblEarth, sys.localToWorld(V[4].copy(EARTH_L)), lblA);
    placeLabel(dom.lblSeoul, pin.getWorldPosition(V[2]), inCity ? 0 : ramp(p, P.switchAt + 0.01, P.riseEnd) * (1 - ramp(q, 0.13, 0.20)) * (q < S.pullEnd ? 1 : 0));
    placeLabel(dom.lblMars, sys.localToWorld(V[10].copy(MARS_L)), lblA);
    // veil: white inside the cloud deck (hides the scene switch; the whole cross-fade with reduced motion), dusty on the Mars descent
    let hazeA, hazeC;
    if (p < 0.5) {
      hazeC = CLOUD_WHITE;
      hazeA = reduced ? ramp(p, 0.195, P.switchAt) * (1 - ramp(p, P.switchAt, 0.255)) : ramp(p, 0.212, P.switchAt) * (1 - ramp(p, P.switchAt, 0.238));
    } else {
      hazeC = hazeColor();
      hazeA = onGround ? 1 - ramp(q, S.switchAt, S.switchAt + 0.05) : ramp(q, S.switchAt - 0.06, S.switchAt);
    }
    if (hazeC !== hazeNow) { hazeNow = hazeC; dom.haze.style.background = hazeC; }
    css(dom.haze, 'opacity', hazeA.toFixed(3));
    const fade = handoff ? 1 - lin(p, 0.955, 0.99) : 1;
    const fs = fade.toFixed(3); if (fs !== fadeNow) { fadeNow = fs; el.style.setProperty('--in-fade', fs); }   // a custom property on the host restyles the whole subtree
    let text = ''; for (const [a, s] of STAGE_TEXT) if (p >= a) text = s;
    if (text !== lastStageText) { lastStageText = text; dom.stage.textContent = text; dom.stage.style.opacity = text ? 1 : 0; }
    const stageName = onGround ? 'ground' : inCity ? 'city' : 'space';
    if (stageName !== stage) { stage = stageName; el.dataset.stage = stage; }      // the stylesheet turns the caption dark on the city frames and on the studio-light hero frame

    // --- render
    if (onGround) {
      renderer.setClearColor(0x000000, 0);
      ground.updateMatrixWorld(); renderer.render(ground, camera);
    } else if (inCity) {
      // satellite ground (once the photo starts to fade), the photo on top, the cloud overlay, then the vehicle
      const photoA = 1 - ramp(p, P.aerialIn, P.photoOut);
      renderer.setClearColor(AER_HAZE, 1);
      holder.visible = false; city.updateMatrixWorld();
      if (photoA < 1) { aerGround.visible = true; renderer.render(city, camera); } else renderer.clear();
      renderer.autoClear = false;
      if (photoA > 0) {
        // the outgoing photo first (during a theme cross-fade), then the current one on top
        for (const [L, a] of fadeFrom ? [[layers[fadeFrom], photoA], [layers[shown], photoA * fadeK]] : [[layers[shown], photoA]]) {
          const pu = L.mat.uniforms, w = L.win;
          pu.win.value.set(w.x, w.y, w.h, w.a); pu.dolly.value = w.dolly; pu.time.value = reduced ? 0 : t;
          pu.whiten.value = 0.75 * ramp(p, 0.140, P.photoOut); pu.fade.value = a;
          pu.grain.value = reduced ? 0 : 0.012; pu.xmas.value = festK; pu.bloom.value = L.ph.bloom * (1 + (reduced ? 0 : 0.17 * Math.sin(t * 0.6)));
          renderer.render(L.scene, photoCam);
        }
        // falling leaves over the photo (fade out while the camera tilts up and rises)
        const lf = 1 - ramp(p, P.gateEnd + 0.004, P.tiltEnd - 0.004);
        if (lf > 0.001) {
          const lu = leaves.mat.uniforms;
          leafCam.fov = camera.fov; leafCam.aspect = W / H; leafCam.updateProjectionMatrix();
          lu.time.value = reduced ? 3.0 : t; lu.tanH.value = Math.tan(leafCam.fov * D2R / 2); lu.aspect.value = W / H;
          lu.shift.value = -2.2 * ramp(p, P.gateEnd, P.tiltEnd); lu.fade.value = lf * photoA * partK; lu.day.value = 1 - duskAmt;
          leaves.geo.instanceCount = leaves.count(mobile, reduced);
          renderer.render(leaves.scene, leafCam);
        }
      }
      if (cloudPass) { renderer.clearDepth(); clouds.scene.updateMatrixWorld(); renderer.render(clouds.scene, camC); }
      renderer.clearDepth(); aerGround.visible = false; holder.visible = true; renderer.render(city, camera);
      renderer.autoClear = true;
    } else {
      renderer.setClearColor(0x04060b, 1);
      space.updateMatrixWorld(); renderer.render(space, camera);
    }
    if (cloudPass && !inCity) { renderer.autoClear = false; renderer.clearDepth(); clouds.scene.updateMatrixWorld(); renderer.render(clouds.scene, camC); renderer.autoClear = true; }
    needsRender = false; frames++;
    if (opts.screenshot && frames > 16) frozen = true;              // demo screenshot mode: keep the last frame (software GL is slow)
  }
  function loop(now) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (!visible || frozen) return;
    if (reduced && !needsRender) return;
    adapt(now); frame(now);
  }

  applyTheme(theme, bg); resize(); raf = requestAnimationFrame(loop);

  return {
    update(np) { const v = clamp(+np || 0, 0, 1); if (v !== p) { p = v; kick(); } },
    resize() { resize(); kick(); },
    setTheme(th, b) { applyTheme(th || theme, b || bg); kick(); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); clearInterval(clockTimer); offFestive(); ro && ro.disconnect(); io && io.disconnect();
      for (const sc of [...Object.values(layers).map((L) => L.scene), leaves.scene, city, clouds.scene, space, ground]) sc.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of [].concat(o.material)) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } } });
      Object.values(MAT).forEach((m) => m.dispose());
      renderer.dispose(); el.innerHTML = ''; el.classList.remove('m-intro'); el.style.removeProperty('--in-fade');
    },
  };
}
