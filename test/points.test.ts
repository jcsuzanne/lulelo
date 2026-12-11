import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { installDemo } from '../server/demo.ts';
import { saveDecision } from '../server/decide.ts';
import { publish, readPackageDir } from '../server/publish.ts';
import { reviewPoints } from '../shared/points.ts';
import { DEMO, tmpDir } from './helpers.ts';

const REV2 = path.join(DEMO, 'boutique-exemple', 'blog-template', 'revisions', '2');

/** Démo jusqu'à la rev 2, décision sur la rev 2, puis rev 3 modifiée par `edit`. */
async function scenario(edit: (m: any) => void) {
  const store = new Store(await tmpDir());
  await installDemo(store);
  const r = await saveDecision(store, 'boutique-exemple', 'blog-template', {
    revision: 2, decision: 'changes_requested',
    feedback: [{ text: 'Revoir le gap tablette', severity: 'required', related_point: 'chk:visual' }],
    points: [
      { ref: 'fb:fb-001', outcome: 'ok' }, { ref: 'fb:fb-002', outcome: 'ok' },
      { ref: 'unc:0', outcome: 'ok' }, { ref: 'unc:1', outcome: 'ok' },
      { ref: 'chk:visual', outcome: 'feedback' }, { ref: 'chk:keyboard', outcome: 'ok' }, { ref: 'chk:ios-safari', outcome: 'skipped' },
    ],
  }, 'jc');
  assert.equal(r.ok, true, JSON.stringify(r.errors));

  const { input } = await readPackageDir(REV2);
  const m = JSON.parse(JSON.stringify(input!.manifest));
  m.revision = 3;
  m.changes_since_previous = { summary: 'Gap tablette', items: ['gap'] };
  m.feedback_responses = [{ feedback_id: 'fb-003', status: 'resolved' }];
  edit(m);
  const p = await publish(store, { manifest: m, files: input!.files });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  const d = (await store.getReview('boutique-exemple', 'blog-template'))!;
  const pkg = d.revisions.at(-1)!.package!;
  return reviewPoints(pkg, d.decisions, (n) => d.revisions.find((x) => x.n === n)?.package);
}

test('rev 3 : un point validé et inchangé est repris, pas redemandé', async () => {
  const pts = await scenario(() => {});
  const by = (ref: string) => pts.find((p) => p.ref === ref);
  assert.equal(by('unc:0')?.carried?.revision, 2, 'incertitude validée et inchangée');
  assert.equal(by('chk:keyboard')?.carried?.revision, 2, 'preuve validée et inchangée');
  assert.equal(by('chk:ios-safari')?.carried, undefined, 'non examinée : reste à traiter');
  assert.equal(by('chk:visual')?.carried, undefined, 'demande envoyée : à revoir');
  assert.ok(!pts.some((p) => p.ref === 'fb:fb-001' || p.ref === 'fb:fb-002'), 'demandes confirmées : ne reviennent pas');
  assert.ok(by('fb:fb-003'), 'nouvelle demande : à confirmer');
});

test('rev 3 : point modifié ou revérification demandée par l\'agent → à revoir', async () => {
  const pts = await scenario((m) => {
    m.uncertainties[0].description = 'Toujours non vérifiée, et le filtre a changé.';
    m.uncertainties.reverse(); // l'index bouge : le titre fait foi
    m.checks.find((c: any) => c.id === 'keyboard').reverify = 'le filtre a été réécrit';
  });
  const unc = pts.find((p) => p.label === 'Navigation clavier du filtre' && p.kind === 'uncertainty')!;
  assert.equal(unc.carried, undefined);
  assert.equal(unc.revisit?.reason, 'modifié depuis ta validation');
  const q = pts.find((p) => p.label === 'Articles sans image')!;
  assert.equal(q.carried?.revision, 2, 'déplacée mais inchangée : reprise');
  assert.equal(pts.find((p) => p.ref === 'chk:keyboard')?.revisit?.reason, 'le filtre a été réécrit');
});
