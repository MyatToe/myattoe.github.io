// Unit: the switch for the links to the 3D page and the flying game (`fwmav_pages` in _config.yml).
// - _plugins/fwmav_pages_gate.rb is run in Ruby with a small stand-in for Jekyll: only a plain `true` turns the
//   links on, and `base` must be a folder path on the same host;
// - the include prints the links only behind that switch, as plain same-tab links without any script.
// Run: node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUBY = process.env.RUBY || (existsSync('C:/Ruby33-x64/bin/ruby.exe') ? 'C:/Ruby33-x64/bin/ruby.exe' : 'ruby');
const read = (f) => readFileSync(join(REPO, f), 'utf8');

// Runs FwmavPagesGate.apply on a config given as YAML text; prints the resulting block as JSON, or "ERROR: ...".
const HARNESS = `
require "yaml"; require "json"
module Jekyll
  module Hooks; def self.register(*); end; end
  module Errors; class FatalException < StandardError; end; end
end
require File.join(ARGV[0], "_plugins", "fwmav_pages_gate.rb")
Site = Struct.new(:config)
YAML.safe_load(STDIN.read).each do |yaml|
  site = Site.new(YAML.safe_load(yaml) || {})
  begin
    FwmavPagesGate.apply(site)
    puts JSON.generate(site.config["fwmav_pages"])
  rescue Jekyll::Errors::FatalException => e
    puts "ERROR: " + e.message
  end
end
`;
function gate(configs) {
  const r = spawnSync(RUBY, ['-e', HARNESS, REPO], { input: JSON.stringify(configs), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split(/\r?\n/).map((l) => (l.startsWith('ERROR') ? l : JSON.parse(l)));
}

test('fwmav_pages gate: only a plain `enabled: true` turns the links on', () => {
  const off = ['{}', 'fwmav_pages:', 'fwmav_pages: true', 'fwmav_pages: {enabled: false, base: /fwmav}', 'fwmav_pages: {enabled: "true", base: /fwmav}', 'fwmav_pages: {enabled: "false"}',
    'fwmav_pages: {enabled: yes please}', 'fwmav_pages: {enabled: 1, base: /fwmav}', 'fwmav_pages: {base: /fwmav}', 'fwmav_pages: [enabled, true]'];
  for (const [i, out] of gate(off).entries()) assert.deepEqual(out, { enabled: false }, off[i]);
  assert.deepEqual(gate(['fwmav_pages: {enabled: true, base: /fwmav}', 'fwmav_pages: {enabled: true, base: "/fwmav/"}', 'fwmav_pages: {enabled: true, base: /labs/fwmav-3d}']),
    [{ enabled: true, base: '/fwmav' }, { enabled: true, base: '/fwmav' }, { enabled: true, base: '/labs/fwmav-3d' }]);
  // root: true (exactly) = the pages are at the root of the host: links become /scroll/ and /game/; it does not switch anything on by itself
  assert.deepEqual(gate(['fwmav_pages: {enabled: true, root: true}', 'fwmav_pages: {enabled: true, root: true, base: "https://example.org"}', 'fwmav_pages: {enabled: false, root: true}', 'fwmav_pages: {root: true}']),
    [{ enabled: true, base: '' }, { enabled: true, base: '' }, { enabled: false }, { enabled: false }]);
});

test('fwmav_pages gate: a base that is not a folder on this host stops the build', () => {
  const bad = ['', 'fwmav', 'https://example.org/fwmav', '//example.org/fwmav', '/fwmav/../x', '/..', '/fwmav?x=1', '/fw mav', '/fwmav"onclick="x', 'javascript:alert(1)', '/'];
  const out = gate(bad.map((b) => `fwmav_pages: {enabled: true, base: ${JSON.stringify(b)}}`));
  for (const [i, o] of out.entries()) assert.match(String(o), /^ERROR: fwmav_pages\.base/, `base ${JSON.stringify(bad[i])} gave ${JSON.stringify(o)}`);
});

test('fwmav_pages include: links only behind the switch, plain same-tab links, the agreed names, no script', () => {
  const inc = read('_includes/fwmav_pages_links.liquid');
  const body = inc.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/, '').trim();
  assert.match(body, /^\{%-? if site\.fwmav_pages\.enabled == true -?%\}[\s\S]*\{%-? endif -?%\}$/, 'the whole output is inside the switch');
  const links = [...body.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => ({ attrs: m[1], text: m[2] }));
  assert.deepEqual(links.map((l) => l.text), ['3D page', 'Flying game (illustrative)']);
  assert.deepEqual(links.map((l) => l.attrs.match(/href="([^"]*)"/)[1]), ['{{ site.fwmav_pages.base }}/scroll/', '{{ site.fwmav_pages.base }}/game/']);
  for (const l of links) assert.doesNotMatch(l.attrs, /target=|rel=|onclick|javascript:/, 'same tab, no handler');
  assert.doesNotMatch(body, /<script|<style|https?:\/\//, 'no script, no inline style, no host');
});

test('fwmav_pages big entry on home: behind the same switch, the two agreed links, a lazy picture only with fwmav_3d, no script', () => {
  const inc = read('_includes/fwmav_scroll_entry.liquid');
  const body = inc.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/, '').trim();
  assert.match(body, /^\{%-? if site\.fwmav_pages\.enabled == true -?%\}[\s\S]*\{%-? endif -?%\}$/, 'the whole output is inside the switch');
  assert.equal((body.match(/<nav\b[^>]*class="fwmav-pages fwmav-entry"/g) || []).length, 1, 'one row, so the suites count it like the small row');
  const links = [...body.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => ({ attrs: m[1], text: m[2] }));
  assert.deepEqual(links.map((l) => l.text), ['3D page', 'Flying game (illustrative)']);
  assert.deepEqual(links.map((l) => l.attrs.match(/href="([^"]*)"/)[1]), ['{{ site.fwmav_pages.base }}/scroll/', '{{ site.fwmav_pages.base }}/game/']);
  for (const l of links) assert.doesNotMatch(l.attrs, /target=|rel=|onclick|javascript:/, 'same tab, no handler');
  assert.doesNotMatch(body, /<script|<style|https?:\/\/|style=/, 'no script, no inline style, no host');
  const img = /\{%-? if site\.fwmav_3d -?%\}\s*<img\b([^>]*)>\s*\{%-? endif -?%\}/.exec(body);
  assert.ok(img, 'the picture shows the CAD model: only inside `if site.fwmav_3d`');
  assert.equal((body.match(/<img\b/g) || []).length, 1);
  for (const need of [/loading="lazy"/, /decoding="async"/, /width="1600"/, /height="700"/, /alt="[^"]{20,}"/]) assert.match(img[1], need);
  const files = [...img[1].matchAll(/'(\/assets\/fwmav3d\/[\w.-]+)'/g)].map((m) => m[1]);
  assert.ok(files.length >= 2 && files.every((f) => existsSync(join(REPO, f))), 'picture files are in assets/fwmav3d/ (dropped from the build by fwmav3d_gate.rb when fwmav_3d is off)');
});

test('fwmav_pages: the include is used on home and the flapping-wing project page only, and _config.yml carries the warning', () => {
  assert.match(read('_layouts/about.liquid'), /\{% include fwmav_scroll_entry\.liquid %\}/);
  assert.doesNotMatch(read('_layouts/about.liquid'), /include fwmav_pages_links/, 'home has the big entry, not the small row as well');
  assert.match(read('_projects/1_fwmav_hover.md'), /\{% include fwmav_pages_links\.liquid label="See more" class="project-more" %\}/);
  for (const f of ['_data/socials.yml', '_pages/projects.md', '_pages/about.md']) if (existsSync(join(REPO, f))) assert.doesNotMatch(read(f), /fwmav_pages/, f);
  // top menu (owner, 2026-12-31): one "3D page" item, only inside the same switch, plain same-tab link
  if (existsSync(join(REPO, '_includes/header.liquid'))) { const h = read('_includes/header.liquid'); const m = [...h.matchAll(/\{% if site\.fwmav_pages\.enabled == true %\}\s*<li class="nav-item nav-item-3d">\s*<a class="nav-link" href="\{\{ site\.fwmav_pages\.base \}\}\/scroll\/">3D page<\/a>\s*<\/li>\s*\{% endif %\}/g)];
    assert.equal(m.length, 1, 'one menu item, inside the switch'); assert.equal((h.match(/fwmav_pages\.base/g) || []).length, 1, 'no other link to the 3D page in the header'); }
  const cfg = read('_config.yml'), at = cfg.indexOf('\nfwmav_pages:');
  assert.ok(at > 0, 'fwmav_pages block in _config.yml');
  assert.match(cfg.slice(at - 1400, at), /REQUIRED FOR A PUBLIC BUILD/, 'warning comment above the block');
  assert.match(cfg.slice(at, at + 80), /^\nfwmav_pages:\r?\n  enabled: (true|false)\r?\n  base: \/[\w.\/-]+\r?\n/);
});
