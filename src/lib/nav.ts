import type { Tone } from './format.ts';
import type { RevisionEntry } from '../../shared/types.ts';

export interface NavItem {
  id: string;
  label: string;
  badges: { text: string; tone: Tone; title?: string }[];
}

/** Sommaire de la revue : une entrée par zone, avec les signaux qui méritent l'attention. */
export function buildNav(entry: RevisionEntry): NavItem[] {
  const pkg = entry.package;
  if (!pkg) return [];
  const items: NavItem[] = [];
  if (entry.n > 1) items.push({ id: 'sec-delta', label: `Depuis rev ${entry.n - 1}`, badges: [] });
  items.push({ id: 'sec-result', label: 'Résultat', badges: [] });

  const missing = pkg.demonstrations.filter((d) => !entry.artifacts?.[d.path]?.ok).length;
  items.push({
    id: 'sec-demo', label: 'Démonstration',
    badges: missing
      ? [{ text: `${missing} absente${missing > 1 ? 's' : ''}`, tone: 'ko' }]
      : pkg.demonstrations.length ? [{ text: String(pkg.demonstrations.length), tone: 'idle' }] : [{ text: 'aucune', tone: 'idle' }],
  });

  const high = pkg.uncertainties.filter((u) => u.severity === 'high').length;
  const nUnc = pkg.uncertainties.length + pkg.known_limits.length;
  items.push({
    id: 'sec-review', label: 'À examiner',
    badges: high ? [{ text: `${high} haute${high > 1 ? 's' : ''}`, tone: 'ko' }] : nUnc ? [{ text: String(nUnc), tone: 'warn' }] : [],
  });

  const count = (s: string) => pkg.checks.filter((c) => c.status === s).length;
  const badges: NavItem['badges'] = [];
  if (count('failed')) badges.push({ text: `✕ ${count('failed')}`, tone: 'ko', title: 'en échec' });
  if (count('needs_review')) badges.push({ text: `◉ ${count('needs_review')}`, tone: 'warn', title: 'à vérifier' });
  if (count('not_run')) badges.push({ text: `◌ ${count('not_run')}`, tone: 'idle', title: 'non exécutés' });
  if (!badges.length && pkg.checks.length) badges.push({ text: '✓', tone: 'ok', title: 'tout réussi' });
  if (!pkg.checks.length) badges.push({ text: 'aucune', tone: 'warn' });
  items.push({ id: 'sec-checks', label: 'Preuves', badges });

  items.push({ id: 'sec-tech', label: 'Notes & détails', badges: entry.warnings?.length ? [{ text: '!', tone: 'warn', title: 'avertissements du paquet' }] : [] });
  items.push({ id: 'sec-decision', label: 'Décision', badges: [] });
  return items;
}
