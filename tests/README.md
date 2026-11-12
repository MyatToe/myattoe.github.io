# Tests for myattoe.github.io

Three test suites check the **production build** of the site, not the `jekyll serve` preview:

| Suite | Command | What it checks | Time |
|---|---|---|---|
| Unit | `node --test tests/unit` (or `node --test "tests/unit/*.test.mjs"`) | YAML data files, `papers.bib`, links in `papers.bib`, the test helpers | about 5 s |
| UAT (user acceptance) | `node tests/uat/run.mjs` | every main page in headless Chrome: errors, CSP, theme toggle, bold name, no pink, contact form, visitors box, mobile | about 90 s |
| Production readiness | `node tests/prod/run.mjs` | links and anchors, `rel`, CSP hashes, SRI, SEO (robots, llms, JSON-LD, Open Graph), privacy (phones, emails, EXIF), CI pinning, accessibility (alt, headings, contrast), wording rules | about 40 s |

Nothing here is installed with npm and nothing is added to the website. The suites use only:
- **Node.js 24** or newer (built-in `node:test`, `fetch` and `WebSocket`)
- **Ruby 3.3** at `C:\Ruby33-x64` (to build the site, and to parse YAML exactly the way Jekyll does)
- **Google Chrome**, already installed. It runs headless, with a new temporary profile each time, so your normal browser and its logins are never touched.

`tests/` and `TEST_REPORT.md` are listed under `exclude:` in `_config.yml`, so they never get into the published site.

---

## 1. Build the site for testing

The suites test a separate build in `_site_test/` (git-ignored). The build runs with `JEKYLL_ENV=production`, the same as the deploy workflow. It also makes a second **variant** build, `_site_test_variant/`, that uses `tests/fixtures/_config.variant.yml`. That file fills in **dummy** contact-form and visitor ids so the form and the visitors box can be checked before you have real keys. The variant build is never deployed.

PowerShell (from the repo root `E:\GitHub\myattoe.github.io`):

```powershell
$env:Path = "C:\Ruby33-x64\bin;" + $env:Path
node tests/build.mjs
```

Git Bash:

```bash
cd /e/GitHub/myattoe.github.io
export PATH=/c/Ruby33-x64/bin:$PATH
node tests/build.mjs
```

To build into another folder, run `node tests/build.mjs C:\path\to\folder` and pass the same folder to the UAT and production suites (argument or `SITE_DIR`, see below). `NO_VARIANT=1` skips the variant build.

You can run all this while `bundle exec jekyll serve --port 4040` is running. The test build does not touch `_site/`, and the suites use their own server on a random free port on `127.0.0.1`.

## 2. Run the suites

PowerShell:

```powershell
node --test tests/unit
node tests/uat/run.mjs
node tests/prod/run.mjs
```

Git Bash: the same three commands.

Options (environment variables):

