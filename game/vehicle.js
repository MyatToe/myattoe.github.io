// The vehicle for the flying game: the same model (model/fwmav.glb), materials, wing veins, passive pitch and
// extension-spring rig as the scroll page, built from the shared helpers in lib/extras.js. Only the flapping pose is
// kept here (no exploded view). The rigging follows scroll/main.js; if the model's node names change, change both.
// Scene units: cm, Y up, body centred at the origin, wings along X.
import { makeMaterials, matFor, addBoxUVs, springRig, TWIST, addWingVeins, refineAlongX } from '../lib/extras.js';

const D2R = Math.PI / 180;
const GEAR_RATIO = 70 / 7;      // spur gear : pinion, as in scroll/main.js (animation only, never shown as text)
const PITCH_LAG = 0.03;         // passive pitch lags the stroke by this fraction of a cycle

// Returns a promise of { group, pose(phase, ampDeg) }. Rejects if the model cannot be loaded.
export function loadVehicle({ THREE, GLTFLoader, renderer, url, onProgress }) {
  const MAT = makeMaterials(renderer);
  const vehicle = new THREE.Group(); vehicle.name = 'vehicle';
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, (gltf) => {
      try {
        const root = gltf.scene; root.updateMatrixWorld(true);
        const get = (name) => { const o = root.getObjectByName(name); if (!o) throw new Error('model node missing: ' + name); return o; };
        root.traverse((o) => {
          if (!o.isMesh) return;
          let isWing = false; for (let q = o; q; q = q.parent) if (/blade/.test(q.name)) isWing = true;
          if (!o.geometry.attributes.normal) { o.geometry = o.geometry.toNonIndexed(); o.geometry.computeVertexNormals(); }
          o.material = matFor(MAT, o.material.name, isWing);
          if (o.material === MAT.carbon) addBoxUVs(o.geometry, 1.2);
          if (o.material === MAT.membrane) o.geometry = refineAlongX(refineAlongX(o.geometry, 0.25), 0.3, 1);
          o.castShadow = o.material !== MAT.membrane;
        });
        const rig = {};
        vehicle.add(get('body'));
        for (const side of ['left', 'right']) {
          const sign = side === 'left' ? 1 : -1;          // stroke rotation sign
          const shaft = get('shaft_' + side), gear = get('gear_' + side), blade = get('wing_' + side + '_blade');
          const pinion = get('pinion_' + side), motorN = get('motor_' + side), springN = get('spring_' + side);
          const pivot = shaft.position.clone();
          const wingRoot = new THREE.Group(); wingRoot.position.copy(pivot); vehicle.add(wingRoot);
          const stroke = new THREE.Group(); wingRoot.add(stroke);            // gear + shaft + wing cap + blade stroke together
          gear.position.set(0, 0, 0); stroke.add(gear);
          shaft.position.set(0, 0, 0); stroke.add(shaft);
          blade.position.set(0, 0, 0);
          const sparY = new THREE.Box3().setFromObject(blade).max.y - 0.05; TWIST.sparY.value = sparY;
          const pitch = new THREE.Group(); pitch.position.set(0, sparY, 0); shaft.add(pitch);   // passive pitch about the spar
          blade.position.set(0, -sparY, 0); pitch.add(blade);
          const veins = addWingVeins(pitch, blade, side, MAT.vein, sparY);
          vehicle.add(motorN); vehicle.add(pinion);
          vehicle.add(springN);
          const spring = springRig(springN, side, shaft, pivot.x);
          rig[side] = { sign, stroke, pinion, veins, spring };
        }
        vehicle.add(get('cap'));
        vehicle.add(get('yaw_bar')); vehicle.add(get('yaw_bias'));
        vehicle.add(get('board'));

        // phase in cycles, ampDeg = stroke amplitude in degrees (illustrative animation, slowed for display)
        function pose(phase, ampDeg) {
          const phi = ampDeg * D2R * Math.sin(2 * Math.PI * phase);
          const psi = 35 * D2R * (Math.tanh(3 * Math.cos(2 * Math.PI * (phase - PITCH_LAG))) / Math.tanh(3));
          TWIST.angle.value = psi;
          for (const side of ['left', 'right']) {
            const r = rig[side];
            r.veins.rotation.x = psi;
            r.stroke.rotation.y = r.sign * phi;
            r.pinion.rotation.y = -r.sign * GEAR_RATIO * phi;
          }
          vehicle.updateMatrixWorld(true);
          for (const side of ['left', 'right']) rig[side].spring(vehicle, 0, 0, 0);
        }
        pose(0.12, 60);
        resolve({ group: vehicle, pose });
      } catch (err) { reject(err); }
    }, onProgress, (err) => reject(err instanceof Error ? err : new Error('model request failed')));
  });
}
