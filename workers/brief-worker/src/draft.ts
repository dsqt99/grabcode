import { z } from 'zod';
import type { AIBrief } from '@grabcode/contracts';
import {
  BRIEF_OPTIONS_MAX,
  BRIEF_OPTIONS_MIN,
  BriefQuestionSchema,
  BriefRecommendationSchema,
  MAX_BRIEF_QUESTIONS,
  menuItemOf,
  type BriefQuestion,
  type BriefRecommendation,
  type BriefRequestedEvent,
  type BriefStage,
} from '@grabcode/contracts/schemas';

/** What the LLM fills in. Ids, weights, statuses and CLAUDE.md are set by code, not the model. */
export const BriefDraftSchema = z.object({
  title: z.string().describe('Tên ngắn gọn của dự án POC, không có tiền tố'),
  scopeSummary: z.string().describe('1-2 câu tóm tắt phạm vi'),
  features: z.array(z.string()).describe('3-7 tính năng chính'),
  inScope: z.array(z.string()).describe('3-6 hạng mục trong phạm vi'),
  outOfScope: z.array(z.string()).describe('2-5 hạng mục ngoài phạm vi'),
  acceptanceCriteria: z.array(z.string()).describe('3-6 tiêu chí nghiệm thu kiểm chứng được'),
  milestones: z
    .array(z.object({ title: z.string(), description: z.string() }))
    .describe('Đúng 3 mốc: M1 khởi tạo/schema, M2 core logic, M3 polish UI & deploy sandbox'),
  // HON-69. These keys come last and are optional: an old-style answer without them is still a valid draft.
  // Lenient on purpose (plain strings, no max): the model's output is not trusted, sanitizeExtras() decides what is kept.
  recommendedItem: z.string().optional().describe('Mã gói phù hợp nhất, chọn đúng một mã trong danh sách gói'),
  recommendReason: z.string().optional().describe('Một câu lý do bằng lời thường, dạng "Vì bạn nói … nên …"'),
  questions: z
    .array(z.object({ text: z.string(), options: z.array(z.string()) }))
    .optional()
    .describe('Tối đa 3 câu hỏi về chỗ mô tả còn thiếu, mỗi câu 2-4 lựa chọn ngắn. Mảng rỗng nếu mô tả đã đủ rõ'),
});
export type BriefDraft = z.infer<typeof BriefDraftSchema>;

const WEIGHTS = [20, 50, 30];
const DEFAULT_MILESTONES = [
  { title: 'Khởi tạo repo, schema & dữ liệu mẫu', description: 'Dựng cấu trúc dự án và seed data.' },
  { title: 'Core logic & luồng dữ liệu chính', description: 'Hoàn thiện tính năng cốt lõi.' },
  { title: 'Hoàn thiện UI & Deploy sandbox', description: 'Polish giao diện, deploy link nghiệm thu.' },
];

/** HON-68: the freelancer (and their coding assistant) knows the spec below was drafted by an AI, not written by a person. */
const AI_SPEC_NOTICE =
  'Bản đặc tả này do AI soạn từ mô tả của khách và có thể đã được khách chỉnh sửa. Nếu có điểm mơ hồ, hãy hỏi lại khách hoặc Ai Code AI trước khi làm.';

