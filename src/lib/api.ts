import type { Decision, DecisionValue, FeedbackItem, PointOutcome, ReviewDetail, ReviewSummary, ValidationIssue } from '../../shared/types.ts';

export interface PublishResult {
  ok: boolean; project?: string; branch?: string; revision?: number;
  errors: ValidationIssue[]; warnings: ValidationIssue[]; copied: string[]; missing: string[];
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error ?? msg; } catch { /* corps non JSON */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

async function post<T>(url: string, body: unknown, okStatuses: number[] = []): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !okStatuses.includes(res.status)) throw new Error(data.error ?? `${res.status}`);
  return data as T;
}

export const api = {
  info: () => get<{ root: string; dev: boolean; version: string; demo: boolean; reviewer: string }>('/api/info'),
  decide: (p: string, b: string, body: { revision: number; decision: DecisionValue; comment?: string; feedback: Omit<FeedbackItem, 'id'>[]; merge?: { target: string; delete_branch?: boolean }; points?: { ref: string; outcome: PointOutcome }[] }) =>
    post<{ ok: boolean; errors: ValidationIssue[]; decision?: Decision; handoff?: string; files?: { decision: string; handoff: string } }>(
      `/api/reviews/${encodeURIComponent(p)}/${encodeURIComponent(b)}/decisions`, body, [422]),
  handoff: (p: string, b: string, id: string) =>
    get<{ markdown: string; generated: boolean; path: string | null; decisionPath: string }>(`/api/reviews/${encodeURIComponent(p)}/${encodeURIComponent(b)}/handoff/${encodeURIComponent(id)}`),
  downloadUrl: (p: string, b: string, kind: 'decisions' | 'handoff', id: string) =>
    `/api/reviews/${encodeURIComponent(p)}/${encodeURIComponent(b)}/${kind}/${encodeURIComponent(id)}?download=1`,
  importPackage: (manifest: unknown, files: Record<string, string>) => post<PublishResult>('/api/import', { manifest, files }, [422]),
  installDemo: () => post<{ installed: string[]; skipped: string[] }>('/api/demo/install', {}),
  removeDemo: () => post<{ removed: string[] }>('/api/demo/remove', {}),
  reviews: () => get<ReviewSummary[]>('/api/reviews'),
  review: (p: string, b: string) => get<ReviewDetail>(`/api/reviews/${encodeURIComponent(p)}/${encodeURIComponent(b)}`),
  artifactUrl: (p: string, b: string, rev: number, ref: string) =>
    `/api/artifact/${encodeURIComponent(p)}/${encodeURIComponent(b)}/${rev}?ref=${encodeURIComponent(ref)}`,
};
