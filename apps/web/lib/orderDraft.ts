import type { AIBrief } from '@grabcode/contracts';
import { AIBriefSchema } from '@grabcode/contracts/schemas';
import { isMenuItem, type MenuItemCode } from './pricing';

// What the customer typed and edited on /order/new, kept for this tab so a reload or a failed AI call never
// loses it (HON-67 R8). sessionStorage only: nothing leaves the browser.

const KEY = 'grabcode.orderDraft';

export interface OrderDraft {
  /** The request the page was opened with (URL): a draft only comes back for the same request. */
  seed: string;
  prompt: string;
  brief: AIBrief | null;
  /** The brief as the AI wrote it, for "Về bản AI soạn". */
  aiBrief: AIBrief | null;
  analyzedPrompt: string | null;
  itemCode: MenuItemCode | null;
  /** The customer picked the pack themselves: a new analysis must not replace it. */
  itemChosen: boolean;
}

const briefOrNull = (v: unknown) => {
  const r = AIBriefSchema.safeParse(v);
  return r.success ? (r.data as AIBrief) : null;
};

export function loadDraft(seed: string): OrderDraft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (!d || d.seed !== seed || typeof d.prompt !== 'string') return null;
    return {
      seed,
      prompt: d.prompt,
      // Re-validated: the saved shape may predate a deploy.
      brief: briefOrNull(d.brief),
      aiBrief: briefOrNull(d.aiBrief),
      analyzedPrompt: typeof d.analyzedPrompt === 'string' ? d.analyzedPrompt : null,
      itemCode: isMenuItem(d.itemCode) ? d.itemCode : null,
      itemChosen: d.itemChosen === true,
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
