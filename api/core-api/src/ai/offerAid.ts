import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  KickoffPackSchema,
  OfferCardSchema,
  SUBJECTS,
  type KickoffPack,
  type OfferAidFailedEvent,
  type OfferAidGeneratedEvent,
  type OfferAidRequestedEvent,
  type OfferCard,
} from '@grabcode/contracts/schemas';
import type { Db } from '../db/client';
import { aiCalls, orders, outbox } from '../db/schema';
import { markAiCallAccepted, recordAiCall } from './aiCalls';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type OrderRow = typeof orders.$inferSelect;

/** AI_OFFER_AID=0 turns the offer card and the kickoff pack off: no job is queued, offers and repos look as before. */
export const offerAidEnabled = (env: Record<string, string | undefined> = process.env) => env.AI_OFFER_AID !== '0';

/**
 * HON-77: queued in the same transaction that funds the order (so exactly once per order), never an LLM call in the request.
 * The spec sent is the one the customer ordered; the customer's words travel as data and the worker fences them.
 */
export async function requestOfferAid(tx: Tx, row: OrderRow): Promise<void> {
  if (!offerAidEnabled()) return;
  const b = row.brief;
  const event: OfferAidRequestedEvent = {
    event_id: randomUUID(),
    type: SUBJECTS.OFFER_AID_REQUESTED,
    occurred_at: new Date().toISOString(),
    data: {
      orderId: row.id,
      title: row.title,
      framework: row.framework,
      prompt: row.prompt,
      scopeSummary: b.scopeSummary,
      features: b.features,
      inScope: b.inScope,
      outOfScope: b.outOfScope,
      acceptanceCriteria: b.acceptanceCriteria.map((c) => ({ id: c.id, text: c.text })),
      milestones: b.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description })),
    },
  };
  await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
}

/**
 * Applies the worker's result. Whatever the model gave is checked again here (the event may come from anywhere on the bus);
 * a part that fails the contract is dropped, never the other. Written once: a redelivery or a second result changes nothing.
 * It only stores suggestions: no status, no money.
 */
export async function applyOfferAid(db: Db, e: OfferAidGeneratedEvent['data']): Promise<void> {
  const card = OfferCardSchema.safeParse(e.card);
  const kickoff = KickoffPackSchema.safeParse(e.kickoff);
  const [row] = await db.select({ offerCard: orders.offerCard, kickoff: orders.kickoff, callId: orders.offerAidCallId }).from(orders).where(eq(orders.id, e.orderId));
  if (!row || row.callId) return; // unknown order, or this order already has its result (redelivery)
  const usable = card.success || kickoff.success;
  const callId = e.usage ? await recordAiCall(db, { usage: e.usage, refId: e.orderId, ok: usable, error: usable ? null : 'no usable card or kickoff' }) : null;
  if (!usable) return;
  await db
    .update(orders)
    .set({
      offerCard: card.success ? (card.data satisfies OfferCard) : null,
      kickoff: kickoff.success ? (kickoff.data satisfies KickoffPack) : null,
      offerAidCallId: callId ?? sql`gen_random_uuid()`, // marks "result applied" even when the log insert failed
    })
    .where(and(eq(orders.id, e.orderId), isNull(orders.offerAidCallId)));
}

export async function logOfferAidFailure(db: Db, e: OfferAidFailedEvent['data']): Promise<void> {
  if (e.usage) await recordAiCall(db, { usage: e.usage, refId: e.orderId, ok: false, error: e.error });
}

/**
 * The freelancer took the job after seeing the card (true), or declined it (false). Only the first answer counts, except that
 * a later accept wins over an earlier decline (another freelancer's decline does not make the job "not taken").
 */
export async function recordOfferOutcome(db: Db, orderId: string, accepted: boolean): Promise<void> {
  try {
    const [o] = await db.select({ callId: orders.offerAidCallId, card: orders.offerCard }).from(orders).where(eq(orders.id, orderId));
    if (!o?.callId || !o.card) return;
    const [call] = await db.select({ accepted: aiCalls.accepted }).from(aiCalls).where(eq(aiCalls.id, o.callId));
    if (!call || call.accepted === true || (call.accepted === false && !accepted)) return;
    await markAiCallAccepted(db, o.callId, accepted, true);
  } catch {
    /* logging never blocks taking a job */
  }
}
