// Flight core of the flying game: pure functions, no DOM and no three.js (unit-tested in tests/unit/game_core.test.mjs).
//
// Units: SI (m, s, kg, rad). World frame: Y up. Body frame = model frame: Y up (thrust axis), wings along X, nose -Z.
// Heading (yaw) psi is a rotation about +Y; the nose then points along (-sin psi, 0, -cos psi).
// Quaternions are [x, y, z, w], body -> world.
//
// Two modes share one state object:
//   game     an arcade rule set, NOT physics: the keys command velocities, the vehicle keeps itself level and holds its
//            height, it can never go below the ground, into an obstacle or out of the flight area.
// In both modes touching an obstacle or hitting the ground or the water too fast is a CRASH (s.crash, see CRASH below):
// the step functions then stop, and the page asks the player to continue from the same place (continueFlight).
//   physics  a simplified rigid-body model (see MODEL and stepPhysics). Illustrative: it is not the flight dynamics of
//            the real vehicle. Only textbook relations; every parameter is listed in PARAM_TABLE with its source.
//
// A "world" (see game/scenes/mars.js, game/scenes/earth.js) is plain data: { heightAt(x, z), rSoft, rHard, ceilSoft,
// ceilHard, obstacles: [...], start: { p: [x, y, z], yaw }, tuning (optional, see gameTuning) }.
// Obstacle shapes (all in metres, world frame):
//   sphere    { x, y, z, r }
//   box       { type: 'box', x, y, z, hx, hy, hz, yaw }     centre, half sizes, turned by yaw about +Y (as three.js rotation.y)
//   capsule   { type: 'capsule', x1, y1, z1, x2, y2, z2, r }   a rod with round ends (tree trunks, masts)
// Every obstacle may carry kind: 'rock' | 'tree' | 'building' | 'lander' | 'mast' (the crash message names it); without
// it a sphere is a rock, a capsule a tree and a box a building.
//
// The environment (Mars or Earth) gives gravity and air density: ENVIRONMENTS and physicsEnv() below.

export const STEP = 1 / 240;          // fixed simulation step (s); rendering never changes the result
export const MAX_FRAME_DT = 0.1;      // a long frame (tab switch, slow machine) advances at most this much

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const TAU = 2 * Math.PI, D2R = Math.PI / 180;

// ---------------------------------------------------------------- game mode (arcade rules, tuned for feel)
export const GAME = {
  vFwd: 3.0, vBack: 1.6, vSide: 1.8, vUp: 1.6,   // top speeds (m/s)
  yawRate: 1.7,                                  // rad/s
  tauV: 0.45, tauUp: 0.30, tauYaw: 0.16,         // smoothing time constants (s)
  hoverMin: 0.14,                                // the vehicle rides at least this far above the ground (m)
  tilt: 0.22,                                    // visual lean into the motion at top speed (rad)
};
// A scene may change the feel of game mode (world.tuning = gameTuning({ tauV: ... })): arcade tuning only, no physics.
export const gameTuning = (over = {}) => Object.freeze({ ...GAME, ...over });

// ---------------------------------------------------------------- environments (real values, shown on screen with their sources)
// g: gravitational acceleration at the surface (m/s^2); rho: air density at the surface (kg/m^3).
export const ENVIRONMENTS = Object.freeze({
  earth: Object.freeze({ id: 'earth', name: 'Earth', g: 9.81, rho: 1.225,
    gSource: 'standard gravity, rounded',
    rhoSource: 'International Standard Atmosphere, sea level' }),
  // Mars values as in Park & Phan, Insect-Inspired Flapping-Wing Robots (2025), Table 7.5, so that the Mars wingbeat
  // follows their method (Sec. 7.3): same mass, wings, kinematics and lift coefficient -> f_Mars = f_Earth * sqrt((gM/gE)(rhoE/rhoM))
  mars: Object.freeze({ id: 'mars', name: 'Mars', g: 3.7, rho: 0.019,
    gSource: 'Park & Phan 2025, Table 7.5 (NASA Mars fact sheet: 3.73 mean)',
    rhoSource: 'Park & Phan 2025, Table 7.5 (NASA Mars fact sheet: about 0.016 ± 0.006; it changes with season and place)' }),
});
export const envOf = (id) => ENVIRONMENTS[id === 'earth' ? 'earth' : 'mars'];

