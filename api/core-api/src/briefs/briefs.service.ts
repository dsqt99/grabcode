import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AIBrief } from '@grabcode/contracts';
import {
  BRIEF_STAGES,
  BriefPreviewSchema,
  BriefScopeCheckSchema,
  type AiCallUsage,
  MAX_BRIEF_QUESTIONS,
  SUBJECTS,
  briefStageRank,
  type BriefJob,
  type BriefProgressEvent,
  type BriefQuestion,
  type BriefRecommendation,
  type BriefJobCreateSchema,
  type BriefRequestedEvent,
} from '@grabcode/contracts/schemas';
import type { z } from 'zod';
import { DB, type Db } from '../db/client';
import { recordAiCall } from '../ai/aiCalls';
import { briefJobs, outbox } from '../db/schema';

type Row = typeof briefJobs.$inferSelect;

const toDto = (r: Row): BriefJob => ({
  id: r.id,
  status: r.status,
  prompt: r.prompt,
  tier: r.tier,
  templateId: r.templateId,
  framework: r.framework,
  brief: r.brief ?? null,
  // Rows from before HON-69 have none of these: the DTO says "no proposal, no questions, no stage".
  recommendation: r.recommendedItem && r.recommendReason ? { itemCode: r.recommendedItem as BriefRecommendation['itemCode'], reason: r.recommendReason } : null,
  questions: r.questions ?? [],
  stage: r.stage ?? null,
  // Only a finished brief has a sketch; rows from before HON-67 have none (null).
  preview: r.status === 'READY' ? (r.preview ?? null) : null,
  scopeCheck: r.status === 'READY' ? (r.scopeCheck ?? null) : null,
  error: r.error,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

@Injectable()
export class BriefsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Insert job + outbox event atomically. The LLM call happens in brief-worker, never here. */
  async create(input: z.output<typeof BriefJobCreateSchema>): Promise<BriefJob> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(briefJobs)
        .values({
          prompt: input.prompt,
          tier: input.tier,
          templateId: input.templateId ?? null,
          framework: input.framework,
          answers: input.answers?.length ? input.answers : null,
        })
        .returning();
      const event: BriefRequestedEvent = {
        event_id: randomUUID(),
        type: SUBJECTS.BRIEF_REQUESTED,
        occurred_at: new Date().toISOString(),
        data: {
          jobId: row.id,
          prompt: row.prompt,
          tier: row.tier,
          templateId: row.templateId,
          framework: row.framework,
          ...(row.answers ? { answers: row.answers } : {}),
        },
      };
      await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
      return toDto(row);
    });
  }

  async get(id: string): Promise<BriefJob | undefined> {
    const [row] = await this.db.select().from(briefJobs).where(eq(briefJobs.id, id));
    return row && toDto(row);
  }

  /**
   * "Dừng" (HON-73): PENDING -> CANCELLED. `cancelled` is true only for the call that made the change, so the caller
   * gives the IP quota back once. A finished job (READY / FAILED / CANCELLED) is returned unchanged; unknown id -> undefined.
   * The worker's LLM call is not interrupted: its result arrives later and is ignored, like any result for a non-PENDING job.
   */
  async cancel(id: string): Promise<{ job: BriefJob; cancelled: boolean } | undefined> {
    const [row] = await this.db
      .update(briefJobs)
      .set({ status: 'CANCELLED', updatedAt: sql`now()` })
      .where(and(eq(briefJobs.id, id), eq(briefJobs.status, 'PENDING')))
      .returning();
    if (row) return { job: toDto(row), cancelled: true };
    const job = await this.get(id);
    return job && { job, cancelled: false };
  }

  // Result handlers only touch PENDING rows, so redelivered events and results for cancelled jobs are no-ops (idempotent).
  async markReady(
    jobId: string,
    brief: AIBrief,
    extra: { recommendation?: BriefRecommendation | null; questions?: BriefQuestion[]; preview?: unknown; scopeCheck?: unknown; usage?: AiCallUsage | null } = {},
  ): Promise<void> {
    const [job] = await this.db.select({ answers: briefJobs.answers }).from(briefJobs).where(eq(briefJobs.id, jobId));
    const questions = job?.answers?.length ? [] : (extra.questions ?? []).slice(0, MAX_BRIEF_QUESTIONS);
    // The worker already checked it; checked again here, a bad sketch is dropped and never blocks the brief.
    const preview = BriefPreviewSchema.safeParse(extra.preview);
    const scopeCheck = BriefScopeCheckSchema.safeParse(extra.scopeCheck);
    const [done] = await this.db
      .update(briefJobs)
      .set({
        status: 'READY',
        brief,
        recommendedItem: extra.recommendation?.itemCode ?? null,
        recommendReason: extra.recommendation?.reason ?? null,
        // A job made from answers never asks again, and 3 is the cap, whatever a worker sent (also checked in the worker).
        questions: questions.length ? questions : null,
        preview: preview.success ? preview.data : null,
        scopeCheck: scopeCheck.success ? scopeCheck.data : null,
        updatedAt: sql`now()` }) // DB clock, same source as createdAt
      .where(and(eq(briefJobs.id, jobId), eq(briefJobs.status, 'PENDING')))
      .returning({ id: briefJobs.id });
    // Logged once per applied result: a redelivered event or a cancelled job finds no PENDING row and adds nothing.
    if (done && extra.usage) await recordAiCall(this.db, { usage: extra.usage, refId: jobId, ok: true });
  }

  /** Only moves forward and only while PENDING: a late or redelivered event cannot make the steps go back. */
  async markStage(jobId: string, stage: BriefProgressEvent['data']['stage']): Promise<void> {
    await this.db
      .update(briefJobs)
      .set({ stage })
      .where(
        and(
          eq(briefJobs.id, jobId),
          eq(briefJobs.status, 'PENDING'),
          sql`coalesce(array_position(ARRAY[${sql.join(BRIEF_STAGES.map((s) => sql`${s}`), sql`, `)}]::text[], ${briefJobs.stage}), 0) < ${briefStageRank(stage)}`,
        ),
      );
  }

  async markFailed(jobId: string, error: string, usage?: AiCallUsage | null): Promise<void> {
    const [done] = await this.db
      .update(briefJobs)
      .set({ status: 'FAILED', error, updatedAt: sql`now()` }) // DB clock, same source as createdAt
      .where(and(eq(briefJobs.id, jobId), eq(briefJobs.status, 'PENDING')))
      .returning({ id: briefJobs.id });
    if (done && usage) await recordAiCall(this.db, { usage, refId: jobId, ok: false, error });
  }
}
