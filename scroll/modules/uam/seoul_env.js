// Seoul environment for the UAM scene: the real terrain around Jamsil (mountains from SRTM/GMTED elevation, colour
// from Sentinel-2), N Seoul Tower on Namsan, a sky dome, and the look per season and time of day (lib/seoul_time.js).
// Scene frame of tools/osm_jamsil_pack.py: metres, origin at the pad, x = flight heading 290 deg, y up, z = starboard.
// Haze: low ground fades into the city haze at the scene fog distance; anything higher (mountains, the tower) fades
// with the much longer visibility of the season, so the ridges stand out of the haze as they do over Seoul.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ASSET = (f) => new URL('./assets/' + f, import.meta.url).href;
// Small screens (and Save-Data) get the half-size terrain picture; the same rule as LITE in modules/intro/index.js.
const LITE = (() => { try { return !!(navigator.connection && navigator.connection.saveData) || Math.min(screen.width, screen.height) <= 820; } catch (e) { return false; } })();
export const TERRAIN_BIN = ASSET('seoul_terrain.bin'), TERRAIN_TEX = ASSET(LITE ? 'seoul_s2_wide_1024.jpg' : 'seoul_s2_wide.jpg');
// Packed binary data is also stored gzip-compressed (<name>.gz, a third to a half of the size; static hosts do not
// compress .bin themselves). fetchBin asks for the .gz first and unpacks it in the browser (DecompressionStream); a
// browser without it, a missing .gz or a host that already unpacked it all end in the plain bytes of the file.
export async function fetchBin(url, what = 'file') {
  if (typeof DecompressionStream === 'function') {
    try {
      const r = await fetch(url + '.gz');
      if (r.ok) {
        const raw = await r.arrayBuffer(), b = new Uint8Array(raw, 0, 2);
        if (b[0] !== 0x1f || b[1] !== 0x8b) return raw;                    // the host unpacked it already
        return await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
    } catch (e) { /* fall through to the plain file */ }
  }
  const res = await fetch(url); if (!res.ok) throw new Error(what + ' ' + res.status);
  return res.arrayBuffer();
}
const DEG = Math.PI / 180;

// ---------- look per time of day and per season ----------
// sky: zenith / horizon colours, how much of the HDRI cloud sky shows (and its tint), the sun; light: key / hemisphere;
// lights: city lights on the ground imagery; win: lit windows on the buildings; stars
export const TOD_ENV = {
  day: { zen: 0x3d78c4, hor: 0xc4d6e8, hdri: 1.0, cloud: 0xffffff, sunCol: 0xfff3dc, sunAz: 180, key: 2.0, keyCol: 0xfff6ea, hemi: 1.6, hemiSky: 0xdfeaf7, hemiGnd: 0xb8c2cc, env: 1.0, lights: 0, win: 0, stars: 0, dark: false },
  dusk: { zen: 0x23356e, hor: 0xe39d74, hdri: 0.45, cloud: 0xf0a37e, sunCol: 0xff9a50, sunAz: 250, sunEl: 2, key: 1.1, keyCol: 0xffb27a, hemi: 0.9, hemiSky: 0x8a90c0, hemiGnd: 0x5a4a48, env: 0.5, lights: 0.6, win: 0.35, stars: 0.15, dark: true },
  night: { zen: 0x040a1a, hor: 0x1b2540, hdri: 0.07, cloud: 0x4a5a80, sunCol: 0x000000, sunAz: 150, sunEl: 35, key: 0.35, keyCol: 0xa8b8ff, hemi: 0.45, hemiSky: 0x3a4a78, hemiGnd: 0x15181f, env: 0.18, lights: 1.4, win: 0.8, stars: 1, dark: true },
};
// far: city fog distance [m]; vis: visibility above the haze layer [m]; haze colour + share; ground tint; snow on the
// peaks / on flat ground; sunEl: noon sun elevation; snowfall
export const SEASON_ENV = {
  spring: { far: 2600, vis: 20000, haze: 0xd9cfae, hazeK: 0.4, tint: [1.0, 1.0, 0.95], snow: 0, snowFlat: 0, sunEl: 52, fall: 0 },     // yellow dust (hwangsa) season
  summer: { far: 3000, vis: 26000, haze: 0xdde6ee, hazeK: 0.2, tint: [0.95, 1.06, 0.92], snow: 0, snowFlat: 0, sunEl: 68, fall: 0 },   // humid haze, high sun
  autumn: { far: 3800, vis: 45000, haze: 0xffffff, hazeK: 0, tint: [1.08, 0.98, 0.84], snow: 0, snowFlat: 0, sunEl: 45, fall: 0 },     // the clearest air of the year
  winter: { far: 3400, vis: 34000, haze: 0xe8edf2, hazeK: 0.25, tint: [0.88, 0.88, 0.9], snow: 1, snowFlat: 0.28, sunEl: 30, fall: 1 }, // snow on the ridges, snowfall
};
// direction to a point on the sky (azimuth clockwise from north, elevation) in the scene frame
export function skyDir(heading, az, el, out = new THREE.Vector3()) {
  const sh = Math.sin(heading * DEG), ch = Math.cos(heading * DEG), a = az * DEG, e = el * DEG;
  const E = Math.sin(a) * Math.cos(e), N = Math.cos(a) * Math.cos(e);       // east / north components
  return out.set(E * sh + N * ch, Math.sin(e), E * ch - N * sh).normalize();
}

// ---------- shared haze / snow / night-lights uniforms, patched into standard materials ----------
export const HAZE = { vis: { value: 30000 }, top: { value: 160 }, snow: { value: 0 }, snowLine: { value: 260 }, snowFlat: { value: 0 }, lights: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) } };
export function hazePatch(mat, { lights = false, snow = false, tint = false, vcol = false } = {}) {
  mat.customProgramCacheKey = () => `seoulHaze${+lights}${+snow}${+tint}${+vcol}`;
  const AT = vcol ? '#include <color_fragment>' : '#include <map_fragment>';   // vcol: snow / tint act on the final vertex colour
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uVis: HAZE.vis, uHazeTop: HAZE.top, uSnow: HAZE.snow, uSnowLine: HAZE.snowLine, uSnowFlat: HAZE.snowFlat, uLights: HAZE.lights, uTint: HAZE.tint });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; uniform float uVis, uHazeTop, uSnow, uSnowLine, uSnowFlat, uLights; uniform vec3 uTint;
float seoulHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace(AT, `${AT}
  ${snow ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.92, 0.96), max(uSnowFlat, uSnow * smoothstep(uSnowLine, uSnowLine + 220.0, vWPos.y)));' : tint ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.92, 0.96), uSnowFlat);' : ''}
  ${tint ? 'diffuseColor.rgb *= uTint;   // after the snow: night darkens the snow too' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  ${lights ? `if (uLights > 0.0) {   // night: warm city lights where the imagery is grey (built-up), low ground only
    vec3 m0 = texture2D(map, vMapUv).rgb; float s0 = max(m0.r, max(m0.g, m0.b)) - min(m0.r, min(m0.g, m0.b));
    float urb = smoothstep(0.10, 0.03, s0) * smoothstep(0.10, 0.25, dot(m0, vec3(0.333))) * (1.0 - smoothstep(30.0, 90.0, vWPos.y));
    vec2 c = floor(vWPos.xz / 9.0); float on = step(0.82, seoulHash(c)) * (0.6 + 0.4 * seoulHash(c + 3.7));   // small scattered lights
    on = mix(on, 0.12, smoothstep(800.0, 4000.0, vFogDepth)) * smoothstep(120.0, 400.0, vFogDepth);   // far: the average glow (no shimmer); none right under the camera
    totalEmissiveRadiance += uLights * urb * on * vec3(1.0, 0.72, 0.40); }` : ''}`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
  float fN = smoothstep(fogNear, fogFar, vFogDepth), fL = smoothstep(1500.0, uVis, vFogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, mix(fN, fL, smoothstep(15.0, uHazeTop, vWPos.y)));
#endif`);
  };
  return mat;
}

