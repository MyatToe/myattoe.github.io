# Editing Guide: myattoe.github.io

This guide shows how to update the website **by hand**, without Claude.
The site uses **Jekyll** with the **al-folio** theme. You edit plain text files (Markdown / YAML / BibTeX), preview them on your computer, and push to GitHub.

---

## 1. Preview the site on your computer

You need this once: **Ruby 3.3 with DevKit** (installed at `C:\Ruby33-x64`).

Open **PowerShell** and run:

```powershell
$env:Path = "C:\Ruby33-x64\bin;" + $env:Path
cd E:\GitHub\myattoe.github.io
bundle install                 # only the first time, or after Gemfile changes
bundle exec jekyll serve --future --port 4040
```

Open **http://127.0.0.1:4040** in your browser.

- Most changes appear when you **save the file and refresh the browser**.
- If you change **`_config.yml`**, stop the server (**Ctrl + C**) and start it again.
- If the colours or page look old, press **Ctrl + F5** to reload without the browser cache.

---

## 2. Where everything is

| What you want to change | File to edit |
|---|---|
| Home page bio, research interests, animated MAV | `_pages/about.md` |
| CV page (education, experience, skills, awards) | `_data/cv.yml` |
| Publications list | `_bibliography/papers.bib` |
| Venue badge colours (KSAS, SASE, Automatica) | `_data/venues.yml` |
| News on the home page | `_news/` (one file per news item) |
| Blog posts | `_posts/` (one file per post) |
| Project pages and cards | `_projects/` (one file per project) |
| Project thumbnails (animated SVG) | `assets/img/projects/` |
| Email, GitHub, LinkedIn, ORCID icons | `_data/socials.yml` |
| Site title, description, keywords, settings | `_config.yml` |
| Colours (navy theme) | `_sass/_themes.scss` and the end of `assets/css/main.scss` |
| Profile photo | `assets/img/prof_pic.jpg` (see section 8) |

---

## 3. Add a publication

Open `_bibliography/papers.bib` and add an entry at the top. Example:

```bibtex
@inproceedings{toe2026example,
  abbr        = {KSAS},
  bibtex_show = {true},
  selected    = {true},
  title       = {Title of the paper},
  author      = {Toe, Myat and Kim, Minji and Kang, Taesam},
  booktitle   = {KSAS 2026 Spring Conference (The Korean Society for Aeronautical and Space Sciences)},
  year        = {2026},
  month       = apr,
  html        = {https://link-to-the-official-program-or-paper},
  note        = {Presented 3 April 2026.}
}
```

- **Your name must be written `Toe, Myat`.** Then it is underlined automatically.
- `selected = {true}` also shows the paper on the home page.
- For a journal paper use `@article{...}` with `journal = {...}`, `volume`, `pages` and `doi = {10.xxxx/...}`.
- Korean names can stay in Hangul: `author = {Toe, Myat and {이재우}}`. Put braces `{ }` around each Hangul name.
- **Author lists must match the official paper or program exactly.**
- A new venue needs a badge colour: add it to `_data/venues.yml`.

Also add the paper to the CV list in `_data/cv.yml` under `Publications:`. Copy an existing entry.

---

## 4. Add a news item

Create a new file in `_news/`, named with the date, for example `_news/2026-11-15-ksas-fall.md`:

```markdown
---
layout: post
date: 2026-11-15
inline: true
related_posts: false
---

I presented "Title of the paper" at the KSAS 2026 Fall Conference.
```

---

## 5. Edit the CV (`_data/cv.yml`)

YAML is strict. Follow these rules:
- Use **spaces, never tabs**. Keep the same indentation as the lines around it.
- Put text in **double quotes** if it contains `: `, `#`, or starts with `%`, `@`, `*`, `[` or `{`.
- **Inside double quotes, don't use another `"`.** Use single quotes `'...'` inside instead.
- An experience entry looks like this:

