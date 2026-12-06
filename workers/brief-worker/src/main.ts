// Consumes brief.requested, asks an OpenAI-compatible LLM for a structured brief draft, publishes brief.generated / brief.failed.
// Idempotent via brief_worker.processed_events; retryable failures are NAKed with exponential backoff.
import { randomUUID } from 'node:crypto';
import { AckPolicy, connect, type JsMsg } from 'nats';
import postgres from 'postgres';
import {
  BriefRequestedEventSchema,
  OfferAidRequestedEventSchema,
  type OfferAidFailedEvent,
  type OfferAidGeneratedEvent,
  STREAM_NAME,
  STREAM_SUBJECTS,
  SUBJECTS,
  briefStageRank,
  type BriefFailedEvent,
  type BriefGeneratedEvent,
  type BriefProgressEvent,
  type BriefStage,
} from '@grabcode/contracts/schemas';
import { generateAid } from './aid';
import { generate, isRetryable, llmEnv, NonRetryable, type LlmConfig } from './llm';

const { baseUrl: BASE_URL, model: MODEL, apiKey: API_KEY, configured: LLM_CONFIGURED } = llmEnv(process.env);
/** HON-69 R4: ask the endpoint to stream so real steps can be reported. LLM_STREAM=0 keeps the old single call. */
const CFG: LlmConfig = { baseUrl: BASE_URL, model: MODEL, apiKey: API_KEY, stream: process.env.LLM_STREAM !== '0', timeoutMs: 150_000, scopeCheck: process.env.AI_SCOPE_CHECK !== '0' }; // AI_SCOPE_CHECK=0 turns the fit check off (HON-76 A1) // below ack_wait: no redelivery mid-call
const DURABLE = 'brief-worker';
const MAX_DELIVER = 5;

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://grabcode:grabcode@127.0.0.1:5433/grabcode', {
  onnotice: () => {}, // "already exists, skipping" from the idempotent DDL below
});
await sql`create schema if not exists brief_worker`;
await sql`create table if not exists brief_worker.processed_events (
  event_id text primary key, processed_at timestamptz not null default now())`;

const nc = await connect({ servers: process.env.NATS_URL ?? 'nats://127.0.0.1:4223' });
const jsm = await nc.jetstreamManager();
// add is a no-op for an identical config; update picks up subjects added to the contract later.
await jsm.streams
  .add({ name: STREAM_NAME, subjects: STREAM_SUBJECTS })
  .catch(() => jsm.streams.update(STREAM_NAME, { subjects: STREAM_SUBJECTS }));
await jsm.consumers.add(STREAM_NAME, {
  durable_name: DURABLE,
  ack_policy: AckPolicy.Explicit,
  filter_subject: SUBJECTS.BRIEF_REQUESTED,
  max_deliver: MAX_DELIVER,
  ack_wait: 180_000_000_000, // 3 min in ns: an LLM call must not trigger a redelivery mid-flight
});
const js = nc.jetstream();

async function publish(subject: string, event: BriefGeneratedEvent | BriefFailedEvent, msgID: string) {
  await js.publish(subject, JSON.stringify(event), { msgID });
}

async function handle(m: JsMsg) {
  const event = BriefRequestedEventSchema.parse(m.json());
  const [seen] = await sql`select 1 from brief_worker.processed_events where event_id = ${event.event_id}`;
  if (seen) return m.ack();

  const { jobId } = event.data;
  const started = Date.now();
  try {
    if (!LLM_CONFIGURED) throw new NonRetryable('AI brief chưa được cấu hình: thiếu LLM_API_KEY');
    // Only steps beyond the last one reported are sent (never backwards); a failed publish must not fail the brief.
    let reported = 0;
    const onStage = (stage: BriefStage) => {
      if (briefStageRank(stage) <= reported) return;
      reported = briefStageRank(stage);
      const e: BriefProgressEvent = { event_id: randomUUID(), type: SUBJECTS.BRIEF_PROGRESS, occurred_at: new Date().toISOString(), data: { jobId, stage } };
      void js.publish(SUBJECTS.BRIEF_PROGRESS, JSON.stringify(e), { msgID: `${event.event_id}:${stage}` }).catch(() => {});
    };
    const { brief, model, recommendation, questions, preview, scopeCheck, usage } = await generate(CFG, event.data, onStage);
    await publish(
      SUBJECTS.BRIEF_GENERATED,
      { event_id: randomUUID(), type: SUBJECTS.BRIEF_GENERATED, occurred_at: new Date().toISOString(), data: { jobId, brief, model, recommendation, questions, preview, scopeCheck, usage } },
      `${event.event_id}:result`, // stable id: a crash-and-redeliver publishes a JetStream-deduped copy
    );
    console.log(`brief ready job=${jobId} model=${model}`);
  } catch (err) {
    const retryable = isRetryable(err);
    if (retryable && m.info.deliveryCount < MAX_DELIVER) {
      const delay = 2 ** m.info.deliveryCount * 1000;
      console.warn(`job=${jobId} attempt ${m.info.deliveryCount} failed, retry in ${delay}ms: ${String(err)}`);
      return m.nak(delay);
    }
    console.error(`job=${jobId} failed permanently: ${String(err)}`);
    await publish(
      SUBJECTS.BRIEF_FAILED,
      {
        event_id: randomUUID(),
        type: SUBJECTS.BRIEF_FAILED,
        occurred_at: new Date().toISOString(),
        data: { jobId, error: err instanceof Error ? err.message : String(err), retryable, usage: !LLM_CONFIGURED ? null : { task: 'BRIEF', model: MODEL, promptTokens: null, completionTokens: null, latencyMs: Date.now() - started } },
      },
      `${event.event_id}:result`,
    );
  }
  await sql`insert into brief_worker.processed_events (event_id) values (${event.event_id}) on conflict do nothing`;
  m.ack();
}

