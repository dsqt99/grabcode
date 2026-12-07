import { z } from 'zod';
import { MenuItemCodeSchema } from './pricing';
import { AcceptanceAiTextSchema, CriterionClaimsSchema } from './acceptance';

// Runtime contract for the brief-generation flow (web -> core-api -> brief-worker -> core-api).
// Generated OpenAPI / JSON Schema files under contracts/openapi and contracts/events come from these.

export const OrderTierSchema = z.enum(['EXPRESS', 'STANDARD', 'PRO', 'TEMPLATE']);

/** One QA Gate step (install, lint, typecheck, build, test, audit, secrets). */
export const QaCheckSchema = z.object({
  name: z.string(),
  status: z.enum(['PASSED', 'FAILED', 'SKIPPED']),
  /** Tail of the step output, or why it was skipped. */
  detail: z.string(),
});

/**
 * QA Gate result of a submitted milestone commit (qa-worker). RUNNING until qa.completed arrives;
 * SKIPPED = not a Node project; ERROR = the gate itself could not run (clone / docker).
 */
export const QaResultSchema = z.object({
  status: z.enum(['RUNNING', 'PASSED', 'FAILED', 'SKIPPED', 'ERROR']),
  commitHash: z.string().nullable(),
  checks: z.array(QaCheckSchema),
  finishedAt: z.string().optional(),
});

export const MilestoneSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  weightPercent: z.number().int().min(0).max(100),
  /** IN_PROGRESS -> SUBMITTED (coder) -> COMPLETED (customer approves, releases this share of escrow) or back to IN_PROGRESS (revision). */
  status: z.enum(['PENDING', 'IN_PROGRESS', 'SUBMITTED', 'COMPLETED']),
  submittedAt: z.string().optional(),
  completedAt: z.string().optional(),
  commitHash: z.string().optional(),
  /** What the coder handed in for this milestone: demo, repo or file link (http/https only). */
  deliveryUrl: z.string().optional(),
  /** Coder's note on submit, or the customer's revision request. */
  note: z.string().optional(),
  /** QA Gate of the last submit; absent when the order has no repo. */
  qa: QaResultSchema.optional(),
  /** HON-76 A4: what the coder declared per acceptance criterion on the last submit. */
  claims: CriterionClaimsSchema.optional(),
  /** HON-76 A4: plain-words version of the acceptance table, written by the AI for the last submit; absent = none (the table still shows). */
  aiReport: AcceptanceAiTextSchema.optional(),
});

export const AcceptanceCriterionSchema = z.object({
  id: z.string(),
  text: z.string(),
  passed: z.boolean(),
});

export const AIBriefSchema = z.object({
  title: z.string(),
  scopeSummary: z.string(),
  features: z.array(z.string()),
  inScope: z.array(z.string()),
  outOfScope: z.array(z.string()),
  acceptanceCriteria: z.array(AcceptanceCriterionSchema),
  milestones: z.array(MilestoneSchema),
  claudeMdContent: z.string(),
});

/** HON-69 R2: the AI asks at most this many follow-up questions; enforced in code (brief-worker), not by the model. */
export const MAX_BRIEF_QUESTIONS = 3;
export const BRIEF_OPTIONS_MIN = 2;
export const BRIEF_OPTIONS_MAX = 4;

/** One follow-up question about something the description left open. The customer taps an option or types their own. */
export const BriefQuestionSchema = z.object({
  id: z.string().min(1).max(20),
  text: z.string().trim().min(1).max(200),
  options: z.array(z.string().trim().min(1).max(100)).min(BRIEF_OPTIONS_MIN).max(BRIEF_OPTIONS_MAX),
});

/** The customer's answer to one question (question text is copied so the worker needs no other state). */
export const BriefAnswerSchema = z.object({
  question: z.string().trim().min(1).max(200),
  answer: z.string().trim().min(1).max(300),
});

