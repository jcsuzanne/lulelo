// Comptes rendus de merge. lulelo ne touche jamais à git : le reviewer demande un merge
// (décision approuvée avec merge.target), l'agent le fait dans le dépôt puis le rapporte ici.
//   <revue>/merges/<decision_id>.json   { decision_id, status: merged|refused, target, commit?, reason?, reported_at, agent? }

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { validateMergeReport } from '../shared/validate.ts';
import type { MergeReport, ValidationIssue } from '../shared/types.ts';
import type { Store } from './store.ts';

export async function readMerges(reviewDir: string): Promise<Record<string, MergeReport>> {
  const out: Record<string, MergeReport> = {};
  let files: string[] = [];
  try { files = (await fs.readdir(path.join(reviewDir, 'merges'))).filter((f) => /^decision-\d{1,6}\.json$/.test(f)); } catch { return out; }
  for (const f of files) {
    try {
      const res = validateMergeReport(JSON.parse(await fs.readFile(path.join(reviewDir, 'merges', f), 'utf8')));
      if (res.ok && res.value && `${res.value.decision_id}.json` === f) out[res.value.decision_id] = res.value;
    } catch { /* compte rendu illisible : ignoré */ }
  }
  return out;
}

export interface MergeReportRequest {
  decision_id: string;
  status: MergeReport['status'];
  target?: string;
  commit?: string;
  reason?: string;
  agent?: string;
  branch_deleted?: boolean;
  branch_kept_reason?: string;
}

/** Enregistre le compte rendu d'un merge demandé. Un nouveau compte rendu remplace le précédent (refus puis merge réussi). */
export async function saveMergeReport(store: Store, project: string, branch: string, req: MergeReportRequest):
  Promise<{ ok: boolean; errors: ValidationIssue[]; report?: MergeReport; file?: string }> {
  const dir = store.reviewDir(project, branch);
  const detail = await store.getReview(project, branch);
  if (!dir || !detail) return { ok: false, errors: [{ path: '$', message: 'revue introuvable' }] };
  const decision = detail.decisions.find((d) => d.decision_id === req.decision_id);
  if (!decision) return { ok: false, errors: [{ path: '$.decision_id', message: `décision ${req.decision_id} introuvable` }] };
  if (!decision.merge) return { ok: false, errors: [{ path: '$.decision_id', message: `la décision ${req.decision_id} ne demande pas de merge` }] };
  if ((req.branch_deleted || req.branch_kept_reason) && !decision.merge.delete_branch) {
    return { ok: false, errors: [{ path: '$.branch_deleted', message: `la décision ${req.decision_id} ne demande pas de supprimer la branche` }] };
  }

  const report: MergeReport = {
    schema_version: '1.0',
    decision_id: decision.decision_id,
    status: req.status,
    target: req.target ?? decision.merge.target,
    ...(req.commit ? { commit: req.commit } : {}),
    ...(req.reason?.trim() ? { reason: req.reason.trim() } : {}),
    ...(req.branch_deleted ? { branch_deleted: true } : {}),
    ...(req.branch_kept_reason?.trim() ? { branch_kept_reason: req.branch_kept_reason.trim() } : {}),
    reported_at: new Date().toISOString(),
    ...(req.agent ? { agent: req.agent.slice(0, 100) } : {}),
  };
  const v = validateMergeReport(report);
  if (!v.ok) return { ok: false, errors: v.errors };
  const mergeDir = path.join(dir, 'merges');
  await fs.mkdir(mergeDir, { recursive: true });
  const file = path.join(mergeDir, `${report.decision_id}.json`);
  await fs.writeFile(file, JSON.stringify(report, null, 2) + '\n');
  return { ok: true, errors: [], report, file };
}
