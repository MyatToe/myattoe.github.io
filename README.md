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

## Run locally (optional)

With Docker: `docker compose up`, then open <http://localhost:8080>.
With Ruby: `bundle install` and `bundle exec jekyll serve`, then open <http://localhost:4000>.
More help: `docs/` (al-folio guides).
