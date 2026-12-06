// Règles de placement d'un paquet, partagées entre serveur et interface.
import type { ReviewPackage } from './types.ts';

/** Nom de dossier autorisé pour <projet> et <branche>. */
export const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Nom de dossier sûr : minuscules, sans accents, « / » → « -- ». Chaîne vide si impossible. */
export function slugify(input: string): string {
  const s = input
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\//g, '--')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/-{3,}/g, '--')
    .slice(0, 100)
    .replace(/[-.]+$/, '');
  return SEGMENT_RE.test(s) ? s : '';
}

export function placement(pkg: ReviewPackage) {
  return { project: slugify(pkg.project.root_label || pkg.project.name), branch: slugify(pkg.source.branch) };
}

/** Toutes les références d'artefacts déclarées par le paquet. */
export function referencedFiles(pkg: ReviewPackage): string[] {
  const refs = new Set<string>();
  pkg.demonstrations.forEach((d) => refs.add(d.path));
  pkg.checks.forEach((c) => c.evidence_ref && refs.add(c.evidence_ref));
  pkg.change.files.forEach((f) => f.diff_ref && refs.add(f.diff_ref));
  return [...refs];
}

/** Extensions d'artefacts admises (le serveur fixe le type MIME). */
export const ARTIFACT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt', '.log', '.md', '.diff', '.patch', '.json'];
export const MAX_ARTIFACT = 15 * 1024 * 1024;
export const MAX_TOTAL = 60 * 1024 * 1024;
