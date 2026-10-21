// Entry point so that `node --test tests/unit` works (Node resolves the folder to this file): imports every
// *.test.mjs in this folder; node:test reports each test separately. `node --test "tests/unit/*.test.mjs"` also works.
import { readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(here).filter((n) => n.endsWith('.test.mjs')).sort()) await import(pathToFileURL(join(here, f)).href);
