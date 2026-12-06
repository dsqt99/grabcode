// HON-76 C1: chat assistant. It suggests only; contact details only alert; every way the AI could overreach is cut.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AiChatRequestedEventSchema, ChatFlaggedEventSchema, SUBJECTS, cleanAssistResult, detectContactLeak } from '@grabcode/contracts/schemas';
import { aiAssistJobs, aiCalls, orderMessages, orders, outbox } from '../db/schema';
import { addOrder, addUser, brief, testDb } from '../test/pglite';
import { AssistService, ASSIST_HOURLY_LIMIT } from './assist.service';
import { OrdersService } from './orders.service';

test('detectContactLeak: phone, Zalo and private transfer; ordinary talk and prices are not flagged', () => {
  assert.deepEqual(detectContactLeak('gọi mình 0912 345 678 nhé'), ['PHONE']);
  assert.deepEqual(detectContactLeak('số +84 912-345-678'), ['PHONE']);
  assert.deepEqual(detectContactLeak('add zalo mình nhé'), ['ZALO']);
  assert.deepEqual(detectContactLeak('nhắn qua Zalo.me/abc'), ['ZALO']);
  assert.deepEqual(detectContactLeak('chuyển khoản riêng cho mình, STK 0123456789 MB'), ['BANK']);
  assert.deepEqual(detectContactLeak('stk 0123456789'), ['BANK']);
  assert.deepEqual(detectContactLeak('Chuyển khoản ngoài sàn cho nhanh'), ['BANK']);
  assert.deepEqual(detectContactLeak('Mình muốn thêm nút đặt bàn, giá khoảng 2.500.000 đ, giao thứ sáu'), []);
  assert.deepEqual(detectContactLeak('Đơn GC1006 đã chuyển khoản trên sàn rồi'), []);
  assert.deepEqual(detectContactLeak(''), []);
});

test('cleanRewrite: no new numbers, no link, no new contact detail; tidy text passes', () => {
  const draft = 'cho mình đổi nút thành màu xanh trước thứ 6 nhé';
  assert.deepEqual(cleanAssistResult('REWRITE', draft, { text: 'Bạn đổi giúp mình nút sang màu xanh, hạn thứ sáu nhé.' }), { text: 'Bạn đổi giúp mình nút sang màu xanh, hạn thứ sáu nhé.' });
  assert.equal(cleanAssistResult('REWRITE', draft, { text: 'Đổi nút sang màu xanh, xong trong 2 ngày.' }), null); // new number
  assert.equal(cleanAssistResult('REWRITE', draft, { text: 'Đổi nút xanh, xem https://evil.example/x' }), null);
  assert.equal(cleanAssistResult('REWRITE', draft, { text: 'Đổi nút xanh, liên hệ zalo mình' }), null);
  assert.equal(cleanAssistResult('REWRITE', draft, { text: '' }), null);
  assert.equal(cleanAssistResult('REWRITE', draft, { nope: 1 }), null);
  // a number the draft already had stays
  assert.ok(cleanAssistResult('REWRITE', 'làm 3 trang', { text: 'Bạn làm giúp mình 3 trang nhé.' }));
});

test('summary and scope flag cleaning', () => {
  assert.deepEqual(cleanAssistResult('SUMMARY', '', { points: ['Đã chốt màu xanh.', 'Xem https://x.vn', '  Chờ khách gửi logo.  '] }), { points: ['Đã chốt màu xanh.', 'Chờ khách gửi logo.'] });
  assert.equal(cleanAssistResult('SUMMARY', '', { points: ['Gọi 0912345678'] }), null);
  assert.deepEqual(cleanAssistResult('SCOPE_FLAG', '', { outOfScope: false, reason: 'tuỳ', suggestedOrderTitle: 'x' }), { outOfScope: false, reason: null, suggestedOrderTitle: null });
  assert.deepEqual(cleanAssistResult('SCOPE_FLAG', '', { outOfScope: true, reason: 'Khách đòi thêm trang thanh toán.', suggestedOrderTitle: 'Trang thanh toán' }), { outOfScope: true, reason: 'Khách đòi thêm trang thanh toán.', suggestedOrderTitle: 'Trang thanh toán' });
  assert.equal(cleanAssistResult('SCOPE_FLAG', '', { outOfScope: true, reason: null, suggestedOrderTitle: null }), null);
  assert.equal(cleanAssistResult('SCOPE_FLAG', '', { outOfScope: true, reason: 'xem http://x', suggestedOrderTitle: null }), null);
});

