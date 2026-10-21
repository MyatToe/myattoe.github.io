// Builds the site the way the deploy workflow does (JEKYLL_ENV=production) into a test folder, plus a
// "variant" build with tests/fixtures/_config.variant.yml (dummy contact-form key and visitor ids) used only by
// the UAT checks of the contact form and visitors box. Neither folder is deployed.
//   node tests/build.mjs [siteDir]      (default: SITE_DIR env, else <repo>/_site_test)
// The variant goes to <siteDir>_variant. Needs Ruby + bundle on PATH (C:/Ruby33-x64/bin is added automatically).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname, resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(process.argv[2] || process.env.SITE_DIR || join(REPO, '_site_test'));
const env = { ...process.env, JEKYLL_ENV: 'production' };
const RUBY = process.env.RUBY || (existsSync('C:/Ruby33-x64/bin/ruby.exe') ? 'C:/Ruby33-x64/bin/ruby.exe' : 'ruby');
if (existsSync('C:/Ruby33-x64/bin')) env.PATH = 'C:/Ruby33-x64/bin' + delimiter + env.PATH;
const run = (dest, configs) => {
  console.log(`building ${dest}`);
  // `ruby -S bundle` finds bundle on PATH without a shell (no argument concatenation, paths with spaces are safe)
  const r = spawnSync(RUBY, ['-S', 'bundle', 'exec', 'jekyll', 'build', '--config', configs.join(','), '-d', dest], { cwd: REPO, env, stdio: 'inherit' });
  if (r.status !== 0) { console.error('build failed'); process.exit(r.status || 1); }
};
run(site, ['_config.yml']);
if (!process.env.NO_VARIANT) run(site + '_variant', ['_config.yml', 'tests/fixtures/_config.variant.yml']);
console.log(`done: ${site}${process.env.NO_VARIANT ? '' : ' and ' + site + '_variant'}`);
