// Christmas ("festive") decoration of the flying game, the pictures. One decor per scene (Mars, Earth), built once and kept;
// the page shows it only while the shared festive switch (lib/festive.js) is on. Cheap on purpose: the bulbs are two
// instanced meshes (one draw call each, no real lights), the snow is one Points object of a few hundred flakes, the ring
// wraps share two materials. Reduced motion: no snow, no twinkle, the rings do not turn.
// Positions come from festive_data.js (metres, as the scene modules); the group is scaled to the scene's centimetres.
import { bulbs, treeSpot, TREE_H } from './festive_data.js';

const RED = 0xd8261f, GREEN = 0x1f9d4a, GOLD = 0xffc83a;
const STRIPES = 10;

export function createDecor({ THREE, world, sceneId }) {
  const group = new THREE.Group(); group.name = 'festive-' + sceneId; group.visible = false;
  const m = new THREE.Group(); m.scale.setScalar(100); group.add(m);
  const disposables = []; const keep = (x) => { disposables.push(x); return x; };

  // ---- string lights: two instanced sets that twinkle against each other
  const list = bulbs(world, sceneId), geo = keep(new THREE.SphereGeometry(0.03, 6, 4));
  const sets = [0, 1].map((par) => {
    const mine = list.filter((_, i) => i % 2 === par), mat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, mine.length)); im.count = mine.length; im.frustumCulled = false;
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    mine.forEach((b, i) => { dummy.position.set(...b.p); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, col.setHex(b.c)); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    m.add(im); return { im, mat };
  });

  // ---- the Christmas tree beside the start pad (Earth)
  const spot = treeSpot(world, sceneId);
  let star = null;
  if (spot) {
    const t = new THREE.Group(); t.position.set(spot.x, spot.y, spot.z); m.add(t);
    const std = (o) => keep(new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true, ...o }));
    const add = (g, mat, x, y, z) => { const o = new THREE.Mesh(keep(g), mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; t.add(o); return o; };
    const green = std({ color: 0x1f6b3a });
    add(new THREE.CylinderGeometry(0.045, 0.06, 0.24, 8), std({ color: 0x5a3a22 }), 0, 0.12, 0);
    add(new THREE.ConeGeometry(0.38, 0.52, 10), green, 0, 0.45, 0);
    add(new THREE.ConeGeometry(0.29, 0.44, 10), green, 0, 0.72, 0);
    add(new THREE.ConeGeometry(0.2, 0.36, 10), green, 0, 0.96, 0);
    star = add(new THREE.OctahedronGeometry(0.06), keep(new THREE.MeshBasicMaterial({ color: GOLD })), 0, TREE_H + 0.04, 0); star.castShadow = false;
    const ball = keep(new THREE.SphereGeometry(0.035, 8, 6));
    [[0.2, 0.3, 0.1, RED], [-0.17, 0.34, 0.16, GOLD], [0.08, 0.34, -0.22, GOLD], [-0.12, 0.6, -0.14, RED], [0.15, 0.62, 0.06, 0xfff1c9], [0.02, 0.86, 0.14, RED], [-0.08, 0.9, -0.08, GOLD]]
      .forEach(([x, y, z, c]) => { const o = new THREE.Mesh(ball, keep(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.3 }))); o.position.set(x, y, z); t.add(o); });
    [[0.3, 0.06, 0.28, RED], [-0.34, 0.05, 0.22, GREEN], [0.12, 0.045, 0.42, GOLD]].forEach(([x, h, z, c]) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(h * 2.2, h * 1.6, h * 2.2)), std({ color: c })); o.position.set(x, h * 0.8, z); o.rotation.y = x * 5; o.castShadow = true; t.add(o);
    });
  }

  // ---- the rings get a red and green candy-stripe wrap with a gold bead; the ring itself keeps its colour and its job
  const R = (world.rings[0] && world.rings[0].r) || 0.55, tube = sceneId === 'earth' ? 0.04 : 0.029;
  const arcGeo = keep(new THREE.TorusGeometry(R, tube, 8, 6, ((2 * Math.PI) / STRIPES) * 0.94)), bead = keep(new THREE.SphereGeometry(tube * 1.7, 10, 8));
  const mats = [RED, GREEN].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.5, transparent: true })));
  const goldMat = keep(new THREE.MeshStandardMaterial({ color: GOLD, emissive: GOLD, emissiveIntensity: 0.8, roughness: 0.3, transparent: true }));
  const wraps = world.rings.map((r, k) => {
    const g = new THREE.Group(); g.position.set(r.x, r.y, r.z); g.rotation.y = k * 0.7; m.add(g);
    for (let i = 0; i < STRIPES; i++) { const a = new THREE.Mesh(arcGeo, mats[i % 2]); a.rotation.z = (i * 2 * Math.PI) / STRIPES; g.add(a); }
    const b = new THREE.Mesh(bead, goldMat); b.position.set(0, R, 0); g.add(b);
    return { g, armed: true };
  });

  // ---- gentle snow on Earth: flakes in a box round the camera (not with reduced motion)
  let snow = null;
  if (sceneId === 'earth') {
    const N = 260, pos = new Float32Array(N * 3), sg = keep(new THREE.BufferGeometry());
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < N; i++) { pos[i * 3] = rnd() * 8 - 4; pos[i * 3 + 1] = rnd() * 5; pos[i * 3 + 2] = rnd() * 8 - 4; }
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, transparent: true, opacity: 0.85, depthWrite: false })));
    pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 4; m.add(pts);         // positions in metres, the size of a flake in scene units (cm)
    snow = { pts, pos, N, seed: 0 };
  }

  let lastT = 0;
  return {
    group, hasTree: !!spot, bulbCount: list.length, ringWraps: wraps.length, snowFlakes: snow ? snow.N : 0,
    setVisible(v) { group.visible = !!v; },
    // time (s), reduce (bool), camPos (metres, optional), hide: the same fade as the rings of the scene
    update(time, reduce, camPos, hide = 0.08) {
      const dt = Math.min(0.1, Math.max(0, time - lastT)); lastT = time;
      if (!group.visible) return;
      const tw = reduce ? 0 : Math.sin(time * 3.2);
      sets[0].mat.color.setScalar(reduce ? 1 : 0.8 + 0.2 * tw); sets[1].mat.color.setScalar(reduce ? 1 : 0.8 - 0.2 * tw);
      if (star && !reduce) { star.rotation.y = time * 1.4; star.scale.setScalar(1 + 0.12 * Math.sin(time * 3)); }
      wraps.forEach((w, k) => {
        if (!reduce) w.g.rotation.y = k * 0.7 + time * 0.5;
        const s = w.armed ? 1 : 0.8; w.g.scale.setScalar(s);
        let near = 1;
        if (camPos) {
          const a = w.g.rotation.y, dx = camPos.x - w.g.position.x, dy = camPos.y - w.g.position.y, dz = camPos.z - w.g.position.z;
          const lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
          near = Math.min(1, Math.max(0, (Math.hypot(Math.hypot(lx, dy) - R * s, lz) - hide) / 0.3));
        }
        w.g.visible = near > 0.02;
        w.near = near;
      });
      wraps.forEach((w) => { w.g.visible = w.g.visible && (w.armed || w.near > 0.5); });     // a passed ring: its wrap stays, smaller, until the camera is close
      if (snow) {
        snow.pts.visible = !reduce;
        if (!reduce && camPos) {
          const p = snow.pos, cx = camPos.x, cy = camPos.y, cz = camPos.z;
          for (let i = 0; i < snow.N; i++) {
            const j = i * 3; p[j + 1] -= (0.22 + 0.12 * ((i * 37) % 7) / 7) * dt; p[j] += Math.sin(time * 0.7 + i) * 0.05 * dt;
            // wrap into a box of 8 x 5 x 8 m round the camera, in the camera's metres
            const wrapTo = (v, c, size) => { const d = (v - c) % size; return c + (d < -size / 2 ? d + size : d > size / 2 ? d - size : d); };
            p[j] = wrapTo(p[j], cx, 8); p[j + 2] = wrapTo(p[j + 2], cz, 8);
            if (p[j + 1] < cy - 2.5) p[j + 1] += 5; else if (p[j + 1] > cy + 2.5) p[j + 1] -= 5;
          }
          snow.pts.geometry.attributes.position.needsUpdate = true;
        }
      }
    },
    // a ring was passed (armed false) or lights up again (true): the wrap follows
    setRing(i, armed) { if (wraps[i]) wraps[i].armed = armed; },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
