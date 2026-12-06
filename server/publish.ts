// Publication d'un paquet dans le stockage : validation, placement, copie des seuls artefacts référencés.
// Point d'entrée unique pour la CLI (`lulelo publish <dossier>`) et l'import depuis l'interface.
// Ne remplace jamais une révision existante.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validatePackage, isSafeRelative } from '../shared/validate.ts';
import type { ValidationIssue } from '../shared/types.ts';
import { placement, referencedFiles, MAX_TOTAL } from '../shared/package.ts';
import { ARTIFACT_TYPES, MAX_ARTIFACT, type Store } from './store.ts';

export { MAX_TOTAL };

export interface PublishInput {
  manifest: unknown;
  /** Contenu des artefacts, par référence relative (ex. artifacts/x.png). */
  files: Map<string, Buffer>;
}

export interface PublishResult {
  ok: boolean;
  project?: string;
  branch?: string;
  revision?: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  copied: string[];
  missing: string[];
}

export async function publish(store: Store, input: PublishInput): Promise<PublishResult> {
  const res: PublishResult = { ok: false, errors: [], warnings: [], copied: [], missing: [] };
  const v = validatePackage(input.manifest);
  res.warnings.push(...v.warnings);
  if (!v.ok || !v.value) { res.errors.push(...v.errors); return res; }
  const pkg = v.value;

  const { project, branch } = placement(pkg);
  if (!project) res.errors.push({ path: '$.project', message: 'impossible de dériver un nom de dossier (renseigner project.root_label : lettres, chiffres, - . _)' });
  if (!branch) res.errors.push({ path: '$.source.branch', message: 'impossible de dériver un nom de dossier depuis la branche' });
  if (res.errors.length) return res;
  Object.assign(res, { project, branch, revision: pkg.revision });

  const reviewDir = path.join(store.root, project, branch);
  const revDir = path.join(reviewDir, 'revisions', String(pkg.revision));

  // Pas d'écrasement, cohérence avec l'historique.
  const existing = await store.getReview(project, branch);
  if (existing?.revisions.some((r) => r.n === pkg.revision)) {
    res.errors.push({ path: '$.revision', message: `la révision ${pkg.revision} existe déjà pour ${project}/${branch} : publier la révision ${Math.max(...existing.revisions.map((r) => r.n)) + 1}` });
    return res;
  }
  const otherId = existing?.revisions.map((r) => r.package?.review_id).find((id) => id && id !== pkg.review_id);
  if (otherId) {
    res.errors.push({ path: '$.review_id', message: `« ${pkg.review_id} » diffère de la revue existante « ${otherId} » à cet emplacement` });
    return res;
  }
  if (pkg.revision > 1 && !existing?.revisions.some((r) => r.n === pkg.revision - 1)) {
    res.warnings.push({ path: '$.revision', message: `révision ${pkg.revision - 1} absente : l'historique aura un trou` });
  }

  // Artefacts : seuls ceux référencés, types admis, tailles bornées.
  let total = 0;
  const toWrite: [string, Buffer][] = [];
  for (const ref of referencedFiles(pkg)) {
    if (!isSafeRelative(ref)) continue; // déjà refusé par la validation
    if (!ARTIFACT_TYPES[path.extname(ref).toLowerCase()]) {
      res.warnings.push({ path: ref, message: `type non admis (${path.extname(ref) || 'sans extension'}), fichier ignoré` });
      res.missing.push(ref);
      continue;
    }
    const buf = input.files.get(ref);
    if (!buf) { res.missing.push(ref); continue; }
    if (buf.length > MAX_ARTIFACT) { res.errors.push({ path: ref, message: 'fichier trop volumineux (max 15 Mo)' }); continue; }
    total += buf.length;
    toWrite.push([ref, buf]);
  }
  if (total > MAX_TOTAL) res.errors.push({ path: 'artifacts', message: 'paquet trop volumineux (max 60 Mo d\'artefacts)' });
  if (res.missing.length) res.warnings.push({ path: 'artifacts', message: `${res.missing.length} artefact(s) déclaré(s) mais non fourni(s) : ils apparaîtront comme absents` });
  if (res.errors.length) return res;

  // Écriture dans un dossier temporaire puis renommage : pas de révision à moitié écrite.
  const tmp = path.join(reviewDir, 'revisions', `.tmp-${randomUUID()}`);
  try {
    await fs.mkdir(tmp, { recursive: true });
    await fs.writeFile(path.join(tmp, 'manifest.json'), JSON.stringify(input.manifest, null, 2) + '\n');
    for (const [ref, buf] of toWrite) {
      const dest = path.join(tmp, ref);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, buf, { flag: 'wx' });
      res.copied.push(ref);
    }
    await fs.rename(tmp, revDir);
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true });
    const err = e as NodeJS.ErrnoException;
    res.errors.push({ path: revDir, message: err.code === 'ENOTEMPTY' || err.code === 'EEXIST' ? 'révision publiée en parallèle, réessayer' : err.message });
    return res;
  }
  res.ok = true;
  return res;
}

/** Lit un dossier de paquet (manifest.json + artefacts référencés) sans jamais en sortir. */
export async function readPackageDir(dir: string): Promise<{ input?: PublishInput; error?: string }> {
  let base: string;
  try { base = await fs.realpath(dir); } catch { return { error: `dossier introuvable : ${dir}` }; }
  let manifest: unknown;
  try {
    const raw = await fs.readFile(path.join(base, 'manifest.json'), 'utf8');
    manifest = JSON.parse(raw);
  } catch (e) {
    return { error: `manifest.json illisible dans ${dir} : ${(e as Error).message}` };
  }
  const files = new Map<string, Buffer>();
  const v = validatePackage(manifest);
  if (v.ok && v.value) {
    for (const ref of referencedFiles(v.value)) {
      if (!isSafeRelative(ref)) continue;
      try {
        const real = await fs.realpath(path.resolve(base, ref));
        if (!real.startsWith(base + path.sep)) continue; // lien symbolique sortant : ignoré
        const st = await fs.stat(real);
        if (!st.isFile() || st.size > MAX_ARTIFACT) continue;
        files.set(ref, await fs.readFile(real));
      } catch { /* absent : signalé par publish */ }
    }
  }
  return { input: { manifest, files } };
}