| Variable | Meaning |
|---|---|
| `SITE_DIR` | folder of the build to test (default `_site_test`). You can also give it as the first argument: `node tests/prod/run.mjs C:\path\to\_site_test` |
| `TEST_TMP` | where Chrome's throw-away profiles go (default: the system temp folder) |
| `CHROME_PATH` | path to `chrome.exe` if it is not in `C:\Program Files\Google\Chrome\Application\` |
| `HEADFUL=1` | show the Chrome window while the UAT runs (for debugging) |
| `ONLY=regex` | run only the checks whose id matches, e.g. `ONLY=contact` or `ONLY="^page\.cv"` |
| `OFFLINE=1` | unit suite: skip the network check of the `papers.bib` links |

PowerShell sets these with `$env:ONLY = "contact"` (clear it with `Remove-Item Env:ONLY`). Git Bash puts them before the command: `ONLY=contact node tests/uat/run.mjs`.

The exit code is 0 when every check passes and 1 when one fails.

## 3. Where results go

| File | Content |
|---|---|
| console | one line per check: `PASS` / `FAIL` / `MANUAL`, the check id, and the measured numbers |
| `tests/uat/results.json`, `tests/prod/results.json` | every check with its status, detail and data |
| `tests/uat/shots/*.png` | screenshots: `desktop-<page>.png`, `desktop-home-dark.png`, `desktop-publications-dark.png`, `desktop-contact-form-variant.png`, `mobile-<page>.png`, `mobile-home-menu-open.png` |
| `tests/uat/pages.json` | title, h1, image and link counts per page; third-party hosts each page contacted |
| `tests/prod/measurements.json` | link counts, contrast ratios, image sizes, email/mailto findings, Actions list |
| `tests/unit/bib-links.json` | HTTP status of every link in `papers.bib` |

These files are git-ignored (`tests/.gitignore`). The summary of the last full run is in `TEST_REPORT.md` at the repo root.

---

## 4. What each check means

### Unit (`tests/unit/`)
- **YAML parses (Ruby Psych)**: `_config.yml` and every `_data/*.yml` load with the same YAML parser Jekyll uses. A failure here means Jekyll would stop building.
- **_config.yml**: site url, your name, the `exclude:` list (tests and private docs are kept out), the `og_image` file exists. The visitors and contact-form keys are either empty or well-formed (a Web3Forms key is a UUID).
- **papers.bib**: every entry parses. Keys are unique. The required fields exist (`@article`: title, author, year, journal; `@inproceedings`: title, author, year, booktitle). `Toe, Myat` appears exactly once in each author list. There are at least 6 KSAS/SASE papers, each with a program link (`html=`).
- **papers.bib links**: every `html`/`url`/`pdf`/`doi` link gets a HEAD request (GET if HEAD fails). Many society and publisher sites block bots, so 403/405/429/5xx and timeouts are only *reported*. Only a DNS failure or 404/410 fails the test.
- **lib.test.mjs**: tests for the helpers the production suite uses (colour maths, image headers, EXIF finder, phone and email patterns, CSP hashing, BibTeX reader). It proves those checks can actually detect a problem.
- **fwmav_pages.test.mjs**: the switch for the links to the 3D page and the flying game. `_plugins/fwmav_pages_gate.rb` is run in Ruby with a stand-in for Jekyll: only a plain `enabled: true` turns the links on (the text `"false"`, `yes`, `1` or a missing block count as off), and a `base` with a host name, `..`, a query or a space stops the build. The include prints only inside the switch, as plain same-tab links with the agreed names, and is used on home and the flapping-wing project page only.
- **fwmav3d.test.mjs**: the files of the 3D vehicle block (`assets/fwmav3d/`). The vendored three.js files, the mesh decoder and the model match the SHA-256 values in `SECURITY.md`. No other script is in the folder, every import is a relative path, and there is no `eval`, `new Function`, WebAssembly or email address in them.

### UAT (`tests/uat/run.mjs`)
- `page.<name>.load / .csp / .net`, run for home, publications, projects + 6 project pages, CV, a blog post, repositories, contact and a missing URL (must give the 404 page with HTTP 404). Each page must have **0 console errors, 0 uncaught exceptions, 0 Content-Security-Policy violations and 0 failed same-site requests**. Failures of third-party requests (fonts, CDN, GitHub stats images) are listed separately in `page.third-party`, because they can fail when you are offline.
- `theme.toggle / theme.persist`: clicks the sun/moon button. `data-theme` and the page background must change, and dark mode must stay after a reload and on another page (saved in `localStorage`).
- `authors.only-owner.*`: in author lists, the only highlighted name is **Myat Toe**, always in full (never "M. Toe"). `authors.owner-bold.*` asks whether that highlight is actually bold.
- `name.bold.header`: "Myat Toe" (both words) is bold in the home header and the navbar.
- `palette.nopink.light / .dark`: reads the computed colour, background, border, outline, fill, stroke, shadow and text-decoration colour of **every element** (and `::before/::after/::marker`) on every page, in both modes. It reports any pink/magenta/purple colour (hue 270-345°, saturation > 0.25). It also says whether the element is visible without a click. `palette.navy`: the theme colour is navy/blue.
- `contact.*`: on the real build, the contact page must match `_config.yml` (no key means the "available soon" text and no form). On the variant build, the name, email, title and message fields and the consent checkbox must be visible, labelled and `required`. The honeypot `botcheck` must be hidden and not reachable with Tab, and the form must post to `https://api.web3forms.com/submit`. **The form is never submitted.** All requests to Web3Forms are blocked inside the test browser.
- `visitors.*`: on the real build, the visitors box and counter scripts are absent while the ids are empty. On the variant build, the box, heading, privacy note and the 3 counter scripts render, and the test browser blocks their requests.
- `mobile.*`: at 390 x 844 px (phone), no page scrolls sideways, text is at least 14 px, and the navbar folds into a menu button that opens on tap.
- `fwmav3d.*` (only while `fwmav_3d: true` in `_config.yml`), on the local preview page `/preview-3d/`: after the 3D view has loaded there are 0 console errors, 0 CSP violations and no request to another host (`fwmav3d.clean`). The block does not change size when the live view replaces the poster (`.no-shift`). The wings move (`.motion`). With reduced motion the picture is still but a drag turns the model (`.reduced-motion`). With Save-Data only the poster is loaded (`.save-data`). The canvas has a text alternative and Tab leaves it (`.a11y`). On a phone a vertical swipe on the view scrolls the page (`.touch-scroll`).
- `fwmav-pages.home`, `fwmav-pages.project-page` (links to the 3D page and the flying game, `fwmav_pages` in `_config.yml`): with `enabled: true`, each page shows one row with the two links "3D page" and "Flying game (illustrative)" to `<base>/scroll/` and `<base>/game/`, below the vehicle view, in the same tab, with an arrow, at least 44 px high and inside the page at 390, 768 and 1440 px in light and dark; the top block of home keeps one primary button; 0 console errors and 0 CSP violations. With `enabled: false`, neither page has the row or any such link. Screenshots: `tests/uat/shots/fwmav-pages-*.png`.
- `fwmav3d.home`, `fwmav3d.project-page`, `fwmav3d.card` (while `fwmav_3d: true`): the home page and the flapping-wing project page show the 3D block instead of the drawing (one block, the canvas appears, 0 console errors, 0 CSP violations), and the project card on `/projects/` shows the still picture of the model. With `fwmav_3d: false` the same places are checked the other way round: `home.drawing`, `projects.card-drawing` and `project-page.no-3d` (the drawing is shown, no 3D file is requested).

### Production readiness (`tests/prod/run.mjs`)
- `links.internal / links.anchors / links.sitemap`: every same-site `href`/`src`/`srcset` in every built page points to an existing file. Every `#anchor` exists on its target page, and every `sitemap.xml` URL exists.
- `links.rel`: every external or `target="_blank"` link has `rel` with `noopener` and `noreferrer`. `links.external.http` lists links that still use `http://`.
- `csp.hashes / csp.strict / csp.referrer`: every inline `<script>` and `on…=""` handler has its SHA-256 hash in that page's CSP. No `__CSP_INLINE_HASHES__` placeholder is left, `script-src` has no `'unsafe-inline'`, and the referrer policy is set.
- `sri.cdn`: every jsDelivr script and stylesheet has an `integrity` hash.
- `seo.robots / seo.llms / seo.jsonld / seo.jsonld.all / seo.og`: robots.txt has a `Sitemap:` line, and llms.txt exists. The home-page schema.org Person (name, url, sameAs) is valid JSON, and so is every JSON-LD block. Every page has Open Graph tags, and the preview image exists and is 1200 x 630.
- `privacy.phone / privacy.gmail / privacy.emails / privacy.exif`: no phone numbers, no `gmail.com` (also when percent- or entity-encoded), and no email address except `myattow92@konkuk.ac.kr`. The test decodes `mailto:` links and reports what they contain. It also checks that no image under `assets/img` carries EXIF, GPS, XMP, IPTC or text metadata.
- `ci.pinned / ci.permissions / ci.dependabot`: every GitHub Action is pinned to a 40-character commit SHA, the workflow permissions are least-privilege, and Dependabot covers `github-actions` and `bundler`.
- `fwmav3d.release / fwmav3d.preview-hidden`: while `fwmav_3d: true`, `release` is a **manual** reminder to set it to `false` before publishing, and the preview page must be `noindex` and absent from the sitemap. With `fwmav_3d: false`, `release` checks that the build has no model, no three.js, no preview page and no reference to them.
- `fwmav-pages.links / fwmav-pages.release`: with `fwmav_pages.enabled: true`, home and the flapping-wing project page each have exactly one link row with the two addresses and the agreed names, without `target` or `rel`, and no other page links there; `release` is a **manual** reminder to set the switch to `false` before publishing. The two addresses are outside this build, so `links.internal` counts them separately. With `false`, no page has the row or a link below `<base>/`.
- `public-build.clean`: `tests/build.mjs` also builds the site with `tests/fixtures/_config.public.yml` (both switches off, the configuration for publishing) into `_site_test_public/`. That build must have no link to the 3D page or the game, no file under `/assets/fwmav3d/`, no page that names the 3D files, and the drawing on home.
- `fwmav3d.places`: with `fwmav_3d: true`, home and the project page have the 3D block (never more than one per page), home has no drawing left, and the project card uses the still picture with its alt text. With `false`, home and the card show the drawing as before. To test a build made with an extra config file (for example one that only sets `fwmav_3d: false`), run the production suite with `FWMAV_3D=false`.
- `build.no-source-files / build.html-comments`: the build contains no test files, repo docs or config. HTML comments left in pages are listed.
- `a11y.alt / a11y.headings / a11y.contrast.*`: every `<img>` has `alt`. Each page has exactly one `h1` and no skipped heading levels. The WCAG contrast of text, links and headings against the real background is at least 4.5:1 (3:1 for large text), in light and dark mode.
- `wording.*`: the rules in `personal_development/website_rules.md`, checked on the visible text of every page plus `llms.txt` and `feed.xml`. No H-infinity. No control-loop rate (only the published ~20 Hz resonance). PX4/JSBSim/Gazebo only in the CV skills list. No KADA. Jae-Woo Lee only in author lists. No sensor part numbers. The IMU long form at first use. Generic force/torque (load cell) wording. 11.8 kg KP2-c. About 20 g.
- `content.*`: facts from the edit history that must stay visible: the Automatica date (7 June 2021), the advisor links, KUBeetle, TOBA/Prof. Shin, Unreal Engine, MPC/PID, the NRF BRL lab, MDD-FWMAVES, "PhD Candidate", and the 8 papers with program links.

## 5. When a check fails

1. Read the `-- detail` text on the FAIL line. It names the page, the element and the measured value.
2. For UAT failures, open the matching screenshot in `tests/uat/shots/`.
3. Fix the source (`_pages`, `_data`, `_bibliography`, `_sass`, `_includes`). Then run `node tests/build.mjs` again and rerun the suite.
4. A third-party failure in `page.third-party` or a `reported` link in the unit suite is usually the other site, not yours. Open the link in your browser to confirm.
