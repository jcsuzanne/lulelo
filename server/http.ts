// Serveur local lulelo : API JSON en lecture + fichiers de l'interface.
// Écoute uniquement sur 127.0.0.1. Refuse les en-têtes Host inattendus (anti DNS rebinding).

import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteDevServer } from 'vite';
import { Store, resolveArtifact } from './store.ts';
import { publish, MAX_TOTAL } from './publish.ts';
import { installDemo, removeDemo, demoInstalled } from './demo.ts';
import { saveDecision, readHandoff, buildHandoff } from './decide.ts';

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

export interface ServerOptions { root: string; port: number; dev: boolean; reviewer: string }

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
  const allowedOrigins = new Set([...allowedHosts].map((h) => `http://${h}`));

  server.on('request', async (req, res) => {
    try {
      if (!allowedHosts.has(req.headers.host ?? '')) { res.writeHead(421).end('Host refusé'); return; }
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'no-referrer');
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'GET') { await api(url, res, store, opts); return; }
        if (req.method === 'POST') {
          // Écriture : même origine et JSON obligatoires (bloque les requêtes forgées par un autre site).
          if (!allowedOrigins.has(req.headers.origin ?? '')) { json(res, 403, { error: 'origine refusée' }); return; }
          if (!(req.headers['content-type'] ?? '').startsWith('application/json')) { json(res, 415, { error: 'JSON attendu' }); return; }
          await apiWrite(url, req, res, store, opts);
          return;
        }
        json(res, 405, { error: 'méthode non autorisée' });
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
    json(res, 200, { root: store.root, dev: opts.dev, version: '0.1.0', demo: await demoInstalled(store), reviewer: opts.reviewer, pid: process.pid });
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
  // /api/reviews/<p>/<b>/decisions/<id>[?download=1]
  if (parts[1] === 'reviews' && parts.length === 6 && parts[4] === 'decisions') {
    const d = (await store.getReview(parts[2], parts[3]))?.decisions.find((x) => x.decision_id === parts[5]);
    if (!d) { json(res, 404, { error: 'décision introuvable' }); return; }
    if (url.searchParams.has('download')) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${d.decision_id}.json"` });
      res.end(JSON.stringify(d, null, 2) + '\n');
    } else json(res, 200, d);
    return;
  }
  // /api/reviews/<p>/<b>/handoff/<decision-id>[?download=1] — régénéré si le fichier manque
  if (parts[1] === 'reviews' && parts.length === 6 && parts[4] === 'handoff') {
    const detail = await store.getReview(parts[2], parts[3]);
    const d = detail?.decisions.find((x) => x.decision_id === parts[5]);
    if (!detail || !d) { json(res, 404, { error: 'décision introuvable' }); return; }
    const dir = store.reviewDir(parts[2], parts[3])!;
    let md = await readHandoff(store, parts[2], parts[3], d.decision_id);
    const generated = md === null;
    md ??= buildHandoff(detail, d, {
      decisionFile: `${dir}/decisions/${d.decision_id}.json`, revisionDir: `${dir}/revisions/${d.revision}`, root: store.root,
    });
    if (url.searchParams.has('download')) {
      res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="handoff-${parts[3]}-${d.decision_id}.md"` });
      res.end(md);
    } else json(res, 200, { markdown: md, generated, path: generated ? null : `${dir}/handoff/${d.decision_id}.md`, decisionPath: `${dir}/decisions/${d.decision_id}.json` });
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

async function readJson(req: http.IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw Object.assign(new Error('requête trop volumineuse'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('JSON illisible'), { status: 400 }); }
}

async function apiWrite(url: URL, req: http.IncomingMessage, res: http.ServerResponse, store: Store, opts: ServerOptions) {
  const route = url.pathname;
  try {
    if (route === '/api/import') {
      const body = await readJson(req, Math.ceil(MAX_TOTAL * 1.4) + 4 * 1024 * 1024) as { manifest?: unknown; files?: Record<string, unknown> };
      const files = new Map<string, Buffer>();
      for (const [ref, b64] of Object.entries(body.files ?? {})) {
        if (typeof b64 === 'string') files.set(ref, Buffer.from(b64, 'base64'));
      }
      const r = await publish(store, { manifest: body.manifest, files });
      json(res, r.ok ? 201 : 422, r);
      return;
    }
    const m = /^\/api\/reviews\/([^/]+)\/([^/]+)\/decisions$/.exec(route);
    if (m) {
      const body = await readJson(req, 512 * 1024);
      const r = await saveDecision(store, decodeURIComponent(m[1]), decodeURIComponent(m[2]), body, opts.reviewer);
      json(res, r.ok ? 201 : 422, r);
      return;
    }
    if (route === '/api/demo/install') { await readJson(req, 1024); json(res, 200, await installDemo(store)); return; }
    if (route === '/api/demo/remove') { await readJson(req, 1024); json(res, 200, await removeDemo(store)); return; }
    json(res, 404, { error: 'route inconnue' });
  } catch (e) {
    const err = e as Error & { status?: number };
    json(res, err.status ?? 500, { error: err.status ? err.message : 'erreur interne' });
    if (!err.status) console.error(e);
  }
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
