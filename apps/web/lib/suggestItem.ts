import { isMenuItem, type MenuItemCode } from './pricing';

/** Lowercase, no Vietnamese diacritics: customers often type without accents. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');

// First match wins, so the narrow packs come before the generic ones ("app", "trang").
const RULES: [MenuItemCode, RegExp][] = [
  ['APP_CHECKUP', /(loi hoai|bi loi|sua loi|lam do|nua chung|khong chay|hu o dau|debug)/],
  ['DEMO_AI_DOCS', /(pdf|tai lieu|hoi dap|file word|\brag\b)/],
  ['DEMO_CHATBOT', /(chatbot|\bbot\b|tu dong tra loi|tra loi tu dong|tra loi khach)/],
  ['DEMO_SHEETS_SYNC', /(sheet|excel|csv|shopee|tiktok|lazada|chep tay|doanh thu)/],
  ['DEMO_BOOKING', /(dat lich|lich hen|booking|\bspa\b|salon|phong kham|\bnail\b)/],
  ['DEMO_SHOP', /(gio hang|them gio|\d+ (mau|san pham)|shop mini|chon size)/],
  ['DEMO_LANDING', /(landing|1 trang|mot trang|trang ban|nut dat|dat qua zalo)/],
  ['DEMO_APP_FLOW', /(\bapp\b|ung dung|man hinh|\bman\b|nha dau tu|doi tac)/],
];

/**
 * Demo pack that fits a free-text request, by keywords only (no AI): the customer no longer has to pick a pack
 * before describing the job (HON-67 R1). null = no keyword matched, the customer picks.
 */
export function suggestItem(prompt: string): MenuItemCode | null {
  const p = plain(prompt);
  return RULES.find(([, re]) => re.test(p))?.[0] ?? null;
}

/**
 * The pack to show after an analysis (HON-69 R1). The customer's own pick always wins; otherwise the AI's proposal
 * (with its reason), otherwise the keyword guess as before. The AI's code is checked against the menu here too.
 */
export function resolveItem(o: {
  chosen: boolean;
  current: MenuItemCode | null;
  recommendation: { itemCode: string; reason: string } | null | undefined;
  prompt: string;
}): { itemCode: MenuItemCode | null; reason: string | null } {
  if (o.chosen) return { itemCode: o.current, reason: null };
  const rec = o.recommendation;
  if (rec && isMenuItem(rec.itemCode) && rec.reason.trim()) return { itemCode: rec.itemCode, reason: rec.reason.trim() };
  return { itemCode: suggestItem(o.prompt), reason: null };
}
