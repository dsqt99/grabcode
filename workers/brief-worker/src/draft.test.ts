import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIBriefSchema } from '@grabcode/contracts/schemas';
import { assembleBrief } from './draft';

const req = {
  jobId: '00000000-0000-4000-8000-000000000000',
  prompt: 'Landing page quán cà phê có đặt bàn',
  tier: 'EXPRESS' as const,
  templateId: null,
  framework: 'Next.js 15 + Tailwind CSS',
};

test('assembleBrief always yields 3 milestones weighted 20/50/30 and a contract-valid brief', () => {
  const brief = assembleBrief(
    {
      title: 'Đặc tả kỹ thuật: Cafe Booking',
      scopeSummary: 's',
      features: ['f'],
      inScope: ['i'],
      outOfScope: ['o'],
      acceptanceCriteria: ['a1', 'a2'],
      milestones: [{ title: 'only one', description: 'd' }],
    },
    req,
  );
  assert.deepEqual(brief.milestones.map((m) => m.weightPercent), [20, 50, 30]);
  assert.equal(brief.milestones[0].title, 'only one');
  assert.equal(brief.title, 'Đặc tả kỹ thuật: Cafe Booking');
  assert.deepEqual(brief.acceptanceCriteria.map((a) => a.id), ['ac-1', 'ac-2']);
  // HON-68: the freelancer's guide says it was drafted by an AI, before any of the spec.
  assert.match(brief.claudeMdContent.split('\n')[1], /^> Bản đặc tả này do AI soạn/);
  AIBriefSchema.parse(brief);
});

// ---- HON-69 ----
import { MAX_BRIEF_QUESTIONS } from '@grabcode/contracts/schemas';
import { BriefDraftSchema, sanitizeExtras, stageOfPartialJson } from './draft';

const qs = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `Câu ${i + 1}?`, options: ['Có', 'Không'] }));
const reason = 'Vì bạn nói spa cần đặt lịch nên gói đặt lịch hợp nhất.';

test('a pack code outside MENU is dropped; a MENU code with its reason is kept', () => {
  assert.equal(sanitizeExtras({ recommendedItem: 'DEMO_ROCKET', recommendReason: reason }, false).recommendation, null);
  assert.equal(sanitizeExtras({ recommendedItem: '', recommendReason: reason }, false).recommendation, null);
  assert.equal(sanitizeExtras({ recommendedItem: 'demo_booking', recommendReason: reason }, false).recommendation, null);
  assert.deepEqual(sanitizeExtras({ recommendedItem: ' DEMO_BOOKING ', recommendReason: reason }, false).recommendation, { itemCode: 'DEMO_BOOKING', reason });
});

test('a proposal without a reason sentence is dropped', () => {
  assert.equal(sanitizeExtras({ recommendedItem: 'DEMO_BOOKING', recommendReason: '  ' }, false).recommendation, null);
  assert.equal(sanitizeExtras({ recommendedItem: 'DEMO_BOOKING' }, false).recommendation, null);
});

test(`at most ${MAX_BRIEF_QUESTIONS} questions whatever the model sends`, () => {
  const { questions } = sanitizeExtras({ questions: qs(7) }, false);
  assert.equal(questions.length, MAX_BRIEF_QUESTIONS);
  assert.deepEqual(questions.map((q) => q.id), ['q1', 'q2', 'q3']);
});

test('each question keeps 2-4 distinct options; fewer than 2 drops the question', () => {
  const { questions } = sanitizeExtras(
    {
      questions: [
        { text: 'Quá nhiều?', options: ['a', 'b', 'c', 'd', 'e', 'f'] },
        { text: 'Một lựa chọn?', options: ['chỉ một'] },
        { text: 'Trùng?', options: ['x', 'x', ' x '] },
        { text: '  ', options: ['a', 'b'] },
        { text: 'Được?', options: ['Có', 'Không'] },
      ],
    },
    false,
  );
  assert.deepEqual(questions.map((q) => [q.text, q.options.length]), [['Quá nhiều?', 4], ['Được?', 2]]);
});

test('once the customer has answered, no question is kept, even if the model asks', () => {
  assert.deepEqual(sanitizeExtras({ questions: qs(3) }, true).questions, []);
});

test('a draft without the new keys (old-style output) is still valid and yields nothing extra', () => {
  const old = BriefDraftSchema.parse({ title: 't', scopeSummary: 's', features: [], inScope: [], outOfScope: [], acceptanceCriteria: [], milestones: [] });
  assert.deepEqual(sanitizeExtras(old, false), { recommendation: null, questions: [] });
});

test('stage follows the top-level keys the model has written, in order, and never goes back', () => {
  const full = '{"title":"T","scopeSummary":"s","features":["a"],"inScope":["i"],"outOfScope":["o"],"acceptanceCriteria":["c"],"milestones":[{"title":"m","description":"d"}],"questions":[]}';
  assert.equal(stageOfPartialJson(''), null);
  assert.equal(stageOfPartialJson('{"tit'), null);
  const seen: (string | null)[] = [];
  for (let i = 0; i <= full.length; i++) seen.push(stageOfPartialJson(full.slice(0, i)));
  const order = ['SUMMARY', 'FEATURES', 'SCOPE', 'ACCEPTANCE', 'MILESTONES'];
  const ranks = seen.filter(Boolean).map((s) => order.indexOf(s!));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), 'rank never decreases while the text grows');
  assert.deepEqual([...new Set(seen.filter(Boolean))], order);
});

test('a key name inside a string value or nested object is not a step', () => {
  assert.equal(stageOfPartialJson('{"title":"đặc tả \\"milestones\\": ok","scopeSummary":"features: nhiều"'), 'SUMMARY');
  assert.equal(stageOfPartialJson('{"title":"t","features":[{"milestones":1}'), 'FEATURES');
  assert.equal(stageOfPartialJson('not json at all'), null);
});
