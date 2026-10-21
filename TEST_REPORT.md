# Test report: myattoe.github.io

- **Date:** 21 October 2026 (Asia/Seoul)
- **Commit tested:** `71137dd` plus the uncommitted `tests/` folder (committed right after this report)
- **Build:** `node tests/build.mjs`, i.e. `JEKYLL_ENV=production bundle exec jekyll build` into `_site_test/` (26 HTML pages), plus the variant build `_site_test_variant/` with dummy contact/visitor ids
- **Tools:** Node v24.19.0, Chrome 156.0.8078.36 (headless, `--use-angle=d3d11`), Ruby 3.3 (`C:\Ruby33-x64`), al_folio_core 1.0.15, al_folio_cv 1.0.2
- **How to rerun:** see [`tests/README.md`](tests/README.md)
- **Not done on purpose:** the contact form was never submitted, and every request to Web3Forms (and to the visitor-counter services in the variant build) was blocked inside the test browser. Nothing was pushed or deployed.

## Summary

| Suite | Command | Pass | Fail | Manual | Time |
|---|---|---|---|---|---|
| Unit | `node --test tests/unit` (or `node --test "tests/unit/*.test.mjs"`) | 38 | 0 | 0 | 9 s |
| UAT | `node tests/uat/run.mjs` | 60 | 2 | 2 | 82 s |
| Production readiness | `node tests/prod/run.mjs` | 48 | 7 | 0 | 45 s |
| **Total** | | **146** | **9** | **2** | |

None of the 9 failures is a broken page, a security hole or a privacy leak. They are theme styling choices that break one of your rules or a WCAG accessibility rule, and fixing them means changing the look of the site, so they are left for you to decide. One real bug (invalid JSON-LD) was found and fixed.

## Fixes made (local commits, not pushed)

| Commit | Change |
|---|---|
| `34615b1` | `_config.yml`: `tests/` and `TEST_REPORT.md` added to `exclude:`, so test files never get into the site |
| `3806bf1` | **Bug fix: invalid JSON-LD on 13 pages** (home, blog, news). The theme puts `site.description` unescaped inside a JSON string. The folded `description: >` scalar kept a trailing newline, which is a raw control character, so Google could not parse the schema.org block. Changed to `>-`. After the fix all 27 JSON-LD blocks parse. |
| `71137dd` | `_config.yml` + `.gitignore`: ignore the local test build folders `_site_test/` and `_site_test_variant/` |
| (next commit) | `tests/` suites and this report |

## Failures that need you (cause and suggested fix)

| # | Check id | What fails | Cause | Suggested fix (your decision) |
|---|---|---|---|---|
| 1 | `authors.owner-bold.publications` | In publication author lists, "Myat Toe" is highlighted but **not bold** (computed font-weight 300; shown in navy italics) | The al-folio theme marks the owner with `<em>` (italic). Commit `17aa7b2` made the name bold only in the header and navbar. Rule "Name Myat Toe in full bold". | Add one line to `assets/css/main.scss`: `.publications .author em { font-weight: 700; }` |
| 2 | `palette.nopink.light` | 18 colour values in **crimson #d01040** (hue 345°, the edge of the pink range). The light syntax theme also has `#990073` (magenta) and `#800080` (purple). | The light code-highlight theme `jekyll-pygments-themes-github.css` colours strings crimson. On this site it only shows inside the **BibTeX boxes** on /publications/ (hidden until you click "Bib"). Dark mode has 0 pinkish colours. | Accept it (it is code colouring), or override string/keyword colours in `assets/css/main.scss`, e.g. `.highlight .s, .highlight .s1, .highlight .s2, .highlight .sb, .highlight .sd, .highlight .sx { color: #1f4e79; }` plus `.highlight .nb, .highlight .ss, .highlight .vi { color: #445588; }` |
| 3 | `a11y.headings` | /cv/: h1 "CV" → h3 section titles → h6 entry titles (levels 2, 4 and 5 skipped) | `al_folio_cv` gem templates (`education`, `experience`, `publications`, `awards`, `projects`) use `<h6>` for entries. Only `render.liquid` is overridden locally. | Leave as is (a theme issue, small effect: screen-reader navigation), or report it upstream to al-folio. A local fix would mean overriding 6 gem templates. |
| 4-5 | `a11y.contrast.light.text`, `a11y.contrast.light.links` | Grey secondary text `#828282` on white: **3.84:1** (needs 4.5:1). This is "Created on …" and the tags on news/blog posts, and the tag/category links on /blog/. | Theme's `--global-text-color-light` (`$grey-color`) | In `_sass/_themes.scss` (light) use `#6e6e6e` or darker (≥ 4.5:1 on white) |
| 6 | `a11y.contrast.dark.text`, `a11y.contrast.dark.links` | The same grey on the dark background `#1c1c1d`: **4.43:1** (just below 4.5) | Same variable in dark mode | In dark mode use `#8c8c8c` or lighter |
| 7 | `a11y.contrast.light.headings`, `a11y.contrast.dark.headings` | Large faded year labels on /publications/ ("2025", "2021") and category labels on /projects/ ("current", "other"): **1.25:1** light, **1.7:1** dark | al-folio's deliberately faded `h2.bibliography` / `h2.category` (colour `rgba(0,0,0,0.1)`) | Accept as decoration, or set their colour to `var(--global-text-color-light)` |

