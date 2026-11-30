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