// ---------------------------------------------------------------- physics mode (simplified, illustrative)
// src: 'published' = stated for the vehicle in Choi et al., Biomimetics 2025, 10(10):686; 'standard' = standard
// reference value; 'illustrative' = a rounded value chosen for this game, not a property of the real vehicle.
export const MODEL = {
  mass: 0.022,          // kg: about 22 g; the same mass on Earth and Mars, only the weight m*g changes
  CL: 1.5,              // mean lift coefficient
  R: 0.10,              // wing length (m)
  chord: 0.03,          // mean chord (m)
  r2: 0.55,             // radius of the second moment of wing area / R
  theta0: 60 * D2R,     // stroke amplitude (rad), stroke = theta0 sin(omega t)
  fMax: 30,             // largest wingbeat frequency the player can command (Hz): the command limit of the model
  fTrimStep: 0.18,      // Space / Shift change the wingbeat by this fraction of the hover value
  CdA: 0.004,           // body drag area Cd*A (m^2)
  bLin: 0.008,          // linear damping of the flapping wings on translation (N s/m)
  Ixx: 2.0e-5, Iyy: 1.0e-5, Izz: 2.0e-5,   // principal moments of inertia (kg m^2); Y is the thrust axis
  cRot: 1.0e-4,         // rotational damping (N m s/rad)
  tauMax: 1.0e-3,       // largest control torque about each axis (N m)
  tauKey: 0.25,         // assist off: a key commands this fraction of tauMax
  wn: 12, zeta: 0.9,    // attitude assist: natural frequency (rad/s) and damping ratio of the PD loop
  tiltMax: 20 * D2R,    // assist on: tilt commanded by a held key
  yawRate: 90 * D2R,    // assist on: yaw-rate command of a held key
  rest: 0.05,           // height of the body origin above the ground when it stands on it (m)
};

// cycle-mean lift of both wings for a sinusoidal stroke, quasi-steady blade-element form:
//   L = 1/2 rho CL R^3 c r2^2 (theta0 omega)^2,  omega = 2 pi f
const RHO0 = ENVIRONMENTS.earth.rho;
export const liftCoeff = (M = MODEL, rho = RHO0) => 0.5 * rho * M.CL * M.R ** 3 * M.chord * M.r2 ** 2 * (M.theta0 * TAU) ** 2;   // N per Hz^2
export const liftAt = (f, M = MODEL, rho = RHO0) => liftCoeff(M, rho) * f * f;
export const hoverHz = (g, M = MODEL, rho = RHO0) => Math.sqrt((M.mass * g) / liftCoeff(M, rho));

// What real physics mode uses in one environment. Everything is computed from MODEL and ENVIRONMENTS; nothing is typed in.
//   scene   'mars' | 'earth'
//   The air is always the real air of the environment (Mars: 0.019 kg/m^3). There is no "game air".
//   boost   Mars only, on by default: "Mars wingbeat (assumed)". The command limit is raised to the wingbeat the MODEL
//           needs to hover in Mars air (plus the climb margin fTrimStep), ASSUMING a motor and wings that can flap that
//           fast. The real vehicle flaps at about 20 Hz. boost: false keeps the normal limit, and the model cannot lift off.
// Returns { scene, g, rho, air, airReal, boost, assist, fHover (Hz the model needs to hover), fLimit (largest command, Hz),
//           canHover, liftShare (largest lift / weight) }.
export function physicsEnv(scene, { boost = true, assist = true } = {}, M = MODEL) {
  const E = envOf(scene), mars = E.id === 'mars', rho = E.rho, airReal = true;
  const fHover = hoverHz(E.g, M, rho), raised = mars && boost !== false;
  const fLimit = raised ? fHover * (1 + M.fTrimStep) : M.fMax;
  return { scene: E.id, g: E.g, rho, air: 'real', airReal, boost: raised, assist: assist !== false,
    fHover, fLimit, canHover: fHover <= fLimit, liftShare: liftAt(fLimit, M, rho) / (M.mass * E.g) };
}

const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
// The table shown in the info panel: built from MODEL and ENVIRONMENTS, so the numbers on screen are the numbers in the
// equations. Every computed number carries "(model)".
export function paramTable(M = MODEL) {
  const CH = 'about 22 g (the same on Earth and Mars)', ILL = 'illustrative', CALC = 'computed from the values above';
  const E = ENVIRONMENTS.earth, Ma = ENVIRONMENTS.mars;
  const earth = physicsEnv('earth', {}, M), real = physicsEnv('mars', { boost: false }, M), take = physicsEnv('mars', { boost: true }, M);
  return [
    ['Mass', `${M.mass} kg`, CH],
    ['Gravity, Earth', `${E.g} m/s²`, E.gSource],
    ['Gravity, Mars', `${Ma.g} m/s²`, Ma.gSource],
    ['Air density, Earth', `${E.rho} kg/m³`, E.rhoSource],
    ['Air density, Mars surface (always used on Mars)', `about ${Ma.rho.toFixed(3)} kg/m³`, Ma.rhoSource],
    ['Mean lift coefficient', `${M.CL}`, ILL],
    ['Wing length', `${M.R} m`, ILL],
    ['Mean chord', `${M.chord} m`, ILL],
    ['Radius of second moment of area', `${M.r2} of the wing length`, ILL],
    ['Stroke amplitude', `±${Math.round(M.theta0 / D2R)}°`, ILL],
    ['Largest wingbeat command (command limit)', `${M.fMax} Hz`, ILL],
    ['Body drag area', `${M.CdA} m²`, ILL],
    ['Linear damping (the same in every air setting)', `${M.bLin} N·s/m`, ILL],
    ['Moments of inertia', `${M.Ixx * 1e5}, ${M.Iyy * 1e5}, ${M.Izz * 1e5} × 10⁻⁵ kg·m²`, ILL],
    ['Rotational damping', `${M.cRot * 1e4} × 10⁻⁴ N·m·s/rad`, ILL],
    ['Largest control torque', `${M.tauMax * 1e3} × 10⁻³ N·m`, ILL],
    ['Assist loop', `natural frequency ${M.wn} rad/s, damping ratio ${M.zeta}`, ILL],
    ['Assist commands', `tilt up to ${Math.round(M.tiltMax / D2R)}°, yaw rate ${Math.round(M.yawRate / D2R)}°/s`, ILL],
    ['Wingbeat for hover, Earth', `${f1(earth.fHover)} Hz (model)`, CALC],
    ['Wingbeat for hover, Mars (real Mars air)', `${f1(real.fHover)} Hz (model)`, CALC],
    ['Largest lift at the normal limit, real Mars air', `${f1(real.liftShare * 100)} % of the weight on Mars (model)`, CALC],
    ['Command limit with “Mars wingbeat (assumed)”', `${f1(take.fLimit)} Hz (model)`, 'hover wingbeat in real Mars air plus the climb margin; assumes the motor and wings can do it (the real vehicle: about 20 Hz)'],
  ];
}

