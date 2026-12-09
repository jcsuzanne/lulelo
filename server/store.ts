// Lecture du stockage ~/.ai-review/<projet>/<branche>/
//   revisions/<n>/manifest.json + artifacts/
//   decisions/<decision-id>.json
// Tout contenu lu ici est considéré comme non fiable.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { validatePackage, validateDecision, isSafeRelative } from '../shared/validate.ts';
import type {
  ArtifactInfo, Decision, MergeReport, ReviewDetail, ReviewPackage, ReviewStatus, ReviewSummary, RevisionEntry,
} from '../shared/types.ts';

import { SEGMENT_RE, MAX_ARTIFACT } from '../shared/package.ts';
import { readAgentState } from './agent.ts';
import { readMerges } from './merge.ts';
export { SEGMENT_RE, MAX_ARTIFACT };
const MAX_MANIFEST = 2 * 1024 * 1024;

export const ARTIFACT_TYPES: Record<string, { mime: string; kind: 'image' | 'text' }> = {
  '.png': { mime: 'image/png', kind: 'image' },
  '.jpg': { mime: 'image/jpeg', kind: 'image' },
  '.jpeg': { mime: 'image/jpeg', kind: 'image' },
  '.webp': { mime: 'image/webp', kind: 'image' },
  '.gif': { mime: 'image/gif', kind: 'image' },
  '.txt': { mime: 'text/plain; charset=utf-8', kind: 'text' },
  '.log': { mime: 'text/plain; charset=utf-8', kind: 'text' },
  '.md': { mime: 'text/plain; charset=utf-8', kind: 'text' },
  '.diff': { mime: 'text/plain; charset=utf-8', kind: 'text' },
  '.patch': { mime: 'text/plain; charset=utf-8', kind: 'text' },
  '.json': { mime: 'text/plain; charset=utf-8', kind: 'text' },
};

export class Store {
  root: string;
  constructor(root: string) { this.root = path.resolve(root); }

  private async dirs(p: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(p, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory() && SEGMENT_RE.test(e.name)).map((e) => e.name).sort();
    } catch { return []; }
  }

  reviewDir(project: string, branch: string): string | null {
    if (!SEGMENT_RE.test(project) || !SEGMENT_RE.test(branch)) return null;
    return path.join(this.root, project, branch);
  }

  async listReviews(): Promise<ReviewSummary[]> {
    const out: ReviewSummary[] = [];
    for (const project of await this.dirs(this.root)) {
      for (const branch of await this.dirs(path.join(this.root, project))) {
        const detail = await this.getReview(project, branch);
        if (!detail || detail.revisions.length === 0) continue;
        out.push(summarize(detail));
      }
    }
    return out.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  async getReview(project: string, branch: string): Promise<ReviewDetail | null> {
    const dir = this.reviewDir(project, branch);
    if (!dir) return null;
    try { await fs.access(dir); } catch { return null; }

    const revNames = (await this.dirs(path.join(dir, 'revisions'))).filter((n) => /^\d{1,4}$/.test(n));
    const revisions: RevisionEntry[] = [];
    for (const name of revNames.map(Number).sort((a, b) => a - b)) {
      revisions.push(await this.readRevision(dir, name));
    }
    const ids = new Set(revisions.map((r) => r.package?.review_id).filter(Boolean));
    if (ids.size > 1) {
      for (const r of revisions) (r.warnings ??= []).push({ path: '$.review_id', message: `review_id différent selon les révisions (${[...ids].join(', ')})` });
    }

    const { decisions, decisionErrors } = await this.readDecisions(dir);
    const agent = await readAgentState(dir);
    const merges = await readMerges(dir);
    return { project, branch, revisions, decisions, decisionErrors, status: deriveStatus(revisions, decisions, merges), agent, merges };
  }

  private async readRevision(dir: string, n: number): Promise<RevisionEntry> {
    const revDir = path.join(dir, 'revisions', String(n));
    const file = path.join(revDir, 'manifest.json');
    let raw: string;
    try {
      const st = await fs.stat(file);
      if (st.size > MAX_MANIFEST) return { n, errors: [{ path: 'manifest.json', message: 'fichier trop volumineux (max 2 Mo)' }] };
      raw = await fs.readFile(file, 'utf8');
    } catch {
      return { n, errors: [{ path: 'manifest.json', message: `introuvable dans revisions/${n}/` }] };
    }
    let json: unknown;
    try { json = JSON.parse(raw); } catch (e) {
      return { n, errors: [{ path: 'manifest.json', message: `JSON illisible : ${(e as Error).message}` }] };
    }
    const res = validatePackage(json);
    if (!res.ok || !res.value) return { n, errors: res.errors, warnings: res.warnings };
    const pkg = res.value;
    const warnings = [...res.warnings];
    if (pkg.revision !== n) return { n, errors: [{ path: '$.revision', message: `vaut ${pkg.revision} mais le dossier est revisions/${n}` }] };
    return { n, package: pkg, warnings, artifacts: await this.inspectArtifacts(revDir, pkg) };
  }

  /** Vérifie chaque référence d'artefact sans la lire. */
  private async inspectArtifacts(revDir: string, pkg: ReviewPackage): Promise<Record<string, ArtifactInfo>> {
    const refs = new Set<string>();
    pkg.demonstrations.forEach((d) => refs.add(d.path));
    pkg.checks.forEach((c) => c.evidence_ref && refs.add(c.evidence_ref));
    pkg.change.files.forEach((f) => f.diff_ref && refs.add(f.diff_ref));
    const out: Record<string, ArtifactInfo> = {};
    for (const ref of refs) {
      const r = await resolveArtifact(revDir, ref);
      out[ref] = r.ok ? { ref, ok: true, kind: r.kind, bytes: r.size } : { ref, ok: false, reason: r.reason };
    }
    return out;
  }

  private async readDecisions(dir: string) {
    const decisions: Decision[] = [];
    const decisionErrors: { file: string; message: string }[] = [];
    let files: string[] = [];
    try { files = (await fs.readdir(path.join(dir, 'decisions'))).filter((f) => f.endsWith('.json') && SEGMENT_RE.test(f)); } catch { /* aucun */ }
    for (const f of files) {
      try {
        const raw = await fs.readFile(path.join(dir, 'decisions', f), 'utf8');
        const res = validateDecision(JSON.parse(raw));
        if (res.ok && res.value) decisions.push(res.value);
        else decisionErrors.push({ file: f, message: res.errors.map((e) => `${e.path} : ${e.message}`).join(' · ') });
      } catch (e) { decisionErrors.push({ file: f, message: (e as Error).message }); }
    }
    decisions.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { decisions, decisionErrors };
  }

  /** Chemin de révision pour servir un artefact. */
  revisionDir(project: string, branch: string, rev: string): string | null {
    const dir = this.reviewDir(project, branch);
    if (!dir || !/^\d{1,4}$/.test(rev)) return null;
    return path.join(dir, 'revisions', rev);
  }
}

