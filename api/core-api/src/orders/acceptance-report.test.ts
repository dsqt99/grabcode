// HON-76 A4: the acceptance table is built by code, the AI only phrases it; every way the AI could overstate is cut.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { AiReportRequestedEventSchema, buildAcceptanceRows, cleanReportText, SUBJECTS } from '@grabcode/contracts/schemas';
import { aiCalls, orders, outbox } from '../db/schema';
import { addOrder, addUser, brief, testDb } from '../test/pglite';
import { OrdersService } from './orders.service';

const CRIT = [
  { id: 'AC1', text: 'Đặt được bàn trên điện thoại', passed: false },
  { id: 'AC2', text: 'Có trang liên hệ', passed: false },
  { id: 'AC3', text: 'Có trang giá', passed: false },
  { id: 'AC4', text: 'Có trang tin tức', passed: false },
];

test('rows: only a "done" with proof is PROVEN; no claim is "chưa kiểm được"; unknown claims are ignored', () => {
  const rows = buildAcceptanceRows(CRIT, [
    { criterionId: 'AC1', status: 'MET', evidence: 'Xem tại https://demo.example.vn/dat-ban' },
    { criterionId: 'AC2', status: 'MET', evidence: '  ' },
    { criterionId: 'AC3', status: 'PARTIAL', evidence: 'mới có bản nháp' },
    { criterionId: 'ZZ', status: 'MET', evidence: 'x' },
  ]);
  assert.deepEqual(rows.map((r) => r.verdict), ['PROVEN', 'NO_PROOF', 'PARTIAL', 'NOT_CLAIMED']);
  assert.equal(rows[0].evidenceUrl, 'https://demo.example.vn/dat-ban');
  assert.equal(rows[1].evidence, null);
  assert.equal(buildAcceptanceRows(CRIT, undefined).every((r) => r.verdict === 'NOT_CLAIMED'), true);
});

test('cleanReportText: "done" words on an unproven row, "checked" words, links and unknown ids are dropped', () => {
  const rows = buildAcceptanceRows(CRIT, [
    { criterionId: 'AC1', status: 'MET', evidence: 'link' },
    { criterionId: 'AC2', status: 'MET' },
  ]);
  const t = cleanReportText(rows, {
    summary: 'Tất cả đều đạt yêu cầu.',
    rows: [
      { criterionId: 'AC1', plain: 'Coder báo đã làm xong phần đặt bàn và có ghi chỗ xem.' },
      { criterionId: 'AC2', plain: 'Trang liên hệ đã hoàn thành.' },
      { criterionId: 'AC3', plain: 'Coder chưa khai gì cho trang giá, nên hỏi lại coder.' },
      { criterionId: 'AC4', plain: 'Xem https://evil.example/x' },
      { criterionId: 'NOPE', plain: 'Không có tiêu chí này.' },
    ],
  });
  assert.deepEqual(t?.rows.map((r) => r.criterionId), ['AC1', 'AC3']);
  assert.equal(t?.summary, null); // says "đạt" while not everything is proven
  // nothing left = null
  assert.equal(cleanReportText(rows, { summary: 'AI đã kiểm tra xong, ổn.', rows: [] }), null);
  assert.equal(cleanReportText(rows, { nonsense: true }), null);
  // control characters and blanks are tidied
  const tidy = cleanReportText(rows, { summary: null, rows: [{ criterionId: 'AC1', plain: 'Coder\u0007  báo\n xong.' }] });
  assert.equal(tidy?.rows[0].plain, 'Coder báo xong.');
});

const crit = () => ({ ...brief([100]), acceptanceCriteria: CRIT });
async function setup() {
  const db = await testDb();
  const customer = await addUser(db, ['CUSTOMER']);
  const coder = await addUser(db, ['CODER']);
  const o = await addOrder(db, customer.id, { status: 'IN_PROGRESS', coderUserId: coder.id, brief: crit() });
  return { db, customer, coder, o, svc: new OrdersService(db) };
}
const reload = async (db: Awaited<ReturnType<typeof testDb>>, id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0].brief.milestones[0];

test('submit stores claims of known criteria and asks for the plain-words table; AI_ACCEPTANCE_REPORT=0 asks for nothing', async () => {
  const { db, coder, o, svc } = await setup();
  const claims = [
    { criterionId: 'AC1', status: 'MET' as const, evidence: 'https://demo.example.vn' },
    { criterionId: 'AC1', status: 'PARTIAL' as const, evidence: 'later wins' },
    { criterionId: 'BAD', status: 'MET' as const },
  ];
  await svc.submitMilestone(coder, o.id, 'M1', { commitHash: null, deliveryUrl: 'https://demo.example.vn', note: null, claims });
  const m = await reload(db, o.id);
  assert.deepEqual(m.claims, [{ criterionId: 'AC1', status: 'PARTIAL', evidence: 'later wins' }]);
  const ev = (await db.select().from(outbox)).filter((e) => e.subject === SUBJECTS.AI_REPORT_REQUESTED);
  assert.equal(ev.length, 1);
  const d = AiReportRequestedEventSchema.parse(ev[0].payload).data;
  assert.equal(d.rows.length, 4);
  assert.equal(d.rows[0].verdict, 'PARTIAL');
  assert.equal(d.submittedAt, m.submittedAt);

  // off: no event, the table still works (it is built from the claims)
  const off = await setup();
  process.env.AI_ACCEPTANCE_REPORT = '0';
  try {
    await off.svc.submitMilestone(off.coder, off.o.id, 'M1', { commitHash: null, deliveryUrl: 'https://demo.example.vn', note: null, claims });
  } finally {
    delete process.env.AI_ACCEPTANCE_REPORT;
  }
  assert.equal((await off.db.select().from(outbox)).filter((e) => e.subject === SUBJECTS.AI_REPORT_REQUESTED).length, 0);
  assert.equal((await reload(off.db, off.o.id)).claims?.length, 1);
  // no claims: nothing to phrase
  const none = await setup();
  await none.svc.submitMilestone(none.coder, none.o.id, 'M1', { commitHash: null, deliveryUrl: 'https://demo.example.vn', note: null });
  assert.equal((await none.db.select().from(outbox)).filter((e) => e.subject === SUBJECTS.AI_REPORT_REQUESTED).length, 0);
});

