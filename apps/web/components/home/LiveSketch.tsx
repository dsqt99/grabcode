'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { BriefPreview } from '@grabcode/contracts/schemas';
import { formatVnd } from '../../lib/pricing';
import { priceOf, type SketchData } from '../../lib/sketchData';

// The customer's own product as a sketch they can tap (HON-67 "lời bạn kể thành sản phẩm"): a phone that holds one
// small working screen per kind of demo, filled with the content the AI wrote for THEIR request. Everything happens
// in this component's state: nothing is ordered, booked, sent or saved. The caption under the phone says what it is.

type Accent = BriefPreview['accent'];
/** Literal class names (Tailwind only generates what it can read); 700 shades keep white text readable. */
const ACCENT: Record<Accent, { solid: string; soft: string; text: string; ring: string; grad: string }> = {
  cobalt: { solid: 'bg-brand-700 text-white', soft: 'bg-brand-50 text-brand-800', text: 'text-brand-800', ring: 'ring-brand-600', grad: 'from-brand-500 to-brand-800' },
  teal: { solid: 'bg-teal-700 text-white', soft: 'bg-teal-50 text-teal-800', text: 'text-teal-800', ring: 'ring-teal-600', grad: 'from-teal-500 to-teal-800' },
  rose: { solid: 'bg-rose-700 text-white', soft: 'bg-rose-50 text-rose-800', text: 'text-rose-800', ring: 'ring-rose-600', grad: 'from-rose-500 to-rose-800' },
  amber: { solid: 'bg-amber-700 text-white', soft: 'bg-amber-50 text-amber-900', text: 'text-amber-800', ring: 'ring-amber-600', grad: 'from-amber-500 to-amber-800' },
  violet: { solid: 'bg-violet-700 text-white', soft: 'bg-violet-50 text-violet-800', text: 'text-violet-800', ring: 'ring-violet-600', grad: 'from-violet-500 to-violet-800' },
  emerald: { solid: 'bg-emerald-700 text-white', soft: 'bg-emerald-50 text-emerald-800', text: 'text-emerald-800', ring: 'ring-emerald-600', grad: 'from-emerald-500 to-emerald-800' },
};

type Look = (typeof ACCENT)[Accent];
interface ScreenProps {
  d: SketchData;
  a: Look;
}

const BTN = 'inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
const GHOST = 'inline-flex min-h-[40px] items-center justify-center rounded-full px-3 text-[13px] font-semibold text-stone-700 underline underline-offset-2';

/**
 * What every screen ends on: it worked, and nothing really happened. The second part is said on the screen itself,
 * every time: the caption under the phone is often off screen when the customer gets here.
 */
function Done({ a, title, lines, again, onAgain }: { a: Look; title: string; lines: string[]; again: string; onAgain: () => void }) {
  const head = useRef<HTMLParagraphElement>(null);
  // The button that was pressed is gone: the focus moves to the outcome, which a screen reader then reads.
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  return (
    <div className="home-rise flex flex-col items-center px-4 py-8 text-center">
      <span className={`grid h-12 w-12 place-items-center rounded-full ${a.soft}`}>
        <span className="material-symbols-outlined" aria-hidden>check</span>
      </span>
      <p ref={head} tabIndex={-1} className="mt-3 font-display text-[15px] font-bold text-stone-900 outline-none">{title}</p>
      {lines.map((l) => (
        <p key={l} className="mt-1 break-words text-[13px] text-stone-600">{l}</p>
      ))}
      <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-[12px] text-stone-700">Đây là bản phác: chưa có gì được đặt, giữ chỗ hay gửi đi.</p>
      <button type="button" onClick={onAgain} className={`${GHOST} mt-2`}>{again}</button>
    </div>
  );
}

