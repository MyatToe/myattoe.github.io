# Security policy

This repository holds the source of a personal academic website (static HTML built with Jekyll and served by GitHub Pages). It stores no visitor data and runs no server-side code.

## Reporting a vulnerability

If you find a security or privacy problem in the site (for example an exposed key, a cross-site scripting vector, a broken Content-Security-Policy, or personal data that should not be public), please report it privately:

1. Preferred: use the contact form at <https://myattoe.github.io/contact/> (choose the topic "Other" and start the title with `Security:`).
2. Alternatively, open a GitHub private vulnerability report on this repository if the feature is enabled, or use the email icon on the home page.

Please do not open a public issue for security problems.

What to include: the page URL, what you observed, and how to reproduce it. You can expect an acknowledgement within a week; fixes for anything that exposes personal data or allows script injection are prioritised.

## Scope

In scope: everything served from `myattoe.github.io`, this repository's GitHub Actions workflow, and the contact form integration (Web3Forms).

Out of scope: the third-party services themselves (GitHub Pages, jsDelivr, Google Fonts, Web3Forms, GoatCounter, ClustrMaps, RevolverMaps). Please report issues in those services to their maintainers.

## Hardening in place

- Content-Security-Policy and Referrer-Policy via `<meta>` tags (`_includes/head.liquid`); inline scripts are hash-allowed by `_plugins/csp_inline_hashes.rb`.
- All third-party libraries are version-pinned on jsDelivr with Subresource Integrity hashes (`third_party_libraries` in `_config.yml`).
- External links open with `rel="noopener noreferrer"`.
- GitHub Actions use least-privilege permissions and are pinned to commit SHAs; Dependabot watches actions and Ruby gems.
- The contact form posts directly to Web3Forms with a public, send-only access key, a honeypot field and client-side length limits; nothing is stored on this site.
- The 3D vehicle block loads only files stored in this repository (three.js and a mesh decoder, version-pinned with SHA-256 hashes below); it needs no change to the Content-Security-Policy.

## Links to the 3D page and the flying game (`fwmav_pages`)

Home and the flapping-wing project page can link to two separate static pages on the same host, the 3D page and the illustrative flying game (`_includes/fwmav_pages_links.liquid`). Both pages show the lab's CAD model.

- **`fwmav_pages.enabled: false` is required for a public build until the lab has agreed to show the CAD model and the two pages are really hosted.** With `false` the include prints nothing; `_plugins/fwmav_pages_gate.rb` treats everything except a plain `true` as `false` and stops the build if `base` is not a folder path on this host (no host name, no `..`).
- The links are plain `<a href>` links in the same tab: no script, no new host, so the Content-Security-Policy is unchanged.
- The production suite checks the links while the switch is on (`fwmav-pages.links`, with a manual reminder `fwmav-pages.release`) and checks a build with both switches off (`public-build.clean`): no such link, no model, no three.js.

## 3D vehicle block (`assets/fwmav3d/`)

The block (`_includes/fwmav3d.liquid`) shows a 3D model of the vehicle. It is switched by `fwmav_3d` in `_config.yml`.

- **`fwmav_3d: false` is required for a public build until the lab has agreed to show the CAD model.** With `false`, the include prints nothing and `_plugins/fwmav3d_gate.rb` removes the whole `assets/fwmav3d/` folder and the preview page `/preview-3d/` from the built site. The production test suite reports `fwmav3d.release` as a manual item while the switch is `true`, and checks that nothing is left in the build when it is `false`.
- The switch only controls the built site. The model file is still in this repository, so it becomes public when the repository does.
- Where it is used while the switch is `true`: the home page (`_pages/about.md`) and the flapping-wing project page show the live block, and the project card shows a still picture (`card-800.webp`). With `false` these places show the drawing (inline SVG on home, `assets/img/projects/fwmav-hover.svg` on the card) and the project page has no picture at the top.
- The preview page is not in the menu or the sitemap and carries `noindex, nofollow`.

### Content-Security-Policy

Unchanged. The block uses only what the policy already allows:

