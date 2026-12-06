import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { BriefJobCreateSchema, BriefJobSchema, SUBJECTS } from '@grabcode/contracts/schemas';
import { briefJobs, outbox } from '../db/schema';
import { brief, testDb } from '../test/pglite';
import { BriefsService } from './briefs.service';

const create = (svc: BriefsService, extra: Record<string, unknown> = {}) =>
  svc.create(BriefJobCreateSchema.parse({ prompt: 'Spa cần đặt lịch hẹn', ...extra }));

const q = (n: number) => ({ id: `q${n}`, text: `Câu ${n}?`, options: ['A', 'B'] });

test('a job row from before HON-69 (no new columns set) reads as: no proposal, no questions, no stage', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const [row] = await db.insert(briefJobs).values({ prompt: 'cũ', tier: 'STANDARD', framework: 'Next.js' }).returning();
  await svc.markReady(row.id, brief()); // old worker event: no recommendation, no questions
  const job = await svc.get(row.id);
  assert.equal(job?.status, 'READY');
  assert.equal(job?.recommendation, null);
  assert.deepEqual(job?.questions, []);
  assert.equal(job?.stage, null);
  BriefJobSchema.parse(job);
});

test('old create body (no answers) still works and the event carries no answers', async () => {
  const db = await testDb();
  const job = await create(new BriefsService(db));
  const [ev] = await db.select().from(outbox).where(eq(outbox.subject, SUBJECTS.BRIEF_REQUESTED));
  assert.equal(job.status, 'PENDING');
  assert.equal((ev.payload as { data: Record<string, unknown> }).data.answers, undefined);
});

test('answers travel with the job to the worker, and a job made from answers never keeps questions', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc, { answers: [{ question: 'Có thanh toán không?', answer: 'Không' }] });
  const [ev] = await db.select().from(outbox).where(eq(outbox.subject, SUBJECTS.BRIEF_REQUESTED));
  assert.deepEqual((ev.payload as { data: { answers: unknown } }).data.answers, [{ question: 'Có thanh toán không?', answer: 'Không' }]);
  await svc.markReady(job.id, brief(), { questions: [q(1)] }); // a misbehaving worker asks again
  assert.deepEqual((await svc.get(job.id))?.questions, []);
});

test('questions are capped at 3 even if a worker sends more, and the proposal is kept', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  await svc.markReady(job.id, brief(), {
    questions: [q(1), q(2), q(3), q(4), q(5)],
    recommendation: { itemCode: 'DEMO_BOOKING', reason: 'Vì bạn nói spa cần đặt lịch nên chọn gói đặt lịch.' },
  });
  const got = await svc.get(job.id);
  assert.equal(got?.questions?.length, 3);
  assert.equal(got?.recommendation?.itemCode, 'DEMO_BOOKING');
});

test('the create body refuses more than 3 answers', () => {
  const a = { question: 'q', answer: 'a' };
  assert.equal(BriefJobCreateSchema.safeParse({ prompt: 'x', answers: [a, a, a, a] }).success, false);
});

test('stage only moves forward and never after the job finished', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  const stage = async () => (await svc.get(job.id))?.stage;
  assert.equal(await stage(), null);
  await svc.markStage(job.id, 'FEATURES');
  assert.equal(await stage(), 'FEATURES');
  await svc.markStage(job.id, 'SUMMARY'); // late / redelivered event
  assert.equal(await stage(), 'FEATURES');
  await svc.markStage(job.id, 'FEATURES'); // same step again
  assert.equal(await stage(), 'FEATURES');
  await svc.markStage(job.id, 'MILESTONES');
  assert.equal(await stage(), 'MILESTONES');
  await svc.markReady(job.id, brief());
  await svc.markStage(job.id, 'SCOPE');
  assert.equal(await stage(), 'MILESTONES');
});

// ---- HON-73: "Dừng" cancels the job on the server ----
import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import { BriefsController } from './briefs.controller';

test('HON-73: cancel moves a PENDING job to CANCELLED; a finished job is left as it is', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  const first = await svc.cancel(job.id);
  assert.equal(first?.cancelled, true);
  assert.equal(first?.job.status, 'CANCELLED');
  BriefJobSchema.parse(first?.job);
  assert.equal((await svc.cancel(job.id))?.cancelled, false, 'a second cancel changes nothing');

  const done = await create(svc);
  await svc.markReady(done.id, brief());
  const again = await svc.cancel(done.id);
  assert.equal(again?.cancelled, false);
  assert.equal(again?.job.status, 'READY');
  assert.ok(again?.job.brief, 'the finished brief is kept');
  assert.equal(await svc.cancel('00000000-0000-4000-8000-000000000000'), undefined);
});

test('HON-73: worker results arriving after the cancel are dropped and do not revive the job', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  await svc.markStage(job.id, 'SUMMARY');
  await svc.cancel(job.id);
  await svc.markStage(job.id, 'MILESTONES');
  await svc.markReady(job.id, brief(), { questions: [q(1)] });
  await svc.markFailed(job.id, 'late');
  const got = await svc.get(job.id);
  assert.equal(got?.status, 'CANCELLED');
  assert.equal(got?.brief, null);
  assert.equal(got?.error, null);
  assert.equal(got?.stage, 'SUMMARY');
});

