import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHandoff } from './homeHandoff';

const brief = {
  title: 'Đặc tả kỹ thuật: Đặt lịch tiệm nail',
  scopeSummary: 's',
  features: ['Chọn dịch vụ'],
  inScope: ['a'],
  outOfScope: ['b'],
  acceptanceCriteria: [{ id: 'ac-1', text: 'c', passed: false }],
  milestones: [{ id: 'M1', title: 't', description: 'd', weightPercent: 100, status: 'PENDING' }],
  claudeMdContent: '# x',
};
const PROMPT = 'Tiệm nail muốn khách tự chọn giờ';
const stored = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ prompt: PROMPT, brief, recommendation: { itemCode: 'DEMO_BOOKING', reason: 'Vì bạn cần đặt lịch nên hợp gói này.' }, questions: [{ id: 'q1', text: 'Mấy thợ?', options: ['1', '2'] }], ...over });

test('a brief written on the home page comes back on the order page for the same request', () => {
  const h = parseHandoff(stored(), `  ${PROMPT} `);
  assert.equal(h?.brief.title, brief.title);
  assert.equal(h?.recommendation?.itemCode, 'DEMO_BOOKING');
  assert.equal(h?.questions.length, 1);
});

test('another request, an empty one, or nothing stored gets no brief: the order page asks the AI itself', () => {
  assert.equal(parseHandoff(stored(), 'Quán cà phê cần trang giới thiệu'), null);
  assert.equal(parseHandoff(stored({ prompt: '' }), ''), null);
  assert.equal(parseHandoff(null, PROMPT), null);
  assert.equal(parseHandoff('{not json', PROMPT), null);
});

test('stored data is not trusted: a brief that fails the contract is dropped, bad extras are reduced', () => {
  assert.equal(parseHandoff(stored({ brief: { ...brief, features: 'x' } }), PROMPT), null);
  const h = parseHandoff(stored({ recommendation: { itemCode: 42 }, questions: 'no' }), PROMPT);
  assert.equal(h?.recommendation, null);
  assert.deepEqual(h?.questions, []);
});

test('HON-76: the fit check travels with the handoff; a bad or missing one is just null', () => {
  const check = { fit: 'BIG', note: 'Hơi to.', outOfScopeParts: [], split: [], decline: null };
  assert.equal(parseHandoff(stored({ scopeCheck: check }), PROMPT)?.scopeCheck?.fit, 'BIG');
  assert.equal(parseHandoff(stored({ scopeCheck: { fit: 'HUGE' } }), PROMPT)?.scopeCheck, null);
  assert.equal(parseHandoff(stored(), PROMPT)?.scopeCheck, null);
});
