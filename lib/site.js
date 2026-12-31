// Links from the 3D page and the flying game back to the website. No imports, no network, no storage.
//
// WEBSITE_BASE is the ONE place that says where the website lives, as seen from these pages. Since 2026-12-31 it is
// "/site/": the 3D page is the front page of the host (/scroll/, reached from /) and the website sits under /site/. Before, "/":
// the website is at the root of the same host and this repo is served from a sub-folder (for example
// /fwmav/scroll/ and /fwmav/game/). Change it only if the website moves (for example "/site/"). It must
// start and end with "/" and must not name a host, so nothing here depends on where the pages are hosted.
//
// In the HTML every link to the website is written as
//     <a data-site="publications/" href="/publications/">...</a>
// The href is the plain default (it also works without JavaScript); when this file runs it sets the href
// from WEBSITE_BASE + data-site. tests/unit/site_links.test.mjs checks that the two always agree.
// The links between the 3D page and the game are relative (../scroll/, ../game/) and need nothing from here.
export const WEBSITE_BASE = '/site/';

// "publications/" -> "/publications/" ; "" -> "/" (the website's home page)
export function siteUrl(path = '', base = WEBSITE_BASE) {
  if (!/^\/((?!\.+\/)[\w.~-]+\/)*$/.test(base)) throw new Error('WEBSITE_BASE must look like "/" or "/folder/"');
  return base + String(path).replace(/^\/+/, '');
}

export function applySiteLinks(root) {
  for (const a of root.querySelectorAll('a[data-site]')) a.setAttribute('href', siteUrl(a.dataset.site));
}

if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') applySiteLinks(document);
