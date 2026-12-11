// Décisions du reviewer : enregistrement versionné + handoff Markdown pour l'agent.
// Une décision est consultative : rien n'est mergé, commité ni déployé.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { validateDecision, isBranchName } from '../shared/validate.ts';
import type { Decision, DecisionValue, FeedbackItem, PointOutcome, ReviewDetail, ReviewPackage, ValidationIssue } from '../shared/types.ts';
import { reviewPoints } from '../shared/points.ts';
import type { Store } from './store.ts';

export interface DecisionRequest {
  revision: number;
  decision: DecisionValue;
  comment?: string;
  feedback: Omit<FeedbackItem, 'id'>[];
  /** Approbation + demande de merge vers cette branche (fait par l'agent, jamais par lulelo), puis suppression éventuelle de la branche. */
  merge?: { target: string; delete_branch?: boolean };
  /** Sort de chaque point signalé ; le libellé est recalculé ici depuis la révision. */
  points?: { ref: string; outcome: PointOutcome }[];
}

const DECISIONS = ['approved', 'changes_requested', 'rejected'];
const SEVERITIES = ['required', 'suggested', 'question', 'answer'];
const OUTCOMES = ['ok', 'feedback', 'skipped'];
const pad = (n: number) => String(n).padStart(3, '0');

function check(req: unknown, detail: ReviewDetail): { errors: ValidationIssue[]; pkg?: ReviewPackage; body?: DecisionRequest } {
  const errors: ValidationIssue[] = [];
  const r = req as Partial<DecisionRequest> | null;
  if (!r || typeof r !== 'object') return { errors: [{ path: '$', message: 'corps invalide' }] };
  if (!DECISIONS.includes(r.decision as string)) errors.push({ path: '$.decision', message: 'approved, changes_requested ou rejected attendu' });

  const latest = detail.revisions.at(-1);
  if (r.revision !== latest?.n) errors.push({ path: '$.revision', message: `seule la dernière révision (rev ${latest?.n}) peut recevoir une décision` });
  const pkg = latest?.package;
  if (!pkg) errors.push({ path: '$.revision', message: 'la révision est invalide : impossible de décider sur un paquet illisible' });

  const packageOf = (n: number) => detail.revisions.find((x) => x.n === n)?.package;
  const points = pkg ? reviewPoints(pkg, detail.decisions, packageOf) : [];
  const pointLabel = new Map(points.map((x) => [x.ref, x.label]));
  const comment = typeof r.comment === 'string' ? r.comment.trim() : '';
  if (comment.length > 10000) errors.push({ path: '$.comment', message: 'trop long (max 10 000 caractères)' });
  const fb = Array.isArray(r.feedback) ? r.feedback : [];
  if (fb.length > 50) errors.push({ path: '$.feedback', message: 'max 50 demandes' });
  fb.forEach((f, i) => {
    const p = `$.feedback[${i}]`;
    if (typeof f?.text !== 'string' || !f.text.trim()) errors.push({ path: `${p}.text`, message: 'texte vide' });
    else if (f.text.length > 5000) errors.push({ path: `${p}.text`, message: 'trop long' });
    if (!SEVERITIES.includes(f?.severity)) errors.push({ path: `${p}.severity`, message: 'required, suggested, question ou answer attendu' });
    if (pkg) {
      if (f.related_check_id && !pkg.checks.some((c) => c.id === f.related_check_id)) errors.push({ path: `${p}.related_check_id`, message: 'preuve inconnue dans cette révision' });
      if (f.related_demonstration && !pkg.demonstrations.some((d) => d.path === f.related_demonstration)) errors.push({ path: `${p}.related_demonstration`, message: 'capture inconnue dans cette révision' });
      if (f.related_file && !pkg.change.files.some((x) => x.path === f.related_file)) errors.push({ path: `${p}.related_file`, message: 'fichier inconnu dans cette révision' });
      if (f.related_point && !pointLabel.has(f.related_point)) errors.push({ path: `${p}.related_point`, message: 'point inconnu dans cette révision' });
    }
  });
  const pts = Array.isArray(r.points) ? r.points : [];
  if (r.points !== undefined && !Array.isArray(r.points)) errors.push({ path: '$.points', message: 'liste attendue' });
  pts.forEach((x, i) => {
    if (!pointLabel.has(x?.ref)) errors.push({ path: `$.points[${i}].ref`, message: 'point inconnu dans cette révision' });
    if (!OUTCOMES.includes(x?.outcome)) errors.push({ path: `$.points[${i}].outcome`, message: 'ok, feedback ou skipped attendu' });
  });
  if (r.decision === 'changes_requested' && fb.length === 0) errors.push({ path: '$.feedback', message: 'au moins une demande précise pour « demander des modifications »' });
  if (r.decision === 'rejected' && !comment) errors.push({ path: '$.comment', message: 'indiquer la raison du refus' });
  if (r.merge !== undefined) {
    if (r.decision !== 'approved') errors.push({ path: '$.merge', message: 'un merge ne peut accompagner qu\'une approbation' });
    if (!isBranchName(r.merge?.target)) errors.push({ path: '$.merge.target', message: 'nom de branche cible invalide' });
    else if (pkg && r.merge.target === pkg.source.branch) errors.push({ path: '$.merge.target', message: 'la cible doit être différente de la branche revue' });
    if (r.merge && r.merge.delete_branch !== undefined && typeof r.merge.delete_branch !== 'boolean') errors.push({ path: '$.merge.delete_branch', message: 'booléen attendu' });
  }

  if (errors.length) return { errors };
  return {
    errors,
    pkg,
    body: {
      revision: r.revision!,
      decision: r.decision!,
      comment: comment || undefined,
      feedback: fb.map((f) => ({
        text: f.text.trim(),
        severity: f.severity,
        ...(f.related_check_id ? { related_check_id: f.related_check_id } : {}),
        ...(f.related_demonstration ? { related_demonstration: f.related_demonstration } : {}),
        ...(f.related_file ? { related_file: f.related_file } : {}),
        ...(f.related_point ? { related_point: f.related_point } : {}),
      })),
      ...(pts.length ? { points: pts.map((x) => ({ ref: x.ref, outcome: x.outcome })) } : {}),
      ...(r.merge ? { merge: { target: r.merge.target, ...(r.merge.delete_branch ? { delete_branch: true } : {}) } } : {}),
    },
  };
}

