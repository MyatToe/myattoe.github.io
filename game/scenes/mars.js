// Scene module "mars" for the flying game. A scene module is the only place that knows what a place looks like.
//
// Scene module interface (every scene, here and in scenes/earth.js, implements the same three exports and is listed
// in SCENES in game/main.js):
//   meta                      { id: 'mars' | 'earth' (the environment: gravity and air density come from
//                             ENVIRONMENTS[id] in game/core.js), title, caption (credit line) }
//   createWorld()             plain data for the flight core (game/core.js), SI units, Y up, no three.js objects:
//                             { id, heightAt(x, z), rSoft, rHard, ceilSoft, ceilHard, obstacles: [sphere { x, y, z, r } |
//                               box | capsule, see core.js], rings: [{ x, y, z, r }] (always nine: the flight
//                               certificate counts ring numbers 0 to 8), start: { p: [x, y, z], yaw },
//                               optional: tuning (game-mode feel, core.gameTuning), isWater(x, z) }
//   build({ THREE, world })   the visuals: { group (scene units: cm), fog: { color, near, far }, lights: { hemi: [sky,
//                             ground, intensity], key: [colour, intensity], fill: [colour, intensity], dir (optional:
//                             direction to the sun) }, shadow (optional: { follow, half, map, distance, far,
//                             normalBias }), update(time, reduce, camPos, hide), setRing(i, armed), dispose() }
//
// Everything here is self-made procedural geometry, except the terrain, sky and horizon strip that the scroll page
// already uses (lib/extras.js createMars; horizon imagery NASA/JPL-Caltech/ASU/MSSS, public domain, see
// assets/nasa/SOURCES.md). The lander and the base pad are invented shapes, not models of a real spacecraft.
import { createMars, heightAt as heightCm, MARS } from '../../lib/extras.js';
import { gameTuning } from '../core.js';

export const meta = {
  id: 'mars', title: 'Mars',
  caption: 'Background: illustrative Mars environment; horizon imagery: NASA/JPL-Caltech/ASU/MSSS (public domain). Not endorsed by NASA.',
};

const ground = (x, z) => heightCm(x * 100, z * 100) / 100;      // metres
// [x, z, radius] in metres. Boulders are near-spheres half sunk into the sand, so a sphere is an honest collision shape.
const BOULDERS = [[-3.5, -5, 0.9], [4.5, -8, 1.4], [-7, -1.5, 1.2], [-5.5, 5.5, 1.0], [1.5, 6.5, 0.7], [7.5, 2.5, 1.3],
  [8, -3.5, 0.6], [-1.5, -9.5, 1.1], [-8, -5.2, 0.8], [3.5, 2.8, 0.45]];
const LANDER = [2.6, -3.4];
// [x, height above ground, z]: a loose circuit around the base
const RINGS = [[0, 0.9, -2.5], [-1.2, 1.2, -6], [-5, 1.8, -8], [-8.5, 1.4, -3.5], [-6.5, 2.2, 2], [-2.5, 1.2, 4.5],
  [2.5, 2.6, 5], [6, 1.5, 0], [5, 1.0, -4.5]];
const RING_R = 0.55;

export function createWorld() {
  const obstacles = BOULDERS.map(([x, z, r]) => ({ x, y: ground(x, z) + 0.3 * r, z, r: r * 1.03 }));
  obstacles.push({ kind: 'lander', x: LANDER[0], y: ground(...LANDER) + 0.55, z: LANDER[1], r: 0.7 });
  return {
    id: 'mars',
    heightAt: ground,
    rSoft: 11, rHard: 13, ceilSoft: 6, ceilHard: 7.5,
    obstacles,
    rings: RINGS.map(([x, h, z]) => ({ x, y: ground(x, z) + h, z, r: RING_R })),
    start: { p: [0, ground(0, 0) + 0.6, 0], yaw: 0 },
    tuning: gameTuning({ tauV: 0.55, tauUp: 0.4 }),     // game mode answers a little more slowly here: feel only, no physics
  };
}

