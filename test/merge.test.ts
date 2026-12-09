import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { installDemo } from '../server/demo.ts';
import { saveDecision } from '../server/decide.ts';
import { saveMergeReport } from '../server/merge.ts';
import { validateDecision, validateMergeReport, isBranchName } from '../shared/validate.ts';
import { tmpDir } from './helpers.ts';

const BIN = path.resolve(import.meta.dirname, '..', 'bin', 'lulelo.ts');
const P = 'studio-exemple', B = 'menu-mobile';

async function demoStore() {
  const store = new Store(await tmpDir());
  await installDemo(store);
  return store;
}

function run(root: string, ...args: string[]) {
  const child = spawn(process.execPath, [BIN, ...args, '--root', root, '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (b) => (out += b));
  return { child, done: new Promise<{ code: number | null; out: string }>((r) => child.on('close', (code) => r({ code, out }))) };
}

test('noms de branche cible', () => {
  for (const ok of ['main', 'develop', 'release/2026-12', 'feature/x_y.z']) assert.equal(isBranchName(ok), true, ok);
  for (const ko of ['', '-main', 'a..b', 'main/', '/main', 'a b', 'main.lock', 'x;rm', 'a//b', '$(id)']) assert.equal(isBranchName(ko), false, ko);
});

test('approuver et merger : décision enregistrée avec la cible, handoff avec garde-fous et compte rendu', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main' } }, 'jc');
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.decision!.merge, { target: 'main' });
  assert.match(r.handoff!, /## Merge demandé : `menu-mobile` → `main`/);
  assert.match(r.handoff!, /git merge-base --is-ancestor main menu-mobile/);
  assert.match(r.handoff!, /git fetch \. menu-mobile:main/);
  assert.match(r.handoff!, /lulelo merge-report studio-exemple menu-mobile --decision decision-001 --status merged/);
  assert.doesNotMatch(r.handoff!, /git push/);
  const detail = await store.getReview(P, B);
  assert.equal(detail!.status, 'approved', 'approuvée tant que le merge n\'est pas rapporté');
});

test('merge refusé hors approbation, cible invalide ou égale à la branche revue', async () => {
  const store = await demoStore();
  const bad = async (body: object) => (await saveDecision(store, P, B, { revision: 1, feedback: [], ...body }, 'jc')).errors.map((e) => e.path);
  assert.deepEqual(await bad({ decision: 'changes_requested', feedback: [{ text: 'x', severity: 'required' }], merge: { target: 'main' } }), ['$.merge']);
  assert.deepEqual(await bad({ decision: 'approved', merge: { target: 'main; rm -rf /' } }), ['$.merge.target']);
  assert.deepEqual(await bad({ decision: 'approved', merge: { target: 'menu-mobile' } }), ['$.merge.target']);
  assert.equal(validateDecision({ schema_version: '1.0', review_id: 'p/b', revision: 1, decision_id: 'decision-001', decision: 'rejected', created_at: '2026-12-09T10:00:00Z', reviewer: 'jc', feedback: [], merge: { target: 'main' } }).ok, false);
});

test('compte rendu : merged → statut « merged », refused garde « approved », décision sans merge refusée', async () => {
  const store = await demoStore();
  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [] }, 'jc');
  const noMerge = await saveMergeReport(store, P, B, { decision_id: 'decision-001', status: 'merged', commit: 'abc1234' });
  assert.equal(noMerge.ok, false);
  assert.match(noMerge.errors[0].message, /ne demande pas de merge/);

  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main' } }, 'jc');
  const refused = await saveMergeReport(store, P, B, { decision_id: 'decision-002', status: 'refused', reason: 'main a avancé', agent: 'Claude Code' });
  assert.equal(refused.ok, true, JSON.stringify(refused.errors));
  let d = await store.getReview(P, B);
  assert.equal(d!.status, 'approved');
  assert.equal(d!.merges['decision-002'].reason, 'main a avancé');

  assert.equal((await saveMergeReport(store, P, B, { decision_id: 'decision-002', status: 'merged' })).ok, false, 'commit obligatoire');
  const merged = await saveMergeReport(store, P, B, { decision_id: 'decision-002', status: 'merged', commit: '1c07e3a' });
  assert.equal(merged.ok, true);
  d = await store.getReview(P, B);
  assert.equal(d!.status, 'merged');
  assert.equal(d!.merges['decision-002'].target, 'main');
  assert.equal((await store.listReviews()).find((r) => r.branch === B)?.status, 'merged');
});

