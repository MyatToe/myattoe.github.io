// Minimal Chrome DevTools Protocol driver (no dependencies: Node 24 built-in fetch + WebSocket).
// Launches the installed Chrome headless with a fresh, throw-away profile and gives one or more pages
// (flattened CDP sessions) that record console messages, exceptions, log entries (CSP, mixed content,
// deprecations) and every network request/response/failure.
//
// Environment:
//   CHROME_PATH   path to chrome.exe (default: the standard Windows install path)
//   TEST_TMP      folder for the throw-away Chrome profiles (default: the OS temp folder)
//   HEADFUL=1     show the browser window (debugging)
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function launch({ width = 1440, height = 900, extraArgs = [] } = {}) {
  const root = process.env.TEST_TMP || tmpdir();
  mkdirSync(root, { recursive: true });
  const profile = mkdtempSync(join(root, 'chrome-test-'));
  const args = [
    process.env.HEADFUL ? null : '--headless=new',
    // GPU path: SwiftShader (software WebGL) crashes on the large scenes of these pages
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    ...extraArgs, 'about:blank',
  ].filter(Boolean);
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let port = null;
  for (let i = 0; i < 120 && !port; i++) {
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) { try { const t = readFileSync(f, 'utf8').split('\n'); if (t[0]) port = parseInt(t[0], 10) || null; } catch (e) { /* Chrome still writing the file (EBUSY on Windows): retry */ } }
    if (!port) await sleep(100);
  }
  if (!port) { proc.kill(); throw new Error('Chrome did not start (no DevToolsActivePort)'); }
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();   // sessionId -> [fn]
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id); pending.delete(d.id);
      if (d.error) p.rej(new Error(`${p.method}: ${d.error.message}`)); else p.res(d.result);
    } else if (d.method) {
      for (const fn of listeners.get(d.sessionId || '') || []) fn(d.method, d.params);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const i = ++id; pending.set(i, { res, rej, method });
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  const browser = {
    version: ver.Browser, profile,
    send: (m, p) => send(m, p),
    async newPage(opts = {}) { return makePage(send, listeners, opts); },
    async close() {
      try { await send('Browser.close'); } catch (e) { /* already gone */ }
      try { ws.close(); } catch (e) { /* ignore */ }
      await sleep(300); try { proc.kill(); } catch (e) { /* ignore */ }
      for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await sleep(300); } }
    },
  };
  return browser;
}

async function makePage(send, listeners, { width = 1440, height = 900, mobile = false, dsf = 1, media = [] } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const log = { console: [], exceptions: [], entries: [], requests: [], responses: [], failed: [], csp: [] };
  const reqUrl = new Map();
  const handlers = [];
  listeners.set(sessionId, [(method, p) => {
    switch (method) {
      case 'Runtime.consoleAPICalled':
        log.console.push({ type: p.type, text: p.args.map((a) => a.value ?? a.description ?? a.type).join(' ') }); break;
      case 'Runtime.exceptionThrown':
        log.exceptions.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text); break;
      case 'Log.entryAdded':
        log.entries.push({ source: p.entry.source, level: p.entry.level, text: p.entry.text, url: p.entry.url }); break;
      case 'Network.requestWillBeSent':
        reqUrl.set(p.requestId, p.request.url);
        log.requests.push({ url: p.request.url, type: p.type, method: p.request.method }); break;
      case 'Network.responseReceived':
        log.responses.push({ url: p.response.url, status: p.response.status, mime: p.response.mimeType, type: p.type,
          bytes: p.response.encodedDataLength, security: p.response.securityState }); break;
      case 'Network.loadingFinished': {
        const u = reqUrl.get(p.requestId); const r = log.responses.findLast?.((x) => x.url === u);
        if (r) r.encoded = p.encodedDataLength; break;
      }
      case 'Network.loadingFailed':
        log.failed.push({ url: reqUrl.get(p.requestId), error: p.errorText, canceled: p.canceled, blocked: p.blockedReason, type: p.type }); break;
      case 'Audits.issueAdded': {
        const c = p.issue.code;
        if (/ContentSecurityPolicy|MixedContent/.test(c)) log.csp.push({ code: c, details: p.issue.details });
        break;
      }
      default: break;
    }
    for (const h of handlers) h(method, p);
  }]);
  await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('Network.enable');
  try { await s('Audits.enable'); } catch (e) { /* older Chrome */ }
  await s('Network.setCacheDisabled', { cacheDisabled: true });

  const page = {
    sessionId, log, send: s,
    on(fn) { handlers.push(fn); },
    async viewport(w, h, mob = false, scale = 1) {
      width = w; height = h;
      await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: mob });
      if (mob) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    },
    async media(features) { await s('Emulation.setEmulatedMedia', { features }); },
    async goto(url, { timeout = 30000 } = {}) {
      const loaded = new Promise((res) => {
        const t = setTimeout(res, timeout);
        handlers.push(function h(m) { if (m === 'Page.loadEventFired') { clearTimeout(t); handlers.splice(handlers.indexOf(h), 1); res(); } });
      });
      const r = await s('Page.navigate', { url });
      if (r.errorText) throw new Error('navigate: ' + r.errorText);
      await loaded;
    },
    async eval(expr) {
      const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n  in: ' + expr.slice(0, 200));
      return r.result.value;
    },
    async waitFor(expr, timeout = 20000, step = 100) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        try { const v = await page.eval(expr); if (v) return v; } catch (e) { /* page not ready */ }
        await sleep(step);
      }
      return false;
    },
    async screenshot(path, opts = {}) {
      mkdirSync(dirname(path), { recursive: true });
      const r = await s('Page.captureScreenshot', { format: path.endsWith('.jpg') ? 'jpeg' : 'png', quality: path.endsWith('.jpg') ? 80 : undefined, ...opts });
      writeFileSync(path, Buffer.from(r.data, 'base64'));
      return path;
    },
    async key(key, code = key, vk = 0) {
      await s('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    },
    async click(x, y) {
      await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    },
    async wheel(dy, x = 200, y = 200) { await s('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }); },
    resetLog() { for (const k in log) log[k].length = 0; },
    async close() { try { await send('Target.closeTarget', { targetId }); } catch (e) { /* ignore */ } listeners.delete(sessionId); },
  };
  await page.viewport(width, height, mobile, dsf);
  if (media.length) await page.media(media);
  return page;
}

// Console errors that are real problems (console.error + uncaught exceptions + error-level log entries).
export function errorsOf(log, ignore = []) {
  const ign = (t) => ignore.some((r) => r.test(t));
  return [
    ...log.console.filter((c) => c.type === 'error' || c.type === 'assert').map((c) => 'console.error: ' + c.text),
    ...log.exceptions.map((e) => 'exception: ' + e),
    ...log.entries.filter((e) => e.level === 'error').map((e) => `log(${e.source}): ${e.text} ${e.url || ''}`),
  ].filter((t) => !ign(t));
}
export function warningsOf(log, re) {
  return [...log.console.filter((c) => c.type === 'warning').map((c) => c.text), ...log.entries.filter((e) => e.level === 'warning').map((e) => e.text)].filter((t) => re.test(t));
}
