// ai-worker (HON-76): AI tasks bound to an order, one consumer, one task per subject: acceptance report (A4), chat assist (C1).
// Idempotent via ai_worker.processed_events; retryable failures are NAKed with exponential backoff. AI only suggests:
// this worker never changes an order, never touches money and never messages anyone.
import { randomUUID } from 'node:crypto';
import { AckPolicy, connect, type JsMsg } from 'nats';
import postgres from 'postgres';
import { AiChatRequestedEventSchema, AiReportRequestedEventSchema, STREAM_NAME, STREAM_SUBJECTS, SUBJECTS, type AiChatCompletedEvent, type AiReportCompletedEvent } from '@grabcode/contracts/schemas';
import { isRetryable, llmEnv, NonRetryable, type LlmConfig } from './llm';
import { suggest } from './chat';
import { writeReport } from './report';

const env = llmEnv(process.env);
const CFG: LlmConfig = { baseUrl: env.baseUrl, model: env.model, apiKey: env.apiKey, timeoutMs: 120_000 }; // below ack_wait
/** Per task on/off. AI_ACCEPTANCE_REPORT=0: requests are acknowledged and skipped, the customer keeps the plain table. */
const REPORT_ON = process.env.AI_ACCEPTANCE_REPORT !== '0';
/** AI_CHAT_ASSIST=0 switches off rewrite, summary and the scope flag together; AI_CHAT_SCOPE_FLAG=0 only the flag. */
const CHAT_ON = process.env.AI_CHAT_ASSIST !== '0';
const FLAG_ON = process.env.AI_CHAT_SCOPE_FLAG !== '0';
const DURABLE = 'ai-worker';
const MAX_DELIVER = 5;

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://grabcode:grabcode@127.0.0.1:5433/grabcode', { onnotice: () => {} });
await sql`create schema if not exists ai_worker`;
await sql`create table if not exists ai_worker.processed_events (
  event_id text primary key, processed_at timestamptz not null default now())`;

const nc = await connect({ servers: process.env.NATS_URL ?? 'nats://127.0.0.1:4223' });
const jsm = await nc.jetstreamManager();
await jsm.streams.add({ name: STREAM_NAME, subjects: STREAM_SUBJECTS }).catch(() => jsm.streams.update(STREAM_NAME, { subjects: STREAM_SUBJECTS }));
const filter_subjects = [SUBJECTS.AI_REPORT_REQUESTED, SUBJECTS.AI_CHAT_REQUESTED];
await jsm.consumers
  .add(STREAM_NAME, { durable_name: DURABLE, ack_policy: AckPolicy.Explicit, filter_subjects, max_deliver: MAX_DELIVER, ack_wait: 180_000_000_000 })
  .catch(() => jsm.consumers.update(STREAM_NAME, DURABLE, { filter_subjects, max_deliver: MAX_DELIVER }));
const js = nc.jetstream();

async function handleReport(m: JsMsg) {
  const event = AiReportRequestedEventSchema.parse(m.json());
  if (!REPORT_ON) return;
  const d = event.data;
  const base = { orderId: d.orderId, milestoneId: d.milestoneId, submittedAt: d.submittedAt };
  let data: AiReportCompletedEvent['data'];
  try {
    if (!env.configured) throw new NonRetryable('AI chưa được cấu hình: thiếu LLM_API_KEY');
    const { text, usage } = await writeReport(CFG, d);
    data = { ...base, ok: !!text, error: text ? null : 'Kết quả AI không dùng được sau khi lọc', text, usage };
  } catch (err) {
    if (isRetryable(err) && m.info.deliveryCount < MAX_DELIVER) {
      const delay = 2 ** m.info.deliveryCount * 1000;
      console.warn(`report ${d.orderId}/${d.milestoneId} attempt ${m.info.deliveryCount} failed, retry in ${delay}ms: ${String(err)}`);
      m.nak(delay);
      throw new Retrying();
    }
    console.error(`report ${d.orderId}/${d.milestoneId} failed permanently: ${String(err)}`);
    data = { ...base, ok: false, error: err instanceof Error ? err.message : String(err), text: null, usage: env.configured ? { task: 'ACCEPTANCE_REPORT', model: CFG.model, promptTokens: null, completionTokens: null, latencyMs: 0 } : null };
  }
  const out: AiReportCompletedEvent = { event_id: randomUUID(), type: SUBJECTS.AI_REPORT_COMPLETED, occurred_at: new Date().toISOString(), data };
  await js.publish(SUBJECTS.AI_REPORT_COMPLETED, JSON.stringify(out), { msgID: `${event.event_id}:result` });
}

