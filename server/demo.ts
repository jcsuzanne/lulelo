// Jeu de démonstration : installé dans la racine via le pipeline de publication, retirable.
// Chaque projet de démo porte un marqueur `.lulelo-demo` ; seul ce marqueur autorise la suppression.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publish, readPackageDir } from './publish.ts';
import { SEGMENT_RE, type Store } from './store.ts';

export const DEMO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'demo');
const MARKER = '.lulelo-demo';

async function subdirs(p: string) {
  try { return (await fs.readdir(p, { withFileTypes: true })).filter((e) => e.isDirectory() && SEGMENT_RE.test(e.name)).map((e) => e.name).sort(); }
  catch { return []; }
}

export async function installDemo(store: Store): Promise<{ installed: string[]; skipped: string[] }> {
  if (path.resolve(store.root) === DEMO_DIR) return { installed: [], skipped: ['la racine est déjà le dossier de démo'] };
  const installed: string[] = [];
  const skipped: string[] = [];
  for (const project of await subdirs(DEMO_DIR)) {
    const projDir = path.join(store.root, project);
    try { await fs.access(projDir); skipped.push(`${project} (existe déjà)`); continue; } catch { /* absent : on installe */ }
    await fs.mkdir(projDir, { recursive: true });
    await fs.writeFile(path.join(projDir, MARKER), 'Projet de démonstration lulelo. Supprimable depuis l\'interface.\n');
    for (const branch of await subdirs(path.join(DEMO_DIR, project))) {
      const src = path.join(DEMO_DIR, project, branch);
      for (const rev of (await subdirs(path.join(src, 'revisions'))).map(Number).sort((a, b) => a - b)) {
        const revSrc = path.join(src, 'revisions', String(rev));
        const { input } = await readPackageDir(revSrc);
        const r = input ? await publish(store, input) : null;
        if (!r?.ok) {
          // Exemple volontairement invalide : copié tel quel pour montrer l'erreur dans l'interface.
          await fs.cp(revSrc, path.join(projDir, branch, 'revisions', String(rev)), { recursive: true });
        }
      }
      try { await fs.cp(path.join(src, 'decisions'), path.join(projDir, branch, 'decisions'), { recursive: true }); } catch { /* pas de décisions */ }
    }
    installed.push(project);
  }
  return { installed, skipped };
}

export async function removeDemo(store: Store): Promise<{ removed: string[] }> {
  const removed: string[] = [];
  for (const project of await subdirs(store.root)) {
    const dir = path.join(store.root, project);
    try { await fs.access(path.join(dir, MARKER)); } catch { continue; }
    await fs.rm(dir, { recursive: true, force: true });
    removed.push(project);
  }
  return { removed };
}

export async function demoInstalled(store: Store): Promise<boolean> {
  for (const project of await subdirs(store.root)) {
    try { await fs.access(path.join(store.root, project, MARKER)); return true; } catch { /* suivant */ }
  }
  return false;
}
