// Scene module "earth" for the flying game: a small, self-made low-poly landscape (meadow, trees, gentle hills, a lake
// with a footbridge and a boathouse, a windsock by the start pad, sky with soft clouds). It is NOT a real place: no
// map data, no real landmark, no imagery. Everything is procedural geometry made in this file, so there is nothing to
// credit and nothing to download. The scene interface is documented at the top of scenes/mars.js.
//
// World data (createWorld) is pure: no three.js, unit-tested in tests/unit/game_core.test.mjs. Units: metres, Y up.
// A real landmark (for example the Gwanghwamun gate) can be added later as one more entry in the landmark lists below:
// box colliders for it already exist in game/core.js. Use only self-made or openly licensed geometry for it.

export const meta = {
  id: 'earth', title: 'Earth',
  caption: 'Background: illustrative Earth landscape, self-made; not a real place.',
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };   // also for a > b
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 4) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }   // 0..1

// ---------------------------------------------------------------- the land
export const WATER_Y = -0.12;                 // lake surface (m)
const PAD_Y = 0.6;                            // the start pad stands on a flat piece of meadow
const LAKE = { a: [6.5, -4.5, 3.4], b: [0.8, -10.0, 2.4], neck: 0.7 };   // two round basins joined by a narrow channel
// distance to the lake outline (negative inside), with a slightly wavy shore
function lakeDist(x, z) {
  const [ax, az, ar] = LAKE.a, [bx, bz, br] = LAKE.b;
  const ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
  const d = Math.min(Math.hypot(x - ax, z - az) - ar, Math.hypot(x - bx, z - bz) - br, Math.hypot(x - ax - ex * t, z - az - ez * t) - LAKE.neck);
  return d + (fbm(x * 0.55 + 4, z * 0.55 - 9, 2) - 0.5) * 0.5;
}
function land(x, z) {
  const r = Math.hypot(x, z);
  let y = PAD_Y + (fbm(x / 7 + 3.1, z / 7 - 1.7, 4) - 0.5) * 1.5 + (fbm(x / 2.1, z / 2.1, 2) - 0.5) * 0.2;      // rolling meadow
  y += 0.9 * Math.exp(-((x + 8.4) ** 2 + (z - 5.0) ** 2) / 9);                                               // a knoll for the big tree
  y += smooth(14, 44, r) * (2.2 + 9 * fbm(x / 26 - 7, z / 26 + 2, 4)) + smooth(28, 52, r) * 5 * fbm(x / 9 + 5, z / 9, 3);   // hills around the flight area
  const pad = smooth(3.4, 1.0, r); y = y * (1 - pad) + PAD_Y * pad;
  const basin = smooth(1.6, -1.0, lakeDist(x, z)); y = y * (1 - basin) + (WATER_Y - 0.55) * basin;
  return y;
}
const nearLake = (x, z) => x > -3 && x < 12.5 && z > -14 && z < 1;        // the water plane only covers this rectangle
const isWater = (x, z) => nearLake(x, z) && land(x, z) < WATER_Y;
const ground = (x, z) => (isWater(x, z) ? WATER_Y : land(x, z));          // what the vehicle flies over

// ---------------------------------------------------------------- landmarks (positions in metres)
// footbridge across the channel: local X runs along the deck
const BRIDGE = (() => {
  const [ax, az, ar] = LAKE.a, [bx, bz, br] = LAKE.b, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, mid = ar + (len - ar - br) / 2;
  return { x: ax + ux * mid, z: az + uz * mid, yaw: Math.atan2(-ux, -uz), half: 2.2, y0: 0.62, rise: 0.42, width: 0.9, rail: 0.5 };   // deck at right angles to the channel
})();
const deckY = (lx) => BRIDGE.y0 + BRIDGE.rise * (1 - (lx / BRIDGE.half) ** 2);
// boathouse on the east shore, door and jetty towards the lake (local -X)
const HOUSE = { x: 10.48, z: -1.34, yaw: -Math.atan2(0.62, 0.78), hx: 1.0, hz: 1.2, wall: 1.25, ridge: 1.9 };
const JETTY = { from: -1.0, to: -3.7, y: 0.42, hz: 0.38 };
const MAST = { x: -2.6, z: -1.8, h: 2.6 };                                // windsock by the start pad
// [x, z, height, radius of the lowest tier]
const CONIFERS = [[-7.6, -5.6, 3.4, 0.95], [-6.2, -7.0, 2.8, 0.8], [-8.8, -3.4, 3.0, 0.85], [-3.4, -7.8, 3.2, 0.9], [-3.6, -10.4, 2.6, 0.75],
  [-9.6, -0.6, 2.8, 0.8], [-3.0, -4.6, 2.4, 0.7]];
