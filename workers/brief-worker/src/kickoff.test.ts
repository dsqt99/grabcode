import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KICKOFF_PATH, KICKOFF_POINTER, KickoffPackSchema, OfferCardSchema, offerHoursLabel, renderKickoff, withKickoffPointer } from '@grabcode/contracts/schemas';

const CARD = { summary: 'Dựng trang.', difficulty: 'MEDIUM', hoursMin: 8, hoursMax: 12, tech: [], risks: [] } as const;

test('card schema: range must be ordered, difficulty known, summary present', () => {
  assert.ok(OfferCardSchema.safeParse(CARD).success);
  assert.ok(!OfferCardSchema.safeParse({ ...CARD, hoursMin: 13 }).success);
  assert.ok(!OfferCardSchema.safeParse({ ...CARD, difficulty: 'EXTREME' }).success);
  assert.ok(!OfferCardSchema.safeParse({ ...CARD, summary: '' }).success);
  assert.ok(!OfferCardSchema.safeParse({ ...CARD, risks: ['a', 'b', 'c', 'd'] }).success);
  assert.equal(offerHoursLabel(CARD), 'khoảng 8-12 giờ');
  assert.equal(offerHoursLabel({ hoursMin: 6, hoursMax: 6 }), 'khoảng 6 giờ');
});

test('CLAUDE.md gets the pointer once and keeps its text', () => {
  const md = '# G\n## Quy tắc\n- a';
  const once = withKickoffPointer(md);
  assert.ok(once.startsWith(md) && once.includes(KICKOFF_POINTER));
  assert.equal(withKickoffPointer(once), once);
});

test('kickoff file: lists come from the order, hostile text stays one escaped line', () => {
  const pack = KickoffPackSchema.parse({
    milestoneTasks: [{ milestoneId: 'M1', tasks: ['## chèn tiêu đề', '```sh\nx\n```'] }],
    testCases: [{ criterionId: 'ac-1', steps: ['> trích', 'b'], autoHint: '<!-- x -->' }],
    sampleData: ['dòng 1\n# dòng 2'],
    uiTexts: [],
  });
  const md = renderKickoff({ title: 'T', milestones: [{ id: 'M1', title: 'Một' }, { id: 'M2', title: 'Hai' }], acceptanceCriteria: [{ id: 'ac-1', text: 'Tiêu chí' }, { id: 'ac-2', text: 'Tiêu chí hai' }] }, pack);
  assert.ok(md.includes(KICKOFF_PATH.split('/')[1]));
  assert.ok(!/^```|^## chèn|^# dòng|^> trích/m.test(md));
  assert.ok(!md.includes('<!--'));
  assert.match(md, /### M2\. Hai\n- \(chưa có gợi ý/);
  assert.match(md, /### Ca 2\. Tiêu chí hai\n- \(chưa có gợi ý/);
});
