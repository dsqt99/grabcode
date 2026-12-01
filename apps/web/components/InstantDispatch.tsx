'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SAMPLE_PROMPTS } from '@grabcode/contracts';
import { useCurrency } from '../lib/currency';
import { MAX_ORDER_VND } from '@grabcode/contracts/schemas';
import { MENU } from '../lib/pricing';
import { BRAND } from '@grabcode/contracts';
import { AI_DATA_NOTICE } from '../lib/aiNotice';

const MIN_PROMPT = 10;
const FROM_PRICE = Math.min(...MENU.map((m) => m.fromPriceVnd));

/**
 * Home order box (HON-67 R1): the customer only says what they need. The demo pack is proposed on the next step,
 * next to the AI brief, and stays changeable there; Ai Code AI quotes the final price before payment.
 */
export default function InstantDispatch() {
  const router = useRouter();
  const { money } = useCurrency();
  const [prompt, setPrompt] = useState('');

  const length = prompt.trim().length;
  const canSubmit = length >= MIN_PROMPT;

  const submit = () => {
    const text = prompt.trim();
    const q = new URLSearchParams({ prompt: text });
    // An untouched sample question belongs to exactly one demo pack (HON-60): carry that pack along.
    const sample = MENU.find((m) => m.sampleQuestion === text);
    if (sample) q.set('item', sample.code);
    router.push(`/order/new?${q.toString()}`);
  };

  return (
    <section id="dispatch" aria-labelledby="dispatch-title" className="card-raised scroll-mt-20 space-y-4">
      <div>
        <h2 id="dispatch-title" className="flex items-center gap-2 font-display text-lg font-bold text-stone-900 md:text-xl">
          <span className="material-symbols-outlined text-brand-700" aria-hidden>edit_note</span>
          Bạn muốn làm gì?
        </h2>
        <p className="mt-1 text-sm text-stone-600">Kể bằng lời thường, không cần biết kỹ thuật. AI soạn đặc tả và đề xuất gói, bạn sửa được từng dòng.</p>
        {/* HON-68 (Luật 134/2025/QH15, Điều 11): the customer knows this is an AI before typing. */}
        <p className="mt-1 text-sm text-stone-600">Bạn đang trao đổi với AI, không phải người thật. Giá chốt do người của {BRAND.name} báo.</p>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor="idea" className="label">Mô tả việc cần làm</label>
          {length < MIN_PROMPT && <span className="text-xs text-stone-600">{length}/{MIN_PROMPT} ký tự tối thiểu</span>}
        </div>
        <textarea
          id="idea"
          rows={5}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ví dụ: Mình bán son handmade, cần 1 trang có nút đặt qua Zalo..."
          className="field resize-none"
          aria-describedby="idea-data"
        />
        <p id="idea-data" className="help">{AI_DATA_NOTICE}</p>
        <div className="-mx-4 mt-2 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Gợi ý nhanh">
          {SAMPLE_PROMPTS.map((p) => (
            <button key={p} type="button" onClick={() => setPrompt(p)} className="chip-neutral min-h-[44px] shrink-0 snap-start px-3 text-left hover:bg-brand-50 hover:text-brand-800">
              <span className="material-symbols-outlined text-[16px]!" aria-hidden>auto_awesome</span>
              <span className="line-clamp-2 max-w-[18rem]">{p}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">
        Bản chạy thử (demo/POC) giao trong 2–3 ngày, giá từ <span className="font-semibold tabular-nums text-brand-800">{money(FROM_PRICE)}</span>, mỗi đơn tối đa {money(MAX_ORDER_VND)}. Sản phẩm đầy đủ nằm ngoài phạm vi.
      </p>

      <div>
        <button type="button" disabled={!canSubmit} onClick={submit} className="btn-primary w-full" aria-describedby="dispatch-help">
          Xem đặc tả & gói đề xuất
          <span className="material-symbols-outlined text-[20px]!" aria-hidden>arrow_forward</span>
        </button>
        <p id="dispatch-help" className={`mt-2 text-sm ${canSubmit ? 'text-stone-600' : 'font-semibold text-amber-800'}`}>
          {canSubmit
            ? `Bạn chưa phải trả tiền ở bước này. ${BRAND.name} báo giá chốt trước khi bạn chuyển khoản.`
            : 'Nhập ít nhất 10 ký tự hoặc chọn một gợi ý để tiếp tục.'}
        </p>
      </div>
    </section>
  );
}