// [x, z, trunk height, crown radius]
const BROADLEAF = [[-8.4, 5.0, 1.5, 1.35], [-4.0, 9.0, 1.1, 0.95], [2.4, 10.0, 1.2, 1.05], [7.0, 7.2, 1.1, 1.0], [10.2, 3.6, 1.0, 0.9],
  [-7.4, 8.2, 1.0, 0.85], [5.2, 0.6, 0.9, 0.75], [-2.2, 3.4, 0.8, 0.65]];
// [x, z, radius]: boulders, half sunk into the meadow
const ROCKS = [[-5.6, 0.4, 0.55], [1.6, 3.2, 0.4], [-0.6, -6.4, 0.5], [8.6, 5.2, 0.6]];
// [x, height above the ground or the water, z]: a loose circuit, nine rings as in every scene
const RINGS = [[0, 0.9, -2.6], [1.5, 1.3, -4.9], [BRIDGE.x, 2.42, BRIDGE.z], [6.8, 1.1, -4.6], [8.2, 2.4, -0.6], [5.0, 1.5, 4.5],
  [-1.0, 2.2, 7.0], [-6.3, 1.7, 3.2], [-5.0, 1.2, -3.2]];
const RING_R = 0.55;

// local (lx, lz) of a landmark -> world x, z   (same convention as three.js rotation.y)
const toWorld = (o, lx, lz) => [o.x + lx * Math.cos(o.yaw) + lz * Math.sin(o.yaw), o.z - lx * Math.sin(o.yaw) + lz * Math.cos(o.yaw)];

export function createWorld() {
  const obstacles = [];
  for (const [x, z, h, r] of CONIFERS) {
    const g = land(x, z);
    obstacles.push({ type: 'capsule', x1: x, y1: g, z1: z, x2: x, y2: g + 0.5 * h, z2: z, r: 0.08 });      // trunk
    obstacles.push({ kind: 'tree', x, y: g + 0.42 * h, z, r: 0.72 * r }, { kind: 'tree', x, y: g + 0.72 * h, z, r: 0.42 * r });        // the cone of branches, as two spheres
  }
  for (const [x, z, t, r] of BROADLEAF) {
    const g = land(x, z);
    obstacles.push({ type: 'capsule', x1: x, y1: g, z1: z, x2: x, y2: g + t, z2: z, r: 0.1 });
    obstacles.push({ kind: 'tree', x, y: g + t + 0.72 * r, z, r });
  }
  for (const [x, z, r] of ROCKS) obstacles.push({ x, y: land(x, z) + 0.25 * r, z, r: r * 1.03 });
  // bridge: the arched deck with its railings as three boxes (middle, two ends)
  const B = BRIDGE, top = B.y0 + B.rise;
  obstacles.push({ type: 'box', x: B.x, y: (deckY(0.8) - 0.1 + top + B.rail) / 2, z: B.z, hx: 0.8, hy: (top + B.rail - deckY(0.8) + 0.1) / 2, hz: B.width / 2 + 0.05, yaw: B.yaw });
  for (const sx of [-1, 1]) {
    const [x, z] = toWorld(B, sx * 1.5, 0), lo = B.y0 - 0.08, hi = deckY(0.8) + B.rail;
    obstacles.push({ type: 'box', x, y: (lo + hi) / 2, z, hx: 0.7, hy: (hi - lo) / 2, hz: B.width / 2 + 0.05, yaw: B.yaw });
  }
  // boathouse and jetty
  const hg = land(HOUSE.x, HOUSE.z);
  obstacles.push({ type: 'box', x: HOUSE.x, y: hg + HOUSE.ridge / 2, z: HOUSE.z, hx: HOUSE.hx + 0.08, hy: HOUSE.ridge / 2, hz: HOUSE.hz + 0.12, yaw: HOUSE.yaw });
  const [jx, jz] = toWorld(HOUSE, (JETTY.from + JETTY.to) / 2, 0);
  obstacles.push({ type: 'box', x: jx, y: JETTY.y - 0.04, z: jz, hx: (JETTY.from - JETTY.to) / 2, hy: 0.06, hz: JETTY.hz, yaw: HOUSE.yaw });
  // windsock mast
  const mg = land(MAST.x, MAST.z);
  obstacles.push({ kind: 'mast', type: 'capsule', x1: MAST.x, y1: mg, z1: MAST.z, x2: MAST.x, y2: mg + MAST.h, z2: MAST.z, r: 0.05 });
  return {
    id: 'earth',
    heightAt: ground, isWater,
    rSoft: 13, rHard: 15, ceilSoft: 7, ceilHard: 8.5,
    obstacles,
    rings: RINGS.map(([x, h, z]) => ({ x, y: ground(x, z) + h, z, r: RING_R })),
    start: { p: [0, PAD_Y + 0.6, 0], yaw: 0 },
  };
}

