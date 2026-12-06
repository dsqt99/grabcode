import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopeCheckView, usableScopeCheck } from './scopeCheck';

const base = { fit: 'BIG', note: 'Hơi to.', outOfScopeParts: ['Thanh toán thật'], split: [{ title: 'Trang bán hàng', itemCode: 'DEMO_LANDING', note: '' }], decline: null };

test('a malformed or old value shows nothing', () => {
  for (const bad of [null, undefined, 'x', {}, { ...base, fit: 'HUGE' }, { ...base, split: [1, 2, 3, 4] }]) {
    assert.equal(usableScopeCheck(bad), null);
    assert.equal(scopeCheckView(usableScopeCheck(bad)), null);
  }
});

test('steps show the pack name and never a price or a number of days', () => {
  const v = scopeCheckView(usableScopeCheck(base));
  assert.equal(v?.title, 'Hơi to cho một đơn');
  assert.deepEqual(v?.steps, [{ n: 1, title: 'Trang bán hàng', pack: 'Demo trang bán 1 sản phẩm', note: '' }]);
  assert.doesNotMatch(JSON.stringify(v), /\d+\s*(đ|ngày|triệu)|1\.500\.000/);
});

test('a plain FIT with nothing to say is not shown; a decline always is', () => {
  assert.equal(scopeCheckView(usableScopeCheck({ ...base, fit: 'FIT', note: '', outOfScopeParts: [], split: [] })), null);
  const v = scopeCheckView(usableScopeCheck({ ...base, fit: 'TOO_BIG', decline: { kind: 'PROHIBITED', message: 'Không nhận.', alternative: 'Hướng khác.' } }));
  assert.equal(v?.decline?.title, 'Sàn không nhận việc này');
});