```yaml
      - company: Konkuk University
        position: PhD Researcher – Topic
        location: Seoul, South Korea
        start_date: 2025
        end_date: present
        highlights:
          - "One sentence per bullet."
```

- To check the YAML before refreshing, run:
  `python -c "import yaml;yaml.safe_load(open('_data/cv.yml',encoding='utf-8'));print('ok')"`

Section names that contain **"Experience"** or **"Teaching"** use the experience layout. That's a local fix in `_includes/cv/render.liquid`; don't delete that file.

---

## 6. Add a blog post

Create `_posts/YYYY-MM-DD-short-title.md`:

```markdown
---
layout: post
title: Your title
date: 2026-11-20
description: One-sentence summary.
tags: [flight-control, fwmav]
categories: [research]
related_posts: false
---

Your text in Markdown. Use **bold** for key terms.
```

Posts with a **future date** only appear after that date. The local preview uses `--future` to show them early.

---

## 7. Add or change a project

Each file in `_projects/` is one project card and page. In the top section:
- `title`, `description` and `img` (the thumbnail in `assets/img/projects/`)
- `importance`: smaller numbers appear first
- `category`: `current`, `earlier` or `other`

To use a **GIF or MP4** instead of the animated SVG, put the file in `assets/img/projects/` and change `img:`.

---

## 8. Add a profile photo

1. Save the photo as `assets/img/prof_pic.jpg` (a square crop works best, at least 600 × 600 px).
2. In `_pages/about.md`, remove the `# ` in front of these lines:
   ```yaml
   profile:
     align: right
     image: prof_pic.jpg
     image_circular: false
   ```

---

## 9. Publish (go online)

```powershell
cd E:\GitHub\myattoe.github.io
git add -A
git commit -m "Describe what you changed"
git push
```

- GitHub builds the site automatically (**Actions** tab). After about 2–5 minutes it's live at **https://myattoe.github.io**.
- **First time only:** go to **Settings → Pages → Source: Deploy from a branch → `gh-pages` / root**. If the build fails to push, go to **Settings → Actions → General → Workflow permissions → Read and write permissions**.

---

## 10. Privacy checklist (check before every push)

- [ ] **No phone numbers, home address, Gmail** or other private emails
- [ ] Email only in `_data/socials.yml`, and **encoded** (percent-encoded, in quotes)
- [ ] **No passwords, API keys or tokens** anywhere
- [ ] **No unpublished lab data**: no results, numbers, photos, videos or CAD, unless Prof. Taesam Kang approved them
- [ ] **No exact part numbers**: write "inertial measurement unit (IMU)" and "six-axis force/torque sensor (load cell)"
- [ ] **No copyrighted figures** from papers or textbooks (write in your own words; use your own drawings)
- [ ] Follow the personal wording rules (kept privately in the `personal_development` repo: `website_rules.md`)
- [ ] **Commit email is private**: `git config user.email` must show `30212558+MyatToe@users.noreply.github.com`

---

## 11. Common problems

| Problem | Fix |
|---|---|
| `No source of timezone data could be found` | Already fixed in the `Gemfile` (`tzinfo-data`). Run `bundle install`. |
| `'$GIT_DIR' too big` during `bundle install` | The folder path is too long. Keep the site at a short path like `E:\GitHub\myattoe.github.io`. |
| CV section shows empty | The section name must contain "Experience" or "Teaching", or use one of: Education, Publications, Awards, Skills, Languages, Interests |
| Page shows an error / build stops | Usually a YAML mistake (section 5). Run the YAML check command. |
| Colours didn't change | Press **Ctrl + F5**. Colours are set in `_sass/_themes.scss`. |
| Your name not underlined in a paper | Write it exactly `Toe, Myat` in `papers.bib` |

---

## 12. Undo a mistake

- To see what you changed: `git status` and `git diff`
- To throw away changes to one file (not yet committed): `git checkout -- path/to/file`
- To undo the last commit but keep the changes: `git reset --soft HEAD~1`
- Every change has a commit, so you can always go back to an earlier version.