The CV checks counted as **manual**:
- `authors.only-owner.cv`, `authors.owner-bold.cv`: the CV shows **no author lists**. The `al_folio_cv` publications template prints title, venue and year only. So the authors in `_data/cv.yml` are never shown, including the two short forms `M. Toe`. Nothing is wrong on the page. If you want authors on the CV, the template has to be overridden.

## Findings to note (pass, but worth knowing)

- **Your university email is in plain text** on /cv/ (Contact Information table), in the home page, and in `/assets/json/resume.json`, even though `_data/socials.yml` percent-encodes it. This is allowed by your rules (university address), but scrapers can read it. No Gmail, no phone number and no other person's email anywhere (32 text files scanned, all encodings decoded). `mailto:` links decode to `myattow92@konkuk.ac.kr` only.
- **One `http://` external link:** `http://toba.kr/` (TOBA Co., Ltd., on /cv/ and the flat-cable project). It works, but `https://` is better if the site supports it.
- **Third-party hosts contacted by every page:** `cdn.jsdelivr.net` (SRI-pinned), `fonts.googleapis.com`, `fonts.gstatic.com`. /repositories/ also loads `github-stats-extended.vercel.app`. No third-party failures in this run.
- **Bundled JS/CSS** contain 2 email addresses in third-party licence headers (`wowohoo@qq.com`, `admin@distill.pub`). These are library authors, not yours. They are in asset files, not page text.
- The blog post says "a fixed loop rate" with no number. That passes the no-control-loop-rate rule.

## Measured numbers

**Pages (UAT, 1366 x 900 desktop and 390 x 844 mobile):** all returned HTTP 200 (the missing URL returned the 404 page with HTTP 404). Each had 0 console errors, 0 exceptions, 0 CSP violations and 0 failed same-site requests.

| Page | URL | h1 | images | links |
|---|---|---|---|---|
| home | `/` | Myat Toe | 1 | 31 |
| publications | `/publications/` | publications | 0 | 27 |
| projects | `/projects/` | projects | 6 | 20 |
| project 1 | `/projects/1_fwmav_hover/` | FWMAV hover control and system identification | 0 | 14 |
| project 2 | `/projects/2_digital_twin/` | Aircraft digital twin for flight control and simulation | 0 | 11 |
| project 3 | `/projects/3_px4_lqr/` | LQR attitude controller and flight tests | 0 | 11 |
| project 4 | `/projects/4_sliding_mode/` | Sliding-mode control for non-minimum-phase systems | 0 | 13 |
| project 5 | `/projects/5_cable_thermal/` | Flat cable design (external collaboration) | 0 | 13 |
| project 6 | `/projects/6_uam_tiltrotor/` | UAM tiltrotor flight dynamics, control and testing | 0 | 13 |
| cv | `/cv/` | CV | 0 | 35 |
| blog post | `/blog/2026/why-flapping-wings-are-hard-to-control/` | Why flapping-wing hover control is challenging | 0 | 16 |
| repositories | `/repositories/` | repositories | 2 | 12 |
| contact | `/contact/` | contact | 0 | 12 |
| 404 | `/this-page-does-not-exist/` | Page not found | 0 | 12 |

**Links:** 382 same-site references on 26 pages, 0 broken. 3 `#anchor` links, 0 missing. 25 sitemap URLs, all present. 238 external links to 19 hosts. 131 external or `_blank` links checked for `rel`, all have `noopener noreferrer`. 79 jsDelivr references, all with SRI.

