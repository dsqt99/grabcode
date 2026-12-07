import type { AIBrief } from '@grabcode/contracts';
import { AIBriefSchema, BriefRecommendationSchema, type BriefQuestion, type BriefRecommendation, type BriefScopeCheck } from '@grabcode/contracts/schemas';
import { usableQuestions } from './briefQuestions';
import { usableScopeCheck } from './scopeCheck';

// The AI already wrote a brief on the home page, before login (HON-67 "trang chủ là chỗ sản phẩm chạy"). It travels to
// /order/new in sessionStorage so the order page shows it at once instead of asking the AI a second time. It cannot ride
// on the order draft (lib/orderDraft.ts): that one is tied to the signed-in account, and here there is none yet.
// sessionStorage only: nothing leaves the browser, and it is gone when the tab closes.

const KEY = 'grabcode.homeBrief';

export interface HomeHandoff {
  /** The request the brief was written from, exactly as sent to the AI. */
  prompt: string;
  brief: AIBrief;
  recommendation: BriefRecommendation | null;
  questions: BriefQuestion[];
  /** HON-76 A1; absent in a handoff saved by an older page. */
  scopeCheck?: BriefScopeCheck | null;
}

/** Stored text -> handoff, only for the same request and only when it still passes the contract (a deploy may sit in between). */
export function parseHandoff(raw: string | null, prompt: string): HomeHandoff | null {
  try {
    const d = JSON.parse(raw ?? 'null') as Record<string, unknown> | null;
    if (!d || typeof d.prompt !== 'string' || d.prompt.trim() !== prompt.trim() || !prompt.trim()) return null;
    const brief = AIBriefSchema.safeParse(d.brief);
    if (!brief.success) return null;
    return {
      prompt: d.prompt,
      brief: brief.data as AIBrief,
      recommendation: BriefRecommendationSchema.safeParse(d.recommendation).data ?? null,
      questions: usableQuestions(d.questions),
      scopeCheck: usableScopeCheck(d.scopeCheck),
    };
  } catch {
    return null;
  }
}

export function saveHandoff(h: HomeHandoff) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(h));
  } catch {
    // storage blocked or full: /order/new simply asks the AI again
  }
}

/** Read without removing: React runs the first effect twice in development, and a login round trip may come in between. */
export function readHandoff(prompt: string): HomeHandoff | null {
  try {
    return parseHandoff(sessionStorage.getItem(KEY), prompt);
  } catch {
    return null;
  }
}

export function clearHandoff() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