const usage = { task: 'ACCEPTANCE_REPORT' as const, model: 'fake', promptTokens: 120, completionTokens: 40, latencyMs: 900 };

test('applyAiReport: stored once for the same submit, cleaned again, stale or failed answers add no text; one log row each', async () => {
  const { db, customer, coder, o, svc } = await setup();
  await svc.submitMilestone(coder, o.id, 'M1', { commitHash: null, deliveryUrl: 'https://demo.example.vn', note: null, claims: [{ criterionId: 'AC1', status: 'MET', evidence: 'https://demo.example.vn' }] });
  const { submittedAt } = await reload(db, o.id);
  const base = { orderId: o.id, milestoneId: 'M1', submittedAt: submittedAt!, usage };

  // stale submit: ignored
  await svc.applyAiReport({ ...base, submittedAt: '2000-01-01T00:00:00.000Z', ok: true, text: { summary: 'x', rows: [] } });
  assert.equal((await reload(db, o.id)).aiReport, undefined);

  // the worker is not trusted: "đạt" on an unproven row is cut here too
  await svc.applyAiReport({
    ...base,
    ok: true,
    text: { summary: 'Coder khai 1 trên 4 tiêu chí và có bằng chứng.', rows: [{ criterionId: 'AC1', plain: 'Coder báo xong phần đặt bàn.' }, { criterionId: 'AC2', plain: 'Đã đạt.' }] },
  });
  const m = await reload(db, o.id);
  assert.deepEqual(m.aiReport?.rows, [{ criterionId: 'AC1', plain: 'Coder báo xong phần đặt bàn.' }]);
  assert.equal(m.aiReport?.forSubmittedAt, submittedAt);

  // a redelivery changes nothing and adds no log row
  await svc.applyAiReport({ ...base, ok: true, text: { summary: 'khác', rows: [] } });
  assert.equal((await reload(db, o.id)).aiReport?.summary, 'Coder khai 1 trên 4 tiêu chí và có bằng chứng.');
  const calls = await db.select().from(aiCalls).where(eq(aiCalls.refId, `${o.id}:M1`));
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].task, calls[0].ok, calls[0].promptTokens, calls[0].completionTokens, calls[0].latencyMs], ['ACCEPTANCE_REPORT', true, 120, 40, 900]);

  // approving after the report marks the call as taken
  await svc.reviewMilestone(customer, o.id, 'M1', true, null);
  assert.equal((await db.select().from(aiCalls).where(eq(aiCalls.refId, `${o.id}:M1`)))[0].accepted, true);
});

test('applyAiReport: a failed call leaves no text, logs the error, and the order flow goes on', async () => {
  const { db, customer, coder, o, svc } = await setup();
  await svc.submitMilestone(coder, o.id, 'M1', { commitHash: null, deliveryUrl: 'https://demo.example.vn', note: null, claims: [{ criterionId: 'AC1', status: 'MET', evidence: 'x' }] });
  const { submittedAt } = await reload(db, o.id);
  await svc.applyAiReport({ orderId: o.id, milestoneId: 'M1', submittedAt: submittedAt!, ok: false, error: 'LLM 500', text: null, usage });
  assert.equal((await reload(db, o.id)).aiReport, undefined);
  const [row] = await db.select().from(aiCalls).where(eq(aiCalls.refId, `${o.id}:M1`));
  assert.deepEqual([row.ok, row.error], [false, 'LLM 500']);
  const done = await svc.reviewMilestone(customer, o.id, 'M1', true, null); // approve still works
  assert.ok(done);
});

test('a customer cannot plant claims or an AI text through the brief of a new order, and a revision clears them', async () => {
  const { freshBrief, reopenForRevision } = await import('./transition');
  const dirty = { ...crit(), milestones: [{ ...crit().milestones[0], claims: [{ criterionId: 'AC1', status: 'MET' as const }], aiReport: { summary: 'Tất cả đạt', rows: [], forSubmittedAt: 'x', model: null } }] };
  const fresh = freshBrief(dirty).milestones[0];
  assert.equal(fresh.claims, undefined);
  assert.equal(fresh.aiReport, undefined);
  const reopened = reopenForRevision(dirty, 'sửa lại').milestones[0];
  assert.equal(reopened.claims, undefined);
  assert.equal(reopened.aiReport, undefined);
});
