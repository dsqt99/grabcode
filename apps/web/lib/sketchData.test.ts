import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceOf, sketchData, sketchKind } from './sketchData';

const brief = {
  title: 'Đặc tả kỹ thuật: Đặt lịch tiệm nail Hoa',
  scopeSummary: 'Trang đặt lịch cho tiệm nail.',
  features: ['Trang chủ: danh sách dịch vụ kèm giá.', 'Khách chọn ngày và giờ còn trống.'],
};
const ai = { brand: 'Nail Hoa', tagline: 'Đặt lịch trong 30 giây', items: [{ name: 'Sơn gel', detail: '150.000đ' }, { name: 'Đắp bột', detail: '300.000đ' }, { name: 'Chăm sóc móng', detail: '90.000đ' }], cta: 'Đặt lịch', accent: 'rose' };

test('the AI preview is used as sent, with the screen of the pack', () => {
  const d = sketchData({ preview: ai, brief, itemCode: 'DEMO_BOOKING' });
  assert.deepEqual([d.brand, d.kind, d.accent, d.fromAi, d.items.length], ['Nail Hoa', 'booking', 'rose', true, 3]);
});

test('no preview, or one that fails the contract: the sketch is built from the spec and says it is not AI content', () => {
  for (const preview of [null, undefined, 'x', { ...ai, accent: 'neon' }, { ...ai, items: ai.items.slice(0, 2) }]) {
    const d = sketchData({ preview, brief, itemCode: 'DEMO_BOOKING' });
    assert.equal(d.fromAi, false);
    assert.equal(d.brand, 'Đặt lịch tiệm nail Hoa');
    assert.deepEqual(d.items[0], { name: 'Trang chủ', detail: 'danh sách dịch vụ kèm giá.' });
    assert.ok(d.items.length >= 3, 'padded to the three entries every screen needs');
    assert.equal(d.accent, 'cobalt');
  }
  assert.equal(sketchData({ preview: null, brief: { title: 'Đặc tả kỹ thuật: ', scopeSummary: '', features: [] }, itemCode: null }).brand, 'Bản demo của bạn');
});

test('every pack has a screen; no pack falls back to the step-by-step screen', () => {
  assert.deepEqual(['DEMO_LANDING', 'DEMO_SHOP', 'DEMO_CHATBOT', 'DEMO_AI_DOCS', 'DEMO_SHEETS_SYNC', 'APP_CHECKUP'].map((c) => sketchKind(c as never)), ['landing', 'shop', 'chat', 'chat', 'rows', 'flow']);
  assert.equal(sketchKind(null), 'flow');
});

test('priceOf reads the ways a Vietnamese price is written, and nothing else', () => {
  assert.deepEqual(['120.000đ', '120k', '1,2 triệu', '2tr', 'Giá 90.000 VND', '350,000'].map(priceOf), [120000, 120000, 1200000, 2000000, 90000, 350000]);
  assert.deepEqual(['Liên hệ', '', '3 màu', 'Miễn phí'].map(priceOf), [null, null, null, null]);
  // A unit letter inside a word is not a unit, and the number that has a unit wins over an earlier bare one.
  assert.deepEqual(['Túi 5kg', '2 đôi', 'Tối đa 3 trang'].map(priceOf), [null, null, null]);
  assert.deepEqual(['Combo 2 trà sữa - 55k', 'Hộp 6 trái · 90k', '60 phút · 250.000đ', '12.5k'].map(priceOf), [55000, 90000, 250000, 12500]);
});
