import { BriefScopeCheckSchema, menuItemOf, type BriefScopeCheck, type ScopeFit } from '@grabcode/contracts/schemas';

// The AI's "does this fit one order" check (HON-76 A1), as words for the customer. The AI only advises: no price and no
// delivery date is ever shown from it; those come from the price list and the admin.

/** A saved or received value, only when it still passes the contract (a deploy may sit in between). */
export const usableScopeCheck = (v: unknown): BriefScopeCheck | null => BriefScopeCheckSchema.safeParse(v).data ?? null;

const TITLES: Record<ScopeFit, string> = {
  FIT: 'Vừa sức một đơn',
  BIG: 'Hơi to cho một đơn',
  TOO_BIG: 'Quá to cho một đơn',
};

export interface ScopeCheckView {
  fit: ScopeFit;
  title: string;
  note: string;
  parts: string[];
  /** Follow-up orders in order, with the name of the suggested pack (never its price). */
  steps: { n: number; title: string; pack: string | null; note: string }[];
  decline: { title: string; message: string; alternative: string } | null;
}

/** What to show; null when there is nothing worth a card (a fit with nothing to say adds noise, not help). */
export function scopeCheckView(check: BriefScopeCheck | null | undefined): ScopeCheckView | null {
  if (!check) return null;
  const view: ScopeCheckView = {
    fit: check.fit,
    title: TITLES[check.fit],
    note: check.note,
    parts: check.outOfScopeParts,
    steps: check.split.map((s, i) => ({ n: i + 1, title: s.title, pack: menuItemOf(s.itemCode)?.name ?? null, note: s.note })),
    decline: check.decline
      ? { title: check.decline.kind === 'PROHIBITED' ? 'Sàn không nhận việc này' : 'Sàn chỉ nhận bản demo', message: check.decline.message, alternative: check.decline.alternative }
      : null,
  };
  if (view.fit === 'FIT' && !view.note && !view.parts.length) return null;
  return view;
}
