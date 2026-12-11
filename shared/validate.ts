// Validateur écrit à la main du contrat v1. Pas de dépendance.
// Retourne des erreurs actionnables (chemin JSON + message en français).

import { SCHEMA_MAJOR } from './types.ts';
import type { ReviewPackage, Decision, MergeReport, ValidationIssue } from './types.ts';

type Obj = Record<string, unknown>;

const CHECK_STATUS = ['passed', 'failed', 'not_run', 'needs_review'];
const CHECK_KIND = ['automatic', 'manual'];
const SEVERITY = ['high', 'medium', 'low', 'question'];
const FILE_STATUS = ['added', 'modified', 'deleted', 'renamed'];
const FB_RESP = ['resolved', 'open', 'declined'];
const DECISION = ['approved', 'changes_requested', 'rejected'];
const FB_SEV = ['required', 'suggested', 'question', 'answer'];
const POINT_OUTCOME = ['ok', 'feedback', 'skipped'];
const MERGE_STATUS = ['merged', 'refused'];

/** Nom de branche git acceptable comme cible de merge (sous-ensemble prudent de git check-ref-format). */
export function isBranchName(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9._/-]{1,200}$/.test(v) && !v.includes('..') && !v.startsWith('-')
    && !v.startsWith('/') && !v.endsWith('/') && !v.endsWith('.') && !v.endsWith('.lock') && !v.includes('//');
}

class Ctx {
  errors: ValidationIssue[] = [];
  warnings: ValidationIssue[] = [];
  err(path: string, message: string) { this.errors.push({ path, message }); }
  warn(path: string, message: string) { this.warnings.push({ path, message }); }

  obj(v: unknown, path: string, required = true): Obj | undefined {
    if (v === undefined) { if (required) this.err(path, 'champ obligatoire manquant'); return; }
    if (typeof v !== 'object' || v === null || Array.isArray(v)) { this.err(path, 'doit être un objet'); return; }
    return v as Obj;
  }
  str(o: Obj, key: string, path: string, required = true, max = 2000): string | undefined {
    const v = o[key];
    if (v === undefined || v === null) { if (required) this.err(`${path}.${key}`, 'champ obligatoire manquant'); return; }
    if (typeof v !== 'string') { this.err(`${path}.${key}`, 'doit être une chaîne'); return; }
    if (required && v.trim() === '') { this.err(`${path}.${key}`, 'ne doit pas être vide'); return; }
    if (v.length > max) this.err(`${path}.${key}`, `trop long (max ${max} caractères)`);
    return v;
  }
  oneOf(o: Obj, key: string, path: string, allowed: string[], required = true) {
    const v = this.str(o, key, path, required, 100);
    if (v !== undefined && !allowed.includes(v)) this.err(`${path}.${key}`, `valeur « ${v} » invalide, attendu : ${allowed.join(', ')}`);
    return v;
  }
  date(o: Obj, key: string, path: string, required = true) {
    const v = this.str(o, key, path, required, 64);
    if (v !== undefined && Number.isNaN(Date.parse(v))) this.err(`${path}.${key}`, 'date ISO 8601 invalide');
  }
  arr(v: unknown, path: string, required = true): unknown[] {
    if (v === undefined) { if (required) this.err(path, 'champ obligatoire manquant (tableau, éventuellement vide)'); return []; }
    if (!Array.isArray(v)) { this.err(path, 'doit être un tableau'); return []; }
    if (v.length > 500) { this.err(path, 'trop d\'éléments (max 500)'); return []; }
    return v;
  }
  relPath(o: Obj, key: string, path: string, required = true) {
    const v = this.str(o, key, path, required, 500);
    if (v === undefined) return;
    if (!isSafeRelative(v)) this.err(`${path}.${key}`, `chemin « ${v} » refusé : relatif au paquet uniquement, sans « .. » ni chemin absolu`);
  }
}

/** Vrai si p est un chemin relatif sans remontée ni racine. Le serveur revérifie avec realpath. */
export function isSafeRelative(p: string): boolean {
  if (p === '' || p.includes('\0') || p.includes('\\')) return false;
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return false;
  return !p.split('/').some((seg) => seg === '..' || seg === '');
}

function versionCheck(c: Ctx, o: Obj): boolean {
  const v = c.str(o, 'schema_version', '$', true, 20);
  if (v === undefined) return false;
  const m = /^(\d+)\.(\d+)$/.exec(v);
  if (!m) { c.err('$.schema_version', `format « ${v} » invalide, attendu MAJEUR.MINEUR (ex. 1.0)`); return false; }
  if (Number(m[1]) !== SCHEMA_MAJOR) {
    c.err('$.schema_version', `version majeure ${m[1]} non prise en charge (lulelo lit la version ${SCHEMA_MAJOR}.x). Mettre à jour lulelo ou republier le paquet en ${SCHEMA_MAJOR}.x.`);
    return false;
  }
  return true;
}