**papers.bib links (HEAD request):**

| Entry | Link | Status |
|---|---|---|
| toe2025vdtwind | ksas.or.kr … 202503/F3F627EF….pdf | 200 |
| toe2024aamvdt | sase.or.kr … 202410/25B01986….pdf#page=33 | 200 |
| nguyen2024boxwing | ksas.or.kr … 202403/C4CD8CB3….hwp | 200 |
| toe2023snndt | ksas.or.kr … 202311/BC7FD34A….hwp | 200 |
| nguyen2023llm | ksas.or.kr … 202311/BC7FD34A….hwp (same program as above) | 200 |
| kwon2023fog | ksas.or.kr … 202304/0815EF63….pdf#page=37 | 200 |
| jeon2023landing | ksas.or.kr … 202304/0815EF63….pdf#page=37 (same program as above) | 200 |
| patil2021robust | doi.org/10.1016/j.automatica.2021.109726 | 200 |

**CSP:** 26 pages, 107 inline hashes needed (9 of them inline `on…=` handlers). All are present, and no placeholder is left.

**Images:** 9 `<img>` elements on 26 pages, all with `alt`. `assets/img/og_preview.jpg` is 1200 x 630 (62 KB) and `assets/img/prof_pic.jpg` is 600 x 600 (61 KB). Both have **no** Exif/GPS/XMP/IPTC/comment metadata (checked in the repo and in the build).

**Contrast (WCAG, effective background composited from computed styles):**

| Mode | Group | Elements | Minimum | Median | Distinct failures |
|---|---|---|---|---|---|
| light | body/secondary text | 436 | 3.84:1 (`p.post-meta`) | 21:1 | 2 |
| light | links | 418 | 3.84:1 (grey tag link) | 19.47:1 | 1 |
| light | headings | 112 | 1.25:1 (`h2.category`) | 21:1 | 2 |
| dark | body/secondary text | 436 | 4.43:1 (`p.post-meta`) | 13.9:1 | 2 |
| dark | links | 418 | 4.43:1 (grey tag link) | 12.63:1 | 1 |
| dark | headings | 112 | 1.7:1 (`h2.category`) | 12.59:1 | 2 |

Main paragraph text is 21:1 (light) and 13.9:1 (dark). Navy links are 7.6:1 or more (light) and 7.2:1 or more (dark).

**Palette:** `--global-theme-color` is `#1f4e79` light (hue 209°) and `#8ab4e0` dark (hue 211°). 79,115 computed colour values were checked per mode on 14 pages.

**Mobile 390 px:** max `scrollWidth` 390 on all 14 pages. Body text 16 px, paragraphs 14-16 px. The navbar collapses into the toggle (7 links after tap).

**Wording rules (visible text of 26 pages + llms.txt, robots.txt, feed.xml):** H-infinity 0, Hz figures only "20 Hz", PX4/JSBSim/Gazebo outside CV skills 0, KADA 0, Jae-Woo Lee outside author lists 0, part numbers 0. The IMU long form is used at first use on all 5 pages that mention IMU. Load-cell wording is generic. "11.8 kg" 3x (KP2-c 3x, no other kg value). "about 20 g" 4x (no other gram value).

## Full results

<!-- generated from tests/uat/results.json and tests/prod/results.json -->
### Unit: 38 pass, 0 fail

YAML parses with Ruby Psych: _config.yml and _data/citations.yml, coauthors.yml, cv.yml, repositories.yml, socials.yml, venues.yml (7 tests). _config.yml url/name/exclude/og_image; visitors and contact keys empty or well-formed; socials.yml has no phone or gmail (3). papers.bib: parses (8 entries), unique keys, required fields for each entry (8), owner exactly once in each author list (8), at least 6 KSAS/SASE papers with program links + Automatica (1), links answer (1, 8/8 HTTP 200). Helper self-tests (8).

