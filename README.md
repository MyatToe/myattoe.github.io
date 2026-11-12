# myattoe.github.io

Source of the research website of **Myat Toe**, PhD candidate in Aerospace Information Engineering at Konkuk University: <https://myattoe.github.io>

Built with the [al-folio](https://github.com/alshedivat/al-folio) Jekyll template (MIT License, see `LICENSE`).

> **Step-by-step manual editing guide:** see [EDITING_GUIDE.md](EDITING_GUIDE.md).

## Where to edit

| What                     | File                                             |
| ------------------------ | ------------------------------------------------ |
| Site settings            | `_config.yml`                                    |
| Home page (bio, hero)    | `_pages/about.md`                                |
| News items               | `_news/`                                         |
| Blog posts               | `_posts/`                                        |
| Projects                 | `_projects/` (thumbnails in `assets/img/projects/`) |
| Publications             | `_bibliography/papers.bib`                       |
| CV                       | `_data/cv.yml`                                   |
| Social links             | `_data/socials.yml`                              |
| GitHub repositories page | `_data/repositories.yml`                         |

Profile photo: save it as `assets/img/prof_pic.jpg` and uncomment the `profile:` lines in `_pages/about.md`.

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site and pushes it to the `gh-pages` branch.
In the repository settings, set **Pages → Build and deployment → Source: Deploy from a branch → `gh-pages` / `(root)`**.

## 3D page and flying game (separate pages, linked behind a switch)

The 3D page and the illustrative flying game are not in this repository. They are static pages that are meant
to sit in a sub-folder of the same host: `/fwmav/scroll/` and `/fwmav/game/`. The website links to them from
the home page (under the vehicle tile) and from the flapping-wing project page (under the 3D view), with the
include `_includes/fwmav_pages_links.liquid`.

| Setting in `_config.yml` | Meaning |
| ------------------------ | ------- |
| `fwmav_pages.enabled`    | `true` builds the two links (local preview). **`false` is required for a public build** until the lab has agreed to show the CAD model and the two pages are really hosted. Anything other than a plain `true` counts as `false` (`_plugins/fwmav_pages_gate.rb`). |
| `fwmav_pages.base`       | Folder of the two pages on the host, default `/fwmav`. This is the only place on the website side. |
| `fwmav_3d`               | The 3D vehicle block inside this site (see `SECURITY.md`). Also `false` for a public build until the lab has agreed. |

**Combined local preview (one address, laid out as on hosting day).** Build this site into its own folder and
start the small server from the 3D repository (`E:\GitHub\fwmav-sim-preview`, Python standard library only,
127.0.0.1 only, read-only):

```
cd E:/GitHub/myattoe.github.io
$env:NO_VARIANT='1'; node tests/build.mjs _site_combined     # Git Bash: NO_VARIANT=1 node tests/build.mjs _site_combined
cd E:/GitHub/fwmav-sim-preview
python -I tools/serve_all.py ../myattoe.github.io/_site_combined 4060
```

Then open <http://127.0.0.1:4060/>: the website is at `/`, the 3D page at `/fwmav/scroll/`, the game at
`/fwmav/game/`. `_site_combined/` is git-ignored and is not touched by `jekyll serve` (which keeps using
`_site/`). Build again after a change to the website. Note: `jekyll serve` reads `_config.yml` and `_plugins/`
only when it starts, so restart it to see the two links on port 4040 (there they lead nowhere, because the two
pages are not served on that port).

**On hosting day.** Set both switches to `false` unless the lab has agreed (the production suite checks such
a build: `public-build.clean`). If the two pages go public too, they are copied as a clean export into the
folder `fwmav/` of this host, as described in the README of the 3D repository; if the folder has another name,
change `fwmav_pages.base`.

## Run locally (optional)

With Docker: `docker compose up`, then open <http://localhost:8080>.
With Ruby: `bundle install` and `bundle exec jekyll serve`, then open <http://localhost:4000>.
More help: `docs/` (al-folio guides).