export function validatePackage(input: unknown): { ok: boolean; value?: ReviewPackage; errors: ValidationIssue[]; warnings: ValidationIssue[] } {
  const c = new Ctx();
  const o = c.obj(input, '$');
  if (!o) return { ok: false, errors: c.errors, warnings: c.warnings };
  if (!versionCheck(c, o)) return { ok: false, errors: c.errors, warnings: c.warnings };

  c.str(o, 'review_id', '$', true, 200);
  if (!Number.isInteger(o.revision) || (o.revision as number) < 1) c.err('$.revision', 'doit être un entier ≥ 1');
  c.date(o, 'created_at', '$');

  const project = c.obj(o.project, '$.project');
  if (project) { c.str(project, 'name', '$.project'); c.str(project, 'platform', '$.project', true, 100); c.str(project, 'root_label', '$.project', false); }

  const source = c.obj(o.source, '$.source');
  if (source) { c.str(source, 'branch', '$.source', true, 200); c.str(source, 'worktree', '$.source', false); c.str(source, 'commit', '$.source', false, 64);
    if (source.base !== undefined && !isBranchName(source.base)) c.err('$.source.base', 'nom de branche invalide'); }

  const agent = c.obj(o.agent, '$.agent');
  if (agent) { c.str(agent, 'id', '$.agent', true, 100); c.str(agent, 'name', '$.agent', true, 100); c.str(agent, 'run_id', '$.agent', false, 200); }

  const change = c.obj(o.change, '$.change');
  if (change) {
    c.str(change, 'title', '$.change', true, 200);
    c.str(change, 'intent', '$.change');
    c.str(change, 'summary', '$.change', true, 5000);
    c.arr(change.built, '$.change.built').forEach((b, i) => { if (typeof b !== 'string') c.err(`$.change.built[${i}]`, 'doit être une chaîne'); });
    c.arr(change.files, '$.change.files').forEach((f, i) => {
      const p = `$.change.files[${i}]`; const fo = c.obj(f, p); if (!fo) return;
      c.str(fo, 'path', p, true, 500); c.oneOf(fo, 'status', p, FILE_STATUS); c.relPath(fo, 'diff_ref', p, false);
    });
  }

  if (o.preview_url !== undefined) {
    if (typeof o.preview_url !== 'string' || !/^https?:\/\//i.test(o.preview_url)) c.err('$.preview_url', 'doit être une URL http(s)');
  }

  c.arr(o.demonstrations, '$.demonstrations').forEach((d, i) => {
    const p = `$.demonstrations[${i}]`; const dob = c.obj(d, p); if (!dob) return;
    c.oneOf(dob, 'type', p, ['screenshot']); c.relPath(dob, 'path', p); c.str(dob, 'caption', p, true, 300);
    if (dob.viewport !== undefined) {
      const vp = c.obj(dob.viewport, `${p}.viewport`);
      if (vp && (!Number.isInteger(vp.width) || !Number.isInteger(vp.height))) c.err(`${p}.viewport`, 'width et height entiers attendus');
    }
    if (dob.url !== undefined && (typeof dob.url !== 'string' || !/^https?:\/\//i.test(dob.url))) c.err(`${p}.url`, 'doit être une URL http(s)');
  });

  const ids = new Set<string>();
  c.arr(o.checks, '$.checks').forEach((ch, i) => {
    const p = `$.checks[${i}]`; const co = c.obj(ch, p); if (!co) return;
    const id = c.str(co, 'id', p, true, 100);
    if (id) { if (ids.has(id)) c.err(`${p}.id`, `identifiant « ${id} » en double`); ids.add(id); }
    c.str(co, 'label', p, true, 200); c.oneOf(co, 'kind', p, CHECK_KIND); const st = c.oneOf(co, 'status', p, CHECK_STATUS);
    c.str(co, 'command', p, false, 500); c.str(co, 'method', p, false, 500); c.str(co, 'summary', p, false, 2000);
    c.date(co, 'ran_at', p, false); c.relPath(co, 'evidence_ref', p, false); c.str(co, 'reverify', p, false, 500);
    if ((st === 'passed' || st === 'failed') && co.ran_at === undefined) c.warn(`${p}.ran_at`, 'contrôle exécuté sans horodatage');
    if (st === 'not_run' && co.ran_at !== undefined) c.warn(`${p}.ran_at`, 'contrôle non exécuté mais horodaté');
  });

  c.arr(o.uncertainties, '$.uncertainties').forEach((u, i) => {
    const p = `$.uncertainties[${i}]`; const uo = c.obj(u, p); if (!uo) return;
    c.oneOf(uo, 'severity', p, SEVERITY); c.str(uo, 'title', p, true, 200); c.str(uo, 'description', p, false); c.str(uo, 'reverify', p, false, 500);
  });
  c.arr(o.known_limits, '$.known_limits').forEach((k, i) => { if (typeof k !== 'string') c.err(`$.known_limits[${i}]`, 'doit être une chaîne'); });
  c.str(o, 'agent_notes', '$', false, 10000);

  if (o.changes_since_previous !== undefined) {
    const cs = c.obj(o.changes_since_previous, '$.changes_since_previous');
    if (cs) { c.str(cs, 'summary', '$.changes_since_previous'); c.arr(cs.items, '$.changes_since_previous.items'); }
  } else if (typeof o.revision === 'number' && o.revision > 1) {
    c.warn('$.changes_since_previous', 'révision > 1 sans récapitulatif des changements');
  }
  if (o.feedback_responses !== undefined) {
    c.arr(o.feedback_responses, '$.feedback_responses').forEach((r, i) => {
      const p = `$.feedback_responses[${i}]`; const ro = c.obj(r, p); if (!ro) return;
      c.str(ro, 'feedback_id', p, true, 100); c.oneOf(ro, 'status', p, FB_RESP); c.str(ro, 'note', p, false);
    });
  }

  const ok = c.errors.length === 0;
  return { ok, value: ok ? (o as unknown as ReviewPackage) : undefined, errors: c.errors, warnings: c.warnings };
}

export function validateDecision(input: unknown): { ok: boolean; value?: Decision; errors: ValidationIssue[] } {
  const c = new Ctx();
  const o = c.obj(input, '$');
  if (!o) return { ok: false, errors: c.errors };
  if (!versionCheck(c, o)) return { ok: false, errors: c.errors };
  c.str(o, 'review_id', '$', true, 200);
  if (!Number.isInteger(o.revision) || (o.revision as number) < 1) c.err('$.revision', 'doit être un entier ≥ 1');
  c.str(o, 'decision_id', '$', true, 100);
  c.oneOf(o, 'decision', '$', DECISION);
  c.date(o, 'created_at', '$');
  c.str(o, 'reviewer', '$', true, 100);
  c.str(o, 'comment', '$', false, 10000);
  c.arr(o.feedback, '$.feedback').forEach((f, i) => {
    const p = `$.feedback[${i}]`; const fo = c.obj(f, p); if (!fo) return;
    c.str(fo, 'id', p, true, 100); c.str(fo, 'text', p, true, 5000); c.oneOf(fo, 'severity', p, FB_SEV);
    c.str(fo, 'related_check_id', p, false, 100); c.str(fo, 'related_file', p, false, 500); c.str(fo, 'related_demonstration', p, false, 500);
    c.str(fo, 'related_point', p, false, 200);
  });
  if (o.points !== undefined) {
    const pts = c.arr(o.points, '$.points');
    if (pts.length > 200) c.err('$.points', 'max 200 points');
    pts.forEach((x, i) => {
      const p = `$.points[${i}]`; const po = c.obj(x, p); if (!po) return;
      c.str(po, 'ref', p, true, 200); c.str(po, 'label', p, true, 500); c.oneOf(po, 'outcome', p, POINT_OUTCOME);
    });
  }
  if (o.merge !== undefined) {
    const m = c.obj(o.merge, '$.merge');
    if (m && !isBranchName(m.target)) c.err('$.merge.target', 'nom de branche invalide');
    if (m && m.delete_branch !== undefined && typeof m.delete_branch !== 'boolean') c.err('$.merge.delete_branch', 'booléen attendu');
    if (o.decision !== 'approved') c.err('$.merge', 'un merge ne peut accompagner qu\'une approbation');
  }
  const ok = c.errors.length === 0;
  return { ok, value: ok ? (o as unknown as Decision) : undefined, errors: c.errors };
}

export function validateMergeReport(input: unknown): { ok: boolean; value?: MergeReport; errors: ValidationIssue[] } {
  const c = new Ctx();
  const o = c.obj(input, '$');
  if (!o) return { ok: false, errors: c.errors };
  if (!versionCheck(c, o)) return { ok: false, errors: c.errors };
  const id = c.str(o, 'decision_id', '$', true, 100);
  if (id !== undefined && !/^decision-\d{1,6}$/.test(id)) c.err('$.decision_id', 'format decision-NNN attendu');
  const status = c.oneOf(o, 'status', '$', MERGE_STATUS);
  if (!isBranchName(o.target)) c.err('$.target', 'nom de branche invalide');
  const commit = c.str(o, 'commit', '$', false, 64);
  if (commit !== undefined && !/^[0-9a-f]{4,64}$/.test(commit)) c.err('$.commit', 'identifiant de commit hexadécimal attendu');
  const reason = c.str(o, 'reason', '$', false, 2000);
  if (status === 'merged' && commit === undefined) c.err('$.commit', 'obligatoire quand le merge est fait');
  if (status === 'refused' && !reason?.trim()) c.err('$.reason', 'obligatoire quand le merge est refusé');
  if (o.branch_deleted !== undefined && typeof o.branch_deleted !== 'boolean') c.err('$.branch_deleted', 'booléen attendu');
  const kept = c.str(o, 'branch_kept_reason', '$', false, 2000);
  if (o.branch_deleted === true && kept !== undefined) c.err('$.branch_kept_reason', 'incompatible avec branch_deleted');
  if (status === 'refused' && o.branch_deleted === true) c.err('$.branch_deleted', 'pas de suppression sans merge réussi');
  c.date(o, 'reported_at', '$');
  c.str(o, 'agent', '$', false, 100);
  const ok = c.errors.length === 0;
  return { ok, value: ok ? (o as unknown as MergeReport) : undefined, errors: c.errors };
}