/**
 * Résout une référence d'artefact en la confinant au dossier de révision.
 * Refuse : chemins absolus, « .. », liens symboliques sortants, types non admis, fichiers trop gros.
 */
export async function resolveArtifact(revDir: string, ref: string):
  Promise<{ ok: true; file: string; mime: string; kind: 'image' | 'text'; size: number } | { ok: false; reason: string; status: number }> {
  if (!isSafeRelative(ref)) return { ok: false, reason: 'chemin refusé (hors du paquet)', status: 400 };
  const type = ARTIFACT_TYPES[path.extname(ref).toLowerCase()];
  if (!type) return { ok: false, reason: `type de fichier non admis (${path.extname(ref) || 'sans extension'})`, status: 415 };
  let base: string, real: string;
  try { base = await fs.realpath(revDir); } catch { return { ok: false, reason: 'révision introuvable', status: 404 }; }
  try { real = await fs.realpath(path.resolve(base, ref)); } catch { return { ok: false, reason: 'fichier introuvable', status: 404 }; }
  if (!real.startsWith(base + path.sep)) return { ok: false, reason: 'chemin refusé (sort du paquet)', status: 403 };
  const st = await fs.stat(real);
  if (!st.isFile()) return { ok: false, reason: 'pas un fichier', status: 400 };
  if (st.size > MAX_ARTIFACT) return { ok: false, reason: 'fichier trop volumineux (max 15 Mo)', status: 413 };
  return { ok: true, file: real, mime: type.mime, kind: type.kind, size: st.size };
}

export function deriveStatus(revisions: RevisionEntry[], decisions: Decision[], merges: Record<string, MergeReport> = {}): ReviewStatus {
  const latest = revisions.at(-1)?.n;
  if (latest === undefined) return 'to_review';
  const last = decisions.filter((d) => d.revision === latest).at(-1);
  if (last?.decision === 'approved' && merges[last.decision_id]?.status === 'merged') return 'merged';
  return last?.decision ?? 'to_review';
}

function summarize(d: ReviewDetail): ReviewSummary {
  const latest = d.revisions.at(-1)!;
  const lastValid = [...d.revisions].reverse().find((r) => r.package)?.package;
  const pkg = latest.package;
  const checks = pkg?.checks ?? [];
  return {
    project: d.project,
    branch: d.branch,
    title: lastValid?.change.title ?? `${d.project} / ${d.branch}`,
    projectName: lastValid?.project.name ?? d.project,
    platform: lastValid?.project.platform ?? '',
    agent: lastValid?.agent.name ?? '',
    latestRevision: latest.n,
    createdAt: pkg?.created_at ?? lastValid?.created_at ?? '',
    status: d.status,
    counts: {
      failed: checks.filter((c) => c.status === 'failed').length,
      not_run: checks.filter((c) => c.status === 'not_run').length,
      needs_review: checks.filter((c) => c.status === 'needs_review').length,
    },
    invalid: pkg ? undefined : (latest.errors?.[0]?.message ?? 'paquet invalide'),
    agentWaiting: d.agent.waiting?.revision === latest.n && d.status === 'to_review' ? true : undefined,
    ...(() => {
      const last = d.decisions.filter((x) => x.revision === latest.n).at(-1);
      const merged = last ? d.merges[last.decision_id] : undefined;
      return {
        decidedAt: last?.created_at,
        mergedInto: merged?.status === 'merged' ? merged.target : undefined,
      };
    })(),
  };
}