### UAT: 60 pass, 2 fail, 2 manual (82 s)
| Id | Status | Result |
|---|---|---|
| `page.home.load` | PASS | HTTP 200, h1="Myat Toe", 0 console errors, 0 exceptions |
| `page.home.csp` | PASS | 0 violations |
| `page.home.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.publications.load` | PASS | HTTP 200, h1="publications", 0 console errors, 0 exceptions |
| `page.publications.csp` | PASS | 0 violations |
| `page.publications.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.projects.load` | PASS | HTTP 200, h1="projects", 0 console errors, 0 exceptions |
| `page.projects.csp` | PASS | 0 violations |
| `page.projects.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj1-fwmav-hover.load` | PASS | HTTP 200, h1="FWMAV hover control and system identification", 0 console errors, 0 exceptions |
| `page.proj1-fwmav-hover.csp` | PASS | 0 violations |
| `page.proj1-fwmav-hover.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj2-digital-twin.load` | PASS | HTTP 200, h1="Aircraft digital twin for flight control and simulation", 0 console errors, 0 exceptions |
| `page.proj2-digital-twin.csp` | PASS | 0 violations |
| `page.proj2-digital-twin.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj3-lqr.load` | PASS | HTTP 200, h1="LQR attitude controller and flight tests", 0 console errors, 0 exceptions |
| `page.proj3-lqr.csp` | PASS | 0 violations |
| `page.proj3-lqr.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj4-sliding-mode.load` | PASS | HTTP 200, h1="Sliding-mode control for non-minimum-phase systems", 0 console errors, 0 exceptions |
| `page.proj4-sliding-mode.csp` | PASS | 0 violations |
| `page.proj4-sliding-mode.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj5-cable-thermal.load` | PASS | HTTP 200, h1="Flat cable design (external collaboration)", 0 console errors, 0 exceptions |
| `page.proj5-cable-thermal.csp` | PASS | 0 violations |
| `page.proj5-cable-thermal.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.proj6-uam-tiltrotor.load` | PASS | HTTP 200, h1="UAM tiltrotor flight dynamics, control and testing", 0 console errors, 0 exceptions |
| `page.proj6-uam-tiltrotor.csp` | PASS | 0 violations |
| `page.proj6-uam-tiltrotor.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.cv.load` | PASS | HTTP 200, h1="CV", 0 console errors, 0 exceptions |
| `page.cv.csp` | PASS | 0 violations |
| `page.cv.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.blog-post.load` | PASS | HTTP 200, h1="Why flapping-wing hover control is challenging", 0 console errors, 0 exceptions |
| `page.blog-post.csp` | PASS | 0 violations |
| `page.blog-post.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.repositories.load` | PASS | HTTP 200, h1="repositories", 0 console errors, 0 exceptions |
| `page.repositories.csp` | PASS | 0 violations |
| `page.repositories.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, github-stats-extended.vercel.app, fonts.gstatic.com; third-party failures: 0 |
| `page.contact.load` | PASS | HTTP 200, h1="contact", 0 console errors, 0 exceptions |
| `page.contact.csp` | PASS | 0 violations |
| `page.contact.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.404.load` | PASS | HTTP 404, h1="Page not found", 0 console errors, 0 exceptions |
| `page.404.csp` | PASS | 0 violations |
| `page.404.net` | PASS | 0 same-site failures; third-party hosts: cdn.jsdelivr.net, fonts.googleapis.com, fonts.gstatic.com; third-party failures: 0 |
| `page.third-party` | PASS | none |
| `theme.toggle` | PASS | sequence: system/light -> light/light -> dark/dark -> system/light -> light/light -> dark/dark; light bg rgb(255, 255, 255), dark bg rgb(28, 28, 29) |
| `theme.persist` | PASS | after reload: setting=dark theme=dark stored=dark bg=rgb(28, 28, 29); /publications/: dark |
| `authors.only-owner.publications` | PASS | 8 author lists, 8 contain the owner; highlighted elements: 8 (Myat Toe); owner not highlighted: 0; abbreviated "M. Toe": 0 |
| `authors.owner-bold.publications` | FAIL | owner highlight computed font-weight: 300 (theme renders it as <em>: italic, not bold) |
| `authors.only-owner.cv` | MANUAL | no author lists on this page (the al_folio_cv publications template renders title, venue and year only; authors in _data/cv.yml are not shown) |
| `authors.owner-bold.cv` | MANUAL | no author lists on this page |
| `name.bold.header` | PASS | h1.post-title "Myat Toe" [Myat:700, Toe:700]; a.navbar-brand "Myat Toe" [Myat:700, Toe:700] |
| `palette.nopink.light` | FAIL | 79115 colour values checked on 14 pages; 18 pinkish (0 visible without clicking, 18 in hidden/collapsed elements): /publications/ span.s color=rgb(208, 16, 64) (hue 345) // /publications/ span.s border-top-color=rgb(208, 16, 64) (hue 345) // /publications/ spa |
| `palette.nopink.dark` | PASS | 79115 colour values checked on 14 pages; 0 pinkish (0 visible without clicking, 0 in hidden/collapsed elements); theme colour #8ab4e0 |
| `palette.navy` | PASS | --global-theme-color light #1f4e79 (hue 209), dark #8ab4e0 (hue 211) |
| `contact.state` | PASS | form rendered: false; key in _config.yml: empty |
| `contact.fields` | PASS | name: required+label max 100; email: required+label max 200; title: required+label max 150; message: required+label max 5000; email type=email; topic select: true |
| `contact.consent` | PASS | {"required":true,"visible":true,"label":true} |
| `contact.honeypot` | PASS | {"visible":false,"tabindex":-1,"autocomplete":"off"} |
| `contact.target` | PASS | action=https://api.web3forms.com/submit method=post; requests to web3forms: 0 (all blocked: 0) |
| `contact.variant.clean` | PASS | 0 errors, 0 exceptions, 0 CSP |
| `visitors.state` | PASS | box rendered: false; counter scripts: 0; counter requests: 0 |
| `visitors.render` | PASS | box true, heading "visitors", privacy note true, scripts: gc.zgo.at, clustrmaps.com, rf.revolvermaps.com; counter requests blocked: 3, reached a server: 0 |
| `mobile.noscroll` | PASS | max scrollWidth 390 on 14 pages |
| `mobile.font` | PASS | body 16 px, paragraphs 16/14 px |
| `mobile.navbar` | PASS | toggler visible true; collapsed menu visible false; after tap: visible true, aria-expanded true, 7 links |

### Production readiness: 48 pass, 7 fail, 0 manual (45 s)
| Id | Status | Result |
|---|---|---|
| `links.internal` | PASS | 382 same-site references on 26 pages; 0 broken |
| `links.anchors` | PASS | 3 fragment links; 0 missing |
| `links.external.http` | PASS | 238 external links to 19 hosts; http:// links: http://toba.kr/ |
| `links.sitemap` | PASS | 25 URLs; missing: none |
| `links.rel` | PASS | 131 links checked; 0 without both |
| `csp.hashes` | PASS | 26 pages, 107 inline hashes needed (9 handlers); problems: 0 |
| `csp.strict` | PASS | all pages |
| `csp.referrer` | PASS | 26 pages |
| `sri.cdn` | PASS | 79 CDN references; without SRI: none |
| `seo.robots` | PASS | 11 user-agents; Sitemap: https://myattoe.github.io/sitemap.xml |
| `seo.llms` | PASS | 1096 bytes, 8 links |
| `seo.jsonld` | PASS | 2 JSON-LD blocks; Person: Myat Toe, https://myattoe.github.io/, sameAs 3: https://orcid.org/0000-0002-2882-3151 https://github.com/MyatToe https://www.linkedin.com/in/myattoekedln |
| `seo.jsonld.all` | PASS | 27 blocks; invalid on: none |
| `seo.og` | PASS | 26/26 pages complete; images: https://myattoe.github.io/assets/img/og_preview.jpg 1200x630 62 KB; twitter:card on 26 pages |
| `privacy.phone` | PASS | 32 files scanned; 0 phone-like matches; tel: links 0 |
| `privacy.gmail` | PASS | 32 files clean |
| `privacy.emails` | PASS | addresses found: myattow92@konkuk.ac.kr (3 files); mailto: hrefs decode to: myattow92@konkuk.ac.kr |
| `privacy.emails.vendor` | PASS | 84 JS/CSS files; 2 addresses: wowohoo@qq.com, admin@distill.pub |
| `privacy.exif` | PASS | 4 images: build:/assets/img/og_preview.jpg 1200x630 62 KB; build:/assets/img/prof_pic.jpg 600x600 61 KB; repo:/assets/img/og_preview.jpg 1200x630 62 KB; repo:/assets/img/prof_pic.jpg 600x600 61 KB |
| `ci.pinned` | PASS | 6 uses: actions/checkout # v7.0.1, ruby/setup-ruby # v1.331.0, actions/setup-python # v7.0.0, actions/setup-node # v7.1.0, fjogeleit/yaml-update-action # v0.17.0, JamesIves/github-pages-deploy-action # v4.9.0 |
| `ci.permissions` | PASS | permissions: {} at top, contents: write on the deploy job |
| `ci.dependabot` | PASS | github-actions / weekly; bundler / weekly |
| `build.no-source-files` | PASS | none present |
| `build.html-comments` | PASS | 0 comments |
| `a11y.alt` | PASS | 9 images on 26 pages; 0 without alt |
| `a11y.headings` | FAIL | /cv/: 1 h1; skips: h1 "CV" -> h3 "Contact Information"; h3 "Education" -> h6 "PhD Candidate"; h3 "Research Experience" -> h6 "Flat cable design – collaborative project with Pro"; h3 "Teaching and Outreach" -> h6 "Co-founder and Researcher"; h3 "Industry Experi |
| `a11y.contrast.light.text` | FAIL | 436 elements on 26 pages; min 3.84:1 (/blog/2026/why-flapping-wings-are-hard-to-control/ p.post-meta "Created on October 20, 2026"), median 21:1; 12 below threshold (2 distinct): /news/2026-10-20-csrl-fwmav/ p.post-meta rgb(130, 130, 130) 3.84:1 "Created on Oc |
| `a11y.contrast.light.links` | FAIL | 418 elements on 26 pages; min 3.84:1 (/blog/2026/why-flapping-wings-are-hard-to-control/ a "2026"), median 19.47:1; 10 below threshold (1 distinct): /blog/ a rgb(130, 130, 130) 3.84:1 "research" |
| `a11y.contrast.light.headings` | FAIL | 112 elements on 26 pages; min 1.25:1 (/projects/ h2.category "current"), median 21:1; 7 below threshold (2 distinct): /projects/ h2.category rgba(0, 0, 0, 0.1) 1.25:1 "other" // /publications/ h2.bibliography rgba(0, 0, 0, 0.1) 1.25:1 "2021" |
| `a11y.contrast.dark.text` | FAIL | 436 elements on 26 pages; min 4.43:1 (/blog/2026/why-flapping-wings-are-hard-to-control/ p.post-meta "Created on October 20, 2026"), median 13.9:1; 12 below threshold (2 distinct): /news/2026-10-20-csrl-fwmav/ p.post-meta rgb(130, 130, 130) 4.43:1 "Created on  |
| `a11y.contrast.dark.links` | FAIL | 418 elements on 26 pages; min 4.43:1 (/blog/2026/why-flapping-wings-are-hard-to-control/ a "2026"), median 12.63:1; 10 below threshold (1 distinct): /blog/ a rgb(130, 130, 130) 4.43:1 "research" |
| `a11y.contrast.dark.headings` | FAIL | 112 elements on 26 pages; min 1.7:1 (/projects/ h2.category "current"), median 12.59:1; 7 below threshold (2 distinct): /projects/ h2.category rgb(66, 66, 70) 1.7:1 "other" // /publications/ h2.bibliography rgb(66, 66, 70) 1.7:1 "2021" |
| `wording.hinf` | PASS | 0 hits |
| `wording.500hz` | PASS | 0 hits; Hz figures found: 20 Hz; "loop rate" without a number: 2x |
| `wording.tools` | PASS | 0 hits |
| `wording.kada` | PASS | 0 hits |
| `wording.jaewoo` | PASS | 0 hits |
| `wording.advisor-former` | PASS | 0 hits |
| `wording.partnumbers` | PASS | 0 hits |
| `wording.imu.longform` | PASS | long form on: /blog/2026/why-flapping-wings-are-hard-to-control/, /cv/, /, /projects/1_fwmav_hover/, /feed.xml |
| `wording.imu.first-use` | PASS | 5 pages mention IMU; first use is the short form on 0 |
| `wording.loadcell` | PASS | force/torque-sensor wording present: true; bare "load cell" uses: 0 |
| `wording.11-8kg` | PASS | "11.8 kg" 3x; KP2-c 3x; other kg values: none |
| `wording.20g` | PASS | "about 20 g" 4x; other gram values: none |
| `content.automatica-date` | PASS | on: /, /news/2021-06-07-automatica-paper/, /news/ |
| `content.advisor-link` | PASS | found |
| `content.mtech-advisor` | PASS | found |
| `content.kubeetle` | PASS | on: /cv/, /, /projects/1_fwmav_hover/, /projects/ |
| `content.toba` | PASS | on: /cv/, /projects/5_cable_thermal/ |
| `content.unreal` | PASS | on: /cv/, /, /projects/2_digital_twin/, /projects/6_uam_tiltrotor/ |
| `content.mpc-pid` | PASS | on: / |
| `content.nrf-brl` | PASS | on: /cv/, /, /projects/1_fwmav_hover/ |
| `content.mdd-fwmaves` | PASS | on: /projects/1_fwmav_hover/ |
| `content.phd-candidate` | PASS | on: /cv/, / |
| `content.papers` | PASS | 8 entries, 7 KSAS/SASE program links |


## Checklist for checking by hand

Start the preview first: `bundle exec jekyll serve --future --port 4040`. Each line below gives where to look, what to check, and the automated result.

**Pages**
- [ ] Home `http://127.0.0.1:4040/`: photo on the right, animated FWMAV drawing, bio (CSRL, Prof. Taesam Kang link, about 20 g, IMU long form), research interests (MPC/PID, Unreal Engine), news, latest post, selected papers, social icons. Automated: PASS (`page.home.*`, `content.mpc-pid`, `content.unreal`).
- [ ] Publications `/publications/`: 8 papers, newest first, faded year labels. Automated: PASS (`page.publications.*`, `content.papers`). The faded labels fail contrast (`a11y.contrast.*.headings`).
- [ ] Projects `/projects/`, then click each of the 6 cards (FWMAV hover, digital twin, LQR, sliding mode, flat cable, UAM tiltrotor). Automated: PASS (`page.projects.*`, `page.proj1..6.*`).
- [ ] CV `/cv/`: sections open from the left table of contents. Automated: PASS (`page.cv.*`). Heading levels fail (`a11y.headings`).
- [ ] Blog post `/blog/2026/why-flapping-wings-are-hard-to-control/`: text, references, tags. Automated: PASS (`page.blog-post.*`).
- [ ] Repositories `/repositories/`: GitHub stats cards load. Automated: PASS (`page.repositories.*`; the cards are third-party images).
- [ ] 404 `/no-such-page/`: "Page not found". Automated: PASS (`page.404.*`).
- [ ] Theme toggle: click the sun/moon icon at the top right (it cycles system → light → dark), reload, open another page; dark mode must stay. Automated: PASS (`theme.toggle`, `theme.persist`).
- [ ] Navy colours, no pink: look at links, buttons and badges in light and dark mode, and click a "Bib" button on /publications/ in light mode. Automated: PASS dark / FAIL light (`palette.nopink.light`: crimson strings inside the BibTeX box only), `palette.navy` PASS.
- [ ] Phone (DevTools device toolbar, 390 px wide, or a real phone): no sideways scrolling, the ☰ menu opens. Automated: PASS (`mobile.noscroll`, `mobile.font`, `mobile.navbar`).

