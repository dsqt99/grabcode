import { scopeCheckView, type ScopeCheckView } from '../lib/scopeCheck';
import type { BriefScopeCheck } from '@grabcode/contracts/schemas';

// HON-76 A1: the AI's opinion on whether the request fits one order, in plain words. Advice only: no price, no date.
const ICON = { FIT: 'task_alt', BIG: 'info', TOO_BIG: 'warning' } as const;

/** `dark` = the home page (night background); `light` = the order page. */
export function ScopeCheckCard({ check, tone }: { check: BriefScopeCheck | null | undefined; tone: 'dark' | 'light' }) {
  const v: ScopeCheckView | null = scopeCheckView(check);
  if (!v) return null;
  const dark = tone === 'dark';
  const box = dark ? 'bg-white/6 ring-1 ring-inset ring-white/12 text-stone-200' : 'bg-white ring-1 ring-inset ring-stone-200 text-stone-700';
  const head = dark ? 'text-white' : 'text-stone-900';
  const muted = dark ? 'text-stone-400' : 'text-stone-500';
  const accent = v.fit === 'FIT' ? (dark ? 'text-teal-300' : 'text-teal-700') : dark ? 'text-amber-300' : 'text-amber-700';
  return (
    <section aria-label="AI xem yêu cầu có vừa một đơn không" className={`mt-4 rounded-2xl p-4 ${box}`}>
      <p className={`flex items-center gap-2 font-display text-base font-bold ${head}`}>
        <span className={`material-symbols-outlined text-[20px]! ${accent}`} aria-hidden>{ICON[v.fit]}</span>
        {v.title}
      </p>
      {v.note && <p className="mt-1 text-sm">{v.note}</p>}
      {v.parts.length > 0 && (
        <>
          <p className={`mt-3 font-display text-xs font-semibold uppercase tracking-wide ${muted}`}>Bản demo sẽ chưa làm</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
            {v.parts.map((p, i) => <li key={`${i}-${p}`} className="break-words">{p}</li>)}
          </ul>
        </>
      )}
      {v.steps.length > 0 && (
        <>
          <p className={`mt-3 font-display text-xs font-semibold uppercase tracking-wide ${muted}`}>Gợi ý tách thành các đơn nối tiếp</p>
          <ol className="mt-1 space-y-1.5 text-sm">
            {v.steps.map((s) => (
              <li key={s.n} className="break-words">
                <span className={`font-semibold ${head}`}>Đơn {s.n}: {s.title}</span>
                {s.pack && <span> · gói {s.pack}</span>}
                {s.note && <span className={muted}> — {s.note}</span>}
              </li>
            ))}
          </ol>
        </>
      )}
      {v.decline && (
        <div role="note" className={`mt-3 rounded-xl p-3 text-sm ${dark ? 'bg-amber-400/10 ring-1 ring-inset ring-amber-300/30' : 'bg-amber-50 ring-1 ring-inset ring-amber-200'}`}>
          <p className={`font-semibold ${head}`}>{v.decline.title}</p>
          <p className="mt-1">{v.decline.message}</p>
          <p className="mt-1"><span className="font-semibold">Hướng khác:</span> {v.decline.alternative}</p>
        </div>
      )}
      <p className={`mt-3 text-xs ${muted}`}>Đây là gợi ý của AI. Giá và ngày giao do bảng giá và quản trị viên quyết, không phải AI.</p>
    </section>
  );
}
