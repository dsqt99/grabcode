import { z } from 'zod';
import type { AIBrief } from '@grabcode/contracts';
import {
  BRIEF_OPTIONS_MAX,
  BRIEF_PREVIEW_ACCENTS,
  BRIEF_PREVIEW_ITEMS_MAX,
  BRIEF_PREVIEW_ITEMS_MIN,
  BriefPreviewSchema,
  BriefScopeCheckSchema,
  BRIEF_OPTIONS_MIN,
  SCOPE_DECLINE_KINDS,
  SCOPE_FITS,
  SCOPE_PARTS_MAX,
  SCOPE_SPLIT_MAX,
  type BriefScopeCheck,
  BriefQuestionSchema,
  BriefRecommendationSchema,
  MAX_BRIEF_QUESTIONS,
  menuItemOf,
  renderGuide,
  type BriefPreview,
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
  recommendedItem: z.string().optional().describe('Mã gói phù hợp nhất, chọn đúng một mã trong danh sách gói. Chuỗi rỗng chỉ khi không gói nào hợp'),
  recommendReason: z.string().optional().describe('Một câu lý do bằng lời thường, dạng "Vì bạn nói … nên …". Chuỗi rỗng khi không chọn gói'),
  questions: z
    .array(z.object({ text: z.string(), options: z.array(z.string()) }))
    .optional()
    .describe('Tối đa 3 câu hỏi về chỗ mô tả còn thiếu, mỗi câu 2-4 lựa chọn ngắn. Mảng rỗng nếu mô tả đã đủ rõ'),
  // HON-76 A1: fit check, read as anything and cleaned by sanitizeScopeCheck(); a bad one never invalidates the draft.
  scopeCheck: z.unknown().optional(),
  // HON-67 home: last of all, so the spec and the reported steps come first. Read as anything: a missing or malformed
  // preview never makes the draft invalid, sanitizePreview() decides what is kept. The model is shown PreviewDraftSchema.
  preview: z.unknown().optional(),
});
export type BriefDraft = z.infer<typeof BriefDraftSchema>;

/** The shape of `preview` the model is asked to write (only sent to the endpoint, never used to parse its answer). */
export const PreviewDraftSchema = z
  .object({
    brand: z.string().describe('Tên tiệm hoặc sản phẩm của khách, tối đa 40 ký tự'),
    tagline: z.string().describe('Một dòng ngắn dưới tên, tối đa 90 ký tự'),
    items: z
      .array(z.object({ name: z.string().describe('Tối đa 60 ký tự'), detail: z.string().describe('Tối đa 120 ký tự') }))
      .describe('3-6 mục màn hình liệt kê'),
    cta: z.string().describe('Chữ trên nút chính, tối đa 30 ký tự'),
    accent: z.enum(BRIEF_PREVIEW_ACCENTS).describe('Màu của bản phác'),
  })
  .describe('Nội dung minh hoạ cho bản phác sản phẩm của khách');

/** The shape of `scopeCheck` the model is asked to write (only sent to the endpoint, never used to parse its answer). */
export const ScopeCheckDraftSchema = z
  .object({
    fit: z.enum(SCOPE_FITS).describe('FIT = vừa một gói; BIG = hơi to; TOO_BIG = quá to cho một đơn'),
    note: z.string().describe('Một câu lời thường, không nêu giá, số ngày hay tiền'),
    outOfScopeParts: z.array(z.string()).describe(`Phần khách đòi mà bản demo không làm, tối đa ${SCOPE_PARTS_MAX}`),
    split: z
      .array(z.object({ title: z.string(), itemCode: z.string().describe('Mã gói gợi ý trong danh sách gói'), note: z.string() }))
      .describe(`Tối đa ${SCOPE_SPLIT_MAX} đơn nối tiếp khi BIG hoặc TOO_BIG; mảng rỗng khi FIT`),
    decline: z
      .object({ kind: z.enum(SCOPE_DECLINE_KINDS), message: z.string(), alternative: z.string() })
      .nullable()
      .describe('Lời từ chối lịch sự kèm hướng đi khác; null khi nhận được việc'),
  })
  .describe('Kiểm xem yêu cầu có vừa một đơn của sàn không');

