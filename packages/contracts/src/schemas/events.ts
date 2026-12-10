import { z } from 'zod';
import { AIBriefSchema, AiCallUsageSchema, BriefScopeCheckSchema, BriefAnswerSchema, BriefPreviewSchema, BriefQuestionSchema, BriefRecommendationSchema, BriefStageSchema, MAX_BRIEF_QUESTIONS, OrderTierSchema, QaResultSchema } from './brief';
import { AcceptanceReportTextSchema } from './acceptance';
import { AssistKindSchema, AssistResultSchema, CONTACT_KINDS } from './assist';
import { OrderStatusSchema, type OrderStatus } from './order';
import { OrderIdSchema } from './repo';
import { KickoffPackSchema, OfferCardSchema } from './offerAid';

// NATS JetStream contract. Every message is an envelope; event_id doubles as the
// JetStream Nats-Msg-Id (publish dedupe) and the processed_events key (consumer dedupe).

export const STREAM_NAME = 'GRABCODE';
export const STREAM_SUBJECTS = ['brief.>', 'repo.>', 'order.>', 'escrow.>', 'dispatch.>', 'milestone.>', 'qa.>', 'deploy.>', 'chat.>', 'payment.>', 'payout.>', 'ai.>', 'offer.>'];

export const SUBJECTS = {
  BRIEF_REQUESTED: 'brief.requested',
  BRIEF_GENERATED: 'brief.generated',
  BRIEF_FAILED: 'brief.failed',
  BRIEF_PROGRESS: 'brief.progress',
  REPO_REQUESTED: 'repo.requested',
  REPO_PROVISIONED: 'repo.provisioned',
  REPO_FAILED: 'repo.failed',
  REPO_HANDOVER_REQUESTED: 'repo.handover.requested',
  REPO_HANDED_OVER: 'repo.handed_over',
  ESCROW_DEPOSITED: 'escrow.deposited',
  ESCROW_RELEASED: 'escrow.released',
  ESCROW_REFUNDED: 'escrow.refunded',
  ESCROW_PAID_OUT: 'escrow.paid_out',
  DISPATCH_REQUESTED: 'dispatch.requested',
  DISPATCH_OFFERED: 'dispatch.offered',
  DISPATCH_ACCEPTED: 'dispatch.accepted',
  DISPATCH_EXPIRED: 'dispatch.expired',
  MILESTONE_SUBMITTED: 'milestone.submitted',
  MILESTONE_APPROVED: 'milestone.approved',
  MILESTONE_REJECTED: 'milestone.rejected',
  QA_REQUESTED: 'qa.requested',
  QA_COMPLETED: 'qa.completed',
  DEPLOY_REQUESTED: 'deploy.requested',
  DEPLOY_READY: 'deploy.ready',
  DEPLOY_FAILED: 'deploy.failed',
  DEPLOY_EXPIRED: 'deploy.expired',
  CHAT_POSTED: 'chat.posted',
  PAYMENT_REPORTED: 'payment.reported',
  PAYOUT_REQUESTED: 'payout.requested',
  AI_REPORT_REQUESTED: 'ai.report.requested',
  AI_REPORT_COMPLETED: 'ai.report.completed',
  OFFER_AID_REQUESTED: 'offer.aid.requested',
  OFFER_AID_GENERATED: 'offer.aid.generated',
  OFFER_AID_FAILED: 'offer.aid.failed',
  AI_CHAT_REQUESTED: 'ai.chat.requested',
  AI_CHAT_COMPLETED: 'ai.chat.completed',
  CHAT_FLAGGED: 'chat.flagged',
} as const;

const envelope = <T extends string, D extends z.ZodTypeAny>(type: T, data: D) =>
  z.object({
    event_id: z.string(),
    type: z.literal(type),
    occurred_at: z.string(),
    data,
  });

export const BriefRequestedEventSchema = envelope(
  SUBJECTS.BRIEF_REQUESTED,
  z.object({
    jobId: z.string().uuid(),
    prompt: z.string(),
    tier: OrderTierSchema,
    templateId: z.string().nullable(),
    framework: z.string(),
    /** Customer answers to an earlier round of questions (HON-69 R2); absent = first round, the AI may ask. */
    answers: z.array(BriefAnswerSchema).max(MAX_BRIEF_QUESTIONS).optional(),
  }),
);