// ---------- terrain (assets/seoul_terrain.bin, packed by tools/seoul_terrain_pack.py) ----------
const RELIEF = 0.4;
export async function loadTerrain(url = TERRAIN_BIN) {
  const buf = await fetchBin(url, 'terrain'), hl = new DataView(buf).getUint32(0, true);
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const { r0, q, rings, a: A, wide, heading } = hdr, H = new Int16Array(buf, 4 + hl, rings * A);
  const sh = Math.sin(heading * DEG), ch = Math.cos(heading * DEG);
  const pos = new Float32Array(rings * A * 3), uv = new Float32Array(rings * A * 2);
  for (let i = 0; i < rings; i++) {
    const r = r0 * Math.pow(q, i);
    for (let j = 0; j < A; j++) {
      const a = (2 * Math.PI * j) / A, x = r * Math.cos(a), z = r * Math.sin(a), k = i * A + j;
      const ex = 1 + RELIEF * Math.min(1, Math.max(0, (r - 4500) / 6500));   // mountains a little taller with distance (not to scale)
      pos[3 * k] = x; pos[3 * k + 1] = (H[k] / 10) * ex; pos[3 * k + 2] = z;
      const e = x * sh + z * ch, n = x * ch - z * sh;                      // scene -> east / north
      uv[2 * k] = (e + wide) / (2 * wide); uv[2 * k + 1] = (n + wide) / (2 * wide);
    }
  }
  const idx = new Uint32Array((rings - 1) * A * 6); let m = 0;
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < A; j++) {
    const j1 = (j + 1) % A, a0 = i * A + j, a1 = i * A + j1, b0 = (i + 1) * A + j, b1 = (i + 1) * A + j1;
    idx[m++] = a0; idx[m++] = a1; idx[m++] = b0; idx[m++] = a1; idx[m++] = b1; idx[m++] = b0;   // counter-clockwise seen from above
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
  // ground height at a scene point (nearest sample of the polar grid; 0 inside the innermost ring)
  const heightAt = (x, z) => {
    const r = Math.hypot(x, z); if (r < r0) return 0;
    const i = Math.min(rings - 1, Math.round(Math.log(r / r0) / Math.log(q))), j = Math.round((((Math.atan2(z, x) / (2 * Math.PI)) % 1 + 1) % 1) * A) % A;
    return (H[i * A + j] / 10) * (1 + RELIEF * Math.min(1, Math.max(0, (r - 4500) / 6500)));
  };
  return { hdr, geo, heightAt };
}