test('HON-73: a cancelled job gives its IP slot back, but create-and-cancel stays capped', async () => {
  const db = await testDb();
  const ctl = new BriefsController(new BriefsService(db), db);
  const req = { ip: '203.0.113.7' } as Request;
  const make = () => ctl.create(req, { prompt: 'Spa cần đặt lịch hẹn' });
  const is429 = (e: unknown) => e instanceof HttpException && e.getStatus() === 429;
  for (let i = 0; i < 20; i++) await make();
  await assert.rejects(make(), is429, '20 live jobs per hour, as before');

  // Cancelled jobs do not count: after cancelling, the same IP can ask again.
  const other = { ip: '203.0.113.8' } as Request;
  const a = await ctl.create(other, { prompt: 'x' });
  for (let i = 0; i < 19; i++) await ctl.create(other, { prompt: 'x' });
  await ctl.cancel(other, a.id);
  await ctl.cancel(other, a.id); // a second cancel gives nothing more back
  await ctl.create(other, { prompt: 'x' });
  await assert.rejects(ctl.create(other, { prompt: 'x' }), is429);

  // The LLM call of a cancelled job still runs, so every job counts toward a looser cap (60 per hour).
  const loop = { ip: '203.0.113.9' } as Request;
  for (let i = 0; i < 60; i++) {
    const j = await ctl.create(loop, { prompt: 'x' });
    await ctl.cancel(loop, j.id);
  }
  await assert.rejects(ctl.create(loop, { prompt: 'x' }), is429);
  await assert.rejects(ctl.cancel(loop, 'not-a-uuid'), (e) => e instanceof HttpException && e.getStatus() === 404);
});

// ---- HON-67 home (HON-74): content of the clickable sketch ----
import { BriefGeneratedEventSchema } from '@grabcode/contracts/schemas';
import { withoutBadPreview } from './briefs.consumer';

const PREVIEW = {
  brand: 'Spa Hoa Sen',
  tagline: 'Thư giãn giữa phố',
  items: [
    { name: 'Gội đầu dưỡng sinh', detail: '150.000đ' },
    { name: 'Massage chân', detail: '200.000đ' },
    { name: 'Chăm sóc da', detail: '350.000đ' },
  ],
  cta: 'Đặt lịch',
  accent: 'teal' as const,
};

test('HON-74: preview is stored with the brief and read back by GET', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  assert.equal(job.preview, null, 'no preview while PENDING');
  await svc.markReady(job.id, brief(), { preview: PREVIEW });
  const got = await svc.get(job.id);
  assert.deepEqual(got?.preview, PREVIEW);
  BriefJobSchema.parse(got);
  // A job made from answers gets a preview too.
  const answered = await create(svc, { answers: [{ question: 'Có thanh toán không?', answer: 'Không' }] });
  await svc.markReady(answered.id, brief(), { preview: PREVIEW });
  assert.deepEqual((await svc.get(answered.id))?.preview, PREVIEW);
});

test('HON-74: a malformed preview from a worker is stored as null and the brief is still READY', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const bad = [
    'Spa Hoa Sen',
    { ...PREVIEW, accent: 'neon' },
    { ...PREVIEW, items: PREVIEW.items.slice(0, 2) },
    { ...PREVIEW, brand: 'x'.repeat(41) },
    { ...PREVIEW, items: [...PREVIEW.items, ...PREVIEW.items, PREVIEW.items[0]] },
  ];
  for (const preview of bad) {
    const job = await create(svc);
    await svc.markReady(job.id, brief(), { preview });
    const got = await svc.get(job.id);
    assert.equal(got?.status, 'READY');
    assert.equal(got?.preview, null, JSON.stringify(preview).slice(0, 60));
    const [row] = await db.select({ preview: briefJobs.preview }).from(briefJobs).where(eq(briefJobs.id, job.id));
    assert.equal(row.preview, null, 'nothing unchecked reaches the column');
  }
});

test('HON-74: old jobs and old workers (no preview) read back as no preview', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const [row] = await db.insert(briefJobs).values({ prompt: 'cũ', tier: 'STANDARD', framework: 'Next.js' }).returning();
  assert.equal((await svc.get(row.id))?.preview, null);
  await svc.markReady(row.id, brief()); // old worker event: no preview key
  const got = await svc.get(row.id);
  assert.equal(got?.status, 'READY');
  assert.equal(got?.preview, null);
  BriefJobSchema.parse(got);
});

test('HON-74: cancelled and failed jobs have no preview, even if a late result carries one', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const cancelled = await create(svc);
  await svc.cancel(cancelled.id);
  await svc.markReady(cancelled.id, brief(), { preview: PREVIEW });
  assert.equal((await svc.get(cancelled.id))?.preview, null);
  const failed = await create(svc);
  await svc.markFailed(failed.id, 'LLM 500');
  await svc.markReady(failed.id, brief(), { preview: PREVIEW });
  assert.equal((await svc.get(failed.id))?.preview, null);
  // Even a row that somehow holds a preview does not show it unless READY.
  await db.update(briefJobs).set({ preview: PREVIEW }).where(eq(briefJobs.id, failed.id));
  assert.equal((await svc.get(failed.id))?.preview, null);
});

