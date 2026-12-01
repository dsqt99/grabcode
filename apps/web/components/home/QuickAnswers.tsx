'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { BRAND } from '@grabcode/contracts';
import { MAX_ORDER_VND } from '@grabcode/contracts/schemas';
import { useCurrency } from '../../lib/currency';
import { MENU } from '../../lib/pricing';

const PRICES = MENU.map((m) => m.fromPriceVnd);
const DAYS = MENU.flatMap((m) => [...m.days]);
const MIN_DAYS = Math.min(...DAYS);
const MAX_DAYS = Math.max(...DAYS);

/**
 * "Hỏi là trang trả lời tại chỗ" (HON-67 home): the questions a customer asks before trusting the site, answered where
 * they stand instead of in sections further down the page. The answers are fixed text from the price list and the
 * policies the product already enforces: no AI call, nothing is sent anywhere.
 */
export default function QuickAnswers() {
  const { money } = useCurrency();
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);

  const link = 'font-semibold text-brand-200 underline underline-offset-2 hover:text-white';
  const items: { q: string; a: ReactNode }[] = [
    {
      q: 'Giá bao nhiêu?',
      a: (
        <>
          Giá khởi điểm của các gói demo là từ {money(Math.min(...PRICES))} đến {money(Math.max(...PRICES))}, mỗi đơn tối đa {money(MAX_ORDER_VND)}. {BRAND.name} đọc yêu cầu rồi báo giá chốt; bạn thấy giá đó rồi mới chuyển khoản.{' '}
          <a href="#templates" className={link}>Xem {MENU.length} gói demo</a>
        </>
      ),
    },
    {
      q: 'Bao lâu thì xong?',
      a: <>Mỗi gói ghi sẵn thời gian dự kiến, hiện là {MIN_DAYS === MAX_DAYS ? MIN_DAYS : `${MIN_DAYS}–${MAX_DAYS}`} ngày. Đây là bản chạy thử để xem ý tưởng, không phải sản phẩm đầy đủ.</>,
    },
    {
      q: 'Tiền của tôi được giữ thế nào?',
      a: (
        <>
          Bạn chuyển khoản sau khi có giá chốt. Tiền do {BRAND.name} giữ; freelancer chỉ nhận phần của từng mốc khi bạn duyệt mốc đó, mốc cuối chỉ trả khi bạn nghiệm thu cả đơn.{' '}
          <a href="#money" className={link}>Xem từng bước</a>
        </>
      ),
    },
    {
      q: 'Không ưng thì sao?',
      a: (
        <>
          Chưa ưng mốc nào thì yêu cầu sửa kèm ghi chú. Không thống nhất được thì mở tranh chấp, {BRAND.name} xử lý phần tiền còn giữ. Không ai nhận đơn trong 24 giờ thì đơn tự huỷ và tiền được hoàn.{' '}
          <Link href="/chinh-sach-hoan-tien" className={link}>Chính sách hoàn tiền</Link>
        </>
      ),
    },
    {
      q: 'AI làm hay người làm?',
      a: <>AI soạn bản đặc tả từ mô tả của bạn để bạn sửa từng dòng. Người làm bản demo là freelancer. Giá chốt do người của {BRAND.name} báo, và chỉ bạn mới duyệt mốc, nghiệm thu.</>,
    },
  ];

  return (
    <section aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="font-display text-sm font-semibold text-stone-300">Hỏi nhanh, trả lời tại chỗ</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((it, i) => (
          <li key={it.q}>
            <button
              type="button"
              aria-expanded={open === i}
              aria-controls={`${id}-a`}
              onClick={() => setOpen(open === i ? null : i)}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 font-display text-sm font-semibold transition ${
                open === i ? 'bg-white text-brand-900' : 'bg-white/8 text-stone-100 ring-1 ring-inset ring-white/20 hover:bg-white/14'
              }`}
            >
              {it.q}
              <span className={`material-symbols-outlined text-[18px]! transition ${open === i ? 'rotate-180' : ''}`} aria-hidden>expand_more</span>
            </button>
          </li>
        ))}
      </ul>
      {/* One region for every answer; role=status so the answer is read out when it appears. */}
      <div id={`${id}-a`} role="status" className="mt-3 min-h-0">
        {open !== null && (
          <p key={open} className="home-rise rounded-2xl bg-white/8 p-4 text-sm leading-6 text-stone-100 ring-1 ring-inset ring-white/15">
            {items[open].a}
          </p>
        )}
      </div>
    </section>
  );
}