async function setup() {
  const db = await testDb();
  const customer = await addUser(db, ['CUSTOMER']);
  const coder = await addUser(db, ['CODER']);
  const stranger = await addUser(db, ['CUSTOMER']);
  const o = await addOrder(db, customer.id, { status: 'IN_PROGRESS', coderUserId: coder.id, brief: { ...brief([100]), inScope: ['Trang đặt bàn'], outOfScope: ['Thanh toán'] } });
  return { db, customer, coder, stranger, o, svc: new OrdersService(db), assist: new AssistService(db) };
}
const events = async (db: Awaited<ReturnType<typeof testDb>>, subject: string) => (await db.select().from(outbox)).filter((e) => e.subject === subject);
const usage = { task: 'CHAT_ASSIST' as const, model: 'fake', promptTokens: 80, completionTokens: 30, latencyMs: 500 };

test('a message with a phone number still goes through and tells ops (without its text); CHAT_CONTACT_ALERT=0 stays silent', async () => {
  const { db, customer, coder, o, svc } = await setup();
  const m = await svc.sendMessage(customer, o.id, 'gọi mình 0912345678 nhé');
  assert.equal(m.text, 'gọi mình 0912345678 nhé'); // not blocked, not altered
  const [e] = await events(db, SUBJECTS.CHAT_FLAGGED);
  const d = ChatFlaggedEventSchema.parse(e.payload).data;
  assert.deepEqual([d.orderId, d.senderRole, d.kinds], [o.id, 'CUSTOMER', ['PHONE']]);
  assert.equal(JSON.stringify(e.payload).includes('0912345678'), false);
  await svc.sendMessage(coder, o.id, 'ok, add zalo mình nhé');
  assert.equal((await events(db, SUBJECTS.CHAT_FLAGGED)).length, 2);
  await svc.sendMessage(customer, o.id, 'cảm ơn bạn');
  assert.equal((await events(db, SUBJECTS.CHAT_FLAGGED)).length, 2);
  process.env.CHAT_CONTACT_ALERT = '0';
  try {
    await svc.sendMessage(customer, o.id, 'zalo mình đây');
  } finally {
    delete process.env.CHAT_CONTACT_ALERT;
  }
  assert.equal((await events(db, SUBJECTS.CHAT_FLAGGED)).length, 2);
});

test('only a customer message queues the scope check; the request carries the spec in a fixed shape; toggles work', async () => {
  const { db, customer, coder, o, svc } = await setup();
  await svc.sendMessage(coder, o.id, 'Mình làm xong trang đặt bàn rồi nhé');
  assert.equal((await events(db, SUBJECTS.AI_CHAT_REQUESTED)).length, 0);
  const m = await svc.sendMessage(customer, o.id, 'Thêm giúp mình trang thanh toán nhé');
  const [e] = await events(db, SUBJECTS.AI_CHAT_REQUESTED);
  const d = AiChatRequestedEventSchema.parse(e.payload).data;
  assert.deepEqual([d.kind, d.role, d.text], ['SCOPE_FLAG', 'CUSTOMER', 'Thêm giúp mình trang thanh toán nhé']);
  assert.deepEqual(d.spec.outOfScope, ['Thanh toán']);
  assert.equal(d.recent.at(-1)?.text, 'Thêm giúp mình trang thanh toán nhé');
  const [job] = await db.select().from(aiAssistJobs).where(eq(aiAssistJobs.id, d.jobId));
  assert.deepEqual([job.kind, job.refMessageId, job.status], ['SCOPE_FLAG', m.id, 'PENDING']);
  process.env.AI_CHAT_SCOPE_FLAG = '0';
  try {
    await svc.sendMessage(customer, o.id, 'Thêm cả giỏ hàng nữa');
  } finally {
    delete process.env.AI_CHAT_SCOPE_FLAG;
  }
  assert.equal((await events(db, SUBJECTS.AI_CHAT_REQUESTED)).length, 1);
});

test('a flag becomes visible to both parties only after the worker answers, once, cleaned; the customer can take or leave it', async () => {
  const { db, customer, coder, stranger, o, svc, assist } = await setup();
  const m = await svc.sendMessage(customer, o.id, 'Thêm giúp mình trang thanh toán nhé');
  const [job] = await db.select().from(aiAssistJobs).where(eq(aiAssistJobs.orderId, o.id));
  assert.deepEqual(await assist.flags(customer.id, o.id), []); // not yet
  const done = { jobId: job.id, orderId: o.id, ok: true, result: { outOfScope: true, reason: 'Khách đòi thêm trang thanh toán.', suggestedOrderTitle: 'Trang thanh toán' }, usage };
  await assist.apply(done);
  await assist.apply({ ...done, result: { outOfScope: true, reason: 'khác', suggestedOrderTitle: null } }); // redelivery: no change
  for (const u of [customer, coder]) assert.deepEqual(await assist.flags(u.id, o.id), [{ jobId: job.id, messageId: m.id, reason: 'Khách đòi thêm trang thanh toán.', suggestedOrderTitle: 'Trang thanh toán' }]);
  await assert.rejects(assist.flags(stranger.id, o.id));
  const calls = await db.select().from(aiCalls).where(eq(aiCalls.refId, job.id));
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].task, calls[0].promptTokens, calls[0].accepted], ['CHAT_ASSIST', 80, null]);
  await assert.rejects(assist.answer(coder.id, o.id, job.id, true)); // the coder does not answer for the customer
  await assist.answer(customer.id, o.id, job.id, true);
  await assist.answer(customer.id, o.id, job.id, false); // only the first answer counts
  assert.equal((await db.select().from(aiCalls).where(eq(aiCalls.refId, job.id)))[0].accepted, true);
  // the order itself is untouched
  const [after] = await db.select().from(orders).where(eq(orders.id, o.id));
  assert.equal(after.status, 'IN_PROGRESS');
  assert.equal((await db.select().from(orderMessages).where(eq(orderMessages.orderId, o.id))).length, 1);
});

