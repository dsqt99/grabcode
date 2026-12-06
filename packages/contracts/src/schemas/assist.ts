import { z } from 'zod';

// HON-76 C1: chat with an assistant. The assistant only SUGGESTS: it rewrites a draft (the sender decides whether to use
// it), flags a customer message that seems to ask for more than the spec, and sums up the thread. It never sends a
// message, never creates an order, never changes a status. Contact details in chat are noticed by plain code (no AI):
// they only alert an admin, the message goes through.

export const ASSIST_KINDS = ['REWRITE', 'SUMMARY', 'SCOPE_FLAG'] as const;
export const AssistKindSchema = z.enum(ASSIST_KINDS);
export type AssistKind = z.infer<typeof AssistKindSchema>;

/** What a person may ask for (SCOPE_FLAG is queued by the server when the customer posts). */
export const AssistCreateSchema = z
  .object({ kind: z.enum(['REWRITE', 'SUMMARY']), text: z.string().trim().min(1).max(2000).optional() })
  .refine((b) => b.kind !== 'REWRITE' || !!b.text, { message: 'Nhập tin nhắn muốn viết lại', path: ['text'] });
export type AssistCreate = z.infer<typeof AssistCreateSchema>;

export const AssistAnswerSchema = z.object({ accepted: z.boolean() });

export const RewriteResultSchema = z.object({ text: z.string().trim().min(1).max(2000) });
export const SummaryResultSchema = z.object({ points: z.array(z.string().trim().min(1).max(200)).min(1).max(6) });
export const ScopeFlagResultSchema = z.object({
  outOfScope: z.boolean(),
  /** One plain sentence: what the customer seems to ask for beyond the spec. null when not out of scope. */
  reason: z.string().trim().max(200).nullable(),
  /** Short title for a follow-up order the customer MAY open. A suggestion only: nothing is created. */
  suggestedOrderTitle: z.string().trim().max(80).nullable(),
});
export const AssistResultSchema = z.union([RewriteResultSchema, SummaryResultSchema, ScopeFlagResultSchema]);
export type AssistResult = z.infer<typeof AssistResultSchema>;

export const AssistJobSchema = z.object({
  id: z.string().uuid(),
  kind: AssistKindSchema,
  status: z.enum(['PENDING', 'READY', 'FAILED']),
  /** The message a SCOPE_FLAG is about. */
  refMessageId: z.string().uuid().nullable(),
  result: AssistResultSchema.nullable(),
  createdAt: z.string(),
});
export type AssistJob = z.infer<typeof AssistJobSchema>;

export const ScopeFlagSchema = z.object({ jobId: z.string().uuid(), messageId: z.string().uuid(), reason: z.string(), suggestedOrderTitle: z.string().nullable() });
export const ScopeFlagListSchema = z.object({ flags: z.array(ScopeFlagSchema) });
export type ScopeFlag = z.infer<typeof ScopeFlagSchema>;
export type ScopeFlagList = z.infer<typeof ScopeFlagListSchema>;

// ---------- cleaning what the model wrote (zod first, then these) ----------
const CONTROL = /[\u0000-\u001f\u007f]+/g;
const tidy = (t: string) => t.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
const LINK = /(https?:|www\.|[a-z0-9-]+\.(com|vn|net|org|io|me)\b)/i;
const digitsOf = (t: string) => t.match(/\d+/g) ?? [];

/** Rewrite keeps line breaks sparse but never invents: no link, no number that the draft did not have. */
export function cleanRewrite(draft: string, raw: unknown): z.infer<typeof RewriteResultSchema> | null {
  const p = RewriteResultSchema.safeParse(raw);
  if (!p.success) return null;
  const text = p.data.text.replace(CONTROL, ' ').replace(/[ \t]+/g, ' ').trim();
  const had = new Set(digitsOf(draft));
  if (!text || (LINK.test(text) && !LINK.test(draft)) || digitsOf(text).some((d) => !had.has(d)) || detectContactLeak(text).length > detectContactLeak(draft).length) return null;
  return { text: text.slice(0, 2000) };
}

export function cleanSummary(raw: unknown): z.infer<typeof SummaryResultSchema> | null {
  const p = SummaryResultSchema.safeParse(raw);
  if (!p.success) return null;
  const points = p.data.points.map(tidy).filter((x) => x && !LINK.test(x) && detectContactLeak(x).length === 0).slice(0, 6);
  return points.length ? { points } : null;
}

/** not out of scope = no reason, no title (a flag is only worth showing with a reason); a reason that is a link is dropped with the flag. */
export function cleanScopeFlag(raw: unknown): z.infer<typeof ScopeFlagResultSchema> | null {
  const p = ScopeFlagResultSchema.safeParse(raw);
  if (!p.success) return null;
  if (!p.data.outOfScope) return { outOfScope: false, reason: null, suggestedOrderTitle: null };
  const reason = p.data.reason ? tidy(p.data.reason) : '';
  if (!reason || LINK.test(reason)) return null;
  const title = p.data.suggestedOrderTitle ? tidy(p.data.suggestedOrderTitle) : '';
  return { outOfScope: true, reason, suggestedOrderTitle: title && !LINK.test(title) ? title : null };
}

export function cleanAssistResult(kind: AssistKind, draft: string, raw: unknown): AssistResult | null {
  return kind === 'REWRITE' ? cleanRewrite(draft, raw) : kind === 'SUMMARY' ? cleanSummary(raw) : cleanScopeFlag(raw);
}

// ---------- contact details in chat (plain code, no AI) ----------
export const CONTACT_KINDS = ['PHONE', 'ZALO', 'BANK'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const CONTACT_KIND_LABEL: Record<ContactKind, string> = { PHONE: 'số điện thoại', ZALO: 'Zalo', BANK: 'chuyển khoản riêng' };

const PHONE_RE = /(?<![\d])(?:\+?84|0)[\s.-]?[35789](?:[\s.-]?\d){8}(?!\d)/;
const ZALO_RE = /\bza\s?lo\b|zalo\.me/i;
const BANK_WORDS = /\b(stk|số tài khoản|so tai khoan|tài khoản ngân hàng|chuyển khoản|chuyen khoan|ck)\b|momo|ví điện tử/i;
const OFF_PLATFORM = /(riêng|ngoài (?:sàn|web|app)|trực tiếp|không qua|bên ngoài)/i;

/**
 * Which kinds of contact detail a chat message seems to contain. Used only to tell an admin: the message is never blocked
 * and nothing outside the order is read. False alarms cost one Telegram line; a miss costs nothing the platform did not have.
 */
export function detectContactLeak(text: string): ContactKind[] {
  const out: ContactKind[] = [];
  if (PHONE_RE.test(text)) out.push('PHONE');
  if (ZALO_RE.test(text)) out.push('ZALO');
  if (BANK_WORDS.test(text) && (/\d(?:[\s.-]?\d){7,}/.test(text) || OFF_PLATFORM.test(text))) out.push('BANK');
  return out;
}
