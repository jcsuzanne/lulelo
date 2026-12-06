import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { installDemo } from '../server/demo.ts';
import { saveDecision } from '../server/decide.ts';
import { tmpDir } from './helpers.ts';

async function demoStore() {
  const store = new Store(await tmpDir());
  await installDemo(store);
  return store;
}

test('décision enregistrée, relue après rechargement, statut mis à jour', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, 'studio-exemple', 'menu-mobile', {
    revision: 1, decision: 'changes_requested', comment: 'Deux points.',
    feedback: [{ text: ' Rendre le focus au burger ', severity: 'required', related_check_id: 'focus' }],
  }, 'jc');
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.decision!.decision_id, 'decision-001');
  assert.equal(r.decision!.feedback[0].id, 'fb-001');
  assert.equal(r.decision!.feedback[0].text, 'Rendre le focus au burger');
  assert.equal(r.decision!.reviewer, 'jc');

  const reread = await new Store(store.root).getReview('studio-exemple', 'menu-mobile');
  assert.equal(reread!.decisions.length, 1);
  assert.equal(reread!.status, 'changes_requested');
  await fs.access(path.join(store.root, 'studio-exemple', 'menu-mobile', 'handoff', 'decision-001.md'));
});

test('identifiants séquentiels sur toute la revue (fb-003 après la démo)', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, 'boutique-exemple', 'blog-template', {
    revision: 2, decision: 'changes_requested', feedback: [{ text: 'Vérifier le clavier', severity: 'required', related_check_id: 'keyboard' }],
  }, 'local-user');
  assert.equal(r.decision!.decision_id, 'decision-002');
  assert.equal(r.decision!.feedback[0].id, 'fb-003');
});

test('règles : dernière révision, demande obligatoire, raison du refus, liens connus', async () => {
  const store = await demoStore();
  const bad = async (body: object) => (await saveDecision(store, 'boutique-exemple', 'blog-template', body, 'u')).errors.map((e) => e.message).join(' | ');
  assert.match(await bad({ revision: 1, decision: 'approved', feedback: [] }), /dernière révision/);
  assert.match(await bad({ revision: 2, decision: 'changes_requested', feedback: [] }), /au moins une demande/);
  assert.match(await bad({ revision: 2, decision: 'rejected', feedback: [] }), /raison du refus/);
  assert.match(await bad({ revision: 2, decision: 'changes_requested', feedback: [{ text: 'x', severity: 'required', related_file: '../../etc/passwd' }] }), /fichier inconnu/);
  assert.match(await bad({ revision: 2, decision: 'merge', feedback: [] }), /approved, changes_requested ou rejected/);
  const d = await store.getReview('boutique-exemple', 'blog-template');
  assert.equal(d!.decisions.length, 1); // rien d'écrit
});

test('décision sur un paquet invalide refusée', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, 'paquet-futur', 'main', { revision: 1, decision: 'approved', feedback: [] }, 'u');
  assert.equal(r.ok, false);
  assert.match(r.errors.map((e) => e.message).join(), /invalide/);
});

test('handoff : demandes, contrôles non réussis, consignes de la révision suivante', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, 'boutique-exemple', 'blog-template', {
    revision: 2, decision: 'changes_requested',
    feedback: [{ text: 'Tester Safari iOS', severity: 'required', related_check_id: 'ios-safari' }],
  }, 'u');
  const md = r.handoff!;
  assert.match(md, /review_id : `boutique-exemple\/blog-template`/);
  assert.match(md, /\[requis\] Tester Safari iOS — `fb-003`/);
  assert.match(md, /preuve « Safari iOS » \(`ios-safari`\) — ◌ non exécuté/);
  assert.match(md, /## Contrôles non réussis \(rev 2\)/);
  assert.match(md, /"revision": 3/);
  assert.match(md, /lulelo publish/);
  assert.doesNotMatch(md, /Demandes précédentes encore ouvertes/); // fb-001/002 résolues en rev 2
});

test('handoff d\'approbation : aucune action, pas de merge', async () => {
  const store = await demoStore();
  const r = await saveDecision(store, 'boutique-exemple', 'blog-template', { revision: 2, decision: 'approved', feedback: [] }, 'u');
  assert.match(r.handoff!, /rien n'a été mergé, commité ni déployé/);
  assert.equal((await store.getReview('boutique-exemple', 'blog-template'))!.status, 'approved');
});
