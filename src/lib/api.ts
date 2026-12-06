import type { ReviewDetail, ReviewSummary } from '../../shared/types.ts';

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error ?? msg; } catch { /* corps non JSON */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  info: () => get<{ root: string; dev: boolean; version: string }>('/api/info'),
  reviews: () => get<ReviewSummary[]>('/api/reviews'),
  review: (p: string, b: string) => get<ReviewDetail>(`/api/reviews/${encodeURIComponent(p)}/${encodeURIComponent(b)}`),
  artifactUrl: (p: string, b: string, rev: number, ref: string) =>
    `/api/artifact/${encodeURIComponent(p)}/${encodeURIComponent(b)}/${rev}?ref=${encodeURIComponent(ref)}`,
};
