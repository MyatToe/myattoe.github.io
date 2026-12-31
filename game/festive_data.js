// Christmas ("festive") decoration of the flying game, the DATA part: where things stand. Pure functions, no DOM and no
// three.js (unit-tested in tests/unit/game_festive.test.mjs). The pictures are made in festive_view.js.
// Whether the theme is on is the shared switch in lib/festive.js (key "festive"); it is NOT part of the game's settings.
// Earth: string lights on the crowns of the trees and along the buildings, a lit Christmas tree near the start pad.
// Mars: only a ring of lights on the base pad (the landscape stays as it is). Everything else is for the eye only; the one
// thing the flight core sees is the little Christmas tree on Earth (festiveObstacles), so that the vehicle cannot fly through it.

export const BULB_COLOURS = [0xff3b30, 0x2fd45e, 0xffc83a, 0xfff1c9];     // red, green, gold, warm white

// places for the Christmas tree beside the start pad (metres), the first free one is used
const TREE_SPOTS = [[1.9, 1.5], [2.3, -1.7], [-1.9, 1.7], [0, 2.6], [-2.4, -0.4]];
export const TREE_H = 1.15;

const clearOf = (world, x, y, z, d) => world.obstacles.every((o) => {
  const cx = o.x ?? (o.x1 + o.x2) / 2, cz = o.z ?? (o.z1 + o.z2) / 2;
  return Math.hypot(x - cx, z - cz) > d + (o.r ?? Math.max(o.hx || 0, o.hz || 0, Math.hypot((o.x2 ?? 0) - (o.x1 ?? 0), (o.z2 ?? 0) - (o.z1 ?? 0))));
});

// { x, z, y } of the Christmas tree on Earth, or null (Mars has none)
export function treeSpot(world, sceneId) {
  if (sceneId !== 'earth') return null;
  for (const [x, z] of TREE_SPOTS) {
    const y = world.heightAt(x, z);
    if (world.isWater && world.isWater(x, z)) continue;
    if (Math.hypot(x, z) < 1.3 || Math.hypot(x, z) > world.rSoft - 3 || !clearOf(world, x, y, z, 0.9)) continue;
    return { x, y, z };
  }
  return null;
}
// the collision shapes of that tree (a trunk and a round crown, as the other trees); [] when there is none
export function festiveObstacles(world, sceneId) {
  const t = treeSpot(world, sceneId); if (!t) return [];
  return [{ kind: 'tree', festive: true, type: 'capsule', x1: t.x, y1: t.y, z1: t.z, x2: t.x, y2: t.y + 0.3, z2: t.z, r: 0.05 },
    { kind: 'tree', festive: true, x: t.x, y: t.y + 0.62, z: t.z, r: 0.36 }];
}

// every bulb as { p: [x, y, z], c: colour }. Earth: crowns, buildings, the Christmas tree. Mars: the pad.
export function bulbs(world, sceneId) {
  const out = [], put = (x, y, z) => { if (y > world.heightAt(x, z) + 0.03) out.push({ p: [x, y, z], c: BULB_COLOURS[out.length % BULB_COLOURS.length] }); };
  if (sceneId === 'mars') {
    const y = world.heightAt(0, 0) + 0.05;
    for (let k = 0; k < 24; k++) { const a = (k / 24) * 2 * Math.PI; put(Math.cos(a) * 0.72, y, Math.sin(a) * 0.72); }
    return out;
  }
  for (const o of world.obstacles) {
    if (o.festive) continue;
    if (o.kind === 'tree' && !o.type && o.r > 0.3) {                   // a crown: a spiral round the sphere
      const n = Math.round(8 + 14 * o.r);
      for (let j = 0; j < n; j++) { const e = -0.55 + (1.5 * j) / n, a = j * 2.4, c = Math.sqrt(1 - e * e), r = o.r * 1.03; put(o.x + Math.cos(a) * c * r, o.y + e * r, o.z + Math.sin(a) * c * r); }
    } else if (o.type === 'box' && (!o.kind || o.kind === 'building') && o.hx >= 0.5 && o.hy >= 0.2) {   // the edge of the roof or the rail
      const cs = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0), top = o.y + o.hy + 0.02;
      const at = (lx, lz) => put(o.x + lx * cs + lz * sn, top, o.z - lx * sn + lz * cs);
      const nx = Math.max(2, Math.round((2 * o.hx) / 0.3)), nz = Math.max(2, Math.round((2 * o.hz) / 0.3));
      for (let i = 0; i <= nx; i++) { const lx = -o.hx + (2 * o.hx * i) / nx; at(lx, -o.hz); at(lx, o.hz); }
      for (let i = 1; i < nz; i++) { const lz = -o.hz + (2 * o.hz * i) / nz; at(-o.hx, lz); at(o.hx, lz); }
    }
  }
  const t = treeSpot(world, sceneId);
  if (t) for (let j = 0; j < 26; j++) { const f = (j + 0.5) / 26, h = 0.2 + f * 0.85, r = 0.36 * (1 - f) + 0.03, a = j * 2.5; put(t.x + Math.cos(a) * r, t.y + h, t.z + Math.sin(a) * r); }
  return out;
}
