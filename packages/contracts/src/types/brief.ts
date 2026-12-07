export type MilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'COMPLETED';

export interface QaCheck {
  name: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  detail: string;
}

export interface QaResult {
  status: 'RUNNING' | 'PASSED' | 'FAILED' | 'SKIPPED' | 'ERROR';
  commitHash: string | null;
  checks: QaCheck[];
  finishedAt?: string;
}

export interface Milestone {
  id: string; // e.g. "M1", "M2", "M3"
  title: string;
  description: string;
  weightPercent: number; // e.g. 20, 50, 30
  status: MilestoneStatus;
  submittedAt?: string;
  completedAt?: string;
  commitHash?: string;
  deliveryUrl?: string; // demo / repo / file link handed in on submit
  note?: string; // coder's submit note or the customer's revision request
  qa?: QaResult; // QA Gate of the last submit
  claims?: { criterionId: string; status: 'MET' | 'PARTIAL' | 'NOT_MET'; evidence?: string | null }[]; // coder's per-criterion claims on the last submit (HON-76 A4)
  aiReport?: { summary: string | null; rows: { criterionId: string; plain: string }[]; forSubmittedAt: string; model: string | null }; // AI plain-words table (HON-76 A4)
}

export interface AcceptanceCriterion {
  id: string;
  text: string;
  passed: boolean;
}

export interface AIBrief {
  title: string;
  scopeSummary: string;
  features: string[];
  inScope: string[];
  outOfScope: string[];
  acceptanceCriteria: AcceptanceCriterion[];
  milestones: Milestone[];
  claudeMdContent: string;
}