// ---------------------------------------------------------------- quaternions [x, y, z, w]
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
export function qnorm(q) { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; }
export function qrot(q, v) {          // rotate vector v by q
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
const qAxis = (ax, a) => { const s = Math.sin(a / 2), c = Math.cos(a / 2); return [ax === 0 ? s : 0, ax === 1 ? s : 0, ax === 2 ? s : 0, c]; };
// attitude from heading psi (about Y), then pitch a (about body X; a < 0 tips the nose down), then roll b (about body Z;
// b < 0 leans to the right)
export const qFromYPR = (psi, a, b) => qmul(qmul(qAxis(1, psi), qAxis(0, a)), qAxis(2, b));
export function yawOf(q) {
  const f = qrot(q, [0, 0, -1]);
  if (Math.abs(f[1]) < 0.9) return Math.atan2(-f[0], -f[2]);
  const r = qrot(q, [1, 0, 0]); return Math.atan2(-r[2], r[0]);
}
const wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

// ---------------------------------------------------------------- state
export function newState(world, mode = 'game') {
  const s = {
    mode: mode === 'physics' ? 'physics' : 'game',
    p: [...world.start.p], v: [0, 0, 0],
    q: qFromYPR(world.start.yaw, 0, 0), w: [0, 0, 0],
    yaw: world.start.yaw, yawRate: 0, pitch: 0, roll: 0,   // game mode heading and visual lean; physics: yaw = heading setpoint
    effort: 0.45,          // 0..1, drives the wing animation
    fHz: 0,                // physics mode: commanded wingbeat of the model (Hz)
    grounded: false, edge: 0, bump: 0,
    crash: null,           // null, or the crash record (see makeCrash): the simulation stands still until continueFlight / resetState
    steps: 0, resets: 0, crashes: 0,
  };
  return s;
}
export function resetState(s, world) {
  const n = newState(world, s.mode); n.resets = s.resets; n.steps = s.steps; n.crashes = s.crashes;
  return Object.assign(s, n);
}
// Switch between the modes at any time: position and velocity are kept, the attitude is carried over.
export function setMode(s, mode) {
  if (mode !== 'game' && mode !== 'physics') return s;
  if (mode === s.mode) return s;
  if (mode === 'physics') { s.q = qFromYPR(s.yaw, s.pitch, s.roll); s.w = [0, 0, 0]; }
  else { s.yaw = yawOf(s.q); s.yawRate = 0; s.pitch = 0; s.roll = 0; }
  s.mode = mode;
  return s;
}
export const cleanInput = (i) => {
  const c = (x) => (Number.isFinite(x) ? clamp(x, -1, 1) : 0);
  return { fwd: c(i && i.fwd), turn: c(i && i.turn), strafe: c(i && i.strafe), up: c(i && i.up) };
};

// ---------------------------------------------------------------- shared world rules (game rules, not physics)
// Distance from the point (px, py, pz) to the surface of an obstacle (negative inside) and the outward unit normal there.
// Returns { d, n: [x, y, z] }.
export function obstacleSurface(o, px, py, pz) {
  if (o.type === 'box') {
    const c = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0), dx = px - o.x, dz = pz - o.z;
    const l = [dx * c - dz * sn, py - o.y, dx * sn + dz * c], h = [o.hx, o.hy, o.hz];      // the point in the box's own frame
    const q = [Math.abs(l[0]) - h[0], Math.abs(l[1]) - h[1], Math.abs(l[2]) - h[2]];
    let d, n;
    if (q[0] > 0 || q[1] > 0 || q[2] > 0) {
      const e = [Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)]; d = Math.hypot(e[0], e[1], e[2]);
      n = [Math.sign(l[0]) * e[0] / d, Math.sign(l[1]) * e[1] / d, Math.sign(l[2]) * e[2] / d];
    } else {                                        // inside: out through the nearest face
      const a = q[0] > q[1] ? (q[0] > q[2] ? 0 : 2) : (q[1] > q[2] ? 1 : 2); d = q[a];
      n = [0, 0, 0]; n[a] = l[a] < 0 ? -1 : 1;
    }
    return { d, n: [n[0] * c + n[2] * sn, n[1], -n[0] * sn + n[2] * c] };
  }
  let cx = o.x, cy = o.y, cz = o.z, side = [0, 1, 0];   // side: the way out for a point exactly in the middle
  if (o.type === 'capsule') {                       // nearest point on the axis
    const ax = o.x2 - o.x1, ay = o.y2 - o.y1, az = o.z2 - o.z1, len2 = ax * ax + ay * ay + az * az;
    const t = len2 > 0 ? clamp(((px - o.x1) * ax + (py - o.y1) * ay + (pz - o.z1) * az) / len2, 0, 1) : 0;
    cx = o.x1 + ax * t; cy = o.y1 + ay * t; cz = o.z1 + az * t;
    const h = Math.hypot(ax, az);                   // at right angles to the axis (straight up would stay inside a standing rod)
    if (len2 > 0) side = h > 1e-9 ? [-az / h, 0, ax / h] : [1, 0, 0];
  }
  const dx = px - cx, dy = py - cy, dz = pz - cz, dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-9) return { d: -o.r, n: side };
  return { d: dist - o.r, n: [dx / dist, dy / dist, dz / dist] };
}
// Smallest distance from a point to every obstacle and (unless ground is false) to the ground; negative: inside
// something. For the camera.
export function clearance(world, px, py, pz, ground = true) {
  let d = ground ? py - world.heightAt(px, pz) : Infinity;
  for (const o of world.obstacles) { const c = obstacleSurface(o, px, py, pz).d; if (c < d) d = c; }
  return d;
}
const topOf = (o) => (o.type === 'box' ? o.y + o.hy : o.type === 'capsule' ? Math.max(o.y1, o.y2) + o.r : o.y + o.r);

