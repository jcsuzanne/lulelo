// Brouillon de décision par revue + révision, conservé dans localStorage jusqu'à l'envoi.
//   items : demandes / réponses (liées à un point, une preuve, une capture, un fichier, ou générales)
//   marks : points validés (« OK ») par le reviewer
import type { FeedbackItem } from '../../shared/types.ts';
import type { ReviewPoint } from '../../shared/points.ts';

export type DraftItem = Omit<FeedbackItem, 'id'> & { key: string };
export type DraftLink = Pick<FeedbackItem, 'related_check_id' | 'related_demonstration' | 'related_file' | 'related_point'>;
export type PointState = 'todo' | 'ok' | 'feedback' | 'answer' | 'draft' | 'carried';

const KEY = (scope: string) => `lulelo.draft.${scope}`;

export const draft = $state({
  scope: '', items: [] as DraftItem[], comment: '', marks: {} as Record<string, true>,
  /** Points déjà validés à une révision précédente que le reviewer choisit de revoir. */
  reopened: {} as Record<string, true>,
  focusKey: null as string | null,
});

export function openScope(scope: string) {
  if (draft.scope === scope) return;
  draft.scope = scope;
  draft.focusKey = null;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(scope)) ?? 'null');
    draft.items = Array.isArray(raw?.items) ? raw.items : [];
    draft.comment = typeof raw?.comment === 'string' ? raw.comment : '';
    draft.marks = raw?.marks && typeof raw.marks === 'object' ? raw.marks : {};
    draft.reopened = raw?.reopened && typeof raw.reopened === 'object' ? raw.reopened : {};
  } catch { draft.items = []; draft.comment = ''; draft.marks = {}; draft.reopened = {}; }
}

export function persist() {
  if (!draft.scope) return;
  if (!draft.items.length && !draft.comment && !Object.keys(draft.marks).length && !Object.keys(draft.reopened).length) localStorage.removeItem(KEY(draft.scope));
  else localStorage.setItem(KEY(draft.scope), JSON.stringify({ items: draft.items, comment: draft.comment, marks: draft.marks, reopened: draft.reopened }));
}

export function addItem(link: DraftLink = {}, severity: DraftItem['severity'] = 'required') {
  const key = crypto.randomUUID();
  draft.items.push({ key, text: '', severity, ...link });
  if (link.related_point) delete draft.marks[link.related_point];
  draft.focusKey = key;
  persist();
}

/** Demande (ou réponse) attachée à un point de revue. */
export function askPoint(p: ReviewPoint, severity: DraftItem['severity'] = 'required') {
  const link: DraftLink = { related_point: p.ref };
  if (p.kind === 'check') link.related_check_id = p.ref.slice(4);
  addItem(link, severity);
}

export function removeItem(key: string) {
  draft.items = draft.items.filter((i) => i.key !== key);
  persist();
}

export function markOk(ref: string) {
  // Valider un point retire les demandes vides qui y étaient attachées.
  draft.items = draft.items.filter((i) => i.related_point !== ref || i.text.trim());
  draft.marks[ref] = true;
  persist();
}

export function unmark(ref: string) {
  delete draft.marks[ref];
  delete draft.reopened[ref];
  persist();
}

export function reopen(ref: string) {
  draft.reopened[ref] = true;
  persist();
}

export function pointState(p: ReviewPoint): PointState {
  const ref = p.ref;
  if (draft.marks[ref]) return 'ok';
  if (p.carried && !draft.reopened[ref] && !draft.items.some((i) => i.related_point === ref)) return 'carried';
  const items = draft.items.filter((i) => i.related_point === ref);
  const filled = items.filter((i) => i.text.trim());
  if (filled.some((i) => i.severity !== 'answer')) return 'feedback';
  if (filled.length) return 'answer';
  return items.length ? 'draft' : 'todo';
}

export const isTreated = (s: PointState) => s === 'ok' || s === 'feedback' || s === 'answer' || s === 'carried';

export function clearDraft() {
  draft.items = [];
  draft.comment = '';
  draft.marks = {};
  draft.reopened = {};
  persist();
}