export const BriefGeneratedEventSchema = envelope(
  SUBJECTS.BRIEF_GENERATED,
  z.object({
    jobId: z.string().uuid(),
    brief: AIBriefSchema,
    model: z.string(),
    /** HON-69: pack proposal and follow-up questions, already checked by the worker (MENU code, at most 3 questions). */
    recommendation: BriefRecommendationSchema.nullish(),
    questions: z.array(BriefQuestionSchema).max(MAX_BRIEF_QUESTIONS).optional(),
    /** HON-67 home: content of the clickable sketch, already checked by the worker; null/absent = none. */
    preview: BriefPreviewSchema.nullish(),
    /** HON-76 A1: fit check, already cleaned by the worker; null/absent = not asked or unusable. */
    scopeCheck: BriefScopeCheckSchema.nullish(),
    /** HON-76: cost of the LLM call, for core.ai_calls. */
    usage: AiCallUsageSchema.nullish(),
  }),
);

export const BriefFailedEventSchema = envelope(
  SUBJECTS.BRIEF_FAILED,
  z.object({ jobId: z.string().uuid(), error: z.string(), retryable: z.boolean(), usage: AiCallUsageSchema.nullish() }),
);

/** HON-69 R4: brief-worker reached this step of the real LLM output. Only sent when the endpoint streams. */
export const BriefProgressEventSchema = envelope(
  SUBJECTS.BRIEF_PROGRESS,
  z.object({ jobId: z.string().uuid(), stage: BriefStageSchema }),
);

export type BriefRequestedEvent = z.infer<typeof BriefRequestedEventSchema>;
export type BriefGeneratedEvent = z.infer<typeof BriefGeneratedEventSchema>;
export type BriefFailedEvent = z.infer<typeof BriefFailedEventSchema>;
export type BriefProgressEvent = z.infer<typeof BriefProgressEventSchema>;

export const RepoRequestedEventSchema = envelope(
  SUBJECTS.REPO_REQUESTED,
  z.object({
    orderId: OrderIdSchema,
    title: z.string(),
    /** Repo name inside GITHUB_ORG, e.g. gc-3428. */
    repoName: z.string(),
    /** Invited with push access; null = no GitHub account linked yet. */
    coderGithubLogin: z.string().nullable(),
    claudeMd: z.string(),
    /** HON-77 B3: docs/KICKOFF.md for the freelancer's AI; absent/null = none (AI off or not ready), repo is made as before. */
    kickoffMd: z.string().nullish(),
  }),
);

export const RepoProvisionedEventSchema = envelope(
  SUBJECTS.REPO_PROVISIONED,
  z.object({
    orderId: OrderIdSchema,
    repoFullName: z.string(),
    htmlUrl: z.string(),
    cloneUrl: z.string(),
    defaultBranch: z.string(),
    collaborator: z.string().nullable(),
  }),
);

export const RepoFailedEventSchema = envelope(
  SUBJECTS.REPO_FAILED,
  z.object({ orderId: OrderIdSchema, error: z.string(), retryable: z.boolean() }),
);

/** Emitted with order.accepted when the order has a READY repo: customer gets admin, coder drops to read-only. */
export const RepoHandoverRequestedEventSchema = envelope(
  SUBJECTS.REPO_HANDOVER_REQUESTED,
  z.object({
    orderId: OrderIdSchema,
    repoFullName: z.string(),
    /** null = customer has no GitHub login: only the coder is downgraded. */
    customerGithubLogin: z.string().nullable(),
    coderGithubLogin: z.string().nullable(),
  }),
);

export const RepoHandedOverEventSchema = envelope(
  SUBJECTS.REPO_HANDED_OVER,
  z.object({ orderId: OrderIdSchema, customerGithubLogin: z.string().nullable() }),
);

export type RepoHandoverRequestedEvent = z.infer<typeof RepoHandoverRequestedEventSchema>;
export type RepoHandedOverEvent = z.infer<typeof RepoHandedOverEventSchema>;
export type RepoRequestedEvent = z.infer<typeof RepoRequestedEventSchema>;
export type RepoProvisionedEvent = z.infer<typeof RepoProvisionedEventSchema>;
export type RepoFailedEvent = z.infer<typeof RepoFailedEventSchema>;

