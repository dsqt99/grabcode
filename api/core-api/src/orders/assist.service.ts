import { HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  SUBJECTS,
  cleanAssistResult,
  type AiChatCompletedEvent,
  type AiChatRequestedEvent,
  type AssistCreate,
  type AssistJob,
  type AssistKind,
  type ScopeFlag,
} from '@grabcode/contracts/schemas';
import { DB, type Db } from '../db/client';
import { aiAssistJobs, orderMessages, orders, outbox } from '../db/schema';
import { markAiCallAccepted, recordAiCall } from '../ai/aiCalls';

// HON-76 C1: the chat assistant. It only suggests: nothing here sends a message, creates an order or changes a status.
// The model runs in ai-worker (job over NATS), never in a request of this service.

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type OrderRow = typeof orders.$inferSelect;
type JobRow = typeof aiAssistJobs.$inferSelect;

/** A person may ask for at most this many suggestions per order per hour (the model is shared and costs). */
export const ASSIST_HOURLY_LIMIT = 30;
const RECENT = 12;

const enabled = (name: string) => process.env[name] !== '0';
export const assistOn = () => enabled('AI_CHAT_ASSIST');
export const scopeFlagOn = () => assistOn() && enabled('AI_CHAT_SCOPE_FLAG');

const toDto = (j: JobRow): AssistJob => ({
  id: j.id,
  kind: j.kind,
  status: j.status,
  refMessageId: j.refMessageId ?? null,
  result: j.status === 'READY' ? (j.result ?? null) : null,
  createdAt: j.createdAt.toISOString(),
});

async function requestOf(tx: Tx, row: OrderRow, jobId: string, kind: AssistKind, role: 'CUSTOMER' | 'CODER', text: string | null): Promise<AiChatRequestedEvent> {
  const recent = await tx
    .select({ sender: orderMessages.senderUserId, body: orderMessages.body })
    .from(orderMessages)
    .where(eq(orderMessages.orderId, row.id))
    .orderBy(desc(orderMessages.createdAt))
    .limit(RECENT);
  const b = row.brief;
  return {
    event_id: randomUUID(),
    type: SUBJECTS.AI_CHAT_REQUESTED,
    occurred_at: new Date().toISOString(),
    data: {
      jobId,
      orderId: row.id,
      kind,
      role,
      text,
      recent: recent.reverse().map((m) => ({ role: m.sender === row.customerUserId ? ('CUSTOMER' as const) : ('CODER' as const), text: m.body })),
      spec: { title: b.title, scopeSummary: b.scopeSummary, inScope: b.inScope.slice(0, 30), outOfScope: b.outOfScope.slice(0, 30), criteria: b.acceptanceCriteria.map((c) => c.text).slice(0, 30) },
    },
  };
}

/**
 * Called inside the transaction that stores a customer's chat message: queues the "seems outside the spec" check. A job and
 * an outbox row, nothing else; if the worker is down or the task is off the message and the chat are unaffected.
 */
export async function queueScopeFlag(tx: Tx, row: OrderRow, messageId: string, text: string): Promise<void> {
  if (!scopeFlagOn()) return;
  const [job] = await tx.insert(aiAssistJobs).values({ orderId: row.id, userId: null, kind: 'SCOPE_FLAG', refMessageId: messageId, input: text }).returning({ id: aiAssistJobs.id });
  const ev = await requestOf(tx, row, job.id, 'SCOPE_FLAG', 'CUSTOMER', text);
  await tx.insert(outbox).values({ eventId: ev.event_id, subject: ev.type, payload: ev });
}

