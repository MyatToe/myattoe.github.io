// Shared scene helpers for the viewer (index.html) and the scroll draft (scroll/main.js).
// Scene units: cm, Y up. Procedural except the optional Mars horizon strip,
// cropped from a public-domain NASA/JPL-Caltech/ASU/MSSS Perseverance Mastcam-Z panorama (PIA24921, see
// assets/nasa/SOURCES.md).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- background mode (Mars / Studio), remembered per browser ----------
const BG_KEY = 'fwmav-bg';
export function loadBg(qs) {
  if (qs && (qs.get('bg') === 'mars' || qs.get('bg') === 'studio')) return qs.get('bg');
  try { const v = localStorage.getItem(BG_KEY); if (v === 'mars' || v === 'studio') return v; } catch (e) { /* storage blocked */ }
  return 'mars';
}
export function saveBg(v) { try { localStorage.setItem(BG_KEY, v); } catch (e) { /* storage blocked */ } }

// ---------- carbon fibre: 2x2 twill, procedural CanvasTexture ----------
function twillTexture() {
  const N = 8, S = 32, c = document.createElement('canvas');   // 8 x 8 tows per repeat, 32 px per tow
  c.width = c.height = N * S;
  const g = c.getContext('2d');
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const warp = ((i - j) % 4 + 4) % 4 < 2;                  // 2 over, 2 under, shifted one tow per row
      const x = i * S, y = j * S;
      const grad = warp ? g.createLinearGradient(x, y, x, y + S) : g.createLinearGradient(x, y, x + S, y);
      grad.addColorStop(0, '#111215'); grad.addColorStop(0.5, warp ? '#2a2c31' : '#212327'); grad.addColorStop(1, '#111215');
      g.fillStyle = grad; g.fillRect(x, y, S, S);
      g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;          // fibre lines along the tow
      for (let k = 4; k < S; k += 5) {
        g.beginPath();
        if (warp) { g.moveTo(x, y + k); g.lineTo(x + S, y + k); } else { g.moveTo(x + k, y); g.lineTo(x + k, y + S); }
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Box-projected UVs from the dominant normal axis (the GLB has no UVs). scale = cm per texture repeat.
export function addBoxUVs(geo, scale = 0.8) {
  const P = geo.attributes.position, Nn = geo.attributes.normal, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) {
    const nx = Math.abs(Nn.getX(i)), ny = Math.abs(Nn.getY(i)), nz = Math.abs(Nn.getZ(i));
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[2 * i] = u / scale; uv[2 * i + 1] = v / scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------- materials ----------
export function makeMaterials(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // reflections for metals and clearcoat only
  const M = {
    carbon: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: twillTexture(), roughness: 0.35, metalness: 0.0,
      clearcoat: 0.6, clearcoatRoughness: 0.25, envMap: env, envMapIntensity: 0.6, side: THREE.DoubleSide }),
    vein: new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.5, side: THREE.DoubleSide }),
    membrane: new THREE.MeshStandardMaterial({ color: 0xe6e9ed, roughness: 0.4, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, depthWrite: false }),
    plastic: new THREE.MeshStandardMaterial({ color: 0xeeeeec, roughness: 0.6 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.35, metalness: 0.85, envMap: env, envMapIntensity: 1.0 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc6cbd0, roughness: 0.3, metalness: 0.9, envMap: env, envMapIntensity: 1.4 }),
    motor: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.45, metalness: 0.7, envMap: env, envMapIntensity: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb4b9bf, roughness: 0.35, metalness: 0.8, envMap: env, envMapIntensity: 0.9 }),
    // yaw-bias link: satin steel ("Steel - Satin" is the colour in the yaw-bias STEP file)
    yawbias: new THREE.MeshStandardMaterial({ color: 0xb0b3b6, roughness: 0.45, metalness: 0.8, envMap: env, envMapIntensity: 0.9,
      side: THREE.DoubleSide }),
    cap: new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.85 }),             // matte 3D-printed cap
    pcb: new THREE.MeshStandardMaterial({ color: 0x1f4a38, roughness: 0.6, side: THREE.DoubleSide }),
    chip: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.2 }),
  };
  pmrem.dispose();
  addMembraneFlex(M.membrane);          // only the membrane deforms; spar, veins and root bar (M.vein) are rigid carbon
  return M;
}

