// Contrat de données lulelo — version 1.x
// Source de vérité lisible : schema/review-package.v1.json et schema/decision.v1.json

export const SCHEMA_MAJOR = 1;

export type CheckStatus = 'passed' | 'failed' | 'not_run' | 'needs_review';
export type CheckKind = 'automatic' | 'manual';
export type Severity = 'high' | 'medium' | 'low' | 'question';
export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed';
export type FeedbackResponseStatus = 'resolved' | 'open' | 'declined';
export type DecisionValue = 'approved' | 'changes_requested' | 'rejected';
export type ReviewStatus = 'to_review' | DecisionValue | 'merged';
export type MergeStatus = 'merged' | 'refused';

export interface ReviewPackage {
  schema_version: string;
  review_id: string;
  revision: number;
  created_at: string;
  project: { name: string; platform: string; root_label?: string };
  /** base : branche d'où part la branche de travail, cible proposée pour le merge. */
  source: { branch: string; worktree?: string; commit?: string; base?: string };
  agent: { id: string; name: string; run_id?: string };
  change: {
    title: string;
    intent: string;
    summary: string;
    built: string[];
    files: { path: string; status: FileStatus; diff_ref?: string }[];
  };
  preview_url?: string;
  demonstrations: {
    type: 'screenshot';
    path: string;
    caption: string;
    viewport?: { width: number; height: number };
    url?: string;
  }[];
  checks: {
    id: string;
    label: string;
    kind: CheckKind;
    status: CheckStatus;
    command?: string;
    method?: string;
    summary?: string;
    ran_at?: string;
    evidence_ref?: string;
    /** Rev 2+ : l'agent demande de revérifier ce point déjà validé (ses changements le touchent) — raison. */
    reverify?: string;
  }[];
  uncertainties: { severity: Severity; title: string; description?: string; reverify?: string }[];
  known_limits: string[];
  agent_notes?: string;
  changes_since_previous?: { summary: string; items: string[] };
  feedback_responses?: { feedback_id: string; status: FeedbackResponseStatus; note?: string }[];
}

/** answer : réponse du reviewer à une question de l'agent (information, pas une modification). */
export type FeedbackSeverity = 'required' | 'suggested' | 'question' | 'answer';

export interface FeedbackItem {
  id: string;
  text: string;
  severity: FeedbackSeverity;
  related_check_id?: string;
  related_file?: string;
  related_demonstration?: string;
  /** Point de revue auquel la demande répond : unc:<index>, chk:<id> ou fb:<id> (voir shared/points.ts). */
  related_point?: string;
}

/** Sort d'un point de revue dans une décision. skipped = non examiné (approuvé ou envoyé sans le traiter). */
export type PointOutcome = 'ok' | 'feedback' | 'skipped';

export interface Decision {
  schema_version: string;
  review_id: string;
  revision: number;
  decision_id: string;
  decision: DecisionValue;
  created_at: string;
  reviewer: string;
  comment?: string;
  feedback: FeedbackItem[];
  /** Présent sur une approbation : le reviewer demande à l'agent de merger (avance rapide locale, sans push).
   *  delete_branch : supprimer ensuite la branche locale (git branch -d), seulement si le merge a réussi. */
  merge?: { target: string; delete_branch?: boolean };
  /** Points signalés de la révision et ce que le reviewer en a fait. */
  points?: { ref: string; label: string; outcome: PointOutcome }[];
}

/** Compte rendu de merge écrit par l'agent (lulelo merge-report) : <revue>/merges/<decision_id>.json. */
export interface MergeReport {
  schema_version: string;
  decision_id: string;
  status: MergeStatus;
  target: string;
  /** Commit de la cible après merge. */
  commit?: string;
  /** Raison d'un refus (garde-fou non respecté). */
  reason?: string;
  /** Suppression demandée : true si la branche locale a été supprimée. */
  branch_deleted?: boolean;
  /** Suppression demandée mais branche gardée : pourquoi. */
  branch_kept_reason?: string;
  reported_at: string;
  agent?: string;
}

/** Statut d'un artefact référencé, calculé par le serveur. */
export interface ArtifactInfo {
  ref: string;
  ok: boolean;
  reason?: string;
  kind?: 'image' | 'text';
  bytes?: number;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface RevisionEntry {
  n: number;
  package?: ReviewPackage;
  errors?: ValidationIssue[];
  warnings?: ValidationIssue[];
  artifacts?: Record<string, ArtifactInfo>;
}

export interface ReviewSummary {
  project: string;
  branch: string;
  title: string;
  projectName: string;
  platform: string;
  agent: string;
  latestRevision: number;
  createdAt: string;
  status: ReviewStatus;
  counts: { failed: number; not_run: number; needs_review: number };
  invalid?: string;
  /** Un agent attend une décision sur la dernière révision (lulelo wait). */
  agentWaiting?: boolean;
  /** Branche cible si la revue est mergée (compte rendu de l'agent). */
  mergedInto?: string;
  /** Date de la dernière décision sur la dernière révision. */
  decidedAt?: string;
}

export interface AgentState {
  /** Agent vivant qui attend une décision sur cette révision. */
  waiting: { revision: number; since: string; agent?: string } | null;
  /** decision_id → date de réception par l'agent (accusé écrit par lulelo wait). */
  delivered: Record<string, string>;
}

export interface ReviewDetail {
  project: string;
  branch: string;
  revisions: RevisionEntry[];
  decisions: Decision[];
  decisionErrors: { file: string; message: string }[];
  status: ReviewStatus;
  agent: AgentState;
  /** decision_id → compte rendu de merge. */
  merges: Record<string, MergeReport>;
}
