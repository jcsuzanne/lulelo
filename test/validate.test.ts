import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePackage, validateDecision, isSafeRelative } from '../shared/validate.ts';
import { slugify } from '../shared/package.ts';
import { BLOG_REV1, DEMO, readManifest, minimalPackage } from './helpers.ts';
import path from 'node:path';
import { promises as fs } from 'node:fs';

test('les manifestes de démo valides passent', async () => {
  const r = validatePackage(await readManifest(BLOG_REV1));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('un paquet minimal passe', () => {
  assert.equal(validatePackage(minimalPackage()).ok, true);
});

test('version majeure inconnue refusée avec un message explicite', async () => {
  const r = validatePackage(await readManifest(path.join(DEMO, 'paquet-futur', 'main', 'revisions', '1')));
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /version majeure 2 non prise en charge/);
});

test('version mineure supérieure acceptée, champs inconnus ignorés', () => {
  const r = validatePackage(minimalPackage({ schema_version: '1.7', futur_champ: { x: 1 } }));
  assert.equal(r.ok, true);
});

test('champs obligatoires manquants : chemins JSON précis', () => {
  const p = minimalPackage() as Record<string, unknown>;
  delete p.checks;
  delete (p.change as Record<string, unknown>).title;
  const r = validatePackage(p);
  assert.equal(r.ok, false);
  const paths = r.errors.map((e) => e.path);
  assert.ok(paths.includes('$.checks'));
  assert.ok(paths.includes('$.change.title'));
});

test('statut de vérification inconnu refusé', () => {
  const r = validatePackage(minimalPackage({ checks: [{ id: 'a', label: 'A', kind: 'automatic', status: 'ok' }] }));
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /passed, failed, not_run, needs_review/);
});

test('identifiants de vérification en double refusés', () => {
  const c = { id: 'a', label: 'A', kind: 'manual', status: 'not_run' };
  assert.equal(validatePackage(minimalPackage({ checks: [c, c] })).ok, false);
});

test('chemins d\'artefacts dangereux refusés', () => {
  for (const bad of ['../x.png', 'a/../../x.png', '/etc/passwd', 'C:/x.png', 'a\\b.png', 'a//b.png', '']) {
    assert.equal(isSafeRelative(bad), false, bad);
    const r = validatePackage(minimalPackage({ demonstrations: [{ type: 'screenshot', path: bad, caption: 'x' }] }));
    assert.equal(r.ok, false, bad);
  }
  assert.equal(isSafeRelative('artifacts/x.png'), true);
});

test('URL non http(s) refusée (javascript:)', () => {
  assert.equal(validatePackage(minimalPackage({ preview_url: 'javascript:alert(1)' })).ok, false);
});

test('révision > 1 sans récapitulatif : avertissement, pas erreur', () => {
  const r = validatePackage(minimalPackage({ revision: 2 }));
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === '$.changes_since_previous'));
});

test('décision de démo valide, décision inconnue refusée', async () => {
  const raw = JSON.parse(await fs.readFile(path.join(DEMO, 'boutique-exemple', 'blog-template', 'decisions', 'decision-001.json'), 'utf8'));
  assert.equal(validateDecision(raw).ok, true);
  assert.equal(validateDecision({ ...raw, decision: 'merge' }).ok, false);
});

test('slugify : branches et accents', () => {
  assert.equal(slugify('feature/Menu Mobile'), 'feature--menu-mobile');
  assert.equal(slugify('Boutique Éphémère'), 'boutique-ephemere');
  assert.equal(slugify('../..'), '');
  assert.equal(slugify('///'), '');
});