// ---------- sky dome (follows the camera; drawn first, behind everything) ----------
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { sky: { value: null }, hdri: { value: 0 }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunCol: { value: new THREE.Color() }, stars: { value: 0 }, cloudTint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D sky; uniform float hdri, stars; uniform vec3 zen, hor, sunDir, sunCol, cloudTint; varying vec3 vDir;
      float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        vec3 c = mix(hor, zen, pow(max(d.y, 0.0), 0.55));
        if (hdri > 0.0) {                       // the CC0 HDRI's clouds, tinted for the time of day
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          c = mix(c, texture2D(sky, uv).rgb * cloudTint, hdri * smoothstep(-0.02, 0.08, d.y));
        }
        float s = max(dot(d, sunDir), 0.0); c += sunCol * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.25);
        if (stars > 0.0) { vec3 g = floor(d * 320.0); c += stars * step(0.9986, h3(g)) * (0.4 + 0.6 * h3(g + 1.3)) * smoothstep(0.03, 0.25, d.y) * vec3(0.95); }
        if (d.y < 0.0) c = hor;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  mesh.renderOrder = -10; mesh.frustumCulled = false;
  return { mesh, mat };
}

// ---------- N Seoul Tower on Namsan (236.7 m; simplified lathe shapes, illustrative detail) ----------
// t = { x, z, base }; opts.scale enlarges it (deliberately not to scale), opts.at = [x, y, z] moves it (onto the hill)
export function makeNamsanTower(t, { scale = 1, at = null } = {}) {
  const g = new THREE.Group(); at ? g.position.set(...at) : g.position.set(t.x, t.base - 4, t.z); g.scale.setScalar(scale);
  const concrete = hazePatch(new THREE.MeshStandardMaterial({ color: 0xdadde0, roughness: 0.8, emissive: 0xbfd4ff, emissiveIntensity: 0 }));
  const glass = hazePatch(new THREE.MeshStandardMaterial({ color: 0x8c99a6, roughness: 0.3, metalness: 0.4, emissive: 0xfff0d0, emissiveIntensity: 0 }));
  const mast = hazePatch(new THREE.MeshStandardMaterial({ color: 0xc4c9ce, roughness: 0.6 }));
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false });
  const lathe = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28), mat); g.add(m); return m; };
  lathe([[0, 0], [11, 0], [9, 8], [6.5, 20], [5.2, 60], [4.6, 128], [0, 128]], concrete);                    // shaft
  lathe([[0, 127], [6, 127], [11, 131], [11.5, 137], [11.5, 143], [10.5, 149], [0, 149]], glass);           // observation decks
  lathe([[0, 149], [9.5, 149], [9.5, 155], [7, 160], [0, 160]], concrete);
  lathe([[0, 160], [2.6, 160], [2.2, 185], [1.4, 210], [0.6, 236.7], [0, 236.7]], mast);                  // antenna
  let nk = 0, fk = 0, ft = 0; const RED = new THREE.Color(0xff2a2a), GRN = new THREE.Color(0x20e060), tmp = new THREE.Color();
  const apply = () => {
    glass.emissiveIntensity = 1.6 * nk; beacon.visible = nk > 0.2 || fk > 0.3;
    const m = 0.5 + 0.5 * Math.sin(ft * 0.9); tmp.copy(RED).lerp(GRN, m);
    concrete.emissive.set(0xbfd4ff).lerp(tmp, fk); concrete.emissiveIntensity = 0.35 * nk * (1 - fk) + fk * (0.3 + 1.1 * nk);
  };
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(3.5, 10, 8), beaconMat); beacon.position.y = 238; beacon.scale.setScalar(Math.max(1, 0.5 * scale)); g.add(beacon);   // stays readable from afar
  return {
    group: g,
    setNight(k) { nk = k; apply(); },
    setFestive(f, t = 0) { fk = f; ft = t; apply(); },   // shaft lit red / green (as on holidays)
    dispose() { g.traverse((o) => o.geometry && o.geometry.dispose()); [concrete, glass, mast, beaconMat].forEach((m) => m.dispose()); },
  };
}