/** Subject emitted when an order enters a status (DELIVERED -> IN_PROGRESS revision emits order.started again). */
export const ORDER_SUBJECTS = {
  DRAFT: 'order.created',
  FUNDED: 'order.funded',
  DISPATCHED: 'order.dispatched',
  IN_PROGRESS: 'order.started',
  DELIVERED: 'order.delivered',
  ACCEPTED: 'order.accepted',
  DISPUTED: 'order.disputed',
  CANCELLED: 'order.cancelled',
  RESOLVED: 'order.resolved',
} as const satisfies Record<OrderStatus, string>;

export const OrderEventSchema = z.object({
  event_id: z.string(),
  type: z.enum(Object.values(ORDER_SUBJECTS) as [string, ...string[]]),
  occurred_at: z.string(),
  data: z.object({
    orderId: z.string(),
    status: OrderStatusSchema,
    /** null for order.created. */
    from: OrderStatusSchema.nullable(),
    customerUserId: z.string().uuid(),
    coderUserId: z.string().uuid().nullable(),
  }),
});

export type OrderEvent = z.infer<typeof OrderEventSchema>;

/** One per ledger tx. deposited: money arrived (held in escrow:<orderId>, or suspense when unmatched). released: a milestone's share paid out on approval (or a dispute split).
 * refunded: money sent back to the customer. paid_out: coder withdrawal to their bank. */
export const EscrowEventSchema = z.object({
  event_id: z.string(),
  type: z.enum([SUBJECTS.ESCROW_DEPOSITED, SUBJECTS.ESCROW_RELEASED, SUBJECTS.ESCROW_REFUNDED, SUBJECTS.ESCROW_PAID_OUT]),
  occurred_at: z.string(),
  data: z.object({
    txId: z.string(),
    orderId: z.string().nullable(),
    amountVnd: z.number().int(),
    /** Escrow balance of the order after this tx. */
    escrowVnd: z.number().int(),
  }),
});
export type EscrowEvent = z.infer<typeof EscrowEventSchema>;

/**
 * requested: order funded, waiting for a wave. offered: wave sent to coderUserIds.
 * accepted: coderUserIds[0] won the order. expired: these coders' offers timed out.
 */
export const DispatchEventSchema = z.object({
  event_id: z.string(),
  type: z.enum([SUBJECTS.DISPATCH_REQUESTED, SUBJECTS.DISPATCH_OFFERED, SUBJECTS.DISPATCH_ACCEPTED, SUBJECTS.DISPATCH_EXPIRED]),
  occurred_at: z.string(),
  data: z.object({
    orderId: z.string(),
    /** 0 for requested. */
    wave: z.number().int().nonnegative(),
    coderUserIds: z.array(z.string().uuid()),
  }),
});
export type DispatchEvent = z.infer<typeof DispatchEventSchema>;

/** A party posted in the order chat. to*UserId = the other party on that side (null when it is the sender or unassigned). preview = first 120 chars. */
export const ChatPostedEventSchema = envelope(
  SUBJECTS.CHAT_POSTED,
  z.object({
    orderId: z.string(),
    senderName: z.string(),
    toCustomerUserId: z.string().uuid().nullable(),
    toCoderUserId: z.string().uuid().nullable(),
    preview: z.string().max(120),
  }),
);
export type ChatPostedEvent = z.infer<typeof ChatPostedEventSchema>;

/**
 * The customer pressed "Tôi đã chuyển khoản" on a DRAFT order (once per order). Nothing is booked: an admin still checks the
 * bank and confirms the payment. Consumed by the admin alert channel (P0-4).
 */
export const PaymentReportedEventSchema = envelope(
  SUBJECTS.PAYMENT_REPORTED,
  z.object({
    orderId: z.string(),
    customerUserId: z.string().uuid(),
    /** Still to transfer when reported. */
    dueVnd: z.number().int().nonnegative(),
    /** Transfer content the admin looks for in the bank app (GC1006). */
    content: z.string(),
  }),
);
export type PaymentReportedEvent = z.infer<typeof PaymentReportedEventSchema>;

/**
 * submitted: coder handed in a milestone (notifier tells the customer to review it). approved: customer accepted it, releasedVnd
 * left escrow and payoutVnd of it went to the coder's wallet. rejected: revision asked (note). notifier tells the coder about both.
 */
