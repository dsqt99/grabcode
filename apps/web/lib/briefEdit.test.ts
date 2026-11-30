import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIBriefSchema } from '@grabcode/contracts/schemas';
import { genBrief } from './brief';
import { ITEM_MAX, LIST_MAX, addItem, editItem, moveScope, removeItem, syncGuide } from './briefEdit';

const base = genBrief('Mình bán son handmade, cần 1 trang có nút đặt qua Zalo', 'DEMO_LANDING');

/** Bullets under one heading of the freelancer guide. */
const section = (md: string, heading: string) => {
  const lines = md.split('\n');
  const start = lines.indexOf(`## ${heading}`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end < 0 ? rest : rest.slice(0, end)).filter(Boolean);
};

test('edits keep the brief valid for the order API and do not touch the input', () => {
  const before = JSON.stringify(base);
  const next = addItem(removeItem(editItem(base, 'features', 0, '  Nút đặt   qua Zalo '), 'outOfScope', 0), 'acceptanceCriteria', 'Bấm nút mở được Zalo');
  assert.equal(JSON.stringify(base), before);
  assert.equal(AIBriefSchema.safeParse(next).success, true);
  assert.equal(next.features[0], 'Nút đặt qua Zalo');
  assert.equal(next.outOfScope.length, base.outOfScope.length - 1);
  assert.deepEqual(next.acceptanceCriteria.map((c) => c.id), next.acceptanceCriteria.map((_, i) => `ac-${i + 1}`));
});

test('editing to empty removes the line; adding empty or past the cap is ignored', () => {
  assert.equal(editItem(base, 'features', 0, '   ').features.length, base.features.length - 1);
  assert.equal(addItem(base, 'features', ' '), base);
  let full = base;
  for (let i = 0; i < LIST_MAX + 3; i++) full = addItem(full, 'features', `Tính năng ${i}`);
  assert.equal(full.features.length, LIST_MAX);
  assert.equal(addItem(base, 'features', 'x'.repeat(ITEM_MAX + 50)).features.at(-1)!.length, ITEM_MAX);
});

test('moveScope moves a line across and the freelancer guide follows', () => {
  const moved = moveScope(base, 'outOfScope', 0);
  assert.equal(moved.inScope.at(-1), base.outOfScope[0]);
  assert.equal(moved.outOfScope.includes(base.outOfScope[0]), false);
  assert.deepEqual(section(moved.claudeMdContent, 'Phạm vi'), moved.inScope.map((s) => `- ${s}`));
  assert.deepEqual(section(moved.claudeMdContent, 'Ngoài phạm vi'), moved.outOfScope.map((s) => `- ${s}`));
  // Headings and rules outside the synced sections are untouched.
  assert.deepEqual(section(moved.claudeMdContent, 'Quy tắc'), section(base.claudeMdContent, 'Quy tắc'));
  assert.deepEqual(section(moved.claudeMdContent, 'Mốc bàn giao'), section(base.claudeMdContent, 'Mốc bàn giao'));
});

test('syncGuide adds the sections a guide lacks: before the rules, or at the end', () => {
  // The sample guide has no feature list and no acceptance list: both appear, ahead of "Quy tắc".
  const added = addItem(base, 'features', 'Nút gọi điện').claudeMdContent;
  assert.deepEqual(section(added, 'Tính năng chính'), [...base.features, 'Nút gọi điện'].map((s) => `- ${s}`));
  assert.deepEqual(section(added, 'Tiêu chí nghiệm thu'), base.acceptanceCriteria.map((c) => `- ${c.text}`));
  assert.ok(added.indexOf('## Tiêu chí nghiệm thu') < added.indexOf('## Quy tắc'));
  assert.deepEqual(section(added, 'Quy tắc'), section(base.claudeMdContent, 'Quy tắc'));

  const bare = syncGuide({ ...base, claudeMdContent: '# Guide\n\n## Tiêu chí nghiệm thu\n- cũ' }).claudeMdContent;
  assert.deepEqual(section(bare, 'Tiêu chí nghiệm thu'), base.acceptanceCriteria.map((c) => `- ${c.text}`));
  assert.deepEqual(section(bare, 'Ngoài phạm vi'), base.outOfScope.map((s) => `- ${s}`));
});

test('syncGuide is a no-op on a guide already in step', () => {
  assert.equal(syncGuide(syncGuide(base)).claudeMdContent, syncGuide(base).claudeMdContent);
});
