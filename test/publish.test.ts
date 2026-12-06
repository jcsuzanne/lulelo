import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { publish, readPackageDir } from '../server/publish.ts';
import { installDemo, removeDemo } from '../server/demo.ts';
import { BLOG_REV1, minimalPackage, tmpDir } from './helpers.ts';

test('publie un dossier de paquet et copie ses artefacts', async () => {
  const store = new Store(await tmpDir());
  const { input } = await readPackageDir(BLOG_REV1);
  const r = await publish(store, input!);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.project, 'boutique-exemple');
  assert.equal(r.branch, 'blog-template');
  assert.ok(r.copied.includes('artifacts/listing-mobile.png'));
  assert.deepEqual(r.missing, ['artifacts/filter-open.png']);
  const d = await store.getReview('boutique-exemple', 'blog-template');
  assert.equal(d?.revisions[0].package?.revision, 1);
});

test('ne remplace jamais une révision existante', async () => {
  const store = new Store(await tmpDir());
  const { input } = await readPackageDir(BLOG_REV1);
  assert.equal((await publish(store, input!)).ok, true);
  const again = await publish(store, input!);
  assert.equal(again.ok, false);
  assert.match(again.errors[0].message, /existe déjà.*révision 2/);
});

test('review_id incohérent avec l\'historique refusé', async () => {
  const store = new Store(await tmpDir());
  assert.equal((await publish(store, { manifest: minimalPackage(), files: new Map() })).ok, true);
  const r = await publish(store, { manifest: minimalPackage({ revision: 2, review_id: 'autre' }), files: new Map() });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].path, '$.review_id');
});

test('placement : branche avec « / » et projet accentué', async () => {
  const store = new Store(await tmpDir());
  const r = await publish(store, { manifest: minimalPackage({ project: { name: 'Café Été', platform: 'shopify' } }), files: new Map() });
  assert.equal(r.project, 'cafe-ete');
  assert.equal(r.branch, 'feature--test');
});

test('seuls les artefacts référencés et admis sont écrits', async () => {
  const root = await tmpDir();
  const store = new Store(root);
  const manifest = minimalPackage({
    demonstrations: [{ type: 'screenshot', path: 'artifacts/a.png', caption: 'a' }],
    checks: [{ id: 'x', label: 'X', kind: 'automatic', status: 'passed', ran_at: '2026-12-06T10:00:00Z', evidence_ref: 'artifacts/run.sh' }],
  });
  const files = new Map([
    ['artifacts/a.png', Buffer.from('png')],
    ['artifacts/run.sh', Buffer.from('rm -rf /')],
    ['artifacts/extra.txt', Buffer.from('non référencé')],
  ]);
  const r = await publish(store, { manifest, files });
  assert.equal(r.ok, true);
  const written = await fs.readdir(path.join(root, 'projet-test', 'feature--test', 'revisions', '1', 'artifacts'));
  assert.deepEqual(written, ['a.png']);
});

test('lecture d\'un dossier : lien symbolique sortant ignoré', async () => {
  const dir = await tmpDir();
  const outside = await tmpDir();
  await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
  await fs.mkdir(path.join(dir, 'artifacts'));
  await fs.symlink(path.join(outside, 'secret.txt'), path.join(dir, 'artifacts', 'log.txt'));
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(minimalPackage({
    checks: [{ id: 'x', label: 'X', kind: 'automatic', status: 'passed', ran_at: '2026-12-06T10:00:00Z', evidence_ref: 'artifacts/log.txt' }],
  })));
  const { input } = await readPackageDir(dir);
  assert.equal(input!.files.size, 0);
});

test('démo : installation via publication, puis retrait limité aux projets marqués', async () => {
  const root = await tmpDir();
  const store = new Store(root);
  await fs.mkdir(path.join(root, 'vrai-projet', 'main'), { recursive: true });
  const inst = await installDemo(store);
  assert.deepEqual(inst.installed.sort(), ['boutique-exemple', 'paquet-futur', 'studio-exemple']);
  const list = await store.listReviews();
  assert.equal(list.find((r) => r.branch === 'blog-template')?.latestRevision, 2);
  const rm = await removeDemo(store);
  assert.equal(rm.removed.length, 3);
  await fs.access(path.join(root, 'vrai-projet')); // intact
});
