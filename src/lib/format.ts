import type { CheckStatus, ReviewStatus, Severity } from '../../shared/types.ts';

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

export function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dtf.format(d);
}

export function relTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '';
  const s = Math.round((d - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 60) return rtf.format(s, 'second');
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day');
  return dtf.format(new Date(iso));
}

export const REVIEW_STATUS: Record<ReviewStatus, { label: string; tone: Tone }> = {
  to_review: { label: 'À examiner', tone: 'accent' },
  changes_requested: { label: 'Modifications demandées', tone: 'warn' },
  approved: { label: 'Approuvée', tone: 'ok' },
  merged: { label: 'Mergée', tone: 'ok' },
  rejected: { label: 'Refusée', tone: 'ko' },
};

export const CHECK_STATUS: Record<CheckStatus, { label: string; tone: Tone }> = {
  passed: { label: 'Réussi', tone: 'ok' },
  failed: { label: 'Échec', tone: 'ko' },
  needs_review: { label: 'À vérifier', tone: 'warn' },
  not_run: { label: 'Non exécuté', tone: 'idle' },
};

export const SEVERITY: Record<Severity, { label: string; tone: Tone }> = {
  high: { label: 'Haute', tone: 'ko' },
  medium: { label: 'Moyenne', tone: 'warn' },
  low: { label: 'Basse', tone: 'idle' },
  question: { label: 'Question', tone: 'accent' },
};

export const PLATFORM: Record<string, string> = {
  shopify: 'Shopify',
  'wordpress-timber-tailwind': 'WordPress · Timber',
};

export type Tone = 'accent' | 'ok' | 'ko' | 'warn' | 'idle';

export const TONE: Record<Tone, string> = {
  accent: 'bg-accent-soft text-accent',
  ok: 'bg-ok-soft text-ok',
  ko: 'bg-ko-soft text-ko',
  warn: 'bg-warn-soft text-warn',
  idle: 'bg-idle-soft text-idle',
};

export function fmtBytes(n?: number): string {
  if (n === undefined) return '';
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1)} Mo`;
}
