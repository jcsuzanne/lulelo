// Points de revue : ce que le reviewer doit traiter avant de décider.
//   unc:<index>  incertitude signalée par l'agent
//   chk:<id>     preuve non réussie (échec, à vérifier, non exécutée)
//   fb:<id>      demande d'une décision précédente (confirmer la réponse de l'agent ou rouvrir)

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
}

export function reviewPoints(pkg: ReviewPackage, decisions: Decision[]): ReviewPoint[] {
  const out: ReviewPoint[] = [];

  // Demandes précédentes : en premier, c'est ce que la révision devait corriger.
  const responses = new Map((pkg.feedback_responses ?? []).map((r) => [r.feedback_id, r]));
  for (const d of decisions.filter((x) => x.revision < pkg.revision)) {
    for (const f of d.feedback) {
      if (f.severity === 'answer') continue;
      const r = responses.get(f.id);
      out.push({
        ref: `fb:${f.id}`, kind: 'feedback', label: f.text, anchor: `resp-${f.id}`,
        response: r ? { status: r.status, note: r.note } : null,
      });
    }
  }

  pkg.uncertainties.forEach((u, i) => {
    out.push({ ref: `unc:${i}`, kind: 'uncertainty', label: u.title, anchor: `unc-${i}`, question: u.severity === 'question' });
  });

  for (const c of pkg.checks) {
    if (c.status === 'passed') continue;
    out.push({ ref: `chk:${c.id}`, kind: 'check', label: c.label, anchor: `chk-${c.id}` });
  }
  return out;
}

/** La référence désigne-t-elle un point existant de cette révision ? */
export function isPointOf(ref: string, pkg: ReviewPackage, decisions: Decision[]): boolean {
  return reviewPoints(pkg, decisions).some((p) => p.ref === ref);
}
