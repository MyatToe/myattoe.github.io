# Instructions for AI agents working in this repo

This is the source of a personal academic website (Jekyll, al-folio theme). This file is excluded from the
built site by `_config.yml`.

## Start here

The full handoff, with the current task, the backlog and the session log, is kept outside this repo:

`E:\GitHub\personal_development\website_handoff.md`

Read it before changing anything. The wording rules for all visible text are in
`E:\GitHub\personal_development\website_rules.md`. Both files are private. Do not copy their contents into
this repo, because this repo is public once the site is live.

If those files are not on this computer, stop and ask the owner. Do not guess the rules.

## Rules that always apply here

- **Do not push, deploy or publish.** The owner decides when the site goes live.
- Every visible word follows the wording rules. Do not add numbers or results that are not in a published paper.
- No secrets, phone numbers, home address or personal email in any file or commit. Commits use the GitHub
  noreply address already set in this repo's git config.
- Commit only the files your task is about, with a short, clear message.
- Ask the owner before deleting anything or making a change that is hard to undo.

## Run and test

```
bundle exec jekyll serve --future --port 4040      # http://127.0.0.1:4040/
node tests/build.mjs
node --test tests/unit
node tests/uat/run.mjs
node tests/prod/run.mjs
```

The links to the 3D page and the flying game are behind `fwmav_pages` in `_config.yml`; README.md ("3D page and
flying game") says how to preview the website together with those two pages under one local address.

A change is done when the tests pass and you have looked at the changed page at phone and desktop width, in
light and dark.

## Where things are

- Content: `_pages/`, `_projects/`, `_news/`, `_bibliography/`, `_data/`
- How to add a paper, a news item or a project: `EDITING_GUIDE.md`
- Theme documentation: `docs/`
- Security setup (CSP hashes, SRI pins): `SECURITY.md`
- Test results: `TEST_REPORT.md`

## When you finish

Update the backlog and the session log in the handoff file, and say what you could not verify.
