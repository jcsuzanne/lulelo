// Brouillon de décision par revue + révision, conservé dans localStorage jusqu'à l'envoi.
import type { FeedbackItem } from '../../shared/types.ts';

export type DraftItem = Omit<FeedbackItem, 'id'> & { key: string };
export type DraftLink = Pick<FeedbackItem, 'related_check_id' | 'related_demonstration' | 'related_file'>;

const KEY = (scope: string) => `lulelo.draft.${scope}`;

export const draft = $state({ scope: '', items: [] as DraftItem[], comment: '', focusKey: null as string | null });

export function openScope(scope: string) {
  if (draft.scope === scope) return;
  draft.scope = scope;
  draft.focusKey = null;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(scope)) ?? 'null');
    draft.items = Array.isArray(raw?.items) ? raw.items : [];
    draft.comment = typeof raw?.comment === 'string' ? raw.comment : '';
  } catch { draft.items = []; draft.comment = ''; }
}

export function persist() {
  if (!draft.scope) return;
  if (!draft.items.length && !draft.comment) localStorage.removeItem(KEY(draft.scope));
  else localStorage.setItem(KEY(draft.scope), JSON.stringify({ items: draft.items, comment: draft.comment }));
}

export function addItem(link: DraftLink = {}) {
  const key = crypto.randomUUID();
  draft.items.push({ key, text: '', severity: 'required', ...link });
  draft.focusKey = key;
  persist();
  requestAnimationFrame(() => document.getElementById('sec-decision')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

export function removeItem(key: string) {
  draft.items = draft.items.filter((i) => i.key !== key);
  persist();
}

export function clearDraft() {
  draft.items = [];
  draft.comment = '';
  persist();
}
