import type { AIBrief } from '@grabcode/contracts';
import { AIBriefSchema, BriefRecommendationSchema, type BriefQuestion, type BriefRecommendation, type BriefScopeCheck } from '@grabcode/contracts/schemas';
import { usableQuestions } from './briefQuestions';
import { usableScopeCheck } from './scopeCheck';
import { isMenuItem, type MenuItemCode } from './pricing';

// What the customer typed and edited on /order/new, kept for this tab so a reload or a failed AI call never
// loses it (HON-67 R8). sessionStorage only: nothing leaves the browser.

const KEY = 'grabcode.orderDraft';

/** A brief together with the request it was analysed from: the two always travel together (undo, reset, reload). */
export interface BriefVersion {
  brief: AIBrief;
  prompt: string | null;
}

export interface OrderDraft {
  /** The account and request the page was opened with: a draft only comes back for the same ones. */
  seed: string;
  prompt: string;
  current: BriefVersion | null;
  /** The brief as the AI wrote it, for "Về bản AI soạn". */
  ai: BriefVersion | null;
  itemCode: MenuItemCode | null;
  /** The customer picked the pack themselves: a new analysis must not replace it. */
  itemChosen: boolean;
  /** The AI's pack proposal with its reason (HON-69 R1): shown again after a reload. */
  rec: BriefRecommendation | null;
  /** Questions the customer has not answered or skipped yet (HON-69 R2). */
  questions: BriefQuestion[];
  /** The fit check of the spec on screen (HON-76 A1); drafts saved before it have none. */
  scopeCheck?: BriefScopeCheck | null;
}

// Re-validated: the saved shape may predate a deploy.
function versionOrNull(v: unknown): BriefVersion | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const r = AIBriefSchema.safeParse(o.brief);
  return r.success ? { brief: r.data as AIBrief, prompt: typeof o.prompt === 'string' ? o.prompt : null } : null;
}

export function loadDraft(seed: string): OrderDraft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (!d || d.seed !== seed || typeof d.prompt !== 'string') return null;
    return {
      seed,
      prompt: d.prompt,
      current: versionOrNull(d.current),
      ai: versionOrNull(d.ai),
      itemCode: isMenuItem(d.itemCode) ? d.itemCode : null,
      itemChosen: d.itemChosen === true,
      // Drafts saved before HON-69 have neither field.
      rec: BriefRecommendationSchema.safeParse(d.rec).data ?? null,
      questions: usableQuestions(d.questions),
      scopeCheck: usableScopeCheck(d.scopeCheck),
    };
  } catch {
    return null; // storage blocked or corrupt JSON: start fresh
  }
}

export function saveDraft(draft: OrderDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // storage blocked or full: the page still works, only the reload safety net is gone
  }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
