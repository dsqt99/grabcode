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
