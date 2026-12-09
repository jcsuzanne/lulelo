import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { installDemo } from '../server/demo.ts';
import { saveDecision } from '../server/decide.ts';
import { readAgentState } from '../server/agent.ts';
import { tmpDir } from './helpers.ts';

const BIN = path.resolve(import.meta.dirname, '..', 'bin', 'lulelo.ts');

async function until<T>(fn: () => Promise<T | undefined | null | false>, ms = 8000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error('délai dépassé');
    await new Promise((r) => setTimeout(r, 100));
  }
}

function runWait(root: string, ...args: string[]) {
  const child = spawn(process.execPath, [BIN, 'wait', ...args, '--root', root, '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (b) => (out += b));
  const done = new Promise<{ code: number | null; out: string }>((r) => child.on('close', (code) => r({ code, out })));
  return { child, done };
}

test('attente puis décision : accusé de réception et handoff renvoyés à l\'agent', async () => {
  const store = new Store(await tmpDir());
  await installDemo(store);
  const dir = store.reviewDir('studio-exemple', 'menu-mobile')!;
  const { done } = runWait(store.root, 'studio-exemple', 'menu-mobile');

  const waiting = await until(async () => (await store.getReview('studio-exemple', 'menu-mobile'))?.agent.waiting);
  assert.equal(waiting.revision, 1);
  assert.equal((await store.listReviews()).find((r) => r.branch === 'menu-mobile')?.agentWaiting, true);

  const r = await saveDecision(store, 'studio-exemple', 'menu-mobile', {
    revision: 1, decision: 'changes_requested', feedback: [{ text: 'Rendre le focus', severity: 'required' }],
  }, 'jc');
  assert.equal(r.ok, true);

  const { code, out } = await done;
  assert.equal(code, 0);
  const res = JSON.parse(out);
  assert.equal(res.decision, 'changes_requested');
  assert.deepEqual(res.feedback_ids, ['fb-001']);
  assert.equal(res.next_revision, 2);
  assert.match(res.handoff_markdown, /fb-001/);

  const state = await readAgentState(dir);
  assert.equal(state.waiting, null, 'waiting.json retiré');
  assert.ok(state.delivered['decision-001'], 'accusé écrit');
});

test('décision déjà prise avant l\'attente : renvoyée immédiatement', async () => {
  const store = new Store(await tmpDir());
  await installDemo(store);
  await saveDecision(store, 'studio-exemple', 'menu-mobile', { revision: 1, decision: 'approved' }, 'jc');
  const { code, out } = await runWait(store.root, 'studio-exemple', 'menu-mobile').done;
  assert.equal(code, 0);
  assert.equal(JSON.parse(out).decision, 'approved');
});

test('agent arrêté : plus signalé en attente, aucun accusé', async () => {
  const store = new Store(await tmpDir());
  await installDemo(store);
  const dir = store.reviewDir('studio-exemple', 'menu-mobile')!;
  const { child, done } = runWait(store.root, 'studio-exemple', 'menu-mobile');
  await until(async () => (await readAgentState(dir)).waiting);
  child.kill('SIGTERM');
  await done;
  const state = await readAgentState(dir);
  assert.equal(state.waiting, null);
  assert.deepEqual(state.delivered, {});
});

test('waiting.json d\'un processus mort ignoré', async () => {
  const dir = await tmpDir();
  await fs.mkdir(path.join(dir, 'agent'), { recursive: true });
  await fs.writeFile(path.join(dir, 'agent', 'waiting.json'), JSON.stringify({ pid: 999999, revision: 1, since: new Date().toISOString() }));
  assert.equal((await readAgentState(dir)).waiting, null);
});

test('révision inconnue ou revue absente : erreur', async () => {
  const store = new Store(await tmpDir());
  await installDemo(store);
  assert.equal((await runWait(store.root, 'studio-exemple', 'menu-mobile', '--revision', '9').done).code, 1);
  assert.equal((await runWait(store.root, 'nope', 'main').done).code, 1);
});
