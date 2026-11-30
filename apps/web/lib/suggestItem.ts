import type { MenuItemCode } from './pricing';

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