// ---------------------------------------------------------------- crashes (game rules, both modes)
// Obstacles: touching one at an inward speed of at least `touch` is a crash (below it the vehicle just rests against it, so a
// slow landing on a jetty or a bridge is fine). Ground and water: the speed INTO the surface (along its normal) at contact
// must stay below `gameSpeed` (game mode) or `physicsSpeed` (real physics mode). The edge of the flight area is no crash.
//   game 1.2 m/s: the game mode commands at most 1.6 m/s up or down, so only a held full dive (Shift for about half a second)
//        crashes (only the downward speed counts); a short tap of Shift or flying low over the dunes does not.
//   physics 2.2 m/s: a free fall of about 0.25 m on Earth (g 9.81) or 0.65 m on Mars (g 3.7) from rest is still gentle, so the
//        start pad (0.6 m up) never crashes, even on Mars with the normal wingbeat limit, where the model sinks with about
//        94 % of g (impact 1.96 m/s); landings with Shift near the ground (typically under 1 m/s) stay fine.
export const CRASH = Object.freeze({ gameSpeed: 1.2, physicsSpeed: 2.2, touch: 0.3 });
export const crashSpeed = (mode) => (mode === 'physics' ? CRASH.physicsSpeed : CRASH.gameSpeed);
const REASONS = { rock: 'Hit a rock', tree: 'Hit a tree', building: 'Hit a building', lander: 'Hit the lander', mast: 'Hit the mast',
  ground: 'Hit the ground too fast', water: 'Hit the water too fast' };