// ---------- Lotte World Tower (Jamsil, 555 m, 123 floors): procedural, deliberately enlarged ----------
// Tapering tower whose plan goes from a rounded square at the base to nearly round near the top, a slim curved taper, an open
// lattice crown (leaning fins + rings) and a red aviation beacon. Windows: a floor-by-floor texture, lit warm at dusk / night.
export function makeLotteTower({ scale = 1, at = [0, 0, 0] } = {}) {
  const H = 555, g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(scale);
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 64; const c = cv.getContext('2d');   // one bay x one floor
  c.fillStyle = '#b4c9dc'; c.fillRect(0, 0, 32, 64); c.fillStyle = '#9db6cc'; c.fillRect(3, 6, 29, 58); c.fillStyle = '#eef3f8'; c.fillRect(0, 0, 32, 4); c.fillRect(0, 0, 2, 64);   // pale blue-silver glass, light spandrel band + thin mullion
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const lit = document.createElement('canvas'); lit.width = 32; lit.height = 64; const l = lit.getContext('2d');
  l.fillStyle = '#000'; l.fillRect(0, 0, 32, 64); l.fillStyle = '#ffd9a0'; l.fillRect(5, 12, 24, 48);
  const litTex = new THREE.CanvasTexture(lit); litTex.wrapS = litTex.wrapT = THREE.RepeatWrapping; litTex.colorSpace = THREE.SRGBColorSpace;
  const glass = hazePatch(new THREE.MeshStandardMaterial({ color: 0xf2f7fc, map: tex, roughness: 0.1, metalness: 0.3, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0 }));
  const frame = hazePatch(new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.35, metalness: 0.5, emissive: 0xbfd4ff, emissiveIntensity: 0 }));
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false });
  // shaft: stacked superellipse rings, |x|^p + |z|^p = a^p, p 5 (rounded square) -> 2.3 (round)
  const NR = 48, NA = 72, TOP = 0.9 * H, A0 = 34, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NR; i++) {
    const u = i / NR, y = u * TOP, w = y / H, a = A0 * (1 - 0.8 * Math.pow(w, 1.25)), pw = 5 - 2.7 * Math.pow(u, 0.8);
    for (let j = 0; j <= NA; j++) {
      const t = (j / NA) * 2 * Math.PI, ct = Math.cos(t), st = Math.sin(t);
      pos.push(a * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / pw), y, a * Math.sign(st) * Math.pow(Math.abs(st), 2 / pw));
      uv.push((j / NA) * 28, y / 4.5);                                          // 28 bays around, 123 floors up
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + 1, d = a + NA + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
  const shaft = new THREE.BufferGeometry(); shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shaft.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); shaft.setIndex(idx); shaft.computeVertexNormals();
  g.add(new THREE.Mesh(shaft, glass));
  // roof cap + crown (open lattice: 8 leaning fins that meet near the tip, 4 rings, a mast)
  const aT = A0 * (1 - 0.8 * Math.pow(0.9, 1.25)), parts = [];
  parts.push(new THREE.CylinderGeometry(aT * 0.92, aT, 3, 24).translate(0, TOP + 1.5, 0));
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * 2 * Math.PI, p0 = new THREE.Vector3(aT * 0.9 * Math.cos(t), TOP, aT * 0.9 * Math.sin(t)), p1 = new THREE.Vector3(0, H - 14, 0);
    const len = p0.distanceTo(p1), f = new THREE.CylinderGeometry(0.55, 1.1, len, 5);
    f.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize())); f.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2); parts.push(f);
  }
  for (const [y, r] of [[TOP + 10, aT * 0.85], [TOP + 22, aT * 0.62], [TOP + 33, aT * 0.38], [TOP + 40, aT * 0.18]]) parts.push(new THREE.TorusGeometry(r, 0.55, 6, 24).rotateX(Math.PI / 2).translate(0, y, 0));
  parts.push(new THREE.CylinderGeometry(0.25, 1.2, 26, 6).translate(0, H - 1, 0));
  const crown = mergeGeometries(parts); parts.forEach((x) => x.dispose()); g.add(new THREE.Mesh(crown, frame));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), beaconMat); beacon.position.y = H + 12; beacon.scale.setScalar(Math.max(1, 0.5 * scale)); g.add(beacon);
  const podG = new THREE.BoxGeometry(150, 22, 110); const pu = podG.getAttribute('uv'); for (let n = 0; n < pu.count; n++) pu.setXY(n, pu.getX(n) * 12, pu.getY(n) * 5);
  const pod = new THREE.Mesh(podG, glass); pod.position.y = 9; g.add(pod);   // mall podium
  let nk = 0, fk = 0, ft = 0; const RED = new THREE.Color(0xff2a2a), GRN = new THREE.Color(0x20e060), tmp = new THREE.Color();
  const apply = () => {
    glass.emissiveIntensity = 0.5 * nk; beacon.visible = nk > 0.2 || fk > 0.3;
    const m = 0.5 + 0.5 * Math.sin(ft * 0.9);
    frame.emissive.copy(tmp.copy(RED).lerp(GRN, m)); frame.emissiveIntensity = 0.7 * nk * (1 - fk) + fk * (0.25 + 1.6 * nk);
    if (fk > 0) { glass.emissive.setRGB(1, 1, 1).lerp(tmp, 0.5 * fk); } else glass.emissive.setRGB(1, 1, 1);
  };
  return {
    group: g, height: H * scale,
    setNight(k) { nk = k; apply(); },
    // festive: the crown (and a little of the shaft) glows red / green, as the real tower does on holidays; f = 0..1
    setFestive(f, t = 0) { fk = f; ft = t; apply(); },
    dispose() { g.traverse((o) => o.geometry && o.geometry.dispose()); [glass, frame, beaconMat, tex, litTex].forEach((m) => m.dispose()); },
  };
}