@Injectable()
export class AssistService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private async party(userId: string, orderId: string) {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, orderId));
    if (!row || (row.customerUserId !== userId && row.coderUserId !== userId)) throw new NotFoundException({ message: 'Order not found' });
    return { row, role: row.customerUserId === userId ? ('CUSTOMER' as const) : ('CODER' as const) };
  }

  async create(userId: string, orderId: string, input: AssistCreate): Promise<AssistJob> {
    if (!assistOn()) throw new ServiceUnavailableException({ message: 'Trợ lý chat đang tắt' });
    const { row, role } = await this.party(userId, orderId);
    const [{ n }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(aiAssistJobs)
      .where(and(eq(aiAssistJobs.orderId, orderId), eq(aiAssistJobs.userId, userId), gt(aiAssistJobs.createdAt, sql`now() - interval '1 hour'`)));
    if (n >= ASSIST_HOURLY_LIMIT) throw new HttpException({ message: 'Bạn hỏi trợ lý hơi nhiều, thử lại sau ít phút' }, 429);
    const job = await this.db.transaction(async (tx) => {
      const [j] = await tx.insert(aiAssistJobs).values({ orderId, userId, kind: input.kind, input: input.text ?? null }).returning();
      const ev = await requestOf(tx, row, j.id, input.kind, role, input.text ?? null);
      await tx.insert(outbox).values({ eventId: ev.event_id, subject: ev.type, payload: ev });
      return j;
    });
    return toDto(job);
  }

  /** Only the person who asked reads a rewrite or a summary. */
  async get(userId: string, orderId: string, jobId: string): Promise<AssistJob> {
    await this.party(userId, orderId);
    const [j] = await this.db.select().from(aiAssistJobs).where(and(eq(aiAssistJobs.id, jobId), eq(aiAssistJobs.orderId, orderId), eq(aiAssistJobs.userId, userId)));
    if (!j) throw new NotFoundException({ message: 'Not found' });
    return toDto(j);
  }

  /** Customer messages flagged as maybe outside the spec; both parties read them, newest message last. */
  async flags(userId: string, orderId: string): Promise<ScopeFlag[]> {
    await this.party(userId, orderId);
    const rows = await this.db
      .select()
      .from(aiAssistJobs)
      .where(and(eq(aiAssistJobs.orderId, orderId), eq(aiAssistJobs.kind, 'SCOPE_FLAG'), eq(aiAssistJobs.status, 'READY')))
      .orderBy(asc(aiAssistJobs.createdAt))
      .limit(100);
    return rows.flatMap((j) => (j.refMessageId && j.result && 'outOfScope' in j.result && j.result.outOfScope && j.result.reason ? [{ jobId: j.id, messageId: j.refMessageId, reason: j.result.reason, suggestedOrderTitle: j.result.suggestedOrderTitle }] : []));
  }

  /** Took or left the suggestion. Rewrite/summary: the asker. Scope flag: the customer. Only the first answer counts. */
  async answer(userId: string, orderId: string, jobId: string, accepted: boolean): Promise<void> {
    const { row } = await this.party(userId, orderId);
    const [j] = await this.db.select().from(aiAssistJobs).where(and(eq(aiAssistJobs.id, jobId), eq(aiAssistJobs.orderId, orderId)));
    const mine = j && (j.userId === userId || (j.kind === 'SCOPE_FLAG' && row.customerUserId === userId));
    if (!j || !mine || j.status !== 'READY' || !j.aiCallId) throw new NotFoundException({ message: 'Not found' });
    await markAiCallAccepted(this.db, j.aiCallId, accepted);
  }

  /**
   * ai.chat.completed: applied once, only while the job is PENDING; the result is cleaned again here (the worker is not
   * trusted). Unusable or failed = FAILED with no text, the chat goes on. One ai_calls row per applied answer.
   */
  async apply(d: AiChatCompletedEvent['data']): Promise<void> {
    const [job] = await this.db.select().from(aiAssistJobs).where(and(eq(aiAssistJobs.id, d.jobId), eq(aiAssistJobs.status, 'PENDING')));
    if (!job) return;
    const result = d.ok ? cleanAssistResult(job.kind, job.input ?? '', d.result) : null;
    // PENDING in the where: two deliveries at once still apply one, and only the one that applied writes the log row.
    const [done] = await this.db
      .update(aiAssistJobs)
      .set({ status: result ? 'READY' : 'FAILED', result, updatedAt: sql`now()` })
      .where(and(eq(aiAssistJobs.id, job.id), eq(aiAssistJobs.status, 'PENDING')))
      .returning({ id: aiAssistJobs.id });
    if (!done || !d.usage) return;
    const callId = await recordAiCall(this.db, { usage: d.usage, refId: job.id, ok: !!result, error: result ? null : (d.error ?? 'Không dùng được kết quả AI') });
    if (callId) await this.db.update(aiAssistJobs).set({ aiCallId: callId }).where(eq(aiAssistJobs.id, job.id));
  }
}