/** HON-69 R1: pack the AI proposes (a code of MENU) and why, in one plain sentence ("Vì bạn nói … nên …"). */
export const BriefRecommendationSchema = z.object({
  itemCode: MenuItemCodeSchema,
  reason: z.string().trim().min(1).max(300),
});

/**
 * HON-76 A1: does the request fit ONE order of the marketplace (a short demo, under MAX_ORDER_VND)? The AI only advises:
 * the price and the delivery date still come from the price list and the admin, and nothing here changes an order.
 * FIT = fits one pack; BIG = a bit big (cut something or split); TOO_BIG = too big for one order.
 */
export const SCOPE_FITS = ['FIT', 'BIG', 'TOO_BIG'] as const;
export const ScopeFitSchema = z.enum(SCOPE_FITS);
export const SCOPE_SPLIT_MAX = 3;
export const SCOPE_PARTS_MAX = 5;
/** FULL_PRODUCT = wants a finished product, not a demo; PROHIBITED = content the marketplace does not take. */
export const SCOPE_DECLINE_KINDS = ['FULL_PRODUCT', 'PROHIBITED'] as const;
export const BriefScopeCheckSchema = z.object({
  fit: ScopeFitSchema,
  /** One plain sentence. Never a price, an amount of money or a delivery time (the worker drops such a sentence). */
  note: z.string().trim().max(300),
  /** Parts of the request a demo does not cover. */
  outOfScopeParts: z.array(z.string().trim().min(1).max(160)).max(SCOPE_PARTS_MAX),
  /** Follow-up orders, in order, each with the pack that suits it. At most SCOPE_SPLIT_MAX. Empty when fit = FIT. */
  split: z
    .array(z.object({ title: z.string().trim().min(1).max(80), itemCode: MenuItemCodeSchema.nullable(), note: z.string().trim().max(160) }))
    .max(SCOPE_SPLIT_MAX),
  /** A polite refusal with another way forward; null when the request can be taken (possibly after cutting or splitting). */
  decline: z.object({ kind: z.enum(SCOPE_DECLINE_KINDS), message: z.string().trim().min(1).max(300), alternative: z.string().trim().min(1).max(300) }).nullable(),
});

/**
 * HON-76: what one AI call cost, reported by the worker next to its result. core-api writes one row of core.ai_calls per
 * call (task, model, tokens, time) so cost and quality can be measured; tokens are absent when the endpoint sent no usage.
 */
export const AI_TASKS = ['BRIEF', 'ACCEPTANCE_REPORT', 'CHAT_ASSIST', 'OFFER_AID'] as const;
export const AiTaskSchema = z.enum(AI_TASKS);
export const AiCallUsageSchema = z.object({
  task: AiTaskSchema,
  model: z.string().nullable(),
  promptTokens: z.number().int().min(0).nullable(),
  completionTokens: z.number().int().min(0).nullable(),
  latencyMs: z.number().int().min(0),
});
export type AiTask = z.infer<typeof AiTaskSchema>;
export type AiCallUsage = z.infer<typeof AiCallUsageSchema>;
export type BriefScopeCheck = z.infer<typeof BriefScopeCheckSchema>;
export type ScopeFit = z.infer<typeof ScopeFitSchema>;

/**
 * HON-67 home: content for the clickable sketch of the customer's own product that the home page draws as soon as the
 * AI has read their request ("lời bạn kể thành sản phẩm"). The AI writes it from the request and may invent names and
 * prices; the page says so. It is an illustration for the customer only: it is never part of the order or the spec.
 * Which screen is drawn follows the pack (shop, booking, chat, ...); `items` means what that screen lists.
 */