test('compte rendu invalide', () => {
  const base = { schema_version: '1.0', decision_id: 'decision-001', target: 'main', reported_at: '2026-12-09T10:00:00Z' };
  assert.equal(validateMergeReport({ ...base, status: 'merged', commit: 'abc1234' }).ok, true);
  assert.equal(validateMergeReport({ ...base, status: 'merged', commit: 'pas-un-sha' }).ok, false);
  assert.equal(validateMergeReport({ ...base, status: 'refused' }).ok, false, 'raison obligatoire');
  assert.equal(validateMergeReport({ ...base, status: 'done', commit: 'abc1234' }).ok, false);
});

test('wait --after : ignore la décision déjà traitée, renvoie la demande de merge suivante', async () => {
  const store = await demoStore();
  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [] }, 'jc');
  const { done } = run(store.root, 'wait', P, B, '--after', 'decision-001');
  await new Promise((r) => setTimeout(r, 600));
  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main' } }, 'jc');
  const { code, out } = await done;
  assert.equal(code, 0);
  const res = JSON.parse(out);
  assert.equal(res.decision_id, 'decision-002');
  assert.deepEqual(res.merge, { target: 'main', branch: 'menu-mobile', commit: null, delete_branch: false });
  assert.equal((await run(store.root, 'wait', P, B, '--after', 'n-importe').done).code, 1);
});

test('CLI merge-report puis status', async () => {
  const store = await demoStore();
  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main' } }, 'jc');
  const ko = await run(store.root, 'merge-report', P, B, '--decision', 'decision-001', '--status', 'merged').done;
  assert.equal(ko.code, 1, 'commit manquant');
  const ok = await run(store.root, 'merge-report', P, B, '--decision', 'decision-001', '--status', 'merged', '--commit', 'abc1234', '--agent', 'Claude Code').done;
  assert.equal(ok.code, 0, ok.out);
  const st = JSON.parse((await run(store.root, 'status', P, B).done).out);
  assert.equal(st.status, 'merged');
  assert.deepEqual(st.latest_decision.merge, { target: 'main' });
  assert.equal(st.latest_decision.merge_report.commit, 'abc1234');
});

test('suppression de branche : demandée avec le merge, rapportée, refusée sans demande', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main', delete_branch: true } }, 'jc');
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.decision!.merge, { target: 'main', delete_branch: true });
  assert.match(r.handoff!, /puis suppression de la branche/);
  assert.match(r.handoff!, /git branch -d menu-mobile/);
  assert.match(r.handoff!, /--branch-deleted/);
  assert.doesNotMatch(r.handoff!, /git branch -D/);

  const deleted = await saveMergeReport(store, P, B, { decision_id: 'decision-001', status: 'merged', commit: 'abc1234', branch_deleted: true });
  assert.equal(deleted.ok, true, JSON.stringify(deleted.errors));
  assert.equal((await store.getReview(P, B))!.merges['decision-001'].branch_deleted, true);
  const kept = await saveMergeReport(store, P, B, { decision_id: 'decision-001', status: 'merged', commit: 'abc1234', branch_kept_reason: 'extraite dans ../worktree' });
  assert.equal(kept.ok, true);
  assert.equal((await store.getReview(P, B))!.merges['decision-001'].branch_kept_reason, 'extraite dans ../worktree');
  assert.equal((await saveMergeReport(store, P, B, { decision_id: 'decision-001', status: 'refused', reason: 'x', branch_deleted: true })).ok, false, 'pas de suppression sans merge');

  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main' } }, 'jc');
  const noAsk = await saveMergeReport(store, P, B, { decision_id: 'decision-002', status: 'merged', commit: 'abc1234', branch_deleted: true });
  assert.equal(noAsk.ok, false);
  assert.match(noAsk.errors[0].message, /ne demande pas de supprimer/);
  const bad = await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main', delete_branch: 'oui' } }, 'jc');
  assert.deepEqual(bad.errors.map((e) => e.path), ['$.merge.delete_branch']);
});

test('wait et CLI : delete_branch transmis, --branch-deleted enregistré', async () => {
  const store = await demoStore();
  await saveDecision(store, P, B, { revision: 1, decision: 'approved', feedback: [], merge: { target: 'main', delete_branch: true } }, 'jc');
  const w = JSON.parse((await run(store.root, 'wait', P, B).done).out);
  assert.equal(w.merge.delete_branch, true);
  const ok = await run(store.root, 'merge-report', P, B, '--decision', 'decision-001', '--status', 'merged', '--commit', 'abc1234', '--branch-deleted').done;
  assert.equal(ok.code, 0, ok.out);
  assert.equal(JSON.parse((await run(store.root, 'status', P, B).done).out).latest_decision.merge_report.branch_deleted, true);
});