export function build({ THREE, world }) {
  const group = new THREE.Group(); group.name = 'scene-mars';
  group.add(createMars({ horizon: '../assets/nasa/jezero_horizon_strip.png' }));
  // own landmarks are modelled in metres inside a group scaled to the scene's centimetres
  const m = new THREE.Group(); m.scale.setScalar(100); group.add(m);
  const disposables = [];
  const mat = (o) => { const x = new THREE.MeshStandardMaterial(o); disposables.push(x); return x; };
  const mesh = (geo, material, x, y, z) => { const o = new THREE.Mesh(geo, material); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; disposables.push(geo); m.add(o); return o; };

  // boulders: lumpy icosahedra
  const rock = mat({ color: 0x74381f, roughness: 0.95 });
  BOULDERS.forEach(([x, z, r], k) => {
    const geo = new THREE.IcosahedronGeometry(1, 3), P = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const f = 0.9 + 0.1 * Math.sin(v.x * 3.1 + k) * Math.sin(v.y * 2.7 + 2 * k) + 0.06 * Math.sin(v.z * 5.3 + v.x * 4.1 + k);
      P.setXYZ(i, v.x * f, v.y * f, v.z * f);
    }
    geo.computeVertexNormals();
    const o = mesh(geo, rock, x, ground(x, z) + 0.3 * r, z); o.scale.setScalar(r); o.rotation.y = k * 1.3;
  });

  // base pad under the start point
  const padY = ground(0, 0);
  mesh(new THREE.CylinderGeometry(0.75, 0.78, 0.03, 48), mat({ color: 0x8d8f93, roughness: 0.9 }), 0, padY + 0.012, 0).castShadow = false;
  const mark = mat({ color: 0x8ab4e0, roughness: 0.6, emissive: 0x1f4e79, emissiveIntensity: 0.35 });
  const ringMark = mesh(new THREE.RingGeometry(0.56, 0.62, 64), mark, 0, padY + 0.029, 0); ringMark.rotation.x = -Math.PI / 2; ringMark.castShadow = false;
  const dot = mesh(new THREE.CircleGeometry(0.07, 24), mark, 0, padY + 0.029, 0); dot.rotation.x = -Math.PI / 2; dot.castShadow = false;

  // lander (an invented shape): six-sided body on four legs, a dish and two round solar panels
  {
    const [lx, lz] = LANDER, gy = ground(lx, lz), L = new THREE.Group(); L.position.set(lx, gy, lz); L.rotation.y = 0.5; m.add(L);
    const add = (geo, material, x, y, z) => { const o = new THREE.Mesh(geo, material); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; disposables.push(geo); L.add(o); return o; };
    const foil = mat({ color: 0xc9a25a, roughness: 0.45, metalness: 0.6 }), white = mat({ color: 0xe6e3dc, roughness: 0.7 });
    const dark = mat({ color: 0x2b3a4d, roughness: 0.5, metalness: 0.3 }), steel = mat({ color: 0x9aa3ad, roughness: 0.5, metalness: 0.6 });
    add(new THREE.CylinderGeometry(0.42, 0.46, 0.26, 6), foil, 0, 0.5, 0);
    add(new THREE.CylinderGeometry(0.3, 0.42, 0.12, 6), white, 0, 0.69, 0);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a), cz = Math.sin(a);
      const top = new THREE.Vector3(cx * 0.36, 0.44, cz * 0.36), foot = new THREE.Vector3(cx * 0.7, 0.02, cz * 0.7);
      const leg = add(new THREE.CylinderGeometry(0.016, 0.016, top.distanceTo(foot), 8), steel, (top.x + foot.x) / 2, (top.y + foot.y) / 2, (top.z + foot.z) / 2);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
      add(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 16), steel, cx * 0.7, 0.012, cz * 0.7);
    }
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 8), steel, 0.12, 0.92, 0);
    const dish = add(new THREE.SphereGeometry(0.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 3), white, 0.12, 0.94, 0); dish.rotation.set(Math.PI, 0, 0.5);
    for (const sx of [-1, 1]) {
      const p = add(new THREE.CylinderGeometry(0.34, 0.34, 0.012, 10), dark, sx * 0.78, 0.56, 0); p.rotation.z = sx * 0.12;
    }
  }

  // markers along the edge of the flight area
  {
    const N = 28, post = new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), lamp = new THREE.SphereGeometry(0.035, 10, 8);
    const pm = mat({ color: 0x9aa3ad, roughness: 0.6, metalness: 0.4 }), lm = mat({ color: 0xf2b45c, emissive: 0xf2b45c, emissiveIntensity: 1.2, roughness: 0.4 });
    const posts = new THREE.InstancedMesh(post, pm, N), lamps = new THREE.InstancedMesh(lamp, lm, N), M4 = new THREE.Matrix4();
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, x = Math.cos(a) * world.rSoft, z = Math.sin(a) * world.rSoft, y = ground(x, z);
      posts.setMatrixAt(k, M4.makeTranslation(x, y + 0.25, z)); lamps.setMatrixAt(k, M4.makeTranslation(x, y + 0.52, z));
    }
    disposables.push(post, lamp); m.add(posts, lamps);
  }

  // rings: soft goals
  const ringGeo = new THREE.TorusGeometry(RING_R, 0.022, 10, 56); disposables.push(ringGeo);
  const rings = world.rings.map((r, k) => {
    const material = mat({ color: 0x8ab4e0, emissive: 0x8ab4e0, emissiveIntensity: 1.1, roughness: 0.4, transparent: true, opacity: 0.95 });
    const o = new THREE.Mesh(ringGeo, material); o.position.set(r.x, r.y, r.z); o.rotation.y = k * 0.7; m.add(o);
    return { o, material, armed: true };
  });

  return {
    group,
    fog: { color: MARS.haze, near: 250, far: 3400 },
    lights: { hemi: [0xf3d2b0, 0x8a4a2a, 1.5], key: [0xfff0de, 2.6], fill: [0xe8b98f, 0.55] },
    // camPos (metres, optional): a ring fades out when the camera comes closer to its tube than `hide` (m), so it never
    // fills the view (the certificate picture asks for a wider clear zone)
    update(time, reduce, camPos, hide = 0.08) {
      rings.forEach((r, k) => {
        if (!reduce) r.o.rotation.y = k * 0.7 + time * 0.5;
        const s = r.armed ? 1 : 0.8; r.o.scale.setScalar(s);
        let near = 1;
        if (camPos) {
          const a = r.o.rotation.y, dx = camPos.x - r.o.position.x, dy = camPos.y - r.o.position.y, dz = camPos.z - r.o.position.z;
          const lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);   // ring frame: the ring lies in its x-y plane
          near = Math.min(1, Math.max(0, (Math.hypot(Math.hypot(lx, dy) - RING_R * s, lz) - hide) / 0.3));
        }
        r.material.opacity = (r.armed ? 0.95 : 0.35) * near; r.o.visible = near > 0.02;
      });
    },
    setRing(i, armed) {
      const r = rings[i]; if (!r) return;
      r.armed = armed;
      r.material.color.set(armed ? 0x8ab4e0 : 0x3fd47e); r.material.emissive.set(armed ? 0x8ab4e0 : 0x3fd47e);
      r.material.emissiveIntensity = armed ? 1.1 : 0.4;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