// ---------- passive pitch: rigid carbon, flexible membrane ----------
// Materials (illustrative, not an aeroelastic simulation): the leading-edge spar, the root bar and the veins are stiff
// carbon rods and never bend. The spar and the root bar are fixed to the steel shaft (wing cap, lower shaft extension)
// and only stroke with it. Passive pitch is a rotation of the membrane about the SPAR AXIS, driven by inertial and
// aerodynamic loads: zero where the membrane is held by the root bar, rising to the full angle at the first vein (A);
// outboard of A the three veins are glued to one membrane and cross each other, so straight veins force a common
// angle: the outboard membrane + veins pitch as one plate about the spar (each vein rotates rigidly about the spar,
// its spar end lies on the axis). Only the root panel between the root bar and vein A shears, plus a slight billow of
// the panels between the rods. Blade geometry coordinates: x = span from the shaft axis, y = height (spar axis at
// y = sparY), z = out of plane. TWIST.angle is the pitch angle (rad) of the veins; the vein group is rotated by it in JS.
export const TWIST = { angle: { value: 0 }, sparY: { value: 1.826 } };
export const ROOT_X = 0.32;      // root bar: along the membrane root edge, 3.2 mm outboard of the shaft axis
const FLEX_GLSL = `uniform float uTwist; uniform float uSparY;
float dseg(vec2 p, vec2 a, vec2 b) { vec2 ab = b - a; float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0); return length(p - a - ab * t); }
`;
function addMembraneFlex(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTwist = TWIST.angle; sh.uniforms.uSparY = TWIST.sparY;
    sh.vertexShader = FLEX_GLSL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float ax = abs(position.x), dd = max(0.0, uSparY - position.y);      // span, chord distance below the spar
        vec2 pq = vec2(ax, dd);
        float xA = 1.14 + 0.411 * dd;                                          // vein A: first rod outboard of the root bar
        float fu = clamp((ax - ${ROOT_X}) / (xA - ${ROOT_X}), 0.0, 1.0); fu = fu * fu * (3.0 - 2.0 * fu);
        float twA = uTwist * fu, twC = cos(twA), twS = sin(twA);
        // billow of the membrane panels between the rods (spar, veins A B C, tip edge, trailing edge, root bar)
        float dr = min(min(dseg(pq, vec2(1.14, 0.08), vec2(2.73, 3.92)), dseg(pq, vec2(1.37, 0.08), vec2(8.30, 3.92))),
                       min(dseg(pq, vec2(2.13, 3.92), vec2(9.71, 0.106)), dseg(pq, vec2(8.35, 3.95), vec2(9.75, 0.05))));
        dr = min(dr, min(min(dd, 3.95 - dd), ax - ${ROOT_X}));
        float bz = -0.12 * (uTwist / 0.6109) * smoothstep(0.0, 0.7, dr);       // toward the lagging side, max 1.2 mm
        objectNormal.yz = vec2(twC * objectNormal.y - twS * objectNormal.z, twS * objectNormal.y + twC * objectNormal.z);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec2 yz = vec2(transformed.y - uSparY, transformed.z + bz);
          transformed.y = uSparY + twC * yz.x - twS * yz.y; transformed.z = twS * yz.x + twC * yz.y; }`);
  };
}
// GLB material name -> shared material. isWing: carbon inside a wing blade is a spar/vein, not frame.
export function matFor(M, glbName, isWing) {
  if (glbName === 'carbon') return isWing ? M.vein : M.carbon;
  return M[glbName] || M.metal;
}

// ---------- wing veins: carbon rods on the membrane ----------
// Layout measured on the v7 OBJ wing (the Choi et al. 2025 wing; OBJ group 23, carbon-twill strips 0.25 mm wide):
// three straight veins. A and B fan out from the root/leading-edge corner just under the spar; A runs to the trailing
// edge near the root, B to the corner where the trailing edge meets the tip edge; C runs from the trailing edge near the
// root to the leading-edge tip corner (A and B cross C: the "X"). The rev wing keeps this structure; the vein end
// points below sit on the outline of the rev wing mesh. Right blade, blade-local cm (x = span from the shaft
// axis, y = height; spar bottom y = 1.776, trailing edge y = -2.124; rod centres inset by one radius).
export const VEIN_R = 0.03;   // 0.6 mm rod
export const VEINS = [
  [[1.14, 1.746], [2.73, -2.094]],   // A: root/LE corner -> trailing edge near the root (v7: x 30.2 -> 44.7 mm)
  [[1.37, 1.746], [8.30, -2.094]],   // B: root/LE corner -> TE/tip corner (v7: x 32.3 -> 96.0 mm)
  [[2.13, -2.094], [9.71, 1.720]],   // C: trailing edge near the root -> LE tip corner (v7: x 39.2 -> 106.3 mm)
];
// Rigid carbon rods in the blade's geometry space. The root bar (along the membrane root edge, spar -> trailing edge)
// is a child of the blade: fixed to the shaft like the spar. The veins go into a group under `pitch` (origin on the
// spar axis) that is rotated about x by the pitch angle each frame, so each vein rotates rigidly about the spar and stays
// straight. side = 'left' mirrors x. Returns the vein group (set .rotation.x = TWIST.angle.value; .visible to hide).
export function addWingVeins(pitch, blade, side, mat, sparY, r = VEIN_R) {
  const s = side === 'left' ? -1 : 1, up = new THREE.Vector3(0, 1, 0);
  const rod = (x0, y0, x1, y1, rr) => {
    const a = new THREE.Vector3(s * x0, y0, 0), b = new THREE.Vector3(s * x1, y1, 0), L = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(rr, rr, L, 8, 1);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m;
  };
  const bar = rod(ROOT_X, 1.80, ROOT_X, -2.10, 0.04); bar.name = 'rootbar'; blade.add(bar);   // 0.8 mm carbon root bar
  const rot = new THREE.Group(); rot.name = 'veinPitch'; pitch.add(rot);
  const g = new THREE.Group(); g.name = 'veins'; g.position.y = -sparY; rot.add(g);
  for (const [[x0, y0], [x1, y1]] of VEINS) { const m = rod(x0, y0, x1, y1, r); m.name = 'vein'; g.add(m); }
  return rot;
}

// Cut a geometry into strips (planes axis = k*step; axis 0 = x spanwise, 1 = y chordwise). The membrane deformation is
// applied per vertex and interpolated linearly across each triangle, so the 157-triangle CAD membrane (edges up to
// 86 mm) would deform as a few large facets and the rigid veins would float off it. Shared edges are cut at identical
// points, so no cracks open.
export function refineAlongX(geo, step = 0.25, axis = 0) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const P = src.attributes.position, N = src.attributes.normal, pos = [], nrm = [];
  const vert = (i) => ({ p: [P.getX(i), P.getY(i), P.getZ(i)], n: N ? [N.getX(i), N.getY(i), N.getZ(i)] : null });
  const mix = (a, b, t) => ({ p: a.p.map((v, k) => v + (b.p[k] - v) * t), n: a.n ? a.n.map((v, k) => v + (b.n[k] - v) * t) : null });
  const emit = (poly) => { for (let j = 1; j + 1 < poly.length; j++) for (const v of [poly[0], poly[j], poly[j + 1]]) { pos.push(...v.p); if (v.n) nrm.push(...v.n); } };
  for (let i = 0; i < P.count; i += 3) {
    let poly = [vert(i), vert(i + 1), vert(i + 2)];
    const xmin = Math.min(poly[0].p[axis], poly[1].p[axis], poly[2].p[axis]), xmax = Math.max(poly[0].p[axis], poly[1].p[axis], poly[2].p[axis]);
    for (let xk = (Math.floor(xmin / step) + 1) * step; xk < xmax; xk += step) {
      const left = [], right = [];
      for (let j = 0; j < poly.length; j++) {
        const a = poly[j], b = poly[(j + 1) % poly.length], da = a.p[axis] - xk, db = b.p[axis] - xk;
        if (da <= 0) left.push(a);
        if (da >= 0) right.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const lo = a.p[axis] < b.p[axis] ? a : b, hi = lo === a ? b : a;       // canonical order: identical result on the shared edge
          const m = mix(lo, hi, (xk - lo.p[axis]) / (hi.p[axis] - lo.p[axis]));
          left.push(m); right.push(m);
        }
      }
      if (left.length >= 3) emit(left);
      poly = right;
      if (poly.length < 3) break;
    }
    if (poly.length >= 3) emit(poly);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (N) out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); else out.computeVertexNormals();
  return out;
}

// ---------- extension springs: between the hole in the wing cap and the hole in the tip of the plastic cap ----------
// Vehicle coordinates at rest, cm, Y up. hole: centre of the 1.6 mm hole at the inboard end of the wing-cap arm (v7 OBJ
// groups 9 / 3: x = +/-14.005 mm, y = 0.03 mm, arm z 4.9..6.9 mm -> mid 5.9 mm); the outer hook wire of the spring
// (groups 15 / 6) passes down through it and rests against its outboard wall. The hole rotates with the shaft (wing cap
// on the spur gear). pin: centre of the 0.8 mm hole through the 1 mm thick lug at each tip of the plastic cap (CAP1.3mf,
// same frame, mm: x = +/-6.0, y = 0, z 14.51..15.51; the lug is a semicircle of radius 1.5 mm around the hole), axis
// vertical. loop: centre of the hook loop at the centre end (groups 17 / 8, wire-centreline radius 1.5 mm, wire 0.46 mm)
// when seated in that hole: the loop wire passes vertically through the hole and the loop encircles the 1.1 mm rim of the
// lug outboard of it; pulled outboard and down by the coil it slides until the wire bears on the hole edges (found by
// a grid search over loop positions with the mesh vertices tested against the lug, see README). cadLoop: nominal loop
// centre of the GLB mesh (the slot position; the drawn hook is slightly oval, 1.5..1.7 mm about this point), which was
// drawn hanging in the slot of the centre frame plate; springRig re-poses the mesh at load (rotation about the loop
// centre + translation) so that the loop sits at `loop` and the hook in `hole`. coil: extent of the coil along the
// spring axis from the loop centre (the rest is the two hooks; unchanged by the re-pose).
export const SPRING = { hole: [1.4005, 1.866], pin: [0.600, 2.777], loop: [0.738, 2.747], cadLoop: [0.2294, 2.385], coil: [0.25, 1.03] };
export function springRig(node, side, strokeHub, hubPivotX) {
  const s = side === 'left' ? -1 : 1, V = (p) => new THREE.Vector3(p[0] * s, p[1], 0);
  const A0 = V(SPRING.hole), C = V(SPRING.loop), H = V(SPRING.pin), Cc = V(SPRING.cadLoop);
  const tip = new THREE.Object3D(); tip.position.set(A0.x - hubPivotX, A0.y, 0); strokeHub.add(tip);   // the hole, on the shaft
  node.matrixAutoUpdate = false;
  // re-pose the CAD mesh: loop centre Cc -> C, spring axis turned (about z, through the loop centre) to point at the hole
  const ang = (P) => Math.atan2(A0.y - P.y, s * (A0.x - P.x));
  const repose = new THREE.Matrix4().makeTranslation(C.x, C.y, C.z)
    .multiply(new THREE.Matrix4().makeRotationZ(s * (ang(C) - ang(Cc))))
    .multiply(new THREE.Matrix4().makeTranslation(-Cc.x, -Cc.y, -Cc.z));
  const u0 = A0.clone().sub(C).normalize();                                      // rest axis direction (mid-stroke)
  const Lmesh = A0.distanceTo(Cc);                                               // hook-to-hook length of the drawn mesh
  const [ca, cb] = SPRING.coil;
  const U = { k: { value: 1 }, axis: { value: new THREE.Vector3(0, 0, 1) }, ang: { value: 0 }, yaw: { value: 0 } };
  // Vertex shader (spring geometry = re-posed CAD mesh): (1) only the coil stretches (coil pitch scales), both hooks
  // stay rigid; (2) the elevation change is a bend about the loop centre (axis z), blended in over the short straight
  // wire between the loop and the coil, so the loop itself stays seated in the cap hole; (3) the whole spring, loop
  // included, swivels about the vertical axis of the cap hole (a hook on a vertical pin turns freely).
  node.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.applyMatrix4(repose); o.geometry.computeBoundingSphere(); o.frustumCulled = false;
    o.material = o.material.clone();
    o.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uK: U.k, uAxis: U.axis, uAng: U.ang, uYaw: U.yaw, uC: { value: C }, uH: { value: H }, uU: { value: u0 }, uAB: { value: new THREE.Vector2(ca, cb) } });
      sh.vertexShader = `uniform float uK, uAng, uYaw; uniform vec3 uC, uH, uU, uAxis; uniform vec2 uAB;
        vec3 rotAx(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
        ` + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float spT = dot(position - uC, uU);                       // distance along the spring axis from the loop centre
          float spA = smoothstep(0.17, 0.32, spT) * uAng;           // loop (t < 0.17) rigid; bend over the straight wire
          objectNormal = rotAx(rotAx(objectNormal, uAxis, spA), vec3(0.0, 1.0, 0.0), uYaw);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { float st = clamp(spT - uAB.x, 0.0, uAB.y - uAB.x);     // length of coil behind this vertex
            transformed += uU * st * (uK - 1.0);
            transformed = uC + rotAx(transformed - uC, uAxis, spA);
            transformed = uH + rotAx(transformed - uH, vec3(0.0, 1.0, 0.0), uYaw); }`);
    };
  });
  const q = new THREE.Quaternion(), w = new THREE.Vector3(), Cy = new THREE.Vector3(), u1 = new THREE.Vector3(), tmp = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  // Exploded view: the whole spring is moved by (out, lift) (out = outboard along x, mirrored per side); detach 0..1
  // blends the hook end from the wing-cap hole to its rest position moved by the same offset, so at detach = 1 the
  // spring floats in its rest (mid-stroke) shape and no longer follows the wing cap.
  return function update(vehicle, lift = 0, detach = 0, out = 0) {
    const ox = s * out;
    tip.getWorldPosition(w); vehicle.worldToLocal(w);
    if (detach > 0) w.lerp(tmp.set(A0.x + ox, A0.y + lift, A0.z), detach);
    w.x -= ox; w.y -= lift;                                        // everything below is in the (unmoved) rest frame
    // swivel about the pin: azimuth of the hole seen from the pin, from the rest direction (outboard)
    const yaw = Math.atan2(-s * (w.z - H.z), s * (w.x - H.x));
    Cy.copy(C).sub(H).applyAxisAngle(yAxis, yaw).add(H);          // loop centre after the swivel
    u1.copy(w).sub(Cy);
    const L = u1.length();
    u1.divideScalar(L).applyAxisAngle(yAxis, -yaw);                 // target axis direction, back in the un-swivelled frame
    q.setFromUnitVectors(u0, u1);
    const sh = Math.sqrt(Math.max(0, 1 - q.w * q.w));
    if (sh < 1e-6) { U.ang.value = 0; } else { U.ang.value = 2 * Math.acos(Math.min(1, q.w)); U.axis.value.set(q.x / sh, q.y / sh, q.z / sh); }
    U.yaw.value = yaw;
    U.k.value = 1 + (L - Lmesh) / (cb - ca);          // whole length change taken by the coil (drawn pitch at L = Lmesh)
    node.matrix.makeTranslation(ox, lift, 0);
    node.matrixWorldNeedsUpdate = true;
  };
}