**Publications**
- [ ] "Myat Toe" is in full and highlighted in every author list, and no other name is highlighted. Automated: PASS (`authors.only-owner.publications`).
- [ ] "Myat Toe" is **bold** in author lists. Automated: FAIL (`authors.owner-bold.publications`: italic navy, weight 300).
- [ ] Author lists match the official programs (KSAS 2025 has 5 authors: Myat Toe, Thein Min Htike, Viet Nghia Nguyen, Tuan Anh Nguyen, 이재우). Automated: MANUAL (the bib entries are checked for the owner only).
- [ ] The "HTML" button on each KSAS/SASE paper opens the official program PDF/HWP at the right page. Automated: PASS for reachability (unit `papers.bib links`, 8/8 HTTP 200); the page number is MANUAL.
- [ ] Automatica entry: DOI button works; news item says June 07, 2021. Automated: PASS (`content.automatica-date`, DOI 200).
- [ ] The "Bib" button shows the BibTeX. Automated: MANUAL.

**CV**
- [ ] Title "PhD Candidate". Automated: PASS (`content.phd-candidate`).
- [ ] Advisor links: Prof. Taesam Kang → sciprofiles.com/profile/2037377. M.Tech advisors: Prof. Bijnan Bandyopadhyay (IIT Mandi profile) and Prof. Hemendra Arya. Automated: PASS (`content.advisor-link`, `content.mtech-advisor`).
- [ ] KUBeetle collaboration (Prof. Hoon Cheol Park), NRF Basic Research Laboratory, flat cable with TOBA Co., Ltd. / Prof. KeeHyun Shin. Automated: PASS (`content.kubeetle`, `content.nrf-brl`, `content.toba`).
- [ ] UAM work: 11.8 kg KP2-c box-wing tiltrotor eVTOL, Unreal Engine digital twin, no KADA, no former-advisor mention, no H-infinity, no 500 Hz. Automated: PASS (`wording.11-8kg`, `content.unreal`, `wording.kada`, `wording.jaewoo`, `wording.hinf`, `wording.500hz`).
- [ ] PX4 / JSBSim / Gazebo appear only in the Skills list. Automated: PASS (`wording.tools`).
- [ ] IMU written in full at first use; load cell written as force/torque sensor. Automated: PASS (`wording.imu.*`, `wording.loadcell`).
- [ ] Publications section: decide whether you want author lists on the CV (none are shown now). Automated: MANUAL (`authors.*.cv`).
- [ ] The university email is shown in plain text in Contact Information. Decide if that is OK. Automated: PASS (`privacy.emails`, allowed address).