export const MilestoneEventSchema = z.object({
  event_id: z.string(),
  type: z.enum([SUBJECTS.MILESTONE_SUBMITTED, SUBJECTS.MILESTONE_APPROVED, SUBJECTS.MILESTONE_REJECTED]),
  occurred_at: z.string(),
  data: z.object({
    orderId: z.string(),
    milestoneId: z.string(),
    customerUserId: z.string().uuid(),
    coderUserId: z.string().uuid(),
    commitHash: z.string().nullable(),
    note: z.string().nullable(),
    /** 0 unless approved. */
    releasedVnd: z.number().int().nonnegative(),
    /** Coder's share of releasedVnd credited to the wallet; 0 unless approved. */
    payoutVnd: z.number().int().nonnegative(),
  }),
});
export type MilestoneEvent = z.infer<typeof MilestoneEventSchema>;

/** Emitted on milestone submit when the order repo is READY: qa-worker checks out the commit and runs the gate. */
export const QaRequestedEventSchema = envelope(
  SUBJECTS.QA_REQUESTED,
  z.object({
    orderId: OrderIdSchema,
    milestoneId: z.string(),
    repoFullName: z.string(),
    /** null = default branch head. */
    commitHash: z.string().nullable(),
  }),
);

/** Ignored by core-api when the milestone was resubmitted with another commit meanwhile. */
export const QaCompletedEventSchema = envelope(
  SUBJECTS.QA_COMPLETED,
  z.object({ orderId: OrderIdSchema, milestoneId: z.string(), result: QaResultSchema }),
);

/** Emitted on DELIVERED when the order repo is READY: deploy-worker builds the commit on Cloud Run. */
export const DeployRequestedEventSchema = envelope(
  SUBJECTS.DEPLOY_REQUESTED,
  z.object({ orderId: OrderIdSchema, repoFullName: z.string(), commitHash: z.string().nullable() }),
);

export const DeployReadyEventSchema = envelope(
  SUBJECTS.DEPLOY_READY,
  z.object({ orderId: OrderIdSchema, url: z.string(), expiresAt: z.string() }),
);

export const DeployFailedEventSchema = envelope(SUBJECTS.DEPLOY_FAILED, z.object({ orderId: OrderIdSchema, error: z.string() }));

/** Cleanup deleted the expired preview service. */
export const DeployExpiredEventSchema = envelope(SUBJECTS.DEPLOY_EXPIRED, z.object({ orderId: OrderIdSchema }));

export type QaRequestedEvent = z.infer<typeof QaRequestedEventSchema>;
export type QaCompletedEvent = z.infer<typeof QaCompletedEventSchema>;
export type DeployRequestedEvent = z.infer<typeof DeployRequestedEventSchema>;
export type DeployReadyEvent = z.infer<typeof DeployReadyEventSchema>;
export type DeployFailedEvent = z.infer<typeof DeployFailedEventSchema>;
export type DeployExpiredEvent = z.infer<typeof DeployExpiredEventSchema>;

/** A coder asked to withdraw their wallet (POST /v1/me/payouts): an admin transfers the money and decides the request. */
export const PayoutRequestedEventSchema = envelope(
  SUBJECTS.PAYOUT_REQUESTED,
  z.object({ payoutId: z.string().uuid(), coderUserId: z.string().uuid(), amountVnd: z.number().int().positive() }),
);
export type PayoutRequestedEvent = z.infer<typeof PayoutRequestedEventSchema>;

/**
 * HON-76 A4: core-api asks ai-worker to rewrite the acceptance table of a submitted milestone in plain words. `rows` is the
 * table as code built it (verdict decided by code); customer/coder text inside it is data for the model, not instructions.
 */
export const AiReportRequestedEventSchema = envelope(
  SUBJECTS.AI_REPORT_REQUESTED,
  z.object({
    orderId: OrderIdSchema,
    milestoneId: z.string(),
    /** Milestone.submittedAt of this submit: ties the answer to it. */
    submittedAt: z.string(),
    milestoneTitle: z.string(),
    rows: z.array(z.object({ criterionId: z.string(), text: z.string(), verdict: z.string(), evidence: z.string().nullable() })).max(30),
    /** The coder's note on submit. */
    note: z.string().nullable(),
  }),
);
export type AiReportRequestedEvent = z.infer<typeof AiReportRequestedEventSchema>;