export const BRIEF_PREVIEW_ACCENTS = ['cobalt', 'teal', 'rose', 'amber', 'violet', 'emerald'] as const;
export const BRIEF_PREVIEW_ITEMS_MIN = 3;
export const BRIEF_PREVIEW_ITEMS_MAX = 6;
export const BriefPreviewSchema = z.object({
  /** Name of the customer's shop or product, as given in the request or made up by the AI. */
  brand: z.string().trim().min(1).max(40),
  /** One short line under the name. */
  tagline: z.string().trim().min(1).max(90),
  /**
   * What the screen lists: products or services with a price in `detail`, chatbot questions with the answer in `detail`,
   * steps or rows with a short note in `detail`.
   */
  items: z
    .array(z.object({ name: z.string().trim().min(1).max(60), detail: z.string().trim().max(120) }))
    .min(BRIEF_PREVIEW_ITEMS_MIN)
    .max(BRIEF_PREVIEW_ITEMS_MAX),
  /** Label of the main button, e.g. "Đặt qua Zalo". */
  cta: z.string().trim().min(1).max(30),
  /** Colour of the sketch, from a fixed list: the model never writes CSS. */
  accent: z.enum(BRIEF_PREVIEW_ACCENTS),
});

/**
 * HON-69 R4: what brief-worker is really writing right now, in the order it writes it. Only reported when the LLM
 * endpoint streams; a job without a stage (null) shows the plain elapsed seconds.
 */
export const BRIEF_STAGES = ['SUMMARY', 'FEATURES', 'SCOPE', 'ACCEPTANCE', 'MILESTONES'] as const;
export const BriefStageSchema = z.enum(BRIEF_STAGES);
export type BriefStage = z.infer<typeof BriefStageSchema>;
/** 1-based position, so a stage never moves backwards (core-api ignores a lower rank). */
export const briefStageRank = (s: BriefStage | null | undefined): number => (s ? BRIEF_STAGES.indexOf(s) + 1 : 0);

export const BriefJobCreateSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  /** Legacy package field (pricing is the menu + admin quote now); kept for the brief job row. */
  tier: OrderTierSchema.default('STANDARD'),
  templateId: z.string().max(100).nullish(),
  framework: z.string().max(200).default('Next.js 15 + Tailwind CSS'),
  /** Answers to the questions of an earlier job for the same prompt: the AI writes the spec again and asks nothing more. */
  answers: z.array(BriefAnswerSchema).max(MAX_BRIEF_QUESTIONS).optional(),
});

/** CANCELLED (HON-73): the customer pressed "Dừng"; a worker result arriving later is ignored. */
export const BriefJobStatusSchema = z.enum(['PENDING', 'READY', 'FAILED', 'CANCELLED']);

export const BriefJobSchema = z.object({
  id: z.string().uuid(),
  status: BriefJobStatusSchema,
  prompt: z.string(),
  tier: OrderTierSchema,
  templateId: z.string().nullable(),
  framework: z.string(),
  brief: AIBriefSchema.nullable(),
  /** Absent on jobs made before HON-69 (clients treat missing as none). */
  recommendation: BriefRecommendationSchema.nullish(),
  questions: z.array(BriefQuestionSchema).max(MAX_BRIEF_QUESTIONS).optional(),
  /** HON-67 home: content of the clickable sketch. Absent on older jobs and when the AI gave none (the web then draws it from the brief). */
  preview: BriefPreviewSchema.nullish(),
  /** HON-76 A1: does the request fit one order. Absent on older jobs and when the check is off or failed (clients show nothing). */
  scopeCheck: BriefScopeCheckSchema.nullish(),
  /** Step the AI is on while PENDING; null/absent = not reported. */
  stage: BriefStageSchema.nullish(),
  error: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ErrorResponseSchema = z.object({
  message: z.string(),
  issues: z.array(z.unknown()).optional(),
});

export type BriefJobCreate = z.input<typeof BriefJobCreateSchema>;
export type BriefJob = z.infer<typeof BriefJobSchema>;
export type BriefQuestion = z.infer<typeof BriefQuestionSchema>;
export type BriefAnswer = z.infer<typeof BriefAnswerSchema>;
export type BriefRecommendation = z.infer<typeof BriefRecommendationSchema>;
export type BriefPreview = z.infer<typeof BriefPreviewSchema>;
export type BriefJobStatus = z.infer<typeof BriefJobStatusSchema>;