export const crashReason = (kind) => REASONS[kind] || 'Crashed';
export const obstacleKind = (o) => (REASONS[o.kind] && o.kind !== 'ground' && o.kind !== 'water' ? o.kind : o.type === 'box' ? 'building' : o.type === 'capsule' ? 'tree' : 'rock');
// unit normal of the terrain at (x, z), pointing up
export function groundNormal(world, x, z) {
  const e = 0.05, dx = (world.heightAt(x + e, z) - world.heightAt(x - e, z)) / (2 * e), dz = (world.heightAt(x, z + e) - world.heightAt(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz); return [-dx / l, 1 / l, -dz / l];
}
// speed with which the vehicle moves INTO the terrain (m/s, 0 when it moves away): along the surface normal in real physics
// mode; in game mode only the downward speed counts (a dive), so flying low at a steep bank is never a crash (the riding
// spring lifts the vehicle over it)
export function groundImpact(s, world, vertical = false) {
  if (vertical) return Math.max(0, -s.v[1]);
  const n = groundNormal(world, s.p[0], s.p[2]);
  return Math.max(0, -(s.v[0] * n[0] + s.v[1] * n[1] + s.v[2] * n[2]));
}
function makeCrash(s, kind, speed, n) {
  s.crash = { kind, reason: crashReason(kind), speed, p: [...s.p], v: [...s.v], n: n ? [...n] : [0, 1, 0], mode: s.mode, time: s.steps * STEP };
  s.crashes++;
  return s.crash;
}
// ground / water contact test, called with the state BEFORE the contact is resolved (the speed is still the impact speed)
function groundCrash(s, world, limit, zone, vertical) {
  if (s.crash) return;
  const g = world.heightAt(s.p[0], s.p[2]);
  if (s.p[1] > g + zone) return;
  const sp = groundImpact(s, world, vertical);
  if (sp >= limit) makeCrash(s, world.isWater && world.isWater(s.p[0], s.p[2]) ? 'water' : 'ground', sp, groundNormal(world, s.p[0], s.p[2]));
}
// Hard guarantee, applied after the move and the ground limit: never inside an obstacle. The vehicle is put on the
// surface; if that point is under the ground it is moved sideways along the ground instead. The inward speed is dropped.
function resolveSphere(s, world, o, hard, floor, hit) {
  const R = o.r + hard, p0 = [...s.p];
  let dx = s.p[0] - o.x, dy = s.p[1] - o.y, dz = s.p[2] - o.z, d = Math.hypot(dx, dy, dz);
  if (d >= R) return false;
  if (d < 1e-6) { dx = 0; dy = 1; dz = 0; d = 1; }
  let n = [dx / d, dy / d, dz / d];
  s.p = [o.x + n[0] * R, o.y + n[1] * R, o.z + n[2] * R];
  const g = world.heightAt(s.p[0], s.p[2]) + floor;
  if (s.p[1] < g) {
    let hx = dx, hz = dz, hl = Math.hypot(hx, hz);
    if (hl < 1e-6) { hx = 1; hz = 0; hl = 1; }
    hx /= hl; hz /= hl;
    let reach = R;                                        // horizontal distance at which the ground point is outside the sphere
    for (let it = 0; it < 4; it++) {
      const y = world.heightAt(o.x + hx * reach, o.z + hz * reach) + floor, h = y - o.y;
      reach = Math.sqrt(Math.max(R * R - h * h, 0)) + 1e-4;
    }
    reach += 0.01;
    s.p = [o.x + hx * reach, world.heightAt(o.x + hx * reach, o.z + hz * reach) + floor, o.z + hz * reach];
    const e = [s.p[0] - o.x, s.p[1] - o.y, s.p[2] - o.z], el = Math.hypot(...e) || 1; n = [e[0] / el, e[1] / el, e[2] / el];
  }
  const vi = s.v[0] * n[0] + s.v[1] * n[1] + s.v[2] * n[2];
  if (hit && -vi > hit.speed) { hit.speed = -vi; hit.o = o; hit.n = n; hit.p = hit.p || p0; }
  if (vi < 0) for (let k = 0; k < 3; k++) s.v[k] -= n[k] * vi;
  return true;
}
function resolveShape(s, world, o, hard, floor, hit) {          // boxes and capsules
  let c = obstacleSurface(o, s.p[0], s.p[1], s.p[2]);
  if (c.d >= hard) return false;
  const p0 = [...s.p], n = c.n, out = hard - c.d + 1e-6;
  for (let k = 0; k < 3; k++) s.p[k] += n[k] * out;
  if (s.p[1] < world.heightAt(s.p[0], s.p[2]) + floor) {
    let hx = n[0], hz = n[2], hl = Math.hypot(hx, hz);
    if (hl < 0.2) { hx = s.p[0] - (o.type === 'box' ? o.x : (o.x1 + o.x2) / 2); hz = s.p[2] - (o.type === 'box' ? o.z : (o.z1 + o.z2) / 2); hl = Math.hypot(hx, hz); }
    if (hl < 1e-6) { hx = 1; hz = 0; hl = 1; }
    hx /= hl; hz /= hl;
    let free = false;
    for (let it = 0; it < 48 && !free; it++) {            // walk along the ground until the point is outside
      s.p[1] = Math.max(s.p[1], world.heightAt(s.p[0], s.p[2]) + floor);
      c = obstacleSurface(o, s.p[0], s.p[1], s.p[2]);
      if (c.d >= hard) free = true; else { const st = Math.max(hard - c.d + 0.01, 0.04); s.p[0] += hx * st; s.p[2] += hz * st; }
    }
    if (!free) s.p[1] = Math.max(topOf(o) + hard + 0.01, world.heightAt(s.p[0], s.p[2]) + floor);   // last resort: on top of it
  }
  const vi = s.v[0] * n[0] + s.v[1] * n[1] + s.v[2] * n[2];
  if (hit && -vi > hit.speed) { hit.speed = -vi; hit.o = o; hit.n = n; hit.p = hit.p || p0; }
  if (vi < 0) for (let k = 0; k < 3; k++) s.v[k] -= n[k] * vi;
  return true;
}
function resolveRocks(s, world, hard, floor) {
  const hit = { speed: -1, o: null, n: null, p: null };
  const v0 = [...s.v];
  for (let pass = 0; pass < 4; pass++) {                  // obstacles may touch each other (a tree trunk and its crown)
    let moved = false;
    for (const o of world.obstacles) if (o.type ? resolveShape(s, world, o, hard, floor, hit) : resolveSphere(s, world, o, hard, floor, hit)) moved = true;
    if (!moved) break;
  }
  // a hit at the crash speed or more: the crash is recorded with the position and velocity of the moment of contact
  if (hit.o && hit.speed >= CRASH.touch && !s.crash) {
    const after = s.p, v1 = s.v; s.p = hit.p; s.v = v0;
    makeCrash(s, obstacleKind(hit.o), hit.speed, hit.n);
    s.p = after; s.v = v1;
  }
}
// Edge of the flight area: 0 inside rSoft, rising to 1 at rHard.
const edgeOf = (s, world) => clamp((Math.hypot(s.p[0], s.p[2]) - world.rSoft) / (world.rHard - world.rSoft), 0, 1);
function hardBounds(s, world, floor) {
  const d = Math.hypot(s.p[0], s.p[2]);
  if (d > world.rHard) {
    const k = world.rHard / d, nx = s.p[0] / d, nz = s.p[2] / d; s.p[0] *= k; s.p[2] *= k;
    const vo = s.v[0] * nx + s.v[2] * nz; if (vo > 0) { s.v[0] -= nx * vo; s.v[2] -= nz * vo; }
  }
  if (s.p[1] > world.ceilHard) { s.p[1] = world.ceilHard; if (s.v[1] > 0) s.v[1] = 0; }
  // standing on the ground also counts within a tenth of a millimetre: at the hover wingbeat lift and weight cancel to
  // rounding error, and the vehicle must not flicker between "on the ground" and "flying"
  const g = world.heightAt(s.p[0], s.p[2]) + floor;
  if (s.p[1] <= g + 1e-4) { if (s.p[1] < g) s.p[1] = g; if (s.v[1] < 0) s.v[1] = 0; return true; }
  return false;
}
function sane(s, world) {            // last line of defence: a non-finite state is put back to the start
  const all = [...s.p, ...s.v, ...s.q, ...s.w, s.yaw, s.yawRate, s.pitch, s.roll, s.effort];
  if (all.every(Number.isFinite)) return;
  const r = s.resets + 1; resetState(s, world); s.resets = r;
}

// ---------------------------------------------------------------- continue after a crash
// A safe place to go on from: near the crash spot, above the terrain and the water, outside every obstacle and inside the
// flight area. The vehicle is lifted to hover `lift` (m) above the crash height (at least CLEAR_AGL above the ground), then,
// if that is not clear, moved along the outward normal of the thing it hit (and then around the circle) in steps of 5 cm
// until a free place is found. Returns [x, y, z].
const CLEAR_OBS = 0.45, CLEAR_AGL = 0.45;     // m: more than the hard radius of an obstacle (0.12 to 0.14 m)
export function continuePosition(world, crash, lift = 0.3) {
  const p0 = crash.p, n = crash.n || [0, 1, 0];
  const free = (x, z) => {
    if (Math.hypot(x, z) > world.rSoft - 0.3) return null;
    const y = Math.max(p0[1] + lift, world.heightAt(x, z) + CLEAR_AGL);
    if (y > world.ceilSoft - 0.3) return null;
    for (const o of world.obstacles) if (obstacleSurface(o, x, y, z).d < CLEAR_OBS) return null;
    return [x, y, z];
  };
  const base = Math.hypot(n[0], n[2]) > 0.2 ? Math.atan2(n[2], n[0]) : Math.atan2(p0[2], p0[0]);   // outward, or away from the middle
  let best = free(p0[0], p0[2]);
  for (let r = 0.05; !best && r <= 6; r += 0.05) {
    for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
      best = free(p0[0] + Math.cos(base + da) * r, p0[2] + Math.sin(base + da) * r);
      if (best) break;
    }
  }
  if (best) return best;
  const q = world.start.p; return [q[0], q[1], q[2]];     // nothing free within 6 m (not expected): the start pad
}
// Continue from the crash: upright, hovering, still, same heading, same mode. Rings and the step counter are not touched.
export function continueFlight(s, world) {
  if (!s.crash) return s;
  const yaw = s.mode === 'physics' ? yawOf(s.q) : s.yaw;
  s.p = continuePosition(world, s.crash);
  s.v = [0, 0, 0]; s.w = [0, 0, 0]; s.yaw = yaw; s.yawRate = 0; s.pitch = 0; s.roll = 0;
  s.q = qFromYPR(yaw, 0, 0); s.grounded = false; s.bump = 0; s.edge = 0; s.fHz = 0; s.effort = 0.45;
  s.crash = null;
  return s;
}

