// Présence d'un agent qui attend une décision (lulelo wait) et accusés de réception.
//   <revue>/agent/waiting.json            { pid, revision, since, agent? }
//   <revue>/agent/delivered/<decision>.json  { decision_id, delivered_at, pid }
// L'interface ne dit « reçu par l'agent » que si un accusé existe : jamais par supposition.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { SEGMENT_RE } from '../shared/package.ts';
import type { AgentState } from '../shared/types.ts';

export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

export async function readAgentState(reviewDir: string): Promise<AgentState> {
  const dir = path.join(reviewDir, 'agent');
  let waiting: AgentState['waiting'] = null;
  try {
    const w = JSON.parse(await fs.readFile(path.join(dir, 'waiting.json'), 'utf8'));
    if (Number.isInteger(w?.revision) && typeof w?.since === 'string' && pidAlive(Number(w.pid))) {
      waiting = { revision: w.revision, since: w.since, agent: typeof w.agent === 'string' ? w.agent.slice(0, 100) : undefined };
    }
  } catch { /* personne n'attend */ }

  const delivered: Record<string, string> = {};
  try {
    for (const f of await fs.readdir(path.join(dir, 'delivered'))) {
      if (!f.endsWith('.json') || !SEGMENT_RE.test(f)) continue;
      try {
        const d = JSON.parse(await fs.readFile(path.join(dir, 'delivered', f), 'utf8'));
        if (typeof d?.decision_id === 'string' && typeof d?.delivered_at === 'string') delivered[d.decision_id] = d.delivered_at;
      } catch { /* accusé illisible : ignoré */ }
    }
  } catch { /* aucun */ }
  return { waiting, delivered };
}

export async function markWaiting(reviewDir: string, revision: number, agent?: string) {
  const dir = path.join(reviewDir, 'agent');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'waiting.json'),
    JSON.stringify({ pid: process.pid, revision, since: new Date().toISOString(), agent }, null, 2));
}

/** Retire waiting.json seulement s'il appartient à ce processus. */
export async function clearWaiting(reviewDir: string) {
  const file = path.join(reviewDir, 'agent', 'waiting.json');
  try {
    const w = JSON.parse(await fs.readFile(file, 'utf8'));
    if (w?.pid === process.pid) await fs.rm(file, { force: true });
  } catch { /* déjà parti */ }
}

export async function markDelivered(reviewDir: string, decisionId: string) {
  const dir = path.join(reviewDir, 'agent', 'delivered');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${decisionId}.json`),
    JSON.stringify({ decision_id: decisionId, delivered_at: new Date().toISOString(), pid: process.pid }, null, 2));
}