// ---------- a Namsan-like hill for N Seoul Tower (the real terrain is ~9.5 km away; this one is near and enlarged) ----------
// Elliptical bell (radii rx, rz, rotated by rot), flat crest, forest colours (vertex colours), foot buried under the ground.
export function makeNamsanHill({ x, z, rx = 1500, rz = 1000, rot = 0, top = 300 } = {}) {
  const NR = 40, NA = 96, pos = [], col = [], idx = [], rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (a, b) => { const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib, sa = fa * fa * (3 - 2 * fa), sb = fb * fb * (3 - 2 * fb);
    return (rnd(ia, ib) * (1 - sa) + rnd(ia + 1, ib) * sa) * (1 - sb) + (rnd(ia, ib + 1) * (1 - sa) + rnd(ia + 1, ib + 1) * sa) * sb; };
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const s = i / NR, t = (j / NA) * 2 * Math.PI, lx = s * rx * Math.cos(t), lz = s * rz * Math.sin(t);
    const bell = Math.pow(0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, s * 1.08)), 1.25), amp = Math.sin(Math.PI * Math.min(1, s)) * Math.min(1, s * 3);
    const n = ((noise(lx / 260, lz / 260) - 0.5) * 70 + (noise(lx / 90, lz / 90) - 0.5) * 14) * amp;
    const y = Math.max(-3, top * bell + n - 3 * s);
    pos.push(x + lx * cr - lz * sr, y, z + lx * sr + lz * cr);
    const rock = THREE.MathUtils.smoothstep(y, top * 0.62, top * 0.95) * 0.5 + noise(lx / 40, lz / 40) * 0.25, v = 0.85 + 0.3 * noise(lx / 30 + 9, lz / 30);
    col.push(THREE.MathUtils.lerp(0.13, 0.42, rock) * v, THREE.MathUtils.lerp(0.26, 0.40, rock) * v, THREE.MathUtils.lerp(0.09, 0.34, rock) * v);   // forest green -> grey granite
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + 1, d = a + NA + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = hazePatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }), { snow: true, tint: true, vcol: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  return { mesh, topY: top, x, z, dispose() { geo.dispose(); mat.dispose(); } };
}