export async function saveDecision(store: Store, project: string, branch: string, req: unknown, reviewer: string):
  Promise<{ ok: boolean; errors: ValidationIssue[]; decision?: Decision; handoff?: string; files?: { decision: string; handoff: string } }> {
  const dir = store.reviewDir(project, branch);
  const detail = await store.getReview(project, branch);
  if (!dir || !detail) return { ok: false, errors: [{ path: '$', message: 'revue introuvable' }] };

  const { errors, pkg, body } = check(req, detail);
  if (!body || !pkg) return { ok: false, errors };

  // Identifiants séquentiels sur toute la revue : l'agent y répond via feedback_responses.
  const decDir = path.join(dir, 'decisions');
  await fs.mkdir(decDir, { recursive: true });
  const existing = (await fs.readdir(decDir)).map((f) => /^decision-(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number);
  const allFb = detail.decisions.flatMap((d) => d.feedback.map((f) => Number(/^fb-(\d+)$/.exec(f.id)?.[1] ?? 0)));
  let fbNext = Math.max(0, ...allFb) + 1;

  const decision: Decision = {
    schema_version: '1.0',
    review_id: pkg.review_id,
    revision: body.revision,
    decision_id: `decision-${pad(Math.max(0, ...existing) + 1)}`,
    decision: body.decision,
    created_at: new Date().toISOString(),
    reviewer,
    ...(body.comment ? { comment: body.comment } : {}),
    feedback: body.feedback.map((f) => ({ id: `fb-${pad(fbNext++)}`, ...f })),
    ...(body.merge ? { merge: body.merge } : {}),
    ...(body.points ? { points: body.points.map((x) => ({ ref: x.ref, label: reviewPoints(pkg, detail.decisions).find((p) => p.ref === x.ref)!.label, outcome: x.outcome })) } : {}),
  };
  const v = validateDecision(decision);
  if (!v.ok) return { ok: false, errors: v.errors };

  const decisionFile = path.join(decDir, `${decision.decision_id}.json`);
  const handoffDir = path.join(dir, 'handoff');
  const handoffFile = path.join(handoffDir, `${decision.decision_id}.md`);
  const handoff = buildHandoff({ ...detail, decisions: [...detail.decisions, decision] }, decision, { decisionFile, revisionDir: path.join(dir, 'revisions', String(decision.revision)), root: store.root });

  try {
    await fs.writeFile(decisionFile, JSON.stringify(decision, null, 2) + '\n', { flag: 'wx' });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return { ok: false, errors: [{ path: '$', message: 'décision enregistrée en parallèle, réessayer' }] };
    throw e;
  }
  await fs.mkdir(handoffDir, { recursive: true });
  await fs.writeFile(handoffFile, handoff);
  return { ok: true, errors: [], decision, handoff, files: { decision: decisionFile, handoff: handoffFile } };
}

const SEV = { required: 'requis', suggested: 'souhaité', question: 'question', answer: 'réponse à ta question' } as const;
const STATUS = { passed: '✓ réussi', failed: '✗ échec', needs_review: '◉ à vérifier', not_run: '◌ non exécuté' } as const;
const DEC = { approved: 'Approuvée', changes_requested: 'Modifications demandées', rejected: 'Refusée' } as const;

/** Procédure de merge confiée à l'agent : garde-fous, avance rapide locale, compte rendu. */
function mergeSteps(pkg: ReviewPackage, d: Decision, review: { project: string; branch: string }): string[] {
  const target = d.merge!.target;
  const br = pkg.source.branch;
  const commit = pkg.source.commit;
  const report = (s: string) => `lulelo merge-report ${review.project} ${review.branch} --decision ${d.decision_id} ${s} --json`;
  return [
    `## Merge demandé : \`${br}\` → \`${target}\`${d.merge!.delete_branch ? ', puis suppression de la branche' : ''}`, '',
    'Avance rapide **locale** uniquement : pas de push, pas de déploiement, pas de commit de merge, pas de rebase. lulelo ne touche pas au dépôt : c\'est à toi de le faire, dans le dossier du projet.', '',
    'Garde-fous (le premier qui échoue arrête tout → compte rendu `refused` avec la raison) :',
    `1. La tête de \`${br}\` est le commit approuvé${commit ? ` \`${commit}\`` : ' (source.commit absent : comparer au dernier commit publié)'} : \`git rev-parse ${br}\`. Un commit ajouté après la revue n'a pas été relu.`,
    '2. Arbre de travail propre : `git status --porcelain` vide.',
    `3. Avance rapide possible : \`git merge-base --is-ancestor ${target} ${br}\` (sinon \`${target}\` a avancé : ne pas créer de merge).`,
    '',
    'Merge :',
    `- Si la branche courante est \`${target}\` : \`git merge --ff-only ${br}\`.`,
    `- Sinon : \`git fetch . ${br}:${target}\` (avance \`${target}\` sans changer de branche : les fichiers servis par un serveur de dev ne bougent pas). Si \`${target}\` est extraite dans un autre worktree, y faire \`git merge --ff-only ${br}\`.`,
    '',
    ...(d.merge!.delete_branch ? [
      `Puis, **seulement si le merge a réussi**, supprimer la branche locale \`${br}\` :`,
      `- Si c'est la branche courante : \`git switch ${target}\` d'abord (même commit après l'avance rapide : aucun fichier ne change).`,
      `- \`git branch -d ${br}\` — jamais \`-D\` : git refuse si la branche n'est pas intégrée, c'est un garde-fou de plus. Branche distante non touchée.`,
      '- Si elle est extraite dans un autre worktree, ou si git refuse : la garder et dire pourquoi dans le compte rendu.',
      '',
    ] : []),
    'Compte rendu (obligatoire, affiché dans lulelo) :',
    `- Réussi : \`${report(`--status merged --commit $(git rev-parse --short ${target})${d.merge!.delete_branch ? ' --branch-deleted' : ''}`)}\``,
    ...(d.merge!.delete_branch ? [`- Réussi, branche gardée : \`${report(`--status merged --commit <sha> --branch-kept "<raison>"`)}\``] : []),
    `- Refusé : \`${report('--status refused --reason "<garde-fou non respecté>"')}\``,
    '',
  ];
}

