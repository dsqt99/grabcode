import { and, desc, eq, isNull } from 'drizzle-orm';
import type { AiCallUsage, AiTask } from '@grabcode/contracts/schemas';
import type { Db } from '../db/client';
import { aiCalls } from '../db/schema';

/**
 * HON-76: writes one row of core.ai_calls for a call a worker made. Logging never decides anything: it must not break
 * the result it belongs to, so a failed insert is swallowed (the caller keeps going).
 */
export async function recordAiCall(
  db: Db,
  call: { usage: AiCallUsage; refId: string; ok: boolean; error?: string | null },
): Promise<string | null> {
  try {
    const [row] = await db
      .insert(aiCalls)
      .values({
        task: call.usage.task,
        model: call.usage.model,
        refId: call.refId,
        ok: call.ok,
        error: call.error ? call.error.slice(0, 500) : null,
        promptTokens: call.usage.promptTokens,
        completionTokens: call.usage.completionTokens,
        latencyMs: call.usage.latencyMs,
      })
      .returning({ id: aiCalls.id });
    return row.id;
  } catch {
    return null;
  }
}

/**
 * The person it was shown to took (true) or left (false) the suggestion. Only the first answer counts, unless the caller
 * passes `overwrite` (the offer card: a later claim by someone else overrides an earlier decline, see recordOfferOutcome).
 */
export async function markAiCallAccepted(db: Db, id: string, accepted: boolean, overwrite = false): Promise<void> {
  await db.update(aiCalls).set({ accepted }).where(overwrite ? eq(aiCalls.id, id) : and(eq(aiCalls.id, id), isNull(aiCalls.accepted)));
}

/**
 * Marks the newest call of a task about `refId` that nobody has answered yet. Used where the person's answer is an
 * outcome of the flow (A4: the customer approved the milestone or asked for changes after reading the report).
 */
export async function markLatestAiCallAccepted(db: Db, task: AiTask, refId: string, accepted: boolean): Promise<void> {
  try {
    const [row] = await db
      .select({ id: aiCalls.id })
      .from(aiCalls)
      .where(and(eq(aiCalls.task, task), eq(aiCalls.refId, refId), eq(aiCalls.ok, true), isNull(aiCalls.accepted)))
      .orderBy(desc(aiCalls.createdAt))
      .limit(1);
    if (row) await markAiCallAccepted(db, row.id, accepted);
  } catch {
    // logging never breaks the flow
  }
}
