import type { ReactNode } from 'react';
import type { MenuItemCode } from '../../lib/pricing';

// A drawn phone screen for each kind of demo (HON-67 home). It shows the customer what "a demo" of that kind looks
// like while they are still typing. It is an illustration of the pack, never the customer's own design: the caption
// next to it says so, and the whole drawing is hidden from screen readers (the facts are in the text beside it).

/** One block of the drawing; blocks appear one after another (CSS `home-rise`, off with reduced motion). */
function B({ i, className = '', children }: { i: number; className?: string; children?: ReactNode }) {
  return (
    <div className={`home-rise ${className}`} style={{ animationDelay: `${i * 70}ms` }}>
      {children}
    </div>
  );
}

const T = 'text-[8px] font-semibold leading-tight';
const line = 'h-1.5 rounded-full bg-stone-300';

const SKETCH: Record<MenuItemCode, ReactNode> = {
  DEMO_LANDING: (
    <>
      <B i={0} className="h-16 rounded-lg bg-linear-to-br from-brand-200 to-brand-400" />
      <B i={1} className="h-2 w-4/5 rounded-full bg-stone-800" />
      <B i={2} className={`${line} w-3/5`} />
      <B i={3} className={`w-fit rounded-full bg-brand-50 px-2 py-0.5 text-brand-800 ${T}`}>120.000 đ</B>
      <B i={4} className={`${line} w-full`} />
      <B i={5} className={`${line} w-2/3`} />
      <B i={6} className={`grid h-6 place-items-center rounded-full bg-brand-700 text-white ${T}`}>Đặt qua Zalo</B>
    </>
  ),
  DEMO_SHOP: (
    <>
      <div className="grid grid-cols-2 gap-1.5">
        {[0, 1, 2, 3].map((k) => (
          <B key={k} i={k} className="rounded-lg bg-white p-1 ring-1 ring-stone-200">
            <div className="h-8 rounded-md bg-linear-to-br from-brand-100 to-brand-300" />
            <div className={`${line} mt-1 w-4/5`} />
            <div className="mt-1 h-1.5 w-1/2 rounded-full bg-brand-600" />
          </B>
        ))}
      </div>
      <B i={4} className={`flex h-6 items-center justify-between rounded-full bg-stone-900 px-2.5 text-white ${T}`}>
        <span>Giỏ hàng · 2</span>
        <span>Đặt đơn</span>
      </B>
    </>
  ),
  DEMO_CHATBOT: (
    <>
      <B i={0} className={`w-4/5 rounded-xl rounded-bl-sm bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 ${T}`}>Son này giá bao nhiêu shop?</B>
      <B i={1} className={`ml-auto w-4/5 rounded-xl rounded-br-sm bg-brand-700 p-1.5 text-white ${T}`}>Dạ 120.000 đ, ship nội thành 20.000 đ ạ.</B>
      <B i={2} className={`w-3/5 rounded-xl rounded-bl-sm bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 ${T}`}>Bao lâu nhận được?</B>
      <B i={3} className={`ml-auto w-3/4 rounded-xl rounded-br-sm bg-brand-700 p-1.5 text-white ${T}`}>1–2 ngày ạ.</B>
      <B i={4} className="flex h-6 items-center gap-1 rounded-full bg-white px-2 ring-1 ring-stone-200">
        <span className={`${line} w-2/3`} />
        <span className="ml-auto h-3.5 w-3.5 rounded-full bg-brand-600" />
      </B>
    </>
  ),
  DEMO_SHEETS_SYNC: (
    <>
      {[0, 1].map((k) => (
        <B key={k} i={k} className="flex items-center gap-1.5 rounded-lg bg-white p-1.5 ring-1 ring-stone-200">
          <span className="h-4 w-4 rounded bg-amber-300" />
          <span className={`${line} flex-1`} />
          <span className="h-1.5 w-5 rounded-full bg-stone-800" />
        </B>
      ))}
      <B i={2} className={`text-center text-brand-700 ${T}`}>↓ tự đổ về bảng</B>
      <B i={3} className="overflow-hidden rounded-lg ring-1 ring-teal-600/40">
        <div className={`grid grid-cols-3 bg-teal-600 px-1 py-0.5 text-white ${T}`}>
          <span>Đơn</span>
          <span>Khách</span>
          <span>Tiền</span>
        </div>
        {[0, 1, 2].map((r) => (
          <div key={r} className="grid grid-cols-3 gap-1 border-t border-stone-200 bg-white px-1 py-1">
            <span className={line} />
            <span className={line} />
            <span className={line} />
          </div>
        ))}
      </B>
    </>
  ),
  DEMO_BOOKING: (
    <>
      <B i={0} className="flex gap-1">
        <span className={`rounded-full bg-brand-700 px-1.5 py-0.5 text-white ${T}`}>Nail gel</span>
        <span className={`rounded-full bg-white px-1.5 py-0.5 text-stone-700 ring-1 ring-stone-200 ${T}`}>Gội đầu</span>
      </B>
      <B i={1} className="grid grid-cols-5 gap-1">
        {['T2', 'T3', 'T4', 'T5', 'T6'].map((d, k) => (
          <span key={d} className={`grid h-6 place-items-center rounded-md ${T} ${k === 2 ? 'bg-brand-700 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}>{d}</span>
        ))}
      </B>
      <B i={2} className="grid grid-cols-3 gap-1">
        {['9:00', '10:00', '14:00', '15:00', '16:00', '19:00'].map((t, k) => (
          <span key={t} className={`grid h-5 place-items-center rounded-md ${T} ${k === 3 ? 'bg-brand-100 text-brand-800 ring-1 ring-brand-600' : k === 1 ? 'bg-stone-100 text-stone-600 line-through' : 'bg-white text-stone-700 ring-1 ring-stone-200'}`}>{t}</span>
        ))}
      </B>
      <B i={3} className={`${line} w-2/3`} />
      <B i={4} className={`grid h-6 place-items-center rounded-full bg-brand-700 text-white ${T}`}>Xác nhận lịch hẹn</B>
    </>
  ),
  APP_CHECKUP: (
    <>
      <B i={0} className="space-y-1 rounded-lg bg-stone-900 p-1.5">
        <div className="h-1.5 w-3/4 rounded-full bg-stone-600" />
        <div className="h-1.5 w-1/2 rounded-full bg-red-400" />
        <div className="h-1.5 w-2/3 rounded-full bg-stone-600" />
      </B>
      {['Tìm ra chỗ lỗi', 'Sửa một luồng chạy được', 'Ghi lại việc còn dở'].map((t, k) => (
        <B key={t} i={k + 1} className={`flex items-center gap-1.5 rounded-lg bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 ${T}`}>
          <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-teal-600 text-[7px] text-white">✓</span>
          {t}
        </B>
      ))}
    </>
  ),
  DEMO_AI_DOCS: (
    <>
      <B i={0} className="flex gap-1">
        {[0, 1, 2].map((k) => (
          <span key={k} className="h-9 flex-1 rounded-md bg-white p-1 ring-1 ring-stone-200">
            <span className="block h-1 w-2/3 rounded-full bg-red-400" />
            <span className={`${line} mt-1 block h-1 w-full`} />
            <span className={`${line} mt-1 block h-1 w-3/4`} />
          </span>
        ))}
      </B>
      <B i={1} className={`w-4/5 rounded-xl rounded-bl-sm bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 ${T}`}>Chính sách đổi trả mấy ngày?</B>
      <B i={2} className={`ml-auto w-[88%] rounded-xl rounded-br-sm bg-brand-700 p-1.5 text-white ${T}`}>
        7 ngày kể từ lúc nhận hàng.
        <span className="mt-1 block w-fit rounded bg-white/20 px-1">Nguồn: trang 3</span>
      </B>
    </>
  ),
  DEMO_APP_FLOW: (
    <>
      <B i={0} className="flex items-center justify-center gap-1">
        {[0, 1, 2].map((k) => (
          <span key={k} className={`h-1.5 rounded-full ${k === 0 ? 'w-5 bg-brand-700' : 'w-1.5 bg-stone-300'}`} />
        ))}
      </B>
      <B i={1} className="h-2 w-2/3 rounded-full bg-stone-800" />
      <B i={2} className="h-6 rounded-lg bg-white ring-1 ring-stone-200" />
      <B i={3} className="h-6 rounded-lg bg-white ring-1 ring-stone-200" />
      <B i={4} className="h-10 rounded-lg bg-linear-to-br from-brand-100 to-brand-300" />
      <B i={5} className={`grid h-6 place-items-center rounded-full bg-brand-700 text-white ${T}`}>Tiếp tục</B>
    </>
  ),
};

/** Nothing recognised yet: an empty screen waiting to be filled. */
const BLANK = (
  <>
    <B i={0} className="h-12 rounded-lg border border-dashed border-stone-300" />
    <B i={1} className="h-2 w-3/5 rounded-full bg-stone-200" />
    <B i={2} className="h-1.5 w-4/5 rounded-full bg-stone-200" />
    <B i={3} className="h-6 rounded-full border border-dashed border-stone-300" />
  </>
);

interface Props {
  code: MenuItemCode | null;
  /** Shown in the phone's title bar: the pack name, or the project name once the AI has written the spec. */
  title: string;
  /** The AI is reading the request: a light sweeps down the screen. */
  scanning?: boolean;
}

export default function DemoSketch({ code, title, scanning = false }: Props) {
  return (
    <div aria-hidden className="relative w-36 shrink-0 rounded-[1.6rem] bg-stone-900 p-1.5 shadow-[0_0_0_1px_rgba(255,255,255,0.14),0_28px_60px_-18px_rgba(47,102,234,0.7)] sm:w-44 lg:w-52">
      <div className="relative aspect-[9/16] overflow-hidden rounded-[1.25rem] bg-stone-50">
        <div className="flex h-6 items-center gap-1 border-b border-stone-200 bg-white px-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
          <span className="truncate text-[8px] font-bold text-stone-900">{title}</span>
        </div>
        {/* key: a new pack redraws from the first block */}
        <div key={code ?? 'blank'} className="space-y-1.5 p-2">
          {code ? SKETCH[code] : BLANK}
        </div>
        {scanning && <div className="home-scan pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-linear-to-b from-brand-400/0 via-brand-400/40 to-brand-400/0" />}
      </div>
    </div>
  );
}