// ---------------------------------------------------------------- visuals
const SUN = [-0.5, 0.62, 0.6];                // direction to the sun (also the direction of the key light)
const SKY = { zenith: 0x3d83d8, horizon: 0xcfe7f6 };

export function build({ THREE, world }) {
  const group = new THREE.Group(); group.name = 'scene-earth';
  const m = new THREE.Group(); m.scale.setScalar(100); group.add(m);     // modelled in metres, shown in the scene's centimetres
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const mat = (o) => keep(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true, ...o }));
  const add = (parent, geo, material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(keep(geo), material); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  const C = (hex) => new THREE.Color(hex);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const place = (inst, k, x, y, z, sx, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => { Q.setFromEuler(E.set(rx, ry, rz)); inst.setMatrixAt(k, M4.compose(V.set(x, y, z), Q, S.set(sx, sy, sz))); };
  // several simple shapes as one geometry (positions only; the material is flat shaded)
  function merge(parts) {
    const pos = [];
    for (const g of parts) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); if (n !== g) n.dispose(); g.dispose(); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.computeVertexNormals();
    return keep(out);
  }

  // ---- terrain: one grid, finer in the middle, coloured per vertex
  {
    const HALF = 56, SEG = 200, geo = new THREE.PlaneGeometry(2, 2, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const P = geo.attributes.position, col = new Float32Array(P.count * 3), warp = (u) => Math.sign(u) * Math.abs(u) ** 1.3 * HALF;
    const meadow = C(0x69a544), light = C(0x8fc257), dry = C(0xa9b75c), forest = C(0x3f7c45), rock = C(0x8f968a), sand = C(0xdccb93), bed = C(0x58836f), deep = C(0x2c5a66), t = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      const x = warp(P.getX(i)), z = warp(P.getZ(i)), y = land(x, z), r = Math.hypot(x, z), d = lakeDist(x, z);
      P.setXYZ(i, x, y, z);
      t.copy(meadow).lerp(light, smooth(0.35, 0.7, fbm(x / 5 + 1, z / 5 + 7, 3))).lerp(dry, smooth(0.55, 0.8, fbm(x / 1.7 + 9, z / 1.7, 2)) * 0.45);
      t.lerp(forest, smooth(15, 34, r) * 0.65).lerp(rock, smooth(7.5, 12.5, y) * 0.8);
      if (nearLake(x, z)) t.lerp(sand, smooth(0.8, 0.2, d)).lerp(bed, smooth(0.15, -0.3, d)).lerp(deep, smooth(-0.3, -1.4, d));
      const j = 0.94 + 0.12 * hash(x * 3.7, z * 3.7);                    // a little per-vertex variation: reads as facets
      col[3 * i] = t.r * j; col[3 * i + 1] = t.g * j; col[3 * i + 2] = t.b * j;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    // soft mottling, so the meadow is not one flat colour close to the camera
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g2 = cv.getContext('2d'), img = g2.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) { const v = 205 + Math.floor(50 * hash(i % 128, Math.floor(i / 128) * 1.37)); img.data.set([v, v, v, 255], 4 * i); }
    g2.putImageData(img, 0, 0);
    const tex = keep(new THREE.CanvasTexture(cv)); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2 * HALF / 1.6, 2 * HALF / 1.6); tex.colorSpace = THREE.SRGBColorSpace;
    geo.attributes.uv.array.forEach((v, i, a) => { a[i] = 0.5 + 0.5 * Math.sign(v * 2 - 1) * Math.abs(v * 2 - 1) ** 1.3; });   // same warp as the positions
    const o = add(m, geo, mat({ vertexColors: true, map: tex, roughness: 0.96 })); o.castShadow = false;
  }

  // ---- water
  const water = add(m, new THREE.PlaneGeometry(15.5, 15, 1, 1), keep(new THREE.MeshStandardMaterial({ color: 0x3f93c6, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.8 })), 4.75, WATER_Y, -6.5);
  water.rotation.x = -Math.PI / 2; water.castShadow = false;
  {                                                                      // lily pads and reeds
    const pads = [], reeds = [];
    for (let k = 0; k < 900 && (pads.length < 16 || reeds.length < 90); k++) {
      const x = -2 + 14 * hash(k, 1.3), z = -13.5 + 14 * hash(k, 7.7), d = lakeDist(x, z);
      if (d < -0.9 && d > -2.2 && pads.length < 16 && Math.hypot(x - BRIDGE.x, z - BRIDGE.z) > 1.6) pads.push([x, z]);
      else if (d > -0.25 && d < 0.3 && reeds.length < 90 && Math.hypot(x - BRIDGE.x, z - BRIDGE.z) > 2.4 && Math.hypot(x - HOUSE.x, z - HOUSE.z) > 3.4) reeds.push([x, z]);
    }
    const pi = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(0.17, 7)), mat({ color: 0x4f9a4a, roughness: 0.7 }), pads.length);
    pads.forEach(([x, z], k) => place(pi, k, x, WATER_Y + 0.006, z, 0.7 + 0.7 * hash(k, 3), 1, 0.7 + 0.7 * hash(k, 4), hash(k, 5) * 6, -Math.PI / 2));
    pi.receiveShadow = true; m.add(pi);
    const ri = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.014, 0.55, 4)), mat({ color: 0x7c9a48 }), reeds.length);
    reeds.forEach(([x, z], k) => place(ri, k, x, Math.max(land(x, z), WATER_Y - 0.1) + 0.24, z, 1, 0.7 + 0.8 * hash(k, 6), 1, 0, (hash(k, 8) - 0.5) * 0.3, (hash(k, 9) - 0.5) * 0.3));
    ri.castShadow = true; m.add(ri);
  }

  // ---- trees: the ones in the flight area (with colliders) and a loose forest on the hills around it
  {
    const conifers = CONIFERS.map(([x, z, h, r]) => [x, z, h, r]), broad = BROADLEAF.map(([x, z, t, r]) => [x, z, t, r]);
    for (let k = 0; k < 900; k++) {
      const a = hash(k, 0.37) * Math.PI * 2, r = 18 + 32 * hash(k, 5.1) ** 0.8, x = Math.cos(a) * r, z = Math.sin(a) * r;   // well outside the flight area (15 m): the camera never ends up inside one
      if (fbm(x / 11 + 2, z / 11 - 4, 2) < 0.46) continue;                // clearings
      const s = 1 + r / 40 + 0.5 * hash(k, 9.9);
      if (hash(k, 2.2) < 0.62) conifers.push([x, z, 3.0 * s, 0.85 * s]); else broad.push([x, z, 1.0 * s, 0.95 * s]);
    }
    const tier = (y0, h, r) => { const g = new THREE.ConeGeometry(r, h, 7, 1); g.translate(0, y0 + h / 2, 0); return g; };
    // unit conifer: height 1, radius 1 at the lowest tier (scaled per tree); unit trunk: height 1, radius 1
    const crownGeo = merge([tier(0.22, 0.42, 1), tier(0.45, 0.36, 0.74), tier(0.68, 0.32, 0.46)]);
    const trunkGeo = keep(new THREE.CylinderGeometry(0.75, 1, 1, 6)); trunkGeo.translate(0, 0.5, 0);
    const blobGeo = new THREE.IcosahedronGeometry(1, 1), bp = blobGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) { V.fromBufferAttribute(bp, i); const f = 0.86 + 0.28 * hash(Math.round(V.x * 7) + 3, Math.round(V.y * 7) + Math.round(V.z * 7) * 1.7); bp.setXYZ(i, V.x * f, V.y * f * 0.86, V.z * f); }
    blobGeo.computeVertexNormals(); keep(blobGeo);
    const bark = mat({ color: 0x6f4c33 }), leaf = mat({ color: 0xffffff });
    const ct = new THREE.InstancedMesh(trunkGeo, bark, conifers.length), cc = new THREE.InstancedMesh(crownGeo, leaf, conifers.length);
    const dark = C(0x2f6b3c), mid = C(0x3f8447), col = new THREE.Color();
    conifers.forEach(([x, z, h, r], k) => {
      const g = land(x, z);
      place(ct, k, x, g - 0.05, z, 0.085 * h / 3, 0.3 * h, 0.085 * h / 3);
      place(cc, k, x, g, z, r, h, r, hash(k, 1.1) * 6);
      cc.setColorAt(k, col.copy(dark).lerp(mid, hash(k, 4.4)));
    });
    const bt = new THREE.InstancedMesh(trunkGeo, bark, broad.length), bc = new THREE.InstancedMesh(blobGeo, leaf, broad.length * 2);
    const g1 = C(0x4d9440), g2 = C(0x7ab648), g3 = C(0x9dbb4a);
    broad.forEach(([x, z, t, r], k) => {
      const g = land(x, z);
      place(bt, k, x, g - 0.05, z, 0.11 * r, t + 0.3 * r, 0.11 * r);
      place(bc, 2 * k, x, g + t + 0.72 * r, z, r, r, r, hash(k, 2.9) * 6);
      place(bc, 2 * k + 1, x + 0.45 * r * Math.cos(k * 2.4), g + t + 1.15 * r, z + 0.45 * r * Math.sin(k * 2.4), 0.62 * r, 0.62 * r, 0.62 * r, hash(k, 6.1) * 6);   // a second, smaller clump on top
      bc.setColorAt(2 * k, col.copy(g1).lerp(g2, hash(k, 3.3)).lerp(g3, 0.35 * hash(k, 8.8)));
      bc.setColorAt(2 * k + 1, col.copy(g2).lerp(g3, 0.5 * hash(k, 7.2)));
    });
    for (const i of [ct, cc, bt, bc]) { i.castShadow = true; i.receiveShadow = true; i.frustumCulled = false; m.add(i); }
  }

  // ---- boulders, tufts of grass and small flowers (white and yellow)
  {
    const rockGeo = new THREE.IcosahedronGeometry(1, 1), rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) { V.fromBufferAttribute(rp, i); const f = 0.82 + 0.3 * hash(Math.round(V.x * 5) + 11, Math.round(V.y * 5) * 1.3 + Math.round(V.z * 5)); rp.setXYZ(i, V.x * f, V.y * f * 0.8, V.z * f); }
    rockGeo.computeVertexNormals(); keep(rockGeo);
    const stone = mat({ color: 0x9a9c94 });
    const small = [];
    for (let k = 0; k < 260 && small.length < 46; k++) { const x = -15 + 30 * hash(k, 12.1), z = -15 + 30 * hash(k, 3.9); if (Math.hypot(x, z) > 2.2 && !isWater(x, z) && lakeDist(x, z) > 0.2) small.push([x, z, 0.06 + 0.16 * hash(k, 5.5) ** 2]); }
    const ri = new THREE.InstancedMesh(rockGeo, stone, ROCKS.length + small.length);
    ROCKS.forEach(([x, z, r], k) => place(ri, k, x, land(x, z) + 0.25 * r, z, r, r, r, k * 1.9));
    small.forEach(([x, z, r], k) => place(ri, ROCKS.length + k, x, land(x, z) + 0.2 * r, z, r, r, r, k * 2.3));
    ri.castShadow = true; ri.receiveShadow = true; m.add(ri);

    const spots = [];
    for (let k = 0; k < 4000 && spots.length < 1450; k++) { const a = hash(k, 21.7) * 6.2832, r = 1.1 + 15.5 * Math.sqrt(hash(k, 13.3)), x = Math.cos(a) * r, z = Math.sin(a) * r; if (lakeDist(x, z) > 0.45) spots.push([x, z]); }
    const nT = 1150, tufts = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.022, 0.075, 4)), mat({ color: 0xffffff }), Math.min(nT, spots.length));
    const ta = C(0x4f8f3a), tb = C(0x7fb04a), col = new THREE.Color();
    for (let k = 0; k < tufts.count; k++) { const [x, z] = spots[k]; place(tufts, k, x, land(x, z) + 0.03, z, 0.7 + 0.9 * hash(k, 1.9), 0.6 + 1.1 * hash(k, 2.7), 0.7 + 0.9 * hash(k, 3.1), hash(k, 4) * 3); tufts.setColorAt(k, col.copy(ta).lerp(tb, hash(k, 6.6))); }
    tufts.receiveShadow = true; m.add(tufts);
    const rest = spots.slice(tufts.count), flowers = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(0.016, 0)), keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })), rest.length);
    const fw = C(0xfbfbf2), fy = C(0xf6d046);
    rest.forEach(([x, z], k) => { place(flowers, k, x, land(x, z) + 0.035, z, 0.8 + 0.6 * hash(k, 8)); flowers.setColorAt(k, hash(k, 5.2) < 0.55 ? fw : fy); });
    m.add(flowers);
  }

  // ---- start pad (as in the Mars scene)
  {
    const pad = add(m, new THREE.CylinderGeometry(0.75, 0.78, 0.03, 48), mat({ color: 0xb9bcbf, flatShading: false }), 0, PAD_Y + 0.012, 0); pad.castShadow = false;
    const mark = mat({ color: 0x2f6fb0, roughness: 0.6, flatShading: false });
    const ringMark = add(m, new THREE.RingGeometry(0.56, 0.62, 64), mark, 0, PAD_Y + 0.029, 0); ringMark.rotation.x = -Math.PI / 2; ringMark.castShadow = false;
    const dot = add(m, new THREE.CircleGeometry(0.07, 24), mark, 0, PAD_Y + 0.029, 0); dot.rotation.x = -Math.PI / 2; dot.castShadow = false;
  }

  // ---- footbridge: arched plank deck on two beams, posts and hand rails
  {
    const B = BRIDGE, G = new THREE.Group(); G.position.set(B.x, 0, B.z); G.rotation.y = B.yaw; m.add(G);
    const plank = mat({ color: 0xa7774a }), beam = mat({ color: 0x6f4a2d }), railM = mat({ color: 0xc09463 }), N = 14, L = 2 * B.half / N;
    for (let k = 0; k < N; k++) {
      const x0 = -B.half + k * L, x1 = x0 + L, xm = (x0 + x1) / 2, slope = Math.atan2(deckY(x1) - deckY(x0), L), len = Math.hypot(L, deckY(x1) - deckY(x0));
      const p = add(G, new THREE.BoxGeometry(len * 0.94, 0.05, B.width), plank, xm, deckY(xm), 0); p.rotation.z = slope;
      for (const sz of [-1, 1]) {
        const b = add(G, new THREE.BoxGeometry(len * 1.02, 0.12, 0.07), beam, xm, deckY(xm) - 0.085, sz * (B.width / 2 - 0.08)); b.rotation.z = slope;
        const r = add(G, new THREE.BoxGeometry(len * 1.02, 0.045, 0.05), railM, xm, deckY(xm) + B.rail, sz * (B.width / 2 - 0.03)); r.rotation.z = slope;
        if (k % 2 === 0 || k === N - 1) add(G, new THREE.BoxGeometry(0.055, B.rail, 0.055), railM, k === N - 1 ? x1 - 0.03 : x0 + 0.03, deckY(k === N - 1 ? x1 : x0) + B.rail / 2, sz * (B.width / 2 - 0.03));
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                 // four piles standing in the water
      const lx = sx * 0.95, [wx, wz] = toWorld(B, lx, sz * (B.width / 2 - 0.08)), bot = land(wx, wz) - 0.1, topY = deckY(lx) - 0.1;
      add(G, new THREE.CylinderGeometry(0.05, 0.06, topY - bot, 6), beam, lx, (topY + bot) / 2, sz * (B.width / 2 - 0.08));
    }
    for (const sx of [-1, 1]) add(G, new THREE.BoxGeometry(0.5, 0.5, B.width + 0.3), mat({ color: 0xa3a39a }), sx * (B.half + 0.15), B.y0 - 0.28, 0);   // stone abutments
  }

  // ---- boathouse with a jetty
  {
    const H = HOUSE, g = land(H.x, H.z), G = new THREE.Group(); G.position.set(H.x, g, H.z); G.rotation.y = H.yaw; m.add(G);
    const wall = mat({ color: 0xb5553a }), trim = mat({ color: 0xf1ead9 }), roof = mat({ color: 0x4a5560 }), wood = mat({ color: 0x9c7149 }), darkM = mat({ color: 0x2b3742 });
    add(G, new THREE.BoxGeometry(2 * H.hx, H.wall, 2 * H.hz), wall, 0, H.wall / 2 - 0.05, 0);
    add(G, new THREE.BoxGeometry(2 * H.hx + 0.06, 0.12, 2 * H.hz + 0.06), mat({ color: 0x8e8f88 }), 0, -0.02, 0);                           // footing
    const slope = Math.atan2(H.ridge - H.wall, H.hz), rl = Math.hypot(H.ridge - H.wall, H.hz) + 0.22;
    for (const sz of [-1, 1]) { const r = add(G, new THREE.BoxGeometry(2 * H.hx + 0.36, 0.07, rl), roof, 0, (H.wall + H.ridge) / 2 - 0.02, sz * (H.hz / 2 + 0.05)); r.rotation.x = sz * slope; }
    for (const sx of [-1, 1]) {                                            // gable ends
      const sh = new THREE.Shape(); sh.moveTo(-H.hz, 0); sh.lineTo(H.hz, 0); sh.lineTo(0, H.ridge - H.wall); sh.closePath();
      const ga = add(G, new THREE.ShapeGeometry(sh), keep(new THREE.MeshStandardMaterial({ color: 0xb5553a, roughness: 0.9, side: THREE.DoubleSide })), sx * H.hx, H.wall - 0.05, 0); ga.rotation.y = Math.PI / 2;
    }
    add(G, new THREE.BoxGeometry(0.04, 0.8, 0.9), darkM, -H.hx - 0.01, 0.38, 0);                       // boat door towards the lake
    add(G, new THREE.BoxGeometry(0.05, 0.86, 0.06), trim, -H.hx - 0.02, 0.4, 0.48); add(G, new THREE.BoxGeometry(0.05, 0.86, 0.06), trim, -H.hx - 0.02, 0.4, -0.48);
    add(G, new THREE.BoxGeometry(0.05, 0.06, 1.02), trim, -H.hx - 0.02, 0.83, 0);
    for (const sz of [-1, 1]) add(G, new THREE.BoxGeometry(0.5, 0.36, 0.04), trim, 0.1, 0.7, sz * (H.hz + 0.01));    // a window on each side
    for (const sz of [-1, 1]) add(G, new THREE.BoxGeometry(0.42, 0.28, 0.05), darkM, 0.1, 0.7, sz * (H.hz + 0.015));
    // jetty: its height is given in world coordinates
    const jy = JETTY.y - g, len = JETTY.from - JETTY.to;
    add(G, new THREE.BoxGeometry(len, 0.05, 2 * JETTY.hz), wood, (JETTY.from + JETTY.to) / 2, jy, 0);
    for (let k = 0; k < 4; k++) for (const sz of [-1, 1]) {
      const lx = JETTY.from - 0.25 - k * (len - 0.4) / 3, [wx, wz] = toWorld(H, lx, sz * (JETTY.hz - 0.05)), bot = Math.min(land(wx, wz), WATER_Y) - 0.2;
      add(G, new THREE.CylinderGeometry(0.035, 0.035, JETTY.y + 0.12 - bot, 6), wood, lx, (JETTY.y + 0.12 + bot) / 2 - g, sz * (JETTY.hz - 0.05));
    }
    // a small rowing boat tied to the jetty (decoration, no collider: it lies lower than the vehicle can go)
    const boat = add(G, new THREE.CylinderGeometry(0.2, 0.13, 1.0, 6, 1, false, 0, Math.PI), trim, JETTY.to + 0.6, WATER_Y + 0.05 - g, JETTY.hz + 0.3);
    boat.rotation.set(Math.PI / 2, 0, Math.PI / 2); boat.scale.set(1, 1, 0.75); boat.material = keep(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.8, side: THREE.DoubleSide, flatShading: true }));
  }

  // ---- windsock mast by the pad (decoration: the game has no wind)
  const sock = new THREE.Group();
  {
    const g = land(MAST.x, MAST.z), steel = mat({ color: 0xdfe3e6, flatShading: false });
    add(m, new THREE.CylinderGeometry(0.022, 0.03, MAST.h, 8), steel, MAST.x, g + MAST.h / 2, MAST.z);
    add(m, new THREE.CylinderGeometry(0.09, 0.11, 0.06, 10), mat({ color: 0x8e8f88 }), MAST.x, g + 0.03, MAST.z);
    sock.position.set(MAST.x, g + MAST.h - 0.1, MAST.z); m.add(sock);
    const orange = keep(new THREE.MeshStandardMaterial({ color: 0xee7a1f, roughness: 0.8, side: THREE.DoubleSide })), white = keep(new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.8, side: THREE.DoubleSide }));
    for (let k = 0; k < 5; k++) {                                           // five tapering bands along local +X
      const r0 = 0.15 - k * 0.022, r1 = 0.15 - (k + 1) * 0.022, seg = add(sock, new THREE.CylinderGeometry(r1, r0, 0.17, 10, 1, true), k % 2 ? white : orange, 0.1 + 0.17 * k, 0, 0);
      seg.rotation.z = -Math.PI / 2;
    }
    add(sock, new THREE.TorusGeometry(0.15, 0.008, 6, 16), steel, 0.015, 0, 0).rotation.y = Math.PI / 2;
  }

  // ---- markers along the edge of the flight area: posts on land, buoys on the water
  {
    const N = 36, posts = [], buoys = [];
    for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, x = Math.cos(a) * world.rSoft, z = Math.sin(a) * world.rSoft; (isWater(x, z) ? buoys : posts).push([x, z]); }
    const pi = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.03, 0.035, 0.6, 6)), mat({ color: 0x8a623f }), posts.length);
    const ti = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.034, 0.034, 0.1, 6)), mat({ color: 0xf6f3ea }), posts.length);
    posts.forEach(([x, z], k) => { const y = land(x, z); place(pi, k, x, y + 0.3, z, 1); place(ti, k, x, y + 0.62, z, 1); });
    pi.castShadow = true; m.add(pi, ti);
    if (buoys.length) { const bi = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.11, 10, 8)), mat({ color: 0xee7a1f, flatShading: false }), buoys.length); buoys.forEach(([x, z], k) => place(bi, k, x, WATER_Y + 0.03, z, 1)); m.add(bi); }
  }

  // ---- sky dome and soft clouds
  {
    const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(5000, 48, 24)), keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { zen: { value: C(SKY.zenith) }, hor: { value: C(SKY.horizon) }, sun: { value: new THREE.Vector3(...SUN).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }',
      fragmentShader: `varying vec3 vDir; uniform vec3 zen, hor, sun;
        void main(){
          vec3 dir = normalize(vDir);
          vec3 c = mix(hor, zen, pow(clamp(dir.y * 1.25, 0.0, 1.0), 0.6));
          float d = max(dot(dir, sun), 0.0);
          c += vec3(1.0, 0.97, 0.88) * (smoothstep(0.9993, 0.9996, d) * 0.9 + pow(d, 250.0) * 0.35 + pow(d, 12.0) * 0.10);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    })));
    sky.renderOrder = -1; sky.frustumCulled = false; group.add(sky);
  }
  const clouds = new THREE.Group(); m.add(clouds);
  {
    const textures = [0, 1, 2].map((v) => {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
      const g = cv.getContext('2d');
      for (let k = 0; k < 13; k++) {                                         // overlapping soft puffs, flat underneath
        const u = hash(k, v * 7.3 + 1), x = 44 + 168 * u, r = 20 + 30 * hash(k, v * 3.1 + 5) * (1 - Math.abs(u - 0.5) * 1.1), y = 86 - r * 0.55 - 14 * hash(k, v + 9);
        const gr = g.createRadialGradient(x, y, r * 0.1, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.55, 'rgba(250,252,255,0.45)'); gr.addColorStop(1, 'rgba(246,250,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      const t = keep(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace; return t;
    });
    const mats = textures.map((t) => keep(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: 0.95 })));
    for (let k = 0; k < 15; k++) {
      const a = (k / 15) * Math.PI * 2 + hash(k, 1.7) * 0.3, r = 30 + 9 * hash(k, 2.9), s = new THREE.Sprite(mats[k % 3]);
      s.position.set(Math.cos(a) * r, 11 + 12 * hash(k, 4.3), Math.sin(a) * r);
      const w = 11 + 9 * hash(k, 6.1); s.scale.set(w, w * 0.5, 1); clouds.add(s);
    }
  }

  // ---- rings: soft goals (amber here: blue would vanish against the sky)
  const ARMED = 0xff8a1c, DONE = 0x3fd47e;
  const ringGeo = keep(new THREE.TorusGeometry(RING_R, 0.034, 10, 56));
  const rings = world.rings.map((r, k) => {
    const material = keep(new THREE.MeshStandardMaterial({ color: ARMED, emissive: ARMED, emissiveIntensity: 0.85, roughness: 0.4, transparent: true, opacity: 0.97 }));
    const o = new THREE.Mesh(ringGeo, material); o.position.set(r.x, r.y, r.z); o.rotation.y = k * 0.7; m.add(o);
    return { o, material, armed: true };
  });

  return {
    group,
    fog: { color: SKY.horizon, near: 1500, far: 5900 },
    lights: { hemi: [0xe3f1ff, 0x7c9a5c, 1.3], key: [0xfff3df, 3.0], fill: [0xd4e4ff, 0.3], dir: SUN },
    // the whole flight area gets shadows (trees, bridge), from a light that does not follow the vehicle
    shadow: { follow: false, half: 1750, map: 4096, distance: 4200, far: 9000, normalBias: 2.5 },
    update(time, reduce, camPos, hide = 0.08) {
      if (!reduce) {
        clouds.rotation.y = time * 0.004;
        sock.rotation.y = 0.9 + 0.22 * Math.sin(time * 0.6) + 0.06 * Math.sin(time * 1.7);
        sock.rotation.z = -0.3 - 0.07 * Math.sin(time * 1.3 + 1);
      } else { sock.rotation.y = 0.9; sock.rotation.z = -0.3; }
      rings.forEach((r, k) => {
        if (!reduce) r.o.rotation.y = k * 0.7 + time * 0.5;
        const s = r.armed ? 1 : 0.8; r.o.scale.setScalar(s);
        let near = 1;
        if (camPos) {                                   // a ring fades out when the camera comes close to its tube
          const a = r.o.rotation.y, dx = camPos.x - r.o.position.x, dy = camPos.y - r.o.position.y, dz = camPos.z - r.o.position.z;
          const lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
          near = Math.min(1, Math.max(0, (Math.hypot(Math.hypot(lx, dy) - RING_R * s, lz) - hide) / 0.3));
        }
        r.material.opacity = (r.armed ? 0.97 : 0.4) * near; r.o.visible = near > 0.02;
      });
    },
    setRing(i, armed) {
      const r = rings[i]; if (!r) return;
      r.armed = armed;
      r.material.color.set(armed ? ARMED : DONE); r.material.emissive.set(armed ? ARMED : DONE);
      r.material.emissiveIntensity = armed ? 0.85 : 0.45;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
