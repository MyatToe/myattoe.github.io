// Tiny static file server for the built site (no dependencies). Binds to 127.0.0.1 only.
// Usage as a module: const srv = await serve(siteDir, port?)  ->  { url, port, close() }
// Usage from the shell: node tests/lib/serve.mjs <siteDir> [port]
// Missing files are answered with the site's 404.html and HTTP status 404 (like GitHub Pages).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.eot': 'application/vnd.ms-fontobject',
  '.map': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.bib': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
};

export async function serve(siteDir, port = 0) {
  const root = resolve(siteDir);
  const isFile = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = normalize(join(root, path));
      if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); res.end('forbidden'); return; }
      if (path.endsWith('/')) file = join(file, 'index.html');
      else if (!(await isFile(file)) && (await isFile(join(file, 'index.html')))) {
        res.writeHead(301, { Location: path + '/' }); res.end(); return;
      } else if (!(await isFile(file)) && (await isFile(file + '.html'))) file += '.html';
      let status = 200;
      if (!(await isFile(file))) { status = 404; file = join(root, '404.html'); }
      const body = await readFile(file);
      res.writeHead(status, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', ok); });
  const p = server.address().port;
  return { url: `http://127.0.0.1:${p}`, port: p, close: () => new Promise((r) => server.close(r)) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = process.argv[2]; if (!dir) { console.error('usage: node tests/lib/serve.mjs <siteDir> [port]'); process.exit(2); }
  const s = await serve(dir, Number(process.argv[3] || 4091));
  console.log(`serving ${resolve(dir)} at ${s.url}  (Ctrl+C to stop)`);
}