// HON-77: offer card + kickoff pack. Own durable, so the brief consumer above is untouched. AI_OFFER_AID=0 = acknowledged and skipped.
const AID_DURABLE = 'brief-worker-offer-aid';
const AID_CFG: LlmConfig = { ...CFG, stream: false, timeoutMs: 120_000 };
await jsm.consumers.add(STREAM_NAME, {
  durable_name: AID_DURABLE,
  ack_policy: AckPolicy.Explicit,
  filter_subject: SUBJECTS.OFFER_AID_REQUESTED,
  max_deliver: MAX_DELIVER,
  ack_wait: 150_000_000_000,
});

async function handleAid(m: JsMsg) {
  const event = OfferAidRequestedEventSchema.parse(m.json());
  const [seen] = await sql`select 1 from brief_worker.processed_events where event_id = ${event.event_id}`;
  if (seen) return m.ack();
  const { orderId } = event.data;
  const publishAid = (subject: string, e: OfferAidGeneratedEvent | OfferAidFailedEvent) => js.publish(subject, JSON.stringify(e), { msgID: `${event.event_id}:result` });
  if (process.env.AI_OFFER_AID === '0' || !LLM_CONFIGURED) {
    // Off or not set up: nothing is published and nothing is logged; the offer and the repo look as before.
    await sql`insert into brief_worker.processed_events (event_id) values (${event.event_id}) on conflict do nothing`;
    return m.ack();
  }
  try {
    const { card, kickoff, usage } = await generateAid(AID_CFG, event.data);
    await publishAid(SUBJECTS.OFFER_AID_GENERATED, { event_id: randomUUID(), type: SUBJECTS.OFFER_AID_GENERATED, occurred_at: new Date().toISOString(), data: { orderId, card, kickoff, usage } });
    console.log(`offer aid ready order=${orderId} card=${!!card} kickoff=${!!kickoff}`);
  } catch (err) {
    const retryable = isRetryable(err);
    if (retryable && m.info.deliveryCount < MAX_DELIVER) {
      const delay = 2 ** m.info.deliveryCount * 1000;
      console.warn(`offer aid order=${orderId} attempt ${m.info.deliveryCount} failed, retry in ${delay}ms: ${String(err)}`);
      return m.nak(delay);
    }
    console.error(`offer aid order=${orderId} failed permanently: ${String(err)}`);
    await publishAid(SUBJECTS.OFFER_AID_FAILED, {
      event_id: randomUUID(),
      type: SUBJECTS.OFFER_AID_FAILED,
      occurred_at: new Date().toISOString(),
      data: { orderId, error: err instanceof Error ? err.message : String(err), retryable, usage: { task: 'OFFER_AID', model: MODEL, promptTokens: null, completionTokens: null, latencyMs: 0 } },
    });
  }
  await sql`insert into brief_worker.processed_events (event_id) values (${event.event_id}) on conflict do nothing`;
  m.ack();
}

const aidMessages = await (await js.consumers.get(STREAM_NAME, AID_DURABLE)).consume();
void (async () => {
  for await (const m of aidMessages) {
    await handleAid(m).catch((err) => {
      console.error('offer aid handler crashed', err);
      m.nak(5000);
    });
  }
})();

const messages = await (await js.consumers.get(STREAM_NAME, DURABLE)).consume();
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void Promise.all([messages.close(), aidMessages.close()]));
console.log(`brief-worker started (model=${MODEL}, endpoint=${new URL(BASE_URL).host}${CFG.scopeCheck ? ', scope check on' : ', scope check off'}${LLM_CONFIGURED ? '' : ', LLM_API_KEY missing: every brief will fail'})`);
for await (const m of messages) {
  await handle(m).catch((err) => {
    console.error('handler crashed', err);
    m.nak(5000);
  });
}
await nc.drain();
await sql.end();