const WEIGHTS = [20, 50, 30];
const DEFAULT_MILESTONES = [
  { title: 'Khởi tạo repo, schema & dữ liệu mẫu', description: 'Dựng cấu trúc dự án và seed data.' },
  { title: 'Core logic & luồng dữ liệu chính', description: 'Hoàn thiện tính năng cốt lõi.' },
  { title: 'Hoàn thiện UI & Deploy sandbox', description: 'Polish giao diện, deploy link nghiệm thu.' },
];

/** Same cap as the customer's editor on the web (apps/web/lib/briefEdit.ts LIST_MAX). */
export const SPEC_LIST_MAX = 12;
const MARKER = /^\s*(?:[-*•–]|\d{1,2}[.)])\s+/;
const SUB_BULLET = /^\s*[-*•–]\s+/;

/**
 * One spec list as the customer should read it. The real model sometimes writes an outline instead of the 3-7 plain
 * items it is asked for ("1. Trang chủ:" followed by "- ..." lines: 25 "features" for one booking demo, seen on staging).
 * Sub-bullets are folded into the heading they belong to, list markers are removed, and the list is cut at
 * SPEC_LIST_MAX by code, whatever the model sent.
 */
export function tidyList(items: string[]): string[] {
  const out: { text: string; subs: string[] | null }[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const text = raw.replace(MARKER, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const parent = out.at(-1);
    if (SUB_BULLET.test(raw) && parent?.subs) parent.subs.push(text.replace(/[.;]$/, ''));
    else out.push({ text, subs: text.endsWith(':') ? [] : null });
  }
  return out
    .map((x) => (x.subs?.length ? `${x.text} ${x.subs.join('; ')}.` : x.text.replace(/:$/, '')))
    .filter(Boolean)
    .slice(0, SPEC_LIST_MAX);
}

export function assembleBrief(draft: BriefDraft, req: BriefRequestedEvent['data']): AIBrief {
  // Payout split is fixed at 20/50/30, so always exactly 3 milestones regardless of model output.
  const milestones = WEIGHTS.map((weightPercent, i) => ({
    id: `M${i + 1}`,
    ...(draft.milestones[i] ?? DEFAULT_MILESTONES[i]),
    weightPercent,
    status: 'PENDING' as const,
  }));
  // The model sometimes writes the prefix itself, with or without the colon ("Đặc tả kỹ thuật Demo Booking Spa", seen on
  // staging): the customer then read "Đặc tả kỹ thuật: Đặc tả kỹ thuật Demo Booking Spa".
  const title = draft.title.replace(/^\s*đặc tả kỹ thuật(?:\s+cho)?\s*[:\-–—]?\s*/i, '').trim() || 'Dự án POC mới';

  const spec = {
    title: `Đặc tả kỹ thuật: ${title}`,
    scopeSummary: draft.scopeSummary,
    features: tidyList(draft.features),
    inScope: tidyList(draft.inScope),
    outOfScope: tidyList(draft.outOfScope),
    acceptanceCriteria: tidyList(draft.acceptanceCriteria).map((text, i) => ({ id: `ac-${i + 1}`, text, passed: false })),
    milestones,
  };
  // HON-73: the customer's request and the spec lists go into the marked "dữ liệu của khách" region of the guide.
  return { ...spec, claudeMdContent: renderGuide({ title, tier: req.tier, framework: req.framework, prompt: req.prompt, brief: spec }) };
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
  // The customer reads this sentence: an internal code the model copied ("gói DEMO_LANDING") becomes the pack's name.
  const reason = clean(draft.recommendReason, 300).replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, (c) => menuItemOf(c)?.name ?? c);
  const rec = BriefRecommendationSchema.safeParse({ itemCode: menuItemOf(code)?.code, reason: reason.slice(0, 300).trim() });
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

// Control characters and bidi overrides would let the model's text break the layout or read differently than it is.
const CONTROL = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;
const line = (t: unknown, max: number) =>
  typeof t === 'string'
    ? t.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim()
    : '';

/**
 * HON-67 home: the clickable sketch content, reduced to what the contract allows. Never throws: anything unusable gives
 * null and the brief itself is unaffected.
 *  - text: whitespace folded, control characters removed, cut at the contract's maximum length;
 *  - items: an item without a name is dropped, more than 6 are cut to 6, fewer than 3 = no preview at all;
 *  - accent: outside BRIEF_PREVIEW_ACCENTS = 'cobalt';
 *  - the result must pass BriefPreviewSchema, otherwise null.
 */
export function sanitizePreview(raw: unknown): BriefPreview | null {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const p = raw as Record<string, unknown>;
    const items = (Array.isArray(p.items) ? (p.items as unknown[]) : [])
      .map((it) => (it && typeof it === 'object' ? (it as Record<string, unknown>) : {}))
      .map((it) => ({ name: line(it.name, 60), detail: line(it.detail, 120) }))
      .filter((it) => it.name)
      .slice(0, BRIEF_PREVIEW_ITEMS_MAX);
    if (items.length < BRIEF_PREVIEW_ITEMS_MIN) return null;
    const accent = (BRIEF_PREVIEW_ACCENTS as readonly unknown[]).includes(p.accent) ? p.accent : 'cobalt';
    const parsed = BriefPreviewSchema.safeParse({ brand: line(p.brand, 40), tagline: line(p.tagline, 90), items, cta: line(p.cta, 30), accent });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// A sentence that states money or a delivery time is not ours to say: the price comes from the price list and the admin,
// the date from the admin. Matches "2 triệu", "500k", "1.500.000 đ", "3 ngày", "trong 2 tuần", "giá rẻ" is allowed.
const PROMISE = /\d[\d.,]*\s*(?:đ|₫|đồng|vnd|vnđ|triệu|tr|k|nghìn|ngàn|usd|\$|ngày|giờ|tuần|tháng|phút)(?![\p{L}])|(?:miễn phí|bảo đảm giao|cam kết giao|giao trong)/iu;
const noPromise = (t: string) => (PROMISE.test(t) ? '' : t);

/**
 * HON-76 A1: the fit check, reduced to what we trust. Never throws: anything unusable gives null and the brief is unaffected.
 *  - fit must be one of the three values, otherwise no check at all;
 *  - every text: control characters removed, whitespace folded, cut at the contract's length, and dropped when it states
 *    a price or a delivery time (a split step then keeps its title but loses its note);
 *  - split: at most SCOPE_SPLIT_MAX, an unknown pack code becomes null (the customer picks the pack), none when fit = FIT;
 *  - decline: needs both a message and another way forward, else it is dropped; a decline overrides FIT to TOO_BIG
 *    (a refusal next to "fits" would contradict itself);
 *  - the result must pass BriefScopeCheckSchema, otherwise null.
 */
export function sanitizeScopeCheck(raw: unknown): BriefScopeCheck | null {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const p = raw as Record<string, unknown>;
    if (!(SCOPE_FITS as readonly unknown[]).includes(p.fit)) return null;
    const objs = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []).map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}));
    const text = (t: unknown, max: number) => noPromise(line(t, max));
    let fit = p.fit as BriefScopeCheck['fit'];
    const d = p.decline && typeof p.decline === 'object' && !Array.isArray(p.decline) ? (p.decline as Record<string, unknown>) : null;
    const kind = d && (SCOPE_DECLINE_KINDS as readonly unknown[]).includes(d.kind) ? (d.kind as (typeof SCOPE_DECLINE_KINDS)[number]) : null;
    const decline = kind && text(d?.message, 300) && text(d?.alternative, 300) ? { kind, message: text(d?.message, 300), alternative: text(d?.alternative, 300) } : null;
    if (decline && fit === 'FIT') fit = 'TOO_BIG';
    const split =
      fit === 'FIT'
        ? []
        : objs(p.split)
            .map((x) => ({ title: line(x.title, 80), itemCode: menuItemOf(line(x.itemCode, 60))?.code ?? null, note: text(x.note, 160) }))
            .filter((x) => x.title && !PROMISE.test(x.title))
            .slice(0, SCOPE_SPLIT_MAX);
    const parts = (Array.isArray(p.outOfScopeParts) ? (p.outOfScopeParts as unknown[]) : []).map((t) => text(t, 160)).filter(Boolean).slice(0, SCOPE_PARTS_MAX);
    const parsed = BriefScopeCheckSchema.safeParse({ fit, note: text(p.note, 300), outOfScopeParts: parts, split, decline });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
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
