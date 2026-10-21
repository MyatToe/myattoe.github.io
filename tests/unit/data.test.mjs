// Unit: every YAML data file parses with Ruby's Psych (the parser Jekyll uses) and key settings are sane.
// Run: node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUBY = process.env.RUBY || (existsSync('C:/Ruby33-x64/bin/ruby.exe') ? 'C:/Ruby33-x64/bin/ruby.exe' : 'ruby');
// Psych safe_load with the classes Jekyll allows; prints the document as JSON
const RB = "require 'yaml'; require 'json'; require 'date'; d = YAML.safe_load(File.read(ARGV[0], encoding: 'bom|utf-8'), permitted_classes: [Date, Time, Symbol], aliases: true); puts JSON.generate(d)";
const loadYaml = (f) => JSON.parse(execFileSync(RUBY, ['-e', RB, f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));

const files = ['_config.yml', ...readdirSync(join(REPO, '_data')).filter((f) => /\.ya?ml$/.test(f)).map((f) => '_data/' + f)];
const docs = {};
for (const f of files) {
  test(`YAML parses (Ruby Psych): ${f}`, () => {
    docs[f] = loadYaml(join(REPO, f));
    assert.ok(docs[f] !== null && typeof docs[f] === 'object', 'document is a mapping or list');
  });
}

test('_config.yml: url, author name and exclusions', () => {
  const c = docs['_config.yml'] || loadYaml(join(REPO, '_config.yml'));
  assert.equal(c.url, 'https://myattoe.github.io');
  assert.equal(`${c.first_name} ${c.last_name}`, 'Myat Toe');
  for (const x of ['tests/', 'TEST_REPORT.md', 'EDITING_GUIDE.md', 'SECURITY.md']) assert.ok(c.exclude.includes(x), `exclude contains ${x}`);
  assert.ok(c.og_image && existsSync(join(REPO, c.og_image.replace(/^\//, ''))), 'og_image file exists in the repo');
});

test('_config.yml: visitors and contact-form keys are either empty or well-formed', (t) => {
  const c = docs['_config.yml'] || loadYaml(join(REPO, '_config.yml'));
  const v = c.visitors || {}, k = (c.contact_form || {}).web3forms_access_key;
  t.diagnostic(`goatcounter_code=${v.goatcounter_code ?? '(empty)'} clustrmaps_id=${v.clustrmaps_id ?? '(empty)'} revolvermaps_id=${v.revolvermaps_id ?? '(empty)'} web3forms key=${k ? 'set' : '(empty)'}`);
  if (v.goatcounter_code) assert.match(String(v.goatcounter_code), /^[a-z0-9-]+$/);
  if (k) assert.match(String(k), /^[0-9a-f-]{36}$/i, 'Web3Forms keys are UUIDs');
});

test('_data/socials.yml: no phone or gmail', () => {
  const s = JSON.stringify(docs['_data/socials.yml'] || loadYaml(join(REPO, '_data/socials.yml')));
  assert.doesNotMatch(s, /gmail\.com/i);
  assert.doesNotMatch(s, /"(phone|whatsapp|telegram|kakao)"/i);
});