// ---------- far skyline: merged boxes (one draw call) on the built-up ground of the Sentinel-2 imagery, beyond the OSM city ----------
// Not the real buildings: footprints and heights grow with distance so they read as silhouettes in the haze (illustrative).
export function makeSkyline({ img, wide, heading, heightAt, rmin = 2900, rmax = 17000, max = 3600 }) {
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const D = cx.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, sh = Math.sin(heading * DEG), ch = Math.cos(heading * DEG);
  let sd = 12345; const R = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const px = [], nr = [], cl = [], ix = []; let n = 0;
  const urban = (x, z) => {                                                      // same idea as the night-lights shader: grey, mid-bright imagery
    const e = x * sh + z * ch, nn = x * ch - z * sh, u = Math.floor(((e + wide) / (2 * wide)) * W), v = Math.floor((1 - (nn + wide) / (2 * wide)) * W);
    if (u < 0 || v < 0 || u >= W || v >= W) return 0;
    const o = (v * W + u) * 4, r = D[o], g = D[o + 1], b = D[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return (mx - mn < 34 && mx > 70 && mx < 215) ? 1 : 0;
  };
  for (let tries = 0; tries < 160000 && n < max; tries++) {
    const r = Math.sqrt(rmin * rmin + R() * (rmax * rmax - rmin * rmin)), a = R() * 2 * Math.PI, x = r * Math.cos(a), z = r * Math.sin(a);
    if (!urban(x, z)) continue;
    const gy = heightAt(x, z); if (gy > 55) continue;
    const k = r / 1000, w = 26 + R() * 30 + k * 7, h = (22 + Math.pow(R(), 2.2) * 120) * (1 + k * 0.045) + k * 4, d = w * (0.7 + R() * 0.8), rot = R() * 0.5 - 0.25;
    const c = Math.cos(rot), s = Math.sin(rot), y0 = gy - 4, y1 = gy + h, t = 0.72 + R() * 0.2, tone = [t, t * 1.01, t * 1.04];
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (i * w / 2) * c - (j * d / 2) * s, z + (i * w / 2) * s + (j * d / 2) * c]);
    const b0 = n * 20;
    for (let f = 0; f < 4; f++) {                                                // 4 walls
      const A = C[f], B = C[(f + 1) % 4], nx = B[1] - A[1], nz = A[0] - B[0], nl = Math.hypot(nx, nz) || 1, o = b0 + f * 4;
      for (const [p, y] of [[A, y0], [B, y0], [B, y1], [A, y1]]) { px.push(p[0], y, p[1]); nr.push(nx / nl, 0, nz / nl); cl.push(...tone); }
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    for (const p of C) { px.push(p[0], y1, p[1]); nr.push(0, 1, 0); cl.push(tone[0] * 1.08, tone[1] * 1.08, tone[2] * 1.08); }   // roof
    ix.push(b0 + 16, b0 + 17, b0 + 18, b0 + 16, b0 + 18, b0 + 19);
    n++;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(px, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); geo.setIndex(ix);
  const mat = hazePatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, emissive: 0xffc27a, emissiveIntensity: 0, side: THREE.DoubleSide }), { tint: true, vcol: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  return { mesh, mat, count: n, setNight(win) { mat.emissiveIntensity = 0.28 * win; }, dispose() { geo.dispose(); mat.dispose(); } };
}

