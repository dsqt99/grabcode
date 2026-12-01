import type { AIBrief } from '@grabcode/contracts';
import { BriefPreviewSchema, type BriefPreview } from '@grabcode/contracts/schemas';
import type { MenuItemCode } from './pricing';

// Content of the clickable sketch on the home page (HON-67 "lời bạn kể thành sản phẩm"): which screen is drawn and
// what it says. The AI's own preview is used when the server sent a valid one; otherwise the sketch is put together
// from the spec the AI wrote, so an older server still gives the customer something to tap.

/** One screen type per kind of demo; several packs share a screen. */
export type SketchKind = 'landing' | 'shop' | 'booking' | 'chat' | 'rows' | 'flow';

const KIND: Record<MenuItemCode, SketchKind> = {
  DEMO_LANDING: 'landing',
  DEMO_SHOP: 'shop',
  DEMO_BOOKING: 'booking',
  DEMO_CHATBOT: 'chat',
  DEMO_AI_DOCS: 'chat',
  DEMO_SHEETS_SYNC: 'rows',
  DEMO_APP_FLOW: 'flow',
  APP_CHECKUP: 'flow',
};

/** No pack known: a plain step-by-step screen fits anything. */
export const sketchKind = (code: MenuItemCode | null | undefined): SketchKind => (code ? KIND[code] : 'flow');

export interface SketchData extends BriefPreview {
  kind: SketchKind;
  /** true = the AI wrote this content for the sketch; false = taken from the lines of the spec. */
  fromAi: boolean;
}

const CTA: Record<SketchKind, string> = {
  landing: 'Đặt ngay',
  shop: 'Đặt đơn',
  booking: 'Đặt lịch',
  chat: 'Hỏi thêm',
  rows: 'Đồng bộ',
  flow: 'Tiếp tục',
};

const cut = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
};

/** "Trang chủ: banner và 6 sản phẩm mẫu." -> name "Trang chủ", detail "banner và 6 sản phẩm mẫu." */
function splitLine(line: string): { name: string; detail: string } {
  const at = line.indexOf(':');
  if (at > 2 && at < 40) return { name: cut(line.slice(0, at), 60), detail: cut(line.slice(at + 1), 120) };
  return { name: cut(line, 60), detail: '' };
}

export function sketchData(o: {
  /** What the server sent with the job; re-validated here, a hand-off from another deploy may hold anything. */
  preview: unknown;
  brief: Pick<AIBrief, 'title' | 'scopeSummary' | 'features'>;
  itemCode: MenuItemCode | null;
}): SketchData {
  const kind = sketchKind(o.itemCode);
  const ai = BriefPreviewSchema.safeParse(o.preview);
  if (ai.success) return { ...ai.data, kind, fromAi: true };
  const lines = o.brief.features.map((f) => f.trim()).filter(Boolean);
  const items = lines.slice(0, 6).map(splitLine);
  // The contract asks for at least three entries; a very short spec is padded with what every demo has.
  for (const name of ['Chạy trên link demo', 'Xem được trên điện thoại', 'Dữ liệu mẫu']) if (items.length < 3) items.push({ name, detail: '' });
  return {
    brand: cut(o.brief.title.replace(/^Đặc tả kỹ thuật:\s*/, ''), 40) || 'Bản demo của bạn',
    tagline: cut(o.brief.scopeSummary, 90) || 'Bản chạy thử theo mô tả của bạn',
    items,
    cta: CTA[kind],
    accent: 'cobalt',
    kind,
    fromAi: false,
  };
}

const PRICE = /(\d+(?:[.,]\d+)*)\s*(?:(k|nghìn|ngàn|tr|triệu|đ|vnd|vnđ)(?![\p{L}\p{N}]))?/giu;

/**
 * "120.000đ", "120k", "1,2 triệu" -> đồng; null when the text holds no price (the shop sketch then counts items only).
 * A unit only counts when no letter follows it ("5kg", "2 đôi", "3 trang" are not prices), and a number with a unit
 * is preferred over an earlier bare one ("Combo 2 ly · 55k" is 55.000 đ).
 */
export function priceOf(detail: string): number | null {
  const found = [...detail.toLowerCase().matchAll(PRICE)].map((m) => ({ num: m[1], unit: m[2] ?? '' }));
  const pick = found.find((f) => f.unit) ?? found.find((f) => Number(f.num.replace(/[.,]/g, '')) >= 1000);
  if (!pick) return null;
  const { num, unit } = pick;
  // "1,2 triệu" and "12.5k" carry a decimal; "120.000" carries thousands separators.
  const decimal = /^\d+[.,]\d{1,2}$/.test(num) ? Number(num.replace(',', '.')) : null;
  const whole = Number(num.replace(/[.,]/g, ''));
  const n = unit === 'tr' || unit === 'triệu' ? (decimal ?? whole) * 1_000_000 : unit === 'k' || unit === 'nghìn' || unit === 'ngàn' ? (decimal ?? whole) * 1000 : whole;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
