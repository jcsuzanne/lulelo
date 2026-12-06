import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Store, resolveArtifact, deriveStatus } from '../server/store.ts';
import { DEMO, tmpDir } from './helpers.ts';

test('liste de démo : 3 revues, paquet futur marqué invalide', async () => {
  const list = await new Store(DEMO).listReviews();
  assert.equal(list.length, 3);
  const futur = list.find((r) => r.project === 'paquet-futur');
  assert.ok(futur?.invalid);
  const blog = list.find((r) => r.branch === 'blog-template');
  assert.equal(blog?.latestRevision, 2);
  assert.equal(blog?.status, 'to_review'); // décision sur rev 1 seulement
});

test('artefact absent signalé sans casser la revue', async () => {
  const d = await new Store(DEMO).getReview('studio-exemple', 'menu-mobile');
  const a = d!.revisions[0].artifacts!['artifacts/menu-open.png'];
  assert.equal(a.ok, false);
  assert.match(a.reason!, /introuvable/);
});

test('noms de projet/branche hors motif refusés', async () => {
  const s = new Store(DEMO);
  assert.equal(await s.getReview('..', 'x'), null);
  assert.equal(await s.getReview('a/b', 'x'), null);
  assert.equal(s.revisionDir('boutique-exemple', 'blog-template', '../1'), null);
});

test('resolveArtifact confine au dossier de révision', async () => {
  const root = await tmpDir();
  const rev = path.join(root, 'p', 'b', 'revisions', '1');
  await fs.mkdir(path.join(rev, 'artifacts'), { recursive: true });
  await fs.writeFile(path.join(rev, 'artifacts', 'ok.txt'), 'ok');
  await fs.writeFile(path.join(root, 'secret.txt'), 'secret');
  await fs.writeFile(path.join(rev, 'artifacts', 'page.html'), '<script>');
  await fs.symlink(path.join(root, 'secret.txt'), path.join(rev, 'artifacts', 'lien.txt'));
  await fs.symlink(root, path.join(rev, 'artifacts', 'dossier'));

  assert.equal((await resolveArtifact(rev, 'artifacts/ok.txt')).ok, true);
  for (const [ref, status] of [
    ['../../../../secret.txt', 400],
    ['/etc/passwd', 400],
    ['artifacts/lien.txt', 403],        // lien symbolique sortant
    ['artifacts/dossier/secret.txt', 403],
    ['artifacts/page.html', 415],       // type non admis
    ['artifacts/absent.txt', 404],
  ] as const) {
    const r = await resolveArtifact(rev, ref);
    assert.equal(r.ok, false, ref);
    if (!r.ok) assert.equal(r.status, status, ref);
  }
});

test('statut dérivé de la dernière décision sur la dernière révision', () => {
  const revs = [{ n: 1 }, { n: 2 }];
  const dec = (revision: number, decision: 'approved' | 'changes_requested', at: string) =>
    ({ schema_version: '1.0', review_id: 'x', revision, decision_id: at, decision, created_at: at, reviewer: 'r', feedback: [] });
  assert.equal(deriveStatus(revs, [dec(1, 'changes_requested', '1')]), 'to_review');
  assert.equal(deriveStatus(revs, [dec(2, 'changes_requested', '1'), dec(2, 'approved', '2')]), 'approved');
});
