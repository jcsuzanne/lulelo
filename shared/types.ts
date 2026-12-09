// Contrat de données lulelo — version 1.x
// Source de vérité lisible : schema/review-package.v1.json et schema/decision.v1.json

export const SCHEMA_MAJOR = 1;

export type CheckStatus = 'passed' | 'failed' | 'not_run' | 'needs_review';
export type CheckKind = 'automatic' | 'manual';
export type Severity = 'high' | 'medium' | 'low' | 'question';
export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed';
export type FeedbackResponseStatus = 'resolved' | 'open' | 'declined';
export type DecisionValue = 'approved' | 'changes_requested' | 'rejected';
export type ReviewStatus = 'to_review' | DecisionValue;

export interface ReviewPackage {
  schema_version: string;
  review_id: string;
  revision: number;
  created_at: string;
  project: { name: string; platform: string; root_label?: string };
  source: { branch: string; worktree?: string; commit?: string };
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
  }[];
  uncertainties: { severity: Severity; title: string; description?: string }[];
  known_limits: string[];
  agent_notes?: string;
  changes_since_previous?: { summary: string; items: string[] };
  feedback_responses?: { feedback_id: string; status: FeedbackResponseStatus; note?: string }[];
}

export interface FeedbackItem {
  id: string;
  text: string;
  severity: 'required' | 'suggested' | 'question';
  related_check_id?: string;
  related_file?: string;
  related_demonstration?: string;
}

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
}