// ---------- snowfall around the camera (winter) ----------
export function makeSnow(n = 2600) {
  const seed = new Float32Array(n * 3), r = (() => { let s = 7; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  for (let i = 0; i < n * 3; i++) seed[i] = r();
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, box: { value: 160 }, fall: { value: 1.4 }, ppm: { value: 1000 }, size: { value: 0.05 }, op: { value: 0 }, col: { value: new THREE.Color(0xf4f7fb) } },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float time, box, fall, ppm, size; uniform vec3 cam; varying float vA;
      void main(){
        vec3 p = position * box; p.y -= time * fall * (0.7 + 0.6 * position.x);
        p.x += sin(time * 0.7 + position.z * 30.0) * 1.5; p.z += cos(time * 0.5 + position.y * 20.0) * 1.5;
        p = mod(p - cam + 0.5 * box, box) + cam - 0.5 * box;              // a box of flakes that always surrounds the camera
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float d = max(-mv.z, 0.5); gl_PointSize = clamp(size * ppm / d, 1.0, 24.0);
        vA = smoothstep(box * 0.5, box * 0.25, d) * smoothstep(0.8, 3.0, d);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float op; uniform vec3 col; varying float vA;
      void main(){
        #include <logdepthbuf_fragment>
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * op * vA; if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }` });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5;
  return { pts, mat, dispose() { geo.dispose(); mat.dispose(); } };
}

// ---------- photo impostor (cut-out, camera-facing; CC0 photographs, see assets/SOURCES.md) ----------
// Cylindrical billboard (turns about y towards the camera), alpha blended, with the shared haze (long visibility for high parts).
export function makeBillboard({ url, height, at, onLoad }) {
  const mat = hazePatch(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
  const g = new THREE.Group(); g.position.set(...at); g.visible = false;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.renderOrder = 2; mesh.frustumCulled = false; g.add(mesh);
  const tex = new THREE.TextureLoader().load(url, (t) => {
    const w = t.image.width, h = t.image.height; mesh.geometry.dispose(); mesh.geometry = new THREE.PlaneGeometry(height * w / h, height).translate(0, height / 2, 0);
    mat.map = t; mat.needsUpdate = true; api.loaded = true; onLoad && onLoad();
  });
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const api = { group: g, mat, loaded: false, height,
    face(cam) { g.rotation.y = Math.atan2(cam.position.x - g.position.x, cam.position.z - g.position.z); },
    dispose() { mesh.geometry.dispose(); mat.dispose(); tex.dispose(); } };
  return api;
}

// ---------- festive: a lit low-poly Christmas tree (3 cones + trunk + star, 70 instanced light dots) ----------
export function makeXmasTree({ at, size = 22 }) {
  const g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(size / 22);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x14602c, roughness: 0.9, flatShading: true }), wood = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 });
  const parts = [[8.5, 9, 3.5], [6.5, 8, 8.5], [4.5, 7, 13.5]];
  for (const [r, h, y] of parts) g.add(new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), leaf).translateY(y + h / 2));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1, 1.3, 3.5, 6), wood).translateY(1.7));
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, fog: false }), star = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), starMat); star.position.y = 21.4; g.add(star);
  const N = 70, dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 6, 4), dotMat, N);
  const cols = [0xff3b30, 0xffd34d, 0x4cd964, 0x5ac8fa, 0xffffff], m4 = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, y = 4.2 + u * 15.5, r = (8.4 - 7.6 * u) * 0.92, a = i * 2.4;   // spiral up the cone
    m4.makeTranslation(r * Math.cos(a), y, r * Math.sin(a)); dots.setMatrixAt(i, m4); dots.setColorAt(i, c.set(cols[i % cols.length]));
  }
  g.add(dots);
  g.visible = false;
  return { group: g, setLevel(k, dark, t, reduced) {      // k 0..1 fade (scale grows in), dark = dusk / night
    g.visible = k > 0.01; g.scale.setScalar((size / 22) * (0.4 + 0.6 * k));
    const b = (dark ? 1 : 0.55) * (reduced ? 1 : 0.8 + 0.2 * Math.sin(t * 3)); dotMat.color.setScalar(b); starMat.color.set(0xffd34d).multiplyScalar(0.7 + 0.3 * b);
  }, dispose() { g.traverse((o) => o.geometry && o.geometry.dispose()); [leaf, wood, starMat, dotMat].forEach((m) => m.dispose()); dots.dispose(); } };
}

// ---------- festive: string lights on building roof corners (two blinking Points sets, 2 draw calls) ----------
export function makeCityLights(pos, { max = 1400, seed = 99 } = {}) {
  let sd = seed; const R = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cand = []; for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > 14 && pos[i + 1] < 160) cand.push(i);
  const mk = (parity) => {
    const p = [], c = [], col = [new THREE.Color(0xff3b30), new THREE.Color(0x35e06a), new THREE.Color(0xffc861), new THREE.Color(0xffffff)];
    for (let n = 0; n < max / 2 && cand.length; n++) {
      const i = cand[Math.floor(R() * cand.length)], cc = col[Math.floor(R() * 4)];
      p.push(pos[i] + (R() - 0.5) * 6, pos[i + 1] + 0.8, pos[i + 2] + (R() - 0.5) * 6); c.push(cc.r, cc.g, cc.b);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const mat = new THREE.PointsMaterial({ size: 6, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 3; return { pts, geo, mat };
  };
  const a = mk(0), b = mk(1);
  return { group: [a.pts, b.pts], setLevel(k, dark, t, reduced) {
    const base = k * (dark ? 1 : 0.4), ph = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.2);
    a.mat.opacity = base * (0.45 + 0.55 * ph); b.mat.opacity = base * (0.45 + 0.55 * (1 - ph)); a.pts.visible = b.pts.visible = base > 0.01;
  }, dispose() { [a, b].forEach((x) => { x.geo.dispose(); x.mat.dispose(); }); } };
}