function Landing({ d, a }: ScreenProps) {
  const [done, setDone] = useState(false);
  if (done) return <Done a={a} title="Màn hình sau khi khách bấm nút" lines={[`Khách vừa bấm "${d.cta}".`]} again="Xem lại trang" onAgain={() => setDone(false)} />;
  return (
    <div className="space-y-3 p-3">
      <div className={`grid h-28 place-items-center rounded-2xl bg-linear-to-br ${a.grad} px-3 text-center`}>
        <p className="break-words font-display text-lg font-extrabold leading-tight text-white">{d.brand}</p>
      </div>
      <ul className="space-y-2">
        {d.items.map((it, i) => (
          <li key={`${i}-${it.name}`} className="flex items-start gap-2 rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
            <span className={`material-symbols-outlined mt-0.5 text-[18px]! ${a.text}`} aria-hidden>check_circle</span>
            <span className="min-w-0">
              <span className="block break-words text-[13px] font-semibold text-stone-900">{it.name}</span>
              {it.detail && <span className={`block break-words text-[13px] font-semibold ${a.text}`}>{it.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setDone(true)} className={`${BTN} ${a.solid}`}>{d.cta}</button>
    </div>
  );
}

function Shop({ d, a }: ScreenProps) {
  const [cart, setCart] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const total = cart.reduce((s, i) => s + (priceOf(d.items[i].detail) ?? 0), 0);
  if (done) {
    return <Done a={a} title={`Giỏ có ${cart.length} món`} lines={total > 0 ? [`Tạm tính ${formatVnd(total)}.`] : []} again="Mua tiếp" onAgain={() => (setCart([]), setDone(false))} />;
  }
  return (
    <div className="p-3">
      <ul className="grid grid-cols-2 gap-2">
        {d.items.map((it, i) => (
          <li key={`${i}-${it.name}`} className="flex flex-col rounded-xl bg-white p-2 ring-1 ring-stone-200">
            <span className={`grid h-14 place-items-center rounded-lg font-display text-xl font-extrabold ${a.soft}`} aria-hidden>{([...it.name][0] ?? '').toUpperCase()}</span>
            <span className="mt-1.5 line-clamp-2 break-words text-[12px] font-semibold leading-tight text-stone-900">{it.name}</span>
            {it.detail && <span className={`mt-0.5 break-words text-[12px] font-bold ${a.text}`}>{it.detail}</span>}
            <button type="button" onClick={() => setCart((c) => [...c, i])} aria-label={`Thêm ${it.name} vào giỏ`} className={`mt-auto inline-flex min-h-[40px] items-center justify-center rounded-full text-[12px] font-semibold ${a.soft}`}>
              + Thêm
            </button>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 -mx-3 mt-3 border-t border-stone-200 bg-white/95 p-3">
        <p className="mb-2 text-[12px] text-stone-600" role="status">
          Giỏ hàng: {cart.length} món{total > 0 ? ` · ${formatVnd(total)}` : ''}
        </p>
        <button type="button" disabled={!cart.length} onClick={() => setDone(true)} className={`${BTN} ${a.solid}`}>{d.cta}</button>
      </div>
    </div>
  );
}

const SLOTS = ['9:00', '10:30', '14:00', '15:30', '17:00', '19:00'];
/** The next five days as "T4 03/12". */
function nextDays(): string[] {
  const names = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return Array.from({ length: 5 }, (_, k) => {
    const t = new Date(Date.now() + (k + 1) * 86_400_000);
    return `${names[t.getDay()]} ${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')}`;
  });
}

function Booking({ d, a }: ScreenProps) {
  const [days] = useState(nextDays);
  const [service, setService] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const pick = (on: boolean) => (on ? `${a.solid}` : 'bg-white text-stone-800 ring-1 ring-stone-200');
  if (done && service !== null && day !== null && slot !== null) {
    return <Done a={a} title="Lịch khách vừa chọn" lines={[d.items[service].name, `${days[day]} lúc ${SLOTS[slot]}`]} again="Chọn lịch khác" onAgain={() => (setService(null), setDay(null), setSlot(null), setDone(false))} />;
  }
  return (
    <div className="space-y-3 p-3">
      <fieldset>
        <legend className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-stone-600">1. Chọn dịch vụ</legend>
        <div className="space-y-1.5">
          {d.items.map((it, i) => (
            <button key={`${i}-${it.name}`} type="button" aria-pressed={service === i} onClick={() => setService(i)} className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold ${pick(service === i)}`}>
              <span className="min-w-0 flex-1 break-words">{it.name}</span>
              {/* A long detail (the contract allows 120 characters) wraps in its own column instead of squeezing the name. */}
              {it.detail && <span className="max-w-[45%] break-words text-right text-[12px] opacity-90">{it.detail}</span>}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-stone-600">2. Chọn ngày</legend>
        <div className="grid grid-cols-5 gap-1">
          {days.map((x, i) => (
            <button key={x} type="button" aria-pressed={day === i} onClick={() => setDay(i)} className={`min-h-[44px] rounded-lg px-0.5 text-[11px] font-semibold leading-tight ${pick(day === i)}`}>
              {x.split(' ')[0]}
              <span className="block font-normal">{x.split(' ')[1]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-stone-600">3. Chọn giờ</legend>
        <div className="grid grid-cols-3 gap-1">
          {SLOTS.map((x, i) => (
            // The second slot is always taken: a booking screen has to show what "hết chỗ" looks like.
            <button key={x} type="button" disabled={i === 1} aria-pressed={slot === i} onClick={() => setSlot(i)} className={`min-h-[40px] rounded-lg text-[12px] font-semibold disabled:bg-stone-100 disabled:text-stone-500 disabled:line-through disabled:ring-0 ${pick(slot === i)}`}>
              {x}
              {i === 1 && <span className="sr-only"> (hết chỗ)</span>}
            </button>
          ))}
        </div>
      </fieldset>
      <button type="button" disabled={service === null || day === null || slot === null} onClick={() => setDone(true)} className={`${BTN} ${a.solid}`}>{d.cta}</button>
    </div>
  );
}

function Chat({ d, a }: ScreenProps) {
  const [asked, setAsked] = useState<number[]>([]);
  /** The answer to the last question is still "being typed". */
  const [typing, setTyping] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked.length) return; // nothing asked yet: do not scroll the page to the phone on mount
    // Only the phone's own screen scrolls: scrollIntoView would also move the page.
    const screen = end.current?.closest('[data-screen]');
    if (screen) screen.scrollTop = screen.scrollHeight;
    // The question that was pressed is gone from the list: the focus goes to the next thing to press.
    if (!typing && document.activeElement === document.body) chips.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [asked, typing]);
  useEffect(() => {
    if (!typing) return;
    const t = setTimeout(() => setTyping(false), 650);
    return () => clearTimeout(t);
  }, [typing]);
  const left = d.items.map((_, i) => i).filter((i) => !asked.includes(i));
  const bot = 'w-fit max-w-[85%] break-words rounded-2xl rounded-bl-md bg-white px-3 py-2 text-[13px] text-stone-800 ring-1 ring-stone-200';
  return (
    <div className="flex min-h-full flex-col p-3">
      <div className="flex-1 space-y-2" aria-live="polite">
        <p className={bot}>Chào bạn! Mình là trợ lý của {d.brand}. Bạn muốn hỏi gì?</p>
        {asked.map((i, k) => (
          <div key={i} className="space-y-2">
            <p className={`ml-auto w-fit max-w-[85%] break-words rounded-2xl rounded-br-md px-3 py-2 text-[13px] ${a.solid}`}>{d.items[i].name}</p>
            {typing && k === asked.length - 1 ? <p className={`${bot} text-stone-600`}>Đang trả lời…</p> : <p className={bot}>{d.items[i].detail || '(Bản phác chưa có câu trả lời mẫu cho câu này.)'}</p>}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div ref={chips} className="mt-3 space-y-1.5">
        {left.slice(0, 3).map((i) => (
          <button key={i} type="button" disabled={typing} onClick={() => (setAsked((q) => [...q, i]), setTyping(true))} className={`flex min-h-[40px] w-full items-center rounded-full px-3 text-left text-[13px] font-semibold ${a.soft}`}>
            <span className="line-clamp-2 break-words">{d.items[i].name}</span>
          </button>
        ))}
        {!left.length && !typing && <button type="button" onClick={() => setAsked([])} className={`${GHOST} w-full`}>Hỏi lại từ đầu</button>}
      </div>
    </div>
  );
}

function Rows({ d, a }: ScreenProps) {
  const [synced, setSynced] = useState(false);
  return (
    <div className="space-y-3 p-3">
      <p className="text-[12px] font-bold uppercase tracking-wide text-stone-600">{synced ? 'Đã có trong bảng' : 'Đơn mới, chưa vào bảng'}</p>
      {synced ? (
        <table className="home-rise w-full overflow-hidden rounded-xl text-left text-[12px] ring-1 ring-stone-200">
          <thead className={a.solid}>
            <tr>
              <th scope="col" className="px-2 py-1.5 font-semibold">Dòng</th>
              <th scope="col" className="px-2 py-1.5 font-semibold">Ghi chú</th>
              <th scope="col" className="px-2 py-1.5 font-semibold"><span className="sr-only">Trạng thái</span></th>
            </tr>
          </thead>
          <tbody className="bg-white">
            {d.items.map((it, i) => (
              <tr key={`${i}-${it.name}`} className="border-t border-stone-200 align-top">
                <td className="break-words px-2 py-1.5 font-semibold text-stone-900">{it.name}</td>
                <td className="break-words px-2 py-1.5 text-stone-600">{it.detail}</td>
                <td className={`px-2 py-1.5 ${a.text}`}><span className="material-symbols-outlined text-[16px]!" role="img" aria-label="Đã đồng bộ">check_circle</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="space-y-1.5">
          {d.items.map((it, i) => (
            <li key={`${i}-${it.name}`} className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
              <span className="block break-words text-[13px] font-semibold text-stone-900">{it.name}</span>
              {it.detail && <span className="block break-words text-[12px] text-stone-600">{it.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      {synced ? (
        <button type="button" onClick={() => setSynced(false)} className={`${GHOST} w-full`}>Xem lại lúc chưa đồng bộ</button>
      ) : (
        <button type="button" onClick={() => setSynced(true)} className={`${BTN} ${a.solid}`}>{d.cta}</button>
      )}
    </div>
  );
}

function Flow({ d, a }: ScreenProps) {
  const [at, setAt] = useState(0);
  const n = d.items.length;
  if (at >= n) return <Done a={a} title="Hết luồng chính" lines={[`Bạn vừa đi qua ${n} bước.`]} again="Xem lại từ đầu" onAgain={() => setAt(0)} />;
  const it = d.items[at];
  return (
    <div className="flex min-h-full flex-col p-3">
      <div className="flex items-center gap-1" role="img" aria-label={`Bước ${at + 1} trên ${n}`}>
        {d.items.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= at ? a.solid : 'bg-stone-200'}`} />
        ))}
      </div>
      <div key={at} className="home-rise mt-4 flex-1" aria-live="polite">
        <p className={`text-[12px] font-bold uppercase tracking-wide ${a.text}`}>Bước {at + 1}/{n}</p>
        <p className="mt-1 break-words font-display text-lg font-extrabold leading-tight text-stone-900">{it.name}</p>
        {it.detail && <p className="mt-2 break-words text-[13px] text-stone-600">{it.detail}</p>}
        <div className={`mt-4 h-24 rounded-2xl bg-linear-to-br ${a.grad} opacity-90`} aria-hidden />
      </div>
      <div className="mt-3 flex gap-2">
        {at > 0 && <button type="button" onClick={() => setAt(at - 1)} className={`${GHOST} shrink-0`}>Quay lại</button>}
        <button type="button" onClick={() => setAt(at + 1)} className={`${BTN} ${a.solid}`}>{at + 1 < n ? d.cta : 'Hoàn tất'}</button>
      </div>
    </div>
  );
}

const SCREEN: Record<SketchData['kind'], (p: ScreenProps) => ReactNode> = { landing: Landing, shop: Shop, booking: Booking, chat: Chat, rows: Rows, flow: Flow };

export default function LiveSketch({ data, className = '' }: { data: SketchData; className?: string }) {
  const a = ACCENT[data.accent];
  const Screen = SCREEN[data.kind];
  return (
    <div className={`home-device relative w-[17rem] max-w-full rounded-[2.2rem] bg-stone-900 p-2 shadow-[0_0_0_1px_rgba(255,255,255,0.16),0_40px_90px_-24px_rgba(47,102,234,0.85)] sm:w-[18.5rem] ${className}`}>
      <div className="flex h-[31rem] flex-col overflow-hidden rounded-[1.75rem] bg-stone-50 text-stone-900 sm:h-[34rem]">
        <div className={`shrink-0 px-4 pb-3 pt-4 ${a.solid}`}>
          <p className="break-words font-display text-[15px] font-extrabold leading-tight">{data.brand}</p>
          <p className="mt-0.5 line-clamp-2 break-words text-[12px] opacity-90">{data.tagline}</p>
        </div>
        {/* tabIndex: a scrolling area must be reachable by keyboard. key: new content starts the screen again. */}
        <div key={`${data.kind}|${data.brand}|${data.items.length}`} data-screen tabIndex={0} role="group" aria-label={`Màn hình bản phác của ${data.brand}`} className="min-h-0 flex-1 overflow-y-auto">
          <Screen d={data} a={a} />
        </div>
      </div>
    </div>
  );
}
