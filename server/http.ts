// Serveur local lulelo : API JSON en lecture + fichiers de l'interface.
// Écoute uniquement sur 127.0.0.1. Refuse les en-têtes Host inattendus (anti DNS rebinding).

import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteDevServer } from 'vite';
import { Store, resolveArtifact } from './store.ts';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self' ws://127.0.0.1:* ws://localhost:*",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

export interface ServerOptions { root: string; port: number; dev: boolean }

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function startServer(opts: ServerOptions) {
  const store = new Store(opts.root);
  await fs.mkdir(store.root, { recursive: true });

  // En dev, Vite sert l'interface en middleware (HMR) sur le même port.
  let vite: ViteDevServer | null = null;
  const server = http.createServer();
  if (opts.dev) {
    const { createServer } = await import('vite');
    vite = await createServer({
      root: APP_DIR,
      server: { middlewareMode: true, hmr: { server } },
      appType: 'spa',
    });
  }

  const allowedHosts = new Set([`127.0.0.1:${opts.port}`, `localhost:${opts.port}`]);

  server.on('request', async (req, res) => {
    try {
      if (!allowedHosts.has(req.headers.host ?? '')) { res.writeHead(421).end('Host refusé'); return; }
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'no-referrer');
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET') { json(res, 405, { error: 'méthode non autorisée' }); return; }
        await api(url, res, store, opts);
        return;
      }

      if (!opts.dev) res.setHeader('content-security-policy', CSP);
      if (vite) { vite.middlewares(req, res, () => res.writeHead(404).end()); return; }
      await serveStatic(url.pathname, res);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) json(res, 500, { error: 'erreur interne' });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, '127.0.0.1', () => resolve());
  });
  return server;
}

async function api(url: URL, res: http.ServerResponse, store: Store, opts: ServerOptions) {
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); // ['api', ...]

  if (parts[1] === 'info' && parts.length === 2) {
    json(res, 200, { root: store.root, dev: opts.dev, version: '0.1.0' });
    return;
  }
  if (parts[1] === 'reviews' && parts.length === 2) {
    json(res, 200, await store.listReviews());
    return;
  }
  if (parts[1] === 'reviews' && parts.length === 4) {
    const d = await store.getReview(parts[2], parts[3]);
    if (!d) { json(res, 404, { error: 'revue introuvable' }); return; }
    json(res, 200, d);
    return;
  }
  // /api/artifact/<projet>/<branche>/<rev>?ref=artifacts/x.png
  if (parts[1] === 'artifact' && parts.length === 5) {
    const revDir = store.revisionDir(parts[2], parts[3], parts[4]);
    const ref = url.searchParams.get('ref') ?? '';
    if (!revDir) { json(res, 400, { error: 'paramètres invalides' }); return; }
    const r = await resolveArtifact(revDir, ref);
    if (!r.ok) { json(res, r.status, { error: r.reason }); return; }
    res.writeHead(200, {
      'content-type': r.mime,
      'content-length': r.size,
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; img-src 'self'; sandbox",
      'content-disposition': 'inline',
    });
    createReadStream(r.file).pipe(res);
    return;
  }
  json(res, 404, { error: 'route inconnue' });
}

async function serveStatic(pathname: string, res: http.ServerResponse) {
  const dist = path.join(APP_DIR, 'dist');
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(dist, '.' + rel);
  const inside = file.startsWith(dist + path.sep);
  let target = inside ? file : path.join(dist, 'index.html');
  try { if (!(await fs.stat(target)).isFile()) throw 0; } catch { target = path.join(dist, 'index.html'); }
  try { await fs.access(target); } catch {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end('Interface non construite : lancer `pnpm build` (ou `pnpm dev`).');
    return;
  }
  res.writeHead(200, { 'content-type': STATIC_TYPES[path.extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(res);
}