/** Handoff Markdown lisible par un agent (et par un humain). */
export function buildHandoff(detail: ReviewDetail, d: Decision, paths: { decisionFile: string; revisionDir: string; root: string }): string {
  const pkg = detail.revisions.find((r) => r.n === d.revision)?.package;
  if (!pkg) return '';
  const L: string[] = [];
  const next = d.revision + 1;

  L.push(`# Reprise lulelo — ${pkg.change.title}`, '');
  L.push(`- review_id : \`${pkg.review_id}\``);
  L.push(`- Révision examinée : ${d.revision} · décision \`${d.decision_id}\` du ${d.created_at} (${d.reviewer})`);
  L.push(`- Projet : ${pkg.project.name} (${pkg.project.platform}) · branche \`${pkg.source.branch}\`${pkg.source.worktree ? ` · worktree \`${pkg.source.worktree}\`` : ''}`);
  L.push('', `## Décision : ${DEC[d.decision]}`, '');
  if (d.comment) L.push(...d.comment.split('\n').map((l) => `> ${l}`), '');

  const describeLinks = (f: FeedbackItem) => {
    const out: string[] = [];
    if (f.related_check_id) {
      const c = pkg.checks.find((x) => x.id === f.related_check_id);
      out.push(`preuve « ${c?.label ?? f.related_check_id} » (\`${f.related_check_id}\`)${c ? ` — ${STATUS[c.status]}${c.summary ? ` : ${c.summary}` : ''}` : ''}`);
    }
    if (f.related_demonstration) out.push(`capture \`${f.related_demonstration}\``);
    if (f.related_file) out.push(`fichier \`${f.related_file}\``);
    if (f.related_point?.startsWith('unc:')) {
      const u = pkg.uncertainties[Number(f.related_point.slice(4))];
      if (u) out.push(`${u.severity === 'question' ? 'ta question' : 'incertitude signalée'} « ${u.title} »`);
    }
    if (f.related_point?.startsWith('fb:')) out.push(`reprend la demande \`${f.related_point.slice(3)}\` (rouverte : la réponse ne convient pas)`);
    return out;
  };

  // Ce que le reviewer a fait des points signalés.
  const pointsBlock = () => {
    const ok = d.points?.filter((x) => x.outcome === 'ok') ?? [];
    const skipped = d.points?.filter((x) => x.outcome === 'skipped') ?? [];
    if (!ok.length && !skipped.length) return;
    L.push('## Points signalés', '');
    if (ok.length) {
      L.push('Validés par le reviewer (ne pas y revenir) :'); ok.forEach((x) => L.push(`- ${x.label}`));
      if (d.decision === 'changes_requested') L.push('', 'Ils resteront validés à la révision suivante tant qu\'ils ne changent pas. Si tes corrections touchent l\'un d\'eux (rendu, comportement vérifié), ajoute `"reverify": "<raison>"` à l\'incertitude ou la preuve correspondante pour que le reviewer le revoie.');
      L.push('');
    }
    if (skipped.length) {
      L.push(d.decision === 'approved' ? 'Non examinés (approuvé sans les traiter) :' : 'Non examinés par le reviewer (ne rien supposer) :');
      skipped.forEach((x) => L.push(`- ${x.label}`)); L.push('');
    }
  };

  if (d.decision === 'approved') {
    L.push(d.merge
      ? 'Aucune correction requise. Le reviewer approuve et demande le merge ci-dessous. lulelo n\'a rien mergé lui-même.'
      : 'Aucune correction requise. La revue est approuvée localement : rien n\'a été mergé, commité ni déployé par lulelo.', '');
    if (d.merge) L.push(...mergeSteps(pkg, d, detail));
    if (d.feedback.length) {
      L.push('### Remarques facultatives', '');
      d.feedback.forEach((f) => {
        L.push(`- [${SEV[f.severity]}] ${f.text} (\`${f.id}\`)`);
        describeLinks(f).forEach((l) => L.push(`  - ↳ ${l}`));
      });
      L.push('');
    }
    pointsBlock();
    L.push(`Fichier de décision : \`${paths.decisionFile}\``, '');
    return L.join('\n');
  }

  if (d.decision === 'rejected') {
    L.push('Cette approche est refusée. Ne pas la poursuivre ni publier de nouvelle révision sans nouvelle consigne de l\'utilisateur.', '');
  }

  if (d.feedback.length) {
    L.push('## Demandes', '');
    d.feedback.forEach((f, i) => {
      L.push(`${i + 1}. [${SEV[f.severity]}] ${f.text} — \`${f.id}\``);
      describeLinks(f).forEach((l) => L.push(`   - ↳ ${l}`));
    });
    L.push('');
  }

  pointsBlock();

  // Demandes de décisions antérieures restées ouvertes ou sans réponse.
  const responded = new Map<string, string>();
  for (const r of detail.revisions) for (const fr of r.package?.feedback_responses ?? []) responded.set(fr.feedback_id, fr.status);
  const previous = detail.decisions
    .filter((x) => x.decision_id !== d.decision_id && x.revision < d.revision)
    .flatMap((x) => x.feedback.map((f) => ({ ...f, rev: x.revision })))
    .filter((f) => f.severity !== 'question' && f.severity !== 'answer' && responded.get(f.id) !== 'resolved' && responded.get(f.id) !== 'declined')
    // Validée par le reviewer, ou déjà rouverte dans une demande ci-dessus.
    .filter((f) => !d.points?.some((x) => x.ref === `fb:${f.id}` && x.outcome === 'ok') && !d.feedback.some((x) => x.related_point === `fb:${f.id}`));
  if (previous.length) {
    L.push('## Demandes précédentes encore ouvertes', '');
    previous.forEach((f) => L.push(`- [${SEV[f.severity]}] ${f.text} — \`${f.id}\` (rev ${f.rev}, ${responded.get(f.id) === 'open' ? 'marquée ouverte' : 'sans réponse'})`));
    L.push('');
  }

  const notOk = pkg.checks.filter((c) => c.status !== 'passed');
  if (notOk.length) {
    L.push(`## Contrôles non réussis (rev ${d.revision})`, '');
    notOk.forEach((c) => L.push(`- ${STATUS[c.status]} — ${c.label}${c.command ? ` (\`${c.command}\`)` : c.method ? ` (${c.method})` : ''}${c.summary ? ` : ${c.summary}` : ''}`));
    L.push('');
  }

  if (d.decision === 'changes_requested') {
    const ids = [...d.feedback, ...previous].map((f) => `\`${f.id}\``).join(', ');
    L.push(`## Publier la révision ${next}`, '');
    L.push(`1. Appliquer les demandes ci-dessus dans la branche \`${pkg.source.branch}\`.`);
    L.push('2. Relancer les contrôles. Ne déclarer `passed` que ce qui a réellement été exécuté ; sinon `not_run`.');
    L.push('3. Refaire les captures concernées (nouveaux fichiers dans le paquet de la nouvelle révision).');
    L.push(`4. Écrire un paquet avec \`"revision": ${next}\`, le même \`review_id\`, et :`);
    L.push('   - `changes_since_previous` : `{ "summary": "…", "items": ["…"] }`');
    L.push(`   - \`feedback_responses\` : une entrée par demande (${ids}) : \`{ "feedback_id": "fb-…", "status": "resolved" | "open" | "declined", "note": "…" }\``);
    L.push('5. Publier : `lulelo publish <dossier-du-paquet>`');
    L.push('');
  }
  L.push(`Fichiers : décision \`${paths.decisionFile}\` · paquet examiné \`${paths.revisionDir}\``, '');
  return L.join('\n');
}

export async function readHandoff(store: Store, project: string, branch: string, decisionId: string): Promise<string | null> {
  const dir = store.reviewDir(project, branch);
  if (!dir || !/^decision-\d{1,6}$/.test(decisionId)) return null;
  try { return await fs.readFile(path.join(dir, 'handoff', `${decisionId}.md`), 'utf8'); } catch { return null; }
}
