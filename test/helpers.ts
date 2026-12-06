import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function tmpDir(prefix = 'lulelo-test-') {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

export const DEMO = path.resolve(import.meta.dirname, '..', 'examples', 'demo');
export const BLOG_REV1 = path.join(DEMO, 'boutique-exemple', 'blog-template', 'revisions', '1');

export async function readManifest(dir: string) {
  return JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
}

/** Paquet minimal valide, à compléter par test. */
export function minimalPackage(over: Record<string, unknown> = {}) {
  return {
    schema_version: '1.0',
    review_id: 'p/b',
    revision: 1,
    created_at: '2026-12-06T10:00:00Z',
    project: { name: 'Projet test', platform: 'shopify' },
    source: { branch: 'feature/test' },
    agent: { id: 'test', name: 'Test' },
    change: { title: 'T', intent: 'I', summary: 'S', built: [], files: [] },
    demonstrations: [],
    checks: [],
    uncertainties: [],
    known_limits: [],
    ...over,
  };
}