test('a failed or unusable answer leaves no flag and the chat works; "not out of scope" shows nothing', async () => {
  const { db, customer, o, svc, assist } = await setup();
  await svc.sendMessage(customer, o.id, 'Màu nút đậm hơn chút nhé');
  await svc.sendMessage(customer, o.id, 'Thêm giúp mình app di động nhé');
  const jobs = await db.select().from(aiAssistJobs).where(eq(aiAssistJobs.orderId, o.id));
  await assist.apply({ jobId: jobs[0].id, orderId: o.id, ok: true, result: { outOfScope: false, reason: null, suggestedOrderTitle: null }, usage });
  await assist.apply({ jobId: jobs[1].id, orderId: o.id, ok: false, error: 'LLM 500', result: null, usage });
  assert.deepEqual(await assist.flags(customer.id, o.id), []);
  const failed = (await db.select().from(aiAssistJobs).where(eq(aiAssistJobs.id, jobs[1].id)))[0];
  assert.deepEqual([failed.status, failed.result], ['FAILED', null]);
  const [row] = await db.select().from(aiCalls).where(and(eq(aiCalls.refId, jobs[1].id)));
  assert.deepEqual([row.ok, row.error], [false, 'LLM 500']);
});

test('rewrite and summary: only the asker reads them; strangers get 404; the draft is required; hourly cap; switch off = 503', async () => {
  const { db, customer, coder, stranger, o, assist } = await setup();
  await assert.rejects(assist.create(stranger.id, o.id, { kind: 'SUMMARY' }));
  const j = await assist.create(customer.id, o.id, { kind: 'REWRITE', text: 'đổi nút thành màu xanh' });
  assert.equal(j.status, 'PENDING');
  const [e] = await events(db, SUBJECTS.AI_CHAT_REQUESTED);
  assert.deepEqual([AiChatRequestedEventSchema.parse(e.payload).data.kind, AiChatRequestedEventSchema.parse(e.payload).data.role], ['REWRITE', 'CUSTOMER']);
  await assist.apply({ jobId: j.id, orderId: o.id, ok: true, result: { text: 'Bạn đổi giúp mình nút sang màu xanh nhé.' }, usage });
  assert.deepEqual((await assist.get(customer.id, o.id, j.id)).result, { text: 'Bạn đổi giúp mình nút sang màu xanh nhé.' });
  await assert.rejects(assist.get(coder.id, o.id, j.id)); // not the asker
  await assist.answer(customer.id, o.id, j.id, false);
  assert.equal((await db.select().from(aiCalls).where(eq(aiCalls.refId, j.id)))[0].accepted, false);
  // a rewrite that invents a number is cut: FAILED, no text
  const k = await assist.create(coder.id, o.id, { kind: 'REWRITE', text: 'xong rồi nhé' });
  await assist.apply({ jobId: k.id, orderId: o.id, ok: true, result: { text: 'Đã xong, giao trong 3 ngày.' }, usage });
  assert.deepEqual([(await assist.get(coder.id, o.id, k.id)).status, (await assist.get(coder.id, o.id, k.id)).result], ['FAILED', null]);
  // cap
  for (let i = 0; i < ASSIST_HOURLY_LIMIT; i++) await db.insert(aiAssistJobs).values({ orderId: o.id, userId: customer.id, kind: 'SUMMARY' });
  await assert.rejects(assist.create(customer.id, o.id, { kind: 'SUMMARY' }), (err: { getStatus?: () => number }) => err.getStatus?.() === 429);
  process.env.AI_CHAT_ASSIST = '0';
  try {
    await assert.rejects(assist.create(coder.id, o.id, { kind: 'SUMMARY' }), (err: { getStatus?: () => number }) => err.getStatus?.() === 503);
  } finally {
    delete process.env.AI_CHAT_ASSIST;
  }
});
