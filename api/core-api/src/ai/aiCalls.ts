import { eq } from 'drizzle-orm';
import type { AiCallUsage } from '@grabcode/contracts/schemas';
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

/** The person it was shown to took (true) or left (false) the suggestion. Only the first answer counts. */
export async function markAiCallAccepted(db: Db, id: string, accepted: boolean): Promise<void> {
  await db.update(aiCalls).set({ accepted }).where(eq(aiCalls.id, id));
}