// ---------------------------------------------------------------- game mode step
export function stepGame(s, input, world, dt = STEP) {
  if (s.crash) return s;                       // crashed: everything stands still until the player continues
  const G = world.tuning || GAME, i = cleanInput(input), k = (tau) => 1 - Math.exp(-dt / tau);
  s.bump *= Math.exp(-dt / 0.25);
  // heading
  s.yawRate += (i.turn * G.yawRate - s.yawRate) * k(G.tauYaw);
  const e = edgeOf(s, world); s.edge = e;
  if (e > 0) {                        // near the edge the vehicle is turned back gently towards the middle
    const toMid = Math.atan2(s.p[0], s.p[2]);                // heading that points at the origin
    s.yaw += clamp(wrap(toMid - s.yaw), -1, 1) * 1.4 * e * dt;
  }
  s.yaw = wrap(s.yaw + s.yawRate * dt);
  const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), fx = -sn, fz = -cs, rx = cs, rz = -sn;
  // commanded velocity in the heading frame
  const vf = i.fwd * (i.fwd >= 0 ? G.vFwd : G.vBack), vr = i.strafe * G.vSide;
  let tx = fx * vf + rx * vr, tz = fz * vf + rz * vr, ty = i.up * G.vUp;
  if (e > 0) {                        // no outward command near the edge, and a slow drift back in
    const d = Math.hypot(s.p[0], s.p[2]) || 1, nx = s.p[0] / d, nz = s.p[2] / d, out = tx * nx + tz * nz;
    if (out > 0) { tx -= nx * out * e; tz -= nz * out * e; }
    tx -= nx * 1.2 * e; tz -= nz * 1.2 * e;
  }
  if (s.p[1] > world.ceilSoft) ty = Math.min(ty, -(s.p[1] - world.ceilSoft) * 1.5);
  const kv = k(G.tauV), ku = k(G.tauUp);
  s.v[0] += (tx - s.v[0]) * kv; s.v[2] += (tz - s.v[2]) * kv; s.v[1] += (ty - s.v[1]) * ku;
  // too fast into the ground or the water is a crash; slower, the riding spring below lifts the vehicle softly
  groundCrash(s, world, CRASH.gameSpeed, G.hoverMin + 0.10, true);
  const floor = world.heightAt(s.p[0], s.p[2]) + G.hoverMin + 0.10;
  if (s.p[1] < floor) { const pen = floor - s.p[1]; s.v[1] += (60 * pen - 6 * Math.min(s.v[1], 0)) * dt; s.bump = Math.max(s.bump, Math.min(1, pen / 0.1) * 0.5); }
  for (let a = 0; a < 3; a++) s.p[a] += s.v[a] * dt;
  s.grounded = false;
  hardBounds(s, world, MODEL.rest);        // hard limit; the spring above keeps the usual riding height
  resolveRocks(s, world, 0.14, MODEL.rest);
  // visual lean into the motion and wing effort
  const vF = s.v[0] * fx + s.v[2] * fz, vR = s.v[0] * rx + s.v[2] * rz, kt = k(0.22);
  s.pitch += (-G.tilt * clamp(vF / G.vFwd, -1, 1) - s.pitch) * kt;
  s.roll += (-G.tilt * clamp(vR / G.vSide, -1, 1) - 0.12 * (s.yawRate / G.yawRate) * clamp(vF / G.vFwd, 0, 1) - s.roll) * kt;
  const want = clamp(0.42 + 0.42 * (s.v[1] / G.vUp) + 0.22 * Math.min(1, Math.hypot(s.v[0], s.v[2]) / G.vFwd), 0.12, 1);
  s.effort += (want - s.effort) * k(0.25);
  s.q = qFromYPR(s.yaw, s.pitch, s.roll); s.w = [0, 0, 0]; s.fHz = 0;
  s.steps++;
  sane(s, world);
  return s;
}