| Need | Directive already in the policy |
|---|---|
| starter script, the lazily imported modules (`import()`) | `script-src 'self'` |
| the model (`fetch`) | `connect-src 'self'` |
| poster image | `img-src 'self'` |
| the block's inline `<style>` | `style-src 'unsafe-inline'` (already used by the theme) |

No inline script, no `eval`, no `new Function`, no worker, no `blob:` URL (the model has no textures) and no third-party host at runtime. The model is compressed with meshopt and decoded by the plain-JavaScript reference decoder, so **no WebAssembly** is used. The usual WebAssembly decoder (`meshopt_decoder.module.js`) would need `'wasm-unsafe-eval'` in `script-src`; do not add it, keep the JavaScript decoder.

### Vendored libraries

Downloaded once from the npm registry; each file was compared with the same path on jsDelivr (identical SHA-256). `tests/unit/fwmav3d.test.mjs` checks the hashes of the files in the repository, and `.gitattributes` keeps their bytes unchanged.

| File under `assets/fwmav3d/` | Package | SHA-256 as published | SHA-256 in this repository |
|---|---|---|---|
| `three-0.160.0/build/three.module.min.js` | three 0.160.0 | `3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6` | same (unchanged) |
| `three-0.160.0/examples/jsm/loaders/GLTFLoader.js` | three 0.160.0 | `d073b438e6a07e1359741dd5d6c76c953420cc0d4fd84eb1bdde94315540e6a3` | `558971dd640cd1ae57667bf4161e1aedae1d364e1caa640232aadb614e508733` |
| `three-0.160.0/examples/jsm/utils/BufferGeometryUtils.js` | three 0.160.0 | `9be041e96308775d00e2695cc607645b9a9b64fd7c0e759dd8f7c00a8d92becb` | `9e06289e01d1d22324f89918c742d11cbe74ac7833d4dd39043476dfa2af2c19` |
| `three-0.160.0/examples/jsm/environments/RoomEnvironment.js` | three 0.160.0 | `e21f41b7ef2016f2984a5d27850b42dffa797a6a194a138e288b06576d765a7b` | `5230cd575eb01518764c606560ff3c2a3b75a2f631c8d1259aba29f758235c6b` |
| `meshoptimizer-1.3.0/meshopt_decoder_reference.js` | meshoptimizer 1.3.0 | `207f64595be3d5d0c0d728a981673c3fee8b4d9e671341831d556485d96de8dc` | `607477900e7715c9348a5fb1006813863527be2e59a4cfa91e0ee721fd2e31d2` |

Changes made to the published files (one line each, nothing else):

- The three add-ons: `from 'three'` became `from '../../../build/three.module.min.js'`, so no import map (an inline script) is needed.
- The decoder: the author's email address was removed from the copyright comment (this site publishes no third-party email addresses). The licence text is kept next to the file.

Both libraries are MIT-licensed; the licence files are in the two folders.

### Model and poster

- `fwmav.glb` (SHA-256 `61623ada4a9dbabf5d4ab32a017f5d74edd3c10d22386342cc52fa19466a5984`) is an optimised copy of the owner's model, made with glTF-Transform 4.5.1: dedup, weld, simplify (error 0.0002, part names and pivots kept), prune, meshopt compression (level medium). It contains geometry and material names only: no textures, no external references, no file paths.
- `poster-*.avif` / `poster-*.webp` are renders of the same model, written without metadata.
- `card-800.webp` (800 x 500) is a still render of the same model on the navy tile of the other project thumbnails, written without metadata. The project card on `/projects/` uses it (`img_3d` in `_projects/1_fwmav_hover.md`, read by `_includes/projects.liquid`).

### Updating

1. Replace the library files with the new version (new folder name with the version), re-apply the two one-line changes above.
2. Update the hashes in this file and in `tests/unit/fwmav3d.test.mjs`, and the import paths in `assets/fwmav3d/scene.js`.
3. Run the test suites (`tests/README.md`); `fwmav3d.clean` must report 0 CSP violations.
