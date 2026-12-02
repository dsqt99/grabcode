import { BRAND } from '@grabcode/contracts';
import { BrandMark } from '@grabcode/auth-ui';

/** The same four steps as "Tiền của bạn đi đâu?" below: only what the product already does (docs/redesign-web-home §1.4). */
const STEPS = [
  { icon: 'edit_note', title: 'Bạn gửi yêu cầu', text: `Người của ${BRAND.name} đọc và báo giá chốt. Bạn xem giá rồi mới chuyển khoản.` },
  { icon: 'shield_lock', title: 'Tiền được giữ, đơn tới freelancer', text: 'Tiền chưa trả cho ai. Không ai nhận trong 24 giờ thì đơn tự huỷ và hoàn tiền.' },
  { icon: 'task_alt', title: 'Freelancer làm theo mốc', text: 'Mỗi mốc bạn duyệt, phần tiền của mốc đó mới được trả.' },
  { icon: 'verified', title: 'Bạn nghiệm thu', text: 'Tiền mốc cuối chỉ trả khi bạn nghiệm thu cả đơn.' },
];

function Person({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.6 20c.6-3.8 3.6-6 7.4-6s6.8 2.2 7.4 6" />
    </svg>
  );
}

/**
 * Shown when the AI has finished (HON-67): where this request goes next, between the customer and the freelancers.
 * The light of the home stage settles around it. It is a picture of the process, not of a result: no freelancer has
 * been chosen yet, and the card says so.
 */
export default function OrderRoute({ title }: { title: string }) {
  return (
    <div className="home-materialize w-full max-w-md rounded-3xl bg-[#0a1260]/70 p-5 ring-1 ring-inset ring-white/15 md:p-6">
      <p className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-brand-200">Đơn của bạn sẽ đi thế này</p>

      {/* Customer, the AI, freelancers: the three that every order is made of. */}
      <div className="mt-5 flex items-center" role="img" aria-label={`Bạn, ${BRAND.name} và các freelancer`}>
        <div className="flex w-[84px] shrink-0 flex-col items-center gap-1.5 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-400/25 text-white ring-1 ring-inset ring-brand-200/50"><Person className="h-8 w-8" /></span>
          <span className="font-display text-xs font-bold text-white">Bạn</span>
        </div>
        <span aria-hidden className="home-flow mx-1 h-px flex-1" />
        <div className="flex w-[84px] shrink-0 flex-col items-center gap-1.5 text-center">
          <BrandMark size={56} className="shadow-[0_0_28px_rgba(88,213,255,0.45)]" />
          <span className="font-display text-xs font-bold text-white">{BRAND.name}</span>
        </div>
        <span aria-hidden className="home-flow mx-1 h-px flex-1" />
        <div className="flex w-[84px] shrink-0 flex-col items-center gap-1.5 text-center">
          <span className="flex h-14 items-center -space-x-2.5">
            {['bg-cyan-300/25 text-cyan-100', 'bg-emerald-300/25 text-emerald-100', 'bg-brand-300/25 text-brand-100'].map((c) => (
              <span key={c} className={`grid h-9 w-9 place-items-center rounded-full ring-1 ring-inset ring-white/35 ${c}`}><Person className="h-5 w-5" /></span>
            ))}
          </span>
          <span className="font-display text-xs font-bold text-white">Freelancer</span>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-stone-300">
        Hình minh hoạ cách đơn đi. Chưa có freelancer nào được chọn cho “<span className="break-words text-stone-100">{title}</span>”.
      </p>

      <ol className="mt-5 space-y-3.5 border-t border-white/12 pt-5">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-brand-200 ring-1 ring-inset ring-white/15">
              <span className="material-symbols-outlined text-[18px]!" aria-hidden>{s.icon}</span>
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white"><span className="sr-only">Bước {i + 1}: </span>{s.title}</p>
              <p className="mt-0.5 text-sm text-stone-300">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