async function handleChat(m: JsMsg) {
  const event = AiChatRequestedEventSchema.parse(m.json());
  const d = event.data;
  // Off: nothing is published, the job stays PENDING on the core-api side (the UI times out and shows no suggestion).
  if (!CHAT_ON || (d.kind === 'SCOPE_FLAG' && !FLAG_ON)) return;
  const base = { jobId: d.jobId, orderId: d.orderId };
  let data: AiChatCompletedEvent['data'];
  try {
    if (!env.configured) throw new NonRetryable('AI chưa được cấu hình: thiếu LLM_API_KEY');
    const { result, usage } = await suggest(CFG, d);
    data = { ...base, ok: !!result, error: result ? null : 'Kết quả AI không dùng được sau khi lọc', result, usage };
  } catch (err) {
    if (isRetryable(err) && m.info.deliveryCount < MAX_DELIVER) {
      const delay = 2 ** m.info.deliveryCount * 1000;
      console.warn(`chat ${d.kind} ${d.jobId} attempt ${m.info.deliveryCount} failed, retry in ${delay}ms: ${String(err)}`);
      m.nak(delay);
      throw new Retrying();
    }
    console.error(`chat ${d.kind} ${d.jobId} failed permanently: ${String(err)}`);
    data = { ...base, ok: false, error: err instanceof Error ? err.message : String(err), result: null, usage: env.configured ? { task: 'CHAT_ASSIST', model: CFG.model, promptTokens: null, completionTokens: null, latencyMs: 0 } : null };
  }
  const out: AiChatCompletedEvent = { event_id: randomUUID(), type: SUBJECTS.AI_CHAT_COMPLETED, occurred_at: new Date().toISOString(), data };
  await js.publish(SUBJECTS.AI_CHAT_COMPLETED, JSON.stringify(out), { msgID: `${event.event_id}:result` });
}

class Retrying extends Error {}

async function handle(m: JsMsg) {
  const body = m.json<{ event_id?: string }>();
  const eventId = body.event_id ?? '';
  const [seen] = await sql`select 1 from ai_worker.processed_events where event_id = ${eventId}`;
  if (seen) return m.ack();
  try {
    if (m.subject === SUBJECTS.AI_CHAT_REQUESTED) await handleChat(m);
    else await handleReport(m);
  } catch (err) {
    if (err instanceof Retrying) return;
    throw err;
  }
  await sql`insert into ai_worker.processed_events (event_id) values (${eventId}) on conflict do nothing`;
  m.ack();
}

const messages = await (await js.consumers.get(STREAM_NAME, DURABLE)).consume();
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void messages.close());
console.log(`ai-worker started (model=${env.model}, endpoint=${new URL(env.baseUrl).host}, acceptance report ${REPORT_ON ? 'on' : 'off'}, chat assist ${CHAT_ON ? 'on' : 'off'}, scope flag ${CHAT_ON && FLAG_ON ? 'on' : 'off'}${env.configured ? '' : ', LLM_API_KEY missing: every task will fail'})`);
for await (const m of messages) {
  await handle(m).catch((err) => {
    console.error('handler crashed', err);
    m.nak(5000);
  });
}
await nc.drain();
await sql.end();