// ---------------------------------------------------------------- physics mode step
// env: physicsEnv(...) or { g (m/s^2), rho (kg/m^3), fLimit (Hz), assist (bool) }; missing values are the Earth ones and
// the command limit of the model. Semi-implicit Euler on a fixed step.
//   translation   m dv/dt = T u - m g y_hat - (1/2 rho CdA |v| + bLin) v
//   thrust        T = 1/2 rho CL R^3 c r2^2 (theta0 2 pi f)^2 along the body Y axis u (cycle mean, quasi-steady)
//   rotation      I dw/dt = tau - w x (I w) - cRot w            (Euler's equations, body frame, diagonal I)
//   attitude      dq/dt = 1/2 q (0, w)
//   command       f = f_hover (1 + fTrimStep * up), limited to the command limit; assist on: tau = I (wn^2 e - 2 zeta wn w), limited to tauMax, where e
//                 is the attitude error to the commanded tilt and heading; assist off: the keys command torques directly.
export function stepPhysics(s, input, world, env, dt = STEP) {
  if (s.crash) return s;                       // crashed: everything stands still until the player continues
  const M = MODEL, i = cleanInput(input), assist = !env || env.assist !== false;
  const g = env && env.g > 0 ? env.g : ENVIRONMENTS.earth.g, rho = env && env.rho > 0 ? env.rho : RHO0, fLimit = env && env.fLimit > 0 ? env.fLimit : M.fMax;
  s.bump *= Math.exp(-dt / 0.25);
  const u = qrot(s.q, [0, 1, 0]);
  // thrust from the commanded wingbeat
  const f0 = hoverHz(g, M, rho), f = clamp(f0 * (1 + M.fTrimStep * i.up), 0, fLimit), T = liftAt(f, M, rho);
  s.fHz = f; s.effort += (clamp(f / fLimit, 0.12, 1) - s.effort) * (1 - Math.exp(-dt / 0.15));
  // forces
  const sp = Math.hypot(s.v[0], s.v[1], s.v[2]), kd = 0.5 * rho * M.CdA * sp + M.bLin;
  const F = [T * u[0] - kd * s.v[0], T * u[1] - M.mass * g - kd * s.v[1], T * u[2] - kd * s.v[2]];
  // edge of the flight area and ceiling: a soft restoring force (a game rule, not part of the model)
  const e = edgeOf(s, world); s.edge = e;
  if (e > 0) {
    const d = Math.hypot(s.p[0], s.p[2]) || 1, nx = s.p[0] / d, nz = s.p[2] / d, vo = Math.max(0, s.v[0] * nx + s.v[2] * nz);
    const a = M.mass * (6 * e + 2.5 * vo * e); F[0] -= nx * a; F[2] -= nz * a;
  }
  if (s.p[1] > world.ceilSoft) F[1] -= M.mass * (4 * (s.p[1] - world.ceilSoft) + 2 * Math.max(0, s.v[1]));
  // torques
  let tau;
  if (assist) {
    s.yaw = wrap(s.yaw + i.turn * M.yawRate * dt);
    const qd = qFromYPR(s.yaw, -i.fwd * M.tiltMax, -i.strafe * M.tiltMax);
    let qe = qmul(qconj(s.q), qd); if (qe[3] < 0) qe = qe.map((x) => -x);
    const kp = M.wn * M.wn, kdw = 2 * M.zeta * M.wn, I = [M.Ixx, M.Iyy, M.Izz];
    tau = [0, 1, 2].map((a) => clamp(I[a] * (kp * 2 * qe[a] - kdw * s.w[a]), -M.tauMax, M.tauMax));
  } else {
    const t = M.tauMax * M.tauKey; tau = [-i.fwd * t, i.turn * t, -i.strafe * t];
    s.yaw = yawOf(s.q);
  }
  const Iw = [M.Ixx * s.w[0], M.Iyy * s.w[1], M.Izz * s.w[2]];
  const gyro = [s.w[1] * Iw[2] - s.w[2] * Iw[1], s.w[2] * Iw[0] - s.w[0] * Iw[2], s.w[0] * Iw[1] - s.w[1] * Iw[0]];
  s.w[0] += ((tau[0] - gyro[0] - M.cRot * s.w[0]) / M.Ixx) * dt;
  s.w[1] += ((tau[1] - gyro[1] - M.cRot * s.w[1]) / M.Iyy) * dt;
  s.w[2] += ((tau[2] - gyro[2] - M.cRot * s.w[2]) / M.Izz) * dt;
  for (let a = 0; a < 3; a++) s.w[a] = clamp(s.w[a], -60, 60);                    // numerical safety limit
  const dq = qmul(s.q, [s.w[0], s.w[1], s.w[2], 0]);
  s.q = qnorm([s.q[0] + 0.5 * dq[0] * dt, s.q[1] + 0.5 * dq[1] * dt, s.q[2] + 0.5 * dq[2] * dt, s.q[3] + 0.5 * dq[3] * dt]);
  for (let a = 0; a < 3; a++) s.v[a] = clamp(s.v[a] + (F[a] / M.mass) * dt, -30, 30);   // numerical safety limit
  for (let a = 0; a < 3; a++) s.p[a] += s.v[a] * dt;
  // ground contact: a hard impact is a crash (groundCrash). A gentle one settles the vehicle (it stops, stands upright) and it can take off again.
  groundCrash(s, world, CRASH.physicsSpeed, M.rest + 1e-4);
  s.grounded = hardBounds(s, world, M.rest);
  resolveRocks(s, world, 0.12, M.rest);
  if (s.grounded) {
    const fr = Math.exp(-8 * dt); s.v[0] *= fr; s.v[2] *= fr;
    const up = qFromYPR(yawOf(s.q), 0, 0); let d = s.q[0] * up[0] + s.q[1] * up[1] + s.q[2] * up[2] + s.q[3] * up[3];
    const sg = d < 0 ? -1 : 1, t = 1 - Math.exp(-6 * dt);
    s.q = qnorm(s.q.map((x, a) => x + (sg * up[a] - x) * t));
    const wr = Math.exp(-10 * dt); s.w = s.w.map((x) => x * wr);
  }
  // physics mode has no separate visual lean; s.yaw stays the heading (assist on: the heading setpoint)
  s.pitch = 0; s.roll = 0; s.yawRate = 0;
  s.steps++;
  sane(s, world);
  return s;
}

