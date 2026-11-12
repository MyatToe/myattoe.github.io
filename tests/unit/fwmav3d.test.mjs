// Unit: the files of the 3D vehicle block (assets/fwmav3d/) are the pinned ones and stay inside the site's CSP.
// Run: node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(REPO, 'assets', 'fwmav3d');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const sha = (f) => createHash('sha256').update(readFileSync(join(DIR, f))).digest('hex');

// Same list as SECURITY.md ("3D vehicle block"). Update both when a library version or the model changes.
const PINNED = {
  'three-0.160.0/build/three.module.min.js': '3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6',
  'three-0.160.0/examples/jsm/loaders/GLTFLoader.js': '558971dd640cd1ae57667bf4161e1aedae1d364e1caa640232aadb614e508733',
  'three-0.160.0/examples/jsm/utils/BufferGeometryUtils.js': '9e06289e01d1d22324f89918c742d11cbe74ac7833d4dd39043476dfa2af2c19',
  'three-0.160.0/examples/jsm/environments/RoomEnvironment.js': '5230cd575eb01518764c606560ff3c2a3b75a2f631c8d1259aba29f758235c6b',
  'meshoptimizer-1.3.0/meshopt_decoder_reference.js': '607477900e7715c9348a5fb1006813863527be2e59a4cfa91e0ee721fd2e31d2',
  'fwmav.glb': '61623ada4a9dbabf5d4ab32a017f5d74edd3c10d22386342cc52fa19466a5984',
};

for (const [f, want] of Object.entries(PINNED)) {
  test(`fwmav3d: ${f} matches the pinned SHA-256`, () => assert.equal(sha(f), want));
}

test('fwmav3d: no script outside the pinned list and the two site scripts', () => {
  const js = walk(DIR).map((p) => relative(DIR, p).split('\\').join('/')).filter((f) => /\.(m?js|wasm)$/.test(f)).sort();
  assert.deepEqual(js, [...Object.keys(PINNED).filter((f) => f.endsWith('.js')), 'fwmav3d.js', 'scene.js'].sort());
});

test('fwmav3d: scripts load nothing from another host and need no eval / WebAssembly (CSP stays unchanged)', () => {
  for (const p of walk(DIR).filter((f) => f.endsWith('.js'))) {
    const src = readFileSync(p, 'utf8'), name = relative(DIR, p);
    const code = src.replace(/^\s*\/\/.*$/gm, '');   // comment lines may quote example URLs
    for (const m of code.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]\s*\)?\s*;?\s*$/gm)) assert.match(m[1], /^\.\.?\//, `${name}: import "${m[1]}" must be a relative path`);
    assert.doesNotMatch(src, /\beval\s*\(|new Function\s*\(|WebAssembly\b/, `${name}: eval / new Function / WebAssembly`);
    assert.doesNotMatch(src, /[\w.+-]+@[\w-]+\.(?:com|org|net|kr)\b/, `${name}: contains an email address`);
  }
});

test('fwmav3d: the model is small and carries no file paths or external files', () => {
  const glb = readFileSync(join(DIR, 'fwmav.glb'));
  assert.ok(glb.length < 600 * 1024, `model is ${glb.length} bytes`);
  const json = glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8');
  assert.doesNotMatch(json, /[A-Za-z]:[\\/]|\/home\/|\/Users\/|"uri"/, 'paths or external files in the model JSON');
});
