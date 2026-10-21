// Tiny result collector for the UAT and production suites (no dependencies).
// check(id, title, fn): fn returns { ok, detail, data? } or throws; a thrown error is a failure.
// Results are printed as a table and written to <dir>/results.json for TEST_REPORT.md.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function suite(name, outDir) {
  const results = [];
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  const t0 = Date.now();
  return {
    results,
    async check(id, title, fn) {
      if (only && !only.test(id)) return null;
      const t = Date.now();
      let r;
      try { r = (await fn()) || { ok: true }; } catch (e) { r = { ok: false, detail: 'threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)) }; }
      const row = { id, title, status: r.manual ? 'manual' : r.ok ? 'pass' : 'fail', detail: r.detail || '', data: r.data, ms: Date.now() - t };
      results.push(row);
      const mark = row.status === 'pass' ? 'PASS' : row.status === 'manual' ? 'MANUAL' : 'FAIL';
      console.log(`${mark.padEnd(6)} ${id.padEnd(28)} ${title}${row.detail ? '  -- ' + row.detail : ''}`);
      return row;
    },
    finish() {
      const pass = results.filter((r) => r.status === 'pass').length, fail = results.filter((r) => r.status === 'fail').length;
      const manual = results.filter((r) => r.status === 'manual').length;
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, 'results.json'), JSON.stringify({ suite: name, date: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), pass, fail, manual, results }, null, 2));
      console.log(`\n${name}: ${pass} passed, ${fail} failed, ${manual} manual (${Math.round((Date.now() - t0) / 1000)} s). Results: ${join(outDir, 'results.json')}`);
      process.exitCode = fail ? 1 : 0;
      return { pass, fail, manual };
    },
  };
}
export const ok = (cond, detail, data) => ({ ok: !!cond, detail, data });
