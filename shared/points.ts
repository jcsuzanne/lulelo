// Points de revue : ce que le reviewer doit traiter avant de décider.
//   unc:<index>  incertitude signalée par l'agent
//   chk:<id>     preuve non réussie (échec, à vérifier, non exécutée)
//   fb:<id>      demande d'une décision précédente (confirmer la réponse de l'agent ou rouvrir)
//
// D'une révision à l'autre, un point validé (OK) à la décision précédente est repris comme validé
// s'il n'a pas changé (même incertitude, même statut de preuve) et si l'agent ne demande pas de le
// revérifier (champ reverify). Une demande confirmée ou rouverte ne revient pas.

import type { Decision, FeedbackResponseStatus, ReviewPackage } from './types.ts';

export type PointKind = 'uncertainty' | 'check' | 'feedback';

export interface ReviewPoint {
  ref: string;
  kind: PointKind;
  label: string;
  /** Id DOM de l'élément dans la revue (pour y aller). */
  anchor: string;
  /** L'agent pose une question : on peut lui répondre. */
  question?: boolean;
  /** Réponse déclarée par l'agent à une demande précédente. */
  response?: { status: FeedbackResponseStatus; note?: string } | null;
  /** Validé à une révision précédente et inchangé : déjà traité. */
  carried?: { revision: number };
  /** Validé avant, mais à revoir : l'agent le demande (raison) ou le point a changé. */
  revisit?: { revision: number; reason: string };
}

/** Clé d'un point indépendante de la révision (l'index d'une incertitude peut bouger). */
function identity(ref: string, label: string): string {
  return ref.startsWith('unc:') ? `unc:${label.trim().toLowerCase()}` : ref;
}

export function reviewPoints(
  pkg: ReviewPackage,
  decisions: Decision[],
  packageOf?: (revision: number) => ReviewPackage | undefined,
): ReviewPoint[] {
  const out: ReviewPoint[] = [];
  const earlier = decisions.filter((d) => d.revision < pkg.revision);

  // Demandes précédentes encore ouvertes (ni confirmées, ni rouvertes en une nouvelle demande).
  const closed = new Set(earlier.flatMap((d) => (d.points ?? []).filter((x) => x.ref.startsWith('fb:') && x.outcome !== 'skipped').map((x) => x.ref)));
  const responses = new Map((pkg.feedback_responses ?? []).map((r) => [r.feedback_id, r]));
  for (const d of earlier) {
    for (const f of d.feedback) {
      if (f.severity === 'answer' || closed.has(`fb:${f.id}`)) continue;
      const r = responses.get(f.id);
      out.push({
        ref: `fb:${f.id}`, kind: 'feedback', label: f.text, anchor: `resp-${f.id}`,
        response: r ? { status: r.status, note: r.note } : null,
      });
    }
  }

  // Validés à la décision précédente : repris s'ils n'ont pas changé.
  const prev = earlier.at(-1);
  const prevPkg = prev ? packageOf?.(prev.revision) : undefined;
  const validated = new Set((prev?.points ?? []).filter((x) => x.outcome === 'ok').map((x) => identity(x.ref, x.label)));
  const carry = (id: string, same: boolean, reverify: string | undefined): Pick<ReviewPoint, 'carried' | 'revisit'> => {
    if (!prev || !prevPkg || !validated.has(id)) return {};
    if (reverify?.trim()) return { revisit: { revision: prev.revision, reason: reverify.trim() } };
    if (!same) return { revisit: { revision: prev.revision, reason: 'modifié depuis ta validation' } };
    return { carried: { revision: prev.revision } };
  };

  pkg.uncertainties.forEach((u, i) => {
    const before = prevPkg?.uncertainties.find((x) => x.title.trim().toLowerCase() === u.title.trim().toLowerCase());
    const same = !!before && before.severity === u.severity && (before.description ?? '') === (u.description ?? '');
    out.push({
      ref: `unc:${i}`, kind: 'uncertainty', label: u.title, anchor: `unc-${i}`, question: u.severity === 'question',
      ...carry(identity(`unc:${i}`, u.title), same, u.reverify),
    });
  });

  for (const c of pkg.checks) {
    if (c.status === 'passed') continue;
    const before = prevPkg?.checks.find((x) => x.id === c.id);
    const same = !!before && before.status === c.status && before.label === c.label && (before.method ?? '') === (c.method ?? '');
    out.push({ ref: `chk:${c.id}`, kind: 'check', label: c.label, anchor: `chk-${c.id}`, ...carry(`chk:${c.id}`, same, c.reverify) });
  }
  return out;
}