export function step(s, input, world, env, dt = STEP) {
  return s.mode === 'physics' ? stepPhysics(s, input, world, env, dt) : stepGame(s, input, world, dt);
}

// Fixed-step driver. clock = { acc: 0 }. Returns the number of steps taken for this frame.
export function advance(s, input, world, env, frameDt, clock) {
  if (!(frameDt > 0)) return 0;
  clock.acc += Math.min(frameDt, MAX_FRAME_DT);
  let n = 0;
  while (clock.acc >= STEP - 1e-9) { step(s, input, world, env, STEP); clock.acc -= STEP; n++; if (s.crash) { clock.acc = 0; break; } }
  if (clock.acc < 0) clock.acc = 0;
  return n;
}

// Rings are soft goals: flying through one only counts up.
export const ringHit = (p, ring) => Math.hypot(p[0] - ring.x, p[1] - ring.y, p[2] - ring.z) < ring.r * 0.85;

// Saved settings (mode, camera, assist, environment, Mars wingbeat): only known values are accepted. An old "air" key is ignored.
export function cleanSettings(raw) {
  const d = { mode: 'game', cam: 'chase', assist: true, scene: 'mars', boost: true };
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { o = null; } }
  if (!o || typeof o !== 'object') return d;
  return {
    mode: o.mode === 'physics' ? 'physics' : 'game',
    cam: ['chase', 'close', 'top'].includes(o.cam) ? o.cam : 'chase',
    assist: o.assist !== false,
    scene: o.scene === 'earth' ? 'earth' : 'mars',
    boost: o.boost !== false,
  };
}
