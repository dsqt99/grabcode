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