export function assembleBrief(draft: BriefDraft, req: BriefRequestedEvent['data']): AIBrief {
  // Payout split is fixed at 20/50/30, so always exactly 3 milestones regardless of model output.
  const milestones = WEIGHTS.map((weightPercent, i) => ({
    id: `M${i + 1}`,
    ...(draft.milestones[i] ?? DEFAULT_MILESTONES[i]),
    weightPercent,
    status: 'PENDING' as const,
  }));
  const title = draft.title.replace(/^Đặc tả kỹ thuật:\s*/, '').trim() || 'Dự án POC mới';

  const claudeMdContent = [
    '# HƯỚNG DẪN DÀNH CHO CODER (CLAUDE.md)',
    `> ${AI_SPEC_NOTICE}`,
    '',
    `## Dự án: ${title}`,
    `- **Gói dịch vụ:** ${req.tier}`,
    `- **Công nghệ yêu cầu:** ${req.framework}`,
    `- **Yêu cầu gốc của khách:** ${req.prompt}`,
    '- **Tiêu chuẩn giao diện:** Ai Code AI Design System (#4F46E5)',
    '',
    '## Mốc bàn giao',
    ...milestones.map((m, i) => `${i + 1}. [${m.id}] ${m.title} (${m.weightPercent}% thù lao)`),
    '',
    '## Phạm vi',
    ...draft.inScope.map((s) => `- ${s}`),
    '',
    '## Ngoài phạm vi',
    ...draft.outOfScope.map((s) => `- ${s}`),
    '',
    '## Tiêu chí nghiệm thu',
    ...draft.acceptanceCriteria.map((s) => `- ${s}`),
    '',
    '## Quy tắc',
    '- Commit theo từng mốc, tiền tố `feat(...)`.',
    '- Không dùng thư viện ngoài chưa được duyệt.',
    '- Kiểm thử responsive mobile trước khi bàn giao.',
  ].join('\n');

  return {
    title: `Đặc tả kỹ thuật: ${title}`,
    scopeSummary: draft.scopeSummary,
    features: draft.features,
    inScope: draft.inScope,
    outOfScope: draft.outOfScope,
    acceptanceCriteria: draft.acceptanceCriteria.map((text, i) => ({ id: `ac-${i + 1}`, text, passed: false })),
    milestones,
    claudeMdContent,
  };
}

const clean = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

/**
 * What the model said about the pack and follow-up questions, reduced to what we trust (HON-69 R1/R2). Never throws:
 * a bad proposal or bad question is dropped, the brief itself is unaffected.
 *  - recommendation: only a code of MENU, and only with a reason sentence;
 *  - questions: at most MAX_BRIEF_QUESTIONS, each 2-4 distinct options (extra options cut, fewer than 2 = question dropped);
 *  - asked again (answers given): no questions at all, the model is not trusted to stop by itself.
 */
export function sanitizeExtras(
  draft: Pick<BriefDraft, 'recommendedItem' | 'recommendReason' | 'questions'>,
  answered: boolean,
): { recommendation: BriefRecommendation | null; questions: BriefQuestion[] } {
  const code = clean(draft.recommendedItem, 60);
  const rec = BriefRecommendationSchema.safeParse({ itemCode: menuItemOf(code)?.code, reason: clean(draft.recommendReason, 300) });
  const questions: BriefQuestion[] = [];
  if (!answered) {
    for (const q of draft.questions ?? []) {
      if (questions.length >= MAX_BRIEF_QUESTIONS) break;
      const options = [...new Set((q?.options ?? []).map((o) => clean(o, 100)).filter(Boolean))].slice(0, BRIEF_OPTIONS_MAX);
      if (options.length < BRIEF_OPTIONS_MIN) continue;
      const parsed = BriefQuestionSchema.safeParse({ id: `q${questions.length + 1}`, text: clean(q.text, 200), options });
      if (parsed.success) questions.push(parsed.data);
    }
  }
  return { recommendation: rec.success ? rec.data : null, questions };
}

// ---- HON-69 R4: which step the model is really on, read from its streamed JSON ----

/** Draft keys in the order the schema asks the model to write them -> the step the customer sees. */
const KEY_STAGE: Record<string, BriefStage> = {
  title: 'SUMMARY',
  scopeSummary: 'SUMMARY',
  features: 'FEATURES',
  inScope: 'SCOPE',
  outOfScope: 'SCOPE',
  acceptanceCriteria: 'ACCEPTANCE',
  milestones: 'MILESTONES',
};

/**
 * Newest stage reached in a partial JSON object, from its top-level keys only (a key name inside a string value does
 * not count). null when nothing recognisable has been written yet, or the text is not a JSON object: then no stage is
 * reported at all (no guessing).
 */
export function stageOfPartialJson(text: string): BriefStage | null {
  let depth = 0;
  let inStr = false;
  let esc = false;
  let strStart = 0;
  let last: BriefStage | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') {
        inStr = false;
        if (depth === 1 && /^\s*:/.test(text.slice(i + 1, i + 20))) {
          const key = text.slice(strStart, i);
          if (key in KEY_STAGE) last = KEY_STAGE[key];
        }
      }
    } else if (c === '"') {
      inStr = true;
      strStart = i + 1;
    } else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
  }
  return last;
}