**Contact form**
- [ ] `/contact/` now shows "The contact form will be available soon…". Automated: PASS (`contact.state`).
- [ ] After you put your real Web3Forms key in `_config.yml` → `contact_form.web3forms_access_key` and restart the server: the Name, Your email, Title, Topic and Message fields and the consent checkbox are visible; Send without filling them is blocked. Automated: PASS on the dummy-key build (`contact.fields`, `contact.consent`, `contact.honeypot`, `contact.target`, `contact.variant.clean`).
- [ ] Send one real test message and check that the email arrives with subject "[myattoe.github.io] <Title>" and Reply-To set to the sender. Automated: MANUAL (never submitted by the tests).
- [ ] F12 → Console on /contact/ after sending: no red CSP lines. Automated: MANUAL for the real submit (0 CSP violations on page load: PASS).

**Visitors box**
- [ ] Now: no visitors box on the home page (all ids empty). Automated: PASS (`visitors.state`).
- [ ] After you set `visitors.goatcounter_code` / `clustrmaps_id` / `revolvermaps_id`: the "visitors" box appears at the bottom of the home page with the map/globe and the privacy note, and F12 → Console shows no CSP errors. Automated: PASS for the markup with dummy ids (`visitors.render`). The widgets themselves are MANUAL (their requests were blocked in the test).