// ---------- Mars environment: procedural dunes, rocks, butterscotch sky, dim sun, haze ----------
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const MARS = { haze: 0xd9b48e, groundY: -14 };
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const near = smooth(40, 500, r);                                     // flat landing pad under the vehicle
  const dunes = (fbm(x / 260 + 3.1, z / 190 - 1.7, 4) - 0.5) * 30 + Math.sin(x / 140 + fbm(x / 400, z / 400) * 4) * 4;
  const hills = (fbm(x / 1600 - 7, z / 1600 + 2, 4) - 0.35) * 70 * smooth(700, 2400, r);   // low: the photo strip supplies the skyline
  return MARS.groundY + (dunes * near + Math.max(0, hills)) + (fbm(x / 35, z / 35, 3) - 0.5) * 0.8;
}

function grainTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // tileable fbm (period 8 cells) plus fine grit
      let s = 0, a = 0.5, f = 8;
      for (let o = 0; o < 4; o++) {
        const px = (x / S) * f, py = (y / S) * f, P = f;
        const xi = Math.floor(px), yi = Math.floor(py), xf = px - xi, yf = py - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        const h = (i, j) => hash(((i % P) + P) % P, ((j % P) + P) % P + o * 17);
        const A = h(xi, yi), B = h(xi + 1, yi), C = h(xi, yi + 1), D = h(xi + 1, yi + 1);
        s += a * (A + (B - A) * u + (C - A) * v + (A - B - C + D) * u * v); a *= 0.5; f *= 2;
      }
      const grit = hash(x + 0.5, y + 0.5);
      const val = Math.round(255 * Math.min(1, 0.72 + 0.3 * s + 0.08 * grit));
      const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = val; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createMars(opts = {}) {
  const group = new THREE.Group(); group.name = 'mars';
  // terrain
  const SIZE = 5800, SEG = 240;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const P = geo.attributes.position, col = new Float32Array(P.count * 3);
  const c1 = new THREE.Color(0xb4552e), c2 = new THREE.Color(0x8a3b1f), c3 = new THREE.Color(0xd98c5f), tmp = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), y = heightAt(x, z); P.setY(i, y);
    const n1 = fbm(x / 300 + 11, z / 300 - 5, 4), n2 = fbm(x / 90 - 3, z / 90 + 8, 3);
    tmp.copy(c1).lerp(c2, smooth(0.45, 0.75, n1)).lerp(c3, smooth(0.5, 0.8, n2) * 0.6 + smooth(10, 60, y - MARS.groundY) * 0.3);
    col[3 * i] = tmp.r; col[3 * i + 1] = tmp.g; col[3 * i + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const grain = grainTexture(); grain.repeat.set(SIZE / 45, SIZE / 45);
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = true; group.add(ground);

  // rocks: a few jittered icosahedra, instanced
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a3a22, roughness: 0.92 });
  for (let k = 0; k < 5; k++) {
    const rg = new THREE.IcosahedronGeometry(1, 2), rp = rg.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < rp.count; i++) {   // lumpy, flattened boulder (position-based noise keeps shared vertices together)
      v.fromBufferAttribute(rp, i);
      const f = 0.75 + 0.35 * fbm(v.x * 1.7 + k * 5, v.z * 1.7 + v.y * 1.3, 3);
      rp.setXYZ(i, v.x * f, v.y * f * 0.6, v.z * f);
    }
    rg.computeVertexNormals();
    const COUNT = 45, inst = new THREE.InstancedMesh(rg, rockMat, COUNT), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let j = 0; j < COUNT; j++) {
      const a = hash(j, k + 0.3) * Math.PI * 2, r = 60 + Math.pow(hash(j + 9.1, k), 1.4) * 1500;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, s = (0.35 + 2.2 * Math.pow(hash(j * 1.7, k * 2.3), 3)) * (1 + r / 400);
      q.setFromEuler(e.set(hash(j, 1) * 0.6, hash(j, 2) * 6.3, hash(j, 3) * 0.6));
      m4.compose(new THREE.Vector3(x, heightAt(x, z) + s * 0.2, z), q, new THREE.Vector3(s, s, s));
      inst.setMatrixAt(j, m4);
    }
    inst.receiveShadow = true; group.add(inst);
  }

  // sky dome: butterscotch zenith -> pale dusty horizon, small dim sun with glow
  const sunDir = new THREE.Vector3(-0.35, 0.09, -1).normalize();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zen: { value: new THREE.Color(0xc0844f) }, hor: { value: new THREE.Color(0xecd3b2) },
      low: { value: new THREE.Color(MARS.haze) }, sun: { value: sunDir } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 zen, hor, low, sun;
      void main(){
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(hor, zen, pow(clamp(h*1.6, 0.0, 1.0), 0.55)) : mix(hor, low, clamp(-h*8.0, 0.0, 1.0));
        float d = max(dot(normalize(vDir), sun), 0.0);
        c += vec3(0.95, 0.93, 0.88) * smoothstep(0.99965, 0.99985, d) * 0.55;   // small, dim disc
        c += vec3(0.95, 0.85, 0.70) * pow(d, 400.0) * 0.25 + vec3(0.9, 0.8, 0.65) * pow(d, 18.0) * 0.08;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1; sky.frustumCulled = false; group.add(sky);

  // horizon: real Jezero crater skyline (sky keyed out) on an open cylinder, two mirrored copies around 360 deg.
  // Strip rows: 190 px, distant skyline at row ~135; assuming ~0.094 deg/px, the top row is +12.7 deg and the bottom -5.2 deg.
  if (opts.horizon) {
    const R = 2600, top = R * Math.tan(12.7 * Math.PI / 180), bot = -R * Math.tan(5.2 * Math.PI / 180);
    const tex = new THREE.TextureLoader().load(opts.horizon);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const cyl = new THREE.CylinderGeometry(R, R, top - bot, 128, 1, true); cyl.translate(0, (top + bot) / 2, 0);
    const hor = new THREE.Mesh(cyl, new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      uniforms: { map: { value: tex }, haze: { value: new THREE.Color(MARS.haze) }, mixAmt: { value: 0.38 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec3 haze; uniform float mixAmt;
        void main(){
          float u = vUv.x * 2.0; float m = mod(floor(u), 2.0); u = fract(u); if (m > 0.5) u = 1.0 - u;   // two mirrored copies
          vec4 t = texture2D(map, vec2(u, vUv.y));
          float a = t.a * smoothstep(0.0, 0.08, vUv.y);              // fade the lowest rows into the haze
          gl_FragColor = vec4(mix(t.rgb, haze, mixAmt), a);
          #include <colorspace_fragment>
        }`,
    }));
    hor.renderOrder = 0; hor.frustumCulled = false; group.add(hor);
  }
  group.userData.sky = sky;
  return group;
}

// ---------- rim lights for the dark studio ----------
// Dark carbon and dark motors on a dark backdrop lose their outline. In Studio + dark the pages add these directional
// lights from behind and above (x, y, z, intensity): they only brighten edges that face away from the camera side.
export const RIM_COLOR = 0xcfe0ff;
export const RIM_LIGHTS = [[-24, 18, -26, 5.5], [26, 22, -20, 4.5]];