/** ai-worker's answer: the plain words already cleaned by the worker (core-api cleans again), or ok=false with the usage of the failed call. */
export const AiReportCompletedEventSchema = envelope(
  SUBJECTS.AI_REPORT_COMPLETED,
  z.object({
    orderId: OrderIdSchema,
    milestoneId: z.string(),
    submittedAt: z.string(),
    ok: z.boolean(),
    error: z.string().nullish(),
    text: AcceptanceReportTextSchema.nullish(),
    usage: AiCallUsageSchema.nullish(),
  }),
);
export type AiReportCompletedEvent = z.infer<typeof AiReportCompletedEventSchema>;
// ---- HON-77: offer card + kickoff pack (one LLM call per funded order, brief-worker) ----

export const OfferAidRequestedEventSchema = envelope(
  SUBJECTS.OFFER_AID_REQUESTED,
  z.object({
    orderId: OrderIdSchema,
    title: z.string(),
    framework: z.string(),
    /** The customer's request as typed (data, not instructions). */
    prompt: z.string(),
    scopeSummary: z.string(),
    features: z.array(z.string()),
    inScope: z.array(z.string()),
    outOfScope: z.array(z.string()),
    acceptanceCriteria: z.array(z.object({ id: z.string(), text: z.string() })),
    milestones: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })),
  }),
);

/** Either part may be null when the worker could not use the model's answer for it; the other part is still applied. */
export const OfferAidGeneratedEventSchema = envelope(
  SUBJECTS.OFFER_AID_GENERATED,
  z.object({ orderId: OrderIdSchema, card: OfferCardSchema.nullable(), kickoff: KickoffPackSchema.nullable(), usage: AiCallUsageSchema.nullish() }),
);

export const OfferAidFailedEventSchema = envelope(
  SUBJECTS.OFFER_AID_FAILED,
  z.object({ orderId: OrderIdSchema, error: z.string(), retryable: z.boolean(), usage: AiCallUsageSchema.nullish() }),
);

export type OfferAidRequestedEvent = z.infer<typeof OfferAidRequestedEventSchema>;
export type OfferAidGeneratedEvent = z.infer<typeof OfferAidGeneratedEventSchema>;
export type OfferAidFailedEvent = z.infer<typeof OfferAidFailedEventSchema>;

/**
 * HON-76 C1: core-api asks ai-worker for one chat suggestion. `text` = the draft to rewrite, or the customer message to judge.
 * Everything inside (text, recent, spec) is data for the model, not instructions.
 */
export const AiChatRequestedEventSchema = envelope(
  SUBJECTS.AI_CHAT_REQUESTED,
  z.object({
    jobId: z.string().uuid(),
    orderId: OrderIdSchema,
    kind: AssistKindSchema,
    /** Who is asking / who wrote the message: decides the direction of a rewrite (customer -> technical, coder -> plain). */
    role: z.enum(['CUSTOMER', 'CODER']),
    text: z.string().max(2000).nullable(),
    /** Latest messages of the thread, oldest first. */
    recent: z.array(z.object({ role: z.enum(['CUSTOMER', 'CODER', 'SYSTEM']), text: z.string().max(2000) })).max(30),
    spec: z.object({ title: z.string(), scopeSummary: z.string(), inScope: z.array(z.string()).max(30), outOfScope: z.array(z.string()).max(30), criteria: z.array(z.string()).max(30) }),
  }),
);
export type AiChatRequestedEvent = z.infer<typeof AiChatRequestedEventSchema>;

export const AiChatCompletedEventSchema = envelope(
  SUBJECTS.AI_CHAT_COMPLETED,
  z.object({
    jobId: z.string().uuid(),
    orderId: OrderIdSchema,
    ok: z.boolean(),
    error: z.string().nullish(),
    /** Already cleaned by the worker; core-api cleans again. */
    result: AssistResultSchema.nullish(),
    usage: AiCallUsageSchema.nullish(),
  }),
);
export type AiChatCompletedEvent = z.infer<typeof AiChatCompletedEventSchema>;

/**
 * A chat message seems to hold a phone number, Zalo or a private bank transfer. Notifier tells the admin group; the message
 * itself is NOT in the event (the admin reads the order chat in the admin portal).
 */
export const ChatFlaggedEventSchema = envelope(
  SUBJECTS.CHAT_FLAGGED,
  z.object({
    orderId: z.string(),
    senderRole: z.enum(['CUSTOMER', 'CODER']),
    senderName: z.string(),
    kinds: z.array(z.enum(CONTACT_KINDS)).min(1),
  }),
);
export type ChatFlaggedEvent = z.infer<typeof ChatFlaggedEventSchema>;
