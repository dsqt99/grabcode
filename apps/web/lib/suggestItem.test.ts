import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MENU } from './pricing';
import { suggestItem } from './suggestItem';

test('suggestItem: every sample question on the home page maps to its own pack', () => {
  for (const m of MENU) assert.equal(suggestItem(m.sampleQuestion), m.code, m.sampleQuestion);
});

test('suggestItem: works without Vietnamese accents', () => {
  assert.equal(suggestItem('can chatbot tra loi khach tu dong'), 'DEMO_CHATBOT');
  assert.equal(suggestItem('tiem nail muon khach dat lich online'), 'DEMO_BOOKING');
});

test('suggestItem: null when nothing matches, so the customer picks', () => {
  assert.equal(suggestItem('giúp mình với'), null);
  assert.equal(suggestItem(''), null);
});

import { resolveItem } from './suggestItem';

const rec = { itemCode: 'DEMO_CHATBOT', reason: 'Vì bạn nói khách hay hỏi giá nên gói chatbot hợp.' };

test('resolveItem: the AI proposal is used with its reason', () => {
  assert.deepEqual(resolveItem({ chosen: false, current: null, recommendation: rec, prompt: 'bán son handmade, trang bán 1 sản phẩm' }), { itemCode: 'DEMO_CHATBOT', reason: rec.reason });
});

test('resolveItem: a pack the customer picked is never replaced', () => {
  assert.deepEqual(resolveItem({ chosen: true, current: 'DEMO_SHOP', recommendation: rec, prompt: 'chatbot' }), { itemCode: 'DEMO_SHOP', reason: null });
});

test('resolveItem: no proposal (old job) falls back to keywords; a code outside the menu is ignored', () => {
  assert.deepEqual(resolveItem({ chosen: false, current: null, recommendation: null, prompt: 'cần chatbot trả lời khách' }), { itemCode: 'DEMO_CHATBOT', reason: null });
  assert.deepEqual(resolveItem({ chosen: false, current: null, recommendation: undefined, prompt: 'abc' }), { itemCode: null, reason: null });
  assert.deepEqual(resolveItem({ chosen: false, current: null, recommendation: { itemCode: 'DEMO_ROCKET', reason: 'x' }, prompt: 'đặt lịch spa' }), { itemCode: 'DEMO_BOOKING', reason: null });
});