**SEO / AI search**
- [ ] `/robots.txt` lists the AI crawlers and ends with `Sitemap: https://myattoe.github.io/sitemap.xml`. Automated: PASS (`seo.robots`).
- [ ] `/llms.txt` summary and links. Automated: PASS (`seo.llms`).
- [ ] `/sitemap.xml` lists 25 URLs. Automated: PASS (`links.sitemap`).
- [ ] Page source of `/` (Ctrl+U): JSON-LD Person (name, url, sameAs ORCID/GitHub/LinkedIn). After deploy, test it with Google's Rich Results Test. Automated: PASS (`seo.jsonld`, `seo.jsonld.all`, after fix `3806bf1`); Rich Results Test is MANUAL.
- [ ] Link preview: `og:image` = `/assets/img/og_preview.jpg` (1200 x 630). After deploy, paste the URL into a LinkedIn/KakaoTalk message to see the card. Automated: PASS (`seo.og`); the real preview is MANUAL.

**Security**
- [ ] CSP `<meta>` on every page, no `'unsafe-inline'` in `script-src`, all inline hashes present; F12 → Console shows no CSP errors on any page. Automated: PASS (`csp.hashes`, `csp.strict`, `page.*.csp`).
- [ ] Referrer policy `strict-origin-when-cross-origin`; external links have `rel="noopener noreferrer"`. Automated: PASS (`csp.referrer`, `links.rel`).
- [ ] CDN libraries pinned with SRI. Automated: PASS (`sri.cdn`).
- [ ] `.github/workflows/deploy.yml` actions pinned to SHAs; `permissions: {}`; `.github/dependabot.yml` covers github-actions and bundler. Automated: PASS (`ci.pinned`, `ci.permissions`, `ci.dependabot`).
- [ ] Profile photo and preview image carry no metadata/GPS. Automated: PASS (`privacy.exif`).
- [ ] No phone, Gmail or other people's emails. Automated: PASS (`privacy.phone`, `privacy.gmail`, `privacy.emails`).
- [ ] The build has no test files or private docs. Automated: PASS (`build.no-source-files`).
- [ ] GitHub account: 2FA on, "Keep my email addresses private", "Enforce HTTPS" ticked in Pages settings; commit email is the noreply address. Automated: MANUAL.
- [ ] `http://toba.kr/` link: change it to https if TOBA's site supports it. Automated: report only (`links.external.http`).
