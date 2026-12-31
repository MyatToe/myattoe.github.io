// Flight certificate of the flying game: one entry point for the game page.
//
// What it is: after the visitor has passed all rings, the page shows a playful certificate made entirely in the
// visitor's browser: a picture on a 2D canvas with the scene (Mars or Earth), the flapping-wing vehicle, an optional
// name, the rings, the flight time and the modes and places that were actually flown. Nothing is sent, nothing is stored
// remotely, no email, no analytics, no cookies, no browser storage. It says "illustrative game" and carries no logo,
// seal, signature or institution name: a souvenir, not a document and not proof of anything.
//
// Files (static, relative paths, no dependencies, no build step, no three.js):
//   text.js          name cleaning and text fitting (pure)
//   record.js        the flight record, the badges, validation, the personal link codec (pure)
//   render.js        the picture (2D canvas; self-drawn Mars or Earth backdrop when no snapshot is given)
//   ui.js            the result card (mounts into a container; styles in certificate.css)
//   demo.html        the card with sample records, without the game
//
// ---------------------------------------------------------------------------------------------------------------
// INTEGRATION INTO game/main.js. Done in phase 2 (search main.js for "cert."); the notes below are the plan it follows.
// Differences from the plan: the sample is cert.flightSample(state, env, world) with env = core.physicsEnv(...), the
// card gets `scene` (the environment in the picture), the snapshot uses the start-screen camera pose, and the pause
// menu (not the top bar) has the "Flight certificate" button. Line numbers refer to main.js as of commit 41ebaba.
//
//   index.html   <link rel="stylesheet" href="certificate/certificate.css">  and an empty <div id="cert"></div>
//   main.js      import * as cert from './certificate/index.js';
//
//   1. State (next to `let vehicle = null, …`, about line 91):
//        const flightRecord = cert.createRecord();  let certView = null, certShown = false;
//      and make `running()` (line 93) false while the card is open:  … && !panel && !certView
//      (the key handler at line 108 must also return early while certView is set; the card stops its own key events
//      from reaching window, so typing a name can never fly or reset the vehicle).
//
//   2. Every flying frame, in frame() inside `if (screen === 'fly') {` (line 303), before the ring loop:
//        cert.update(flightRecord, dt, cert.flightSample(state, env, settings, world));
//
//   3. Ring passed, in the ring loop where `rings++` is (line 306):
//        cert.onRing(flightRecord, i);              // counts each ring index once, sets the date at the ninth
//      and after the loop:
//        if (cert.isFinished(flightRecord) && !certShown) { certShown = true; showCertificate(); }
//      (R / "Reset to start" keeps the record: it is a record of the session, not of one attempt.)
//
//   4. The card:
//        function showCertificate(fromLink) {
//          down.clear();
//          draw(0);                                              // render now …
//          const snap = cert.snapshotOf(canvas);                 // … and copy the WebGL canvas in the same task
//          certView = cert.mountCertificate($('cert'), {
//            record: fromLink ? fromLink.record : flightRecord, name: fromLink ? fromLink.name : '', fromLink: !!fromLink,
//            snapshot: snap, sceneCredit: sceneMod.meta.caption, siteLabel: 'myattoe.github.io',
//            onClose: () => { certView = null; canvas.focus(); last = performance.now(); } });
//        }
//      The HUD is HTML, so it is not in the snapshot. A button "Certificate" in #bar can call showCertificate()
//      again later (the record keeps growing: more modes, more badges).
//      In the chase camera the vehicle is small (about a tenth of the picture width). For a certificate on which the
//      vehicle is clearly visible, either pass `focus: [0.5, 0.58], zoom: 1.8` (crop around the vehicle; a little
//      soft), or better: for this one frame place the camera as on the start screen (CAMS.start with look.yaw = 2.5,
//      lens shift 0), call draw(0), take the snapshot, and let the normal camera continue (cam.snap = true).
//      A certificate opened from a link (step 5) is shown before any flight: the start-screen view is the snapshot.
//
//   5. Personal link, once after `window.__ready = true` (line 340):
//        const linked = cert.readCertificateFromHash();
//        if (linked) showCertificate(linked);
//      Invalid or edited-to-nonsense links give null and the game starts as usual.
//
//   Snapshot of the WebGL canvas: the renderer is created without preserveDrawingBuffer (correct: keeping the buffer
//   costs speed on every frame). The buffer is valid until the browser composites, so the cheap and reliable way is:
//   renderer.render(...) and, in the SAME task, drawImage(glCanvas) onto a 2D canvas. snapshotOf() does that copy.
//   Do not use toBlob / createImageBitmap for it: both are asynchronous and can see an empty buffer.
//
//   Content-Security-Policy, if the site ever sets one: script-src 'self', style-src 'self' are enough (no inline
//   handlers, no eval, no inline styles). "Download picture" creates a blob: URL and clicks an <a download>; that is a
//   download, not a navigation or an image load, so no extra source is needed for it. Only if the page should ever
//   SHOW the picture in an <img> would img-src need blob:. The card needs no connect-src at all.
// ---------------------------------------------------------------------------------------------------------------
export { NAME_MAX, cleanName, fitText, wrapLines, graphemes } from './text.js';
export { VERSION, RING_COUNT, BADGE_MIN_S, LIMITS, BADGES, createRecord, update, onRing, ringCount, isFinished, totalTime, badges, environments,
  validate, serialize, restore, encodeLink, decodeLink, decodeHash, formatDay, formatTime } from './record.js';
export { SIZES, DEFAULT_SITE, certificateText, certificateLines, renderCertificate } from './render.js';
export { mountCertificate } from './ui.js';
import { decodeHash } from './record.js';

// The one frame sample update() wants, read from the game's own objects (game/main.js: state, env, world), where env
// is core.physicsEnv(scene, settings). Game mode always flies (the vehicle hovers by itself). In real physics mode
// standing on the ground does not count, and neither does falling with a setting in which the model cannot hover
// (real Mars air with the normal wingbeat limit): "Real Mars air" is only earned with "what it would take".
export function flightSample(state, env, world) {
  const physics = state.mode === 'physics';
  return {
    scene: env.scene === 'earth' ? 'earth' : 'mars',
    mode: physics ? 'physics' : 'game',
    assist: !!env.assist,
    air: env.airReal ? 'real' : 'game',
    airborne: physics ? !state.grounded && env.canHover === true : true,
    speed: Math.hypot(state.v[0], state.v[1], state.v[2]),
    height: Math.max(0, state.p[1] - world.heightAt(state.p[0], state.p[2])),
  };
}

// { record, name } from the page address (#cert=…), or null. Reads only; the fragment is never sent to a server.
export function readCertificateFromHash(hash) {
  let h = hash;
  if (h === undefined) { try { h = globalThis.location.hash; } catch (e) { h = ''; } }
  return decodeHash(h);
}

// A 2D copy of the WebGL canvas, at most maxWidth wide. Call it in the same task as renderer.render() (see above).
// Returns null when the copy is not possible; the certificate then draws its own backdrop.
export function snapshotOf(glCanvas, maxWidth = 1600) {
  try {
    const w = glCanvas.width, h = glCanvas.height;
    if (!(w > 8 && h > 8)) return null;
    const k = Math.min(1, maxWidth / w), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(glCanvas, 0, 0, c.width, c.height);
    return c;
  } catch (e) { return null; }
}