test('HON-74: brief.generated with a malformed preview still parses (preview dropped); a good one is kept', () => {
  const event = (preview: unknown) => ({
    event_id: '00000000-0000-4000-8000-000000000001',
    type: SUBJECTS.BRIEF_GENERATED,
    occurred_at: new Date().toISOString(),
    data: { jobId: '00000000-0000-4000-8000-000000000002', brief: brief(), model: 'm', preview },
  });
  assert.equal(BriefGeneratedEventSchema.safeParse(event({ ...PREVIEW, accent: 'neon' })).success, false, 'the contract alone would reject it');
  assert.equal(BriefGeneratedEventSchema.parse(withoutBadPreview(event({ ...PREVIEW, accent: 'neon' }))).data.preview, null);
  assert.deepEqual(BriefGeneratedEventSchema.parse(withoutBadPreview(event(PREVIEW))).data.preview, PREVIEW);
  const { preview: _p, ...oldData } = event(undefined).data;
  const old = { ...event(undefined), data: oldData };
  assert.equal(withoutBadPreview(old), old, 'an old worker event is passed through untouched');
  assert.equal(withoutBadPreview('garbage'), 'garbage');
  assert.equal(withoutBadPreview(null), null);
});

// ---- HON-76 A1: scope check + AI call log ----
import { aiCalls } from '../db/schema';
import { withoutBadScopeCheck } from './briefs.consumer';

const SCOPE = {
  fit: 'BIG' as const,
  note: 'Yêu cầu hơi to cho một đơn.',
  outOfScopeParts: ['Thanh toán thật'],
  split: [{ title: 'Trang bán hàng', itemCode: 'DEMO_LANDING' as const, note: '' }],
  decline: null,
};
const USAGE = { task: 'BRIEF' as const, model: 'qwen', promptTokens: 900, completionTokens: 1200, latencyMs: 41000 };

test('scope check is stored with a READY job and read back; a job without one reads null', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const a = await create(svc);
  await svc.markReady(a.id, brief(), { scopeCheck: SCOPE });
  assert.deepEqual((await svc.get(a.id))?.scopeCheck, SCOPE);
  const b = await create(svc);
  await svc.markReady(b.id, brief());
  assert.equal((await svc.get(b.id))?.scopeCheck, null);
  BriefJobSchema.parse(await svc.get(a.id));
});

test('a malformed scope check is dropped, the brief is still READY', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  await svc.markReady(job.id, brief(), { scopeCheck: { fit: 'HUGE', split: [] } });
  const got = await svc.get(job.id);
  assert.equal(got?.status, 'READY');
  assert.equal(got?.scopeCheck, null);
});

test('consumer guard: bad scopeCheck becomes null, good or absent passes through untouched', () => {
  const ev = (scopeCheck: unknown) => ({ data: { jobId: 'x', scopeCheck } });
  assert.equal((withoutBadScopeCheck(ev({ fit: 'x' })) as { data: { scopeCheck: unknown } }).data.scopeCheck, null);
  const good = ev(SCOPE);
  assert.equal(withoutBadScopeCheck(good), good);
  const none = { data: { jobId: 'x' } };
  assert.equal(withoutBadScopeCheck(none), none);
  assert.equal(withoutBadScopeCheck(null), null);
});

test('one ai_calls row per applied result: tokens, time and ok are kept; a redelivery or a cancelled job adds none', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  await svc.markReady(job.id, brief(), { usage: USAGE });
  await svc.markReady(job.id, brief(), { usage: USAGE }); // redelivered
  const rows = await db.select().from(aiCalls).where(eq(aiCalls.refId, job.id));
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].task, rows[0].ok, rows[0].promptTokens, rows[0].completionTokens, rows[0].latencyMs, rows[0].accepted], ['BRIEF', true, 900, 1200, 41000, null]);

  const gone = await create(svc);
  await svc.cancel(gone.id);
  await svc.markReady(gone.id, brief(), { usage: USAGE });
  assert.equal((await db.select().from(aiCalls).where(eq(aiCalls.refId, gone.id))).length, 0);

  const bad = await create(svc);
  await svc.markFailed(bad.id, 'LLM 500', { ...USAGE, promptTokens: null, completionTokens: null });
  const [f] = await db.select().from(aiCalls).where(eq(aiCalls.refId, bad.id));
  assert.deepEqual([f.ok, f.error, f.promptTokens], [false, 'LLM 500', null]);
});

test('a worker that sends no usage (older worker) still works and logs nothing', async () => {
  const db = await testDb();
  const svc = new BriefsService(db);
  const job = await create(svc);
  await svc.markReady(job.id, brief());
  assert.equal((await db.select().from(aiCalls).where(eq(aiCalls.refId, job.id))).length, 0);
});
