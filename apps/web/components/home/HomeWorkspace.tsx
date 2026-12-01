'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BRAND } from '@grabcode/contracts';
import { MAX_ORDER_VND, type BriefStage } from '@grabcode/contracts/schemas';
import { useAuth } from '@grabcode/auth-ui';
import { AI_DATA_NOTICE } from '../../lib/aiNotice';
import { ordersApiEnabled, requestBrief, type BriefOutcome } from '../../lib/api';
import { laterStage, stepStates } from '../../lib/briefStages';
import { useCurrency } from '../../lib/currency';
import { saveHandoff } from '../../lib/homeHandoff';
import { FRAMEWORKS, MENU, daysLabel, menuItemOf, type MenuItemCode } from '../../lib/pricing';
import { resolveItem, suggestItem } from '../../lib/suggestItem';
import { hasSupport } from '../../lib/support';
import SupportContact from '../SupportContact';
import DemoSketch from './DemoSketch';
import QuickAnswers from './QuickAnswers';
import TodayStrip from './TodayStrip';

const MIN_PROMPT = 10;
/** How long one example stays on screen while the box is empty. */
const EXAMPLE_MS = 4200;
const FEATURES_SHOWN = 4;

type Phase = 'idle' | 'analyzing' | 'ready' | 'failed';

const JOURNEY = [
  { title: 'Kể việc bạn cần', text: 'Bằng lời thường, ngay ở ô này.' },
  { title: 'AI soạn đặc tả', text: 'Hiện ra tại chỗ, bạn sửa được từng dòng.' },
  { title: `${BRAND.name} báo giá, giữ tiền`, text: 'Thấy giá chốt rồi mới chuyển khoản.' },
  { title: 'Xem demo rồi mới chốt', text: 'Freelancer giao demo, bạn duyệt từng mốc.' },
];

const projectName = (title: string) => title.replace(/^Đặc tả kỹ thuật:\s*/, '');

/**
 * The home page is where the product runs (HON-67): the customer says what they need and the page answers in place.
 *  - while they type, the kind of demo is guessed from keywords and drawn next to the box (in the browser, nothing sent);
 *  - one press and the real AI writes the spec right here, before any login, with the steps it is really on;
 *  - the spec then travels to /order/new (lib/homeHandoff.ts), where login is asked only to place the order.
 */
export default function HomeWorkspace() {
  const router = useRouter();
  const { status } = useAuth();
  const { money } = useCurrency();
  const [prompt, setPrompt] = useState('');
  const [focused, setFocused] = useState(false);
  const [example, setExample] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [stage, setStage] = useState<BriefStage | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** The AI's answer together with the request it was written from. */
  const [result, setResult] = useState<(BriefOutcome & { prompt: string }) | null>(null);
  const [announce, setAnnounce] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);

  const text = prompt.trim();
  const canSubmit = text.length >= MIN_PROMPT;
  const analyzing = phase === 'analyzing';
  /** The spec on screen no longer matches the box: it must be written again before it can be ordered. */
  const stale = phase === 'ready' && !!result && result.prompt !== text;
  const showResult = phase === 'ready' && !!result;

  // Empty box: the page shows what it does with one example after another. Stops as soon as the customer is in the box.
  const idleShow = !text && !focused && phase === 'idle';
  useEffect(() => {
    if (!idleShow || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setExample((n) => (n + 1) % MENU.length), EXAMPLE_MS);
    return () => clearInterval(id);
  }, [idleShow]);

  // Real seconds since the AI started; no made-up progress.
  useEffect(() => {
    if (!analyzing) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [analyzing]);

  useEffect(() => () => ctrl.current?.abort(), []);

  // A new spec is on screen: keyboard and screen-reader users land on it (the heading exists only after the commit).
  useEffect(() => {
    if (result) resultTitle.current?.focus();
  }, [result]);

  /** Pack by keywords of what is in the box right now (no AI). */
  const guess = useMemo(() => suggestItem(text), [text]);
  /** Pack for the spec on screen: the AI's proposal with its reason, the keyword guess otherwise. */
  const picked = useMemo(
    () => (result ? resolveItem({ chosen: false, current: null, recommendation: result.recommendation, prompt: result.prompt }) : null),
    [result],
  );

  const shownCode: MenuItemCode | null = showResult && !stale ? (picked?.itemCode ?? null) : text ? guess : MENU[example].code;
  const shownItem = menuItemOf(shownCode);
  const steps = stepStates(stage);
  const doing = steps?.find((s) => s.state === 'doing');

  const toOrder = (p: string) => {
    const q = new URLSearchParams({ prompt: p });
    // An untouched sample question belongs to exactly one demo pack (HON-60): carry that pack along.
    const sample = MENU.find((m) => m.sampleQuestion === p);
    if (sample) q.set('item', sample.code);
    router.push(`/order/new?${q.toString()}`);
  };

  const run = () => {
    if (!canSubmit || analyzing) return;
    // No API (a developer's machine): the order page simulates the whole flow, as before.
    if (!ordersApiEnabled) return toOrder(text);
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const asked = text;
    setPhase('analyzing');
    setStage(null);
    setAnnounce('');
    canvas.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    requestBrief({ prompt: asked, templateId: null, framework: FRAMEWORKS[0] }, c.signal, (s) => {
      if (!c.signal.aborted) setStage((p) => laterStage(p, s));
    }).then(
      (o) => {
        if (c.signal.aborted || !o) return;
        setResult({ ...o, prompt: asked });
        setPhase('ready');
        setAnnounce(`AI đã soạn xong đặc tả: ${projectName(o.brief.title)}.`);
      },
      (err) => {
        if (c.signal.aborted) return; // stopped by the customer
        console.warn('AI brief failed:', err);
        setPhase('failed');
      },
    );
  };

  const stop = () => {
    ctrl.current?.abort();
    setPhase(result ? 'ready' : 'idle');
  };

  const proceed = () => {
    if (!result || stale) return;
    saveHandoff({ prompt: result.prompt, brief: result.brief, recommendation: result.recommendation, questions: result.questions });
    toOrder(result.prompt);
  };

  const journeyAt = analyzing || showResult ? 1 : 0;
  const aura = analyzing ? 'busy' : focused || !!text ? 'awake' : 'calm';

  return (
    <section id="dispatch" aria-labelledby="home-title" className="home-night relative isolate scroll-mt-20 overflow-hidden text-white">
      {/* Decoration only: slow light and a faint grid. Still with reduced motion. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="home-glow home-glow-a" />
        <div className="home-glow home-glow-b" />
        <div className="home-grid absolute inset-0" />
      </div>

      <div className="mx-auto max-w-7xl px-4 pb-10 pt-8 md:px-8 md:pt-12 lg:pb-16 lg:pt-16">
        <TodayStrip />

        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
          <div className="min-w-0">
            <p className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-white/10 px-3 font-display text-xs font-semibold text-brand-100 ring-1 ring-inset ring-white/15">
              <span className="material-symbols-outlined text-[16px]!" aria-hidden>storefront</span>
              Chợ POC demo ngắn · dưới 3 triệu đồng
            </p>
            <h1 id="home-title" className="mt-4 text-balance font-display text-[32px] font-extrabold leading-[1.12] tracking-tight md:text-5xl lg:text-[56px]">
              Kể việc bạn cần.
              <span className="home-ink block">AI soạn đặc tả ngay tại đây.</span>
            </h1>
            {/* tagline is a full sentence with its own punctuation and its own element (docs/BRAND.md). */}
            <p className="mt-4 max-w-xl text-lg text-stone-300">{BRAND.tagline}</p>

            <div className="home-aura mt-6 rounded-3xl p-px" data-state={aura}>
              <div className="rounded-[calc(1.5rem-1px)] bg-[#0a1230] p-4 md:p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="idea" className="font-display text-sm font-semibold text-white">Bạn muốn làm gì?</label>
                  {!canSubmit && <span className="text-xs text-stone-400">{text.length}/{MIN_PROMPT} ký tự tối thiểu</span>}
                </div>
                <textarea
                  ref={box}
                  id="idea"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run();
                  }}
                  placeholder={`Ví dụ: ${MENU[example].sampleQuestion}`}
                  aria-describedby="idea-ai idea-data"
                  className="mt-2 block w-full resize-none rounded-2xl border-white/15 bg-white/5 px-4 py-3 text-base text-white placeholder:text-stone-400 focus:border-brand-300 focus:ring-brand-300/25 md:text-base"
                />
                <div className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 md:-mx-5 md:scroll-px-5 md:px-5" role="group" aria-label="Gợi ý nhanh">
                  {MENU.map((m) => (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => {
                        setPrompt(m.sampleQuestion);
                        box.current?.focus();
                      }}
                      className="inline-flex min-h-[44px] w-56 shrink-0 snap-start items-center gap-2 rounded-2xl bg-white/6 px-3 py-2 text-left text-sm text-stone-200 ring-1 ring-inset ring-white/12 transition hover:bg-white/12 hover:text-white"
                    >
                      <span className="material-symbols-outlined text-[16px]! text-brand-300" aria-hidden>auto_awesome</span>
                      <span className="line-clamp-2">{m.sampleQuestion}</span>
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                  {analyzing ? (
                    <button type="button" onClick={stop} className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-display text-[15px] font-semibold text-white ring-1 ring-inset ring-white/35 transition hover:bg-white/10">
                      <span className="material-symbols-outlined text-[20px]!" aria-hidden>stop_circle</span>
                      Dừng
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canSubmit}
                      onClick={run}
                      aria-describedby="idea-help"
                      // One main action at a time: once a fresh spec is on screen, the main action is "Chỉnh đặc tả & đặt đơn".
                      className={`inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 font-display text-[15px] font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/12 disabled:text-stone-400 disabled:ring-0 disabled:active:scale-100 ${
                        showResult && !stale ? 'text-white ring-1 ring-inset ring-white/35 hover:bg-white/10' : 'bg-white text-brand-900 hover:bg-brand-50'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px]!" aria-hidden>auto_awesome</span>
                      {showResult ? 'AI soạn lại' : 'AI soạn đặc tả ngay'}
                    </button>
                  )}
                  <p id="idea-help" className={`text-sm ${canSubmit ? 'text-stone-300' : 'font-semibold text-amber-300'}`}>
                    {canSubmit
                      ? `Chưa cần đăng nhập, chưa thu tiền. ${BRAND.name} báo giá chốt trước khi bạn chuyển khoản.`
                      : 'Nhập ít nhất 10 ký tự hoặc chọn một gợi ý để tiếp tục.'}
                  </p>
                </div>
              </div>
            </div>
            {/* HON-68 (Luật 134/2025/QH15, Điều 11): the customer knows this is an AI, and where the text goes, before sending. */}
            <p id="idea-ai" className="mt-3 text-sm text-stone-300">Bạn đang trao đổi với AI, không phải người thật. Giá chốt do người của {BRAND.name} báo.</p>
            <p id="idea-data" className="mt-1 text-sm text-stone-400">{AI_DATA_NOTICE}</p>

            <div className="mt-8 hidden lg:block">
              <QuickAnswers />
            </div>
          </div>

          {/* The work itself, next to the words: what the customer is about to get. */}
          <div ref={canvas} className="min-w-0 scroll-mt-24 rounded-3xl bg-white/6 p-4 ring-1 ring-inset ring-white/14 md:p-6 lg:sticky lg:top-24">
            <p className="sr-only" role="status">{analyzing ? (doing ? `Bước hiện tại: ${doing.label}` : 'AI đang soạn đặc tả.') : announce}</p>

            {showResult && !stale && (
              <div className="mb-4">
                <p className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-brand-400/20 px-2.5 font-display text-xs font-semibold text-brand-100">
                  <span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>
                  Do AI soạn
                </p>
                {/* HON-68: said in a full sentence before the spec, because the chip alone is easy to miss. */}
                <p className="mt-2 text-sm text-stone-300">Bản đặc tả này do AI soạn từ mô tả của bạn. AI có thể hiểu sai hoặc thiếu ý, hãy đọc kỹ và sửa trước khi đặt đơn.</p>
              </div>
            )}
            <div className="flex gap-4 sm:gap-5">
              <DemoSketch
                code={shownCode}
                title={showResult && !stale && result ? projectName(result.brief.title) : (shownItem?.name ?? 'Bản demo của bạn')}
                scanning={analyzing}
              />

              <div className="min-w-0 flex-1">
                {analyzing ? (
                  <>
                    <p className="flex items-center gap-2 font-display text-sm font-bold text-white">
                      <span className="material-symbols-outlined text-brand-300 motion-safe:animate-spin" aria-hidden>progress_activity</span>
                      AI đang soạn đặc tả từ yêu cầu của bạn…
                    </p>
                    {steps && (
                      <ol className="mt-3 space-y-1.5 text-sm" aria-label="Các bước AI đang làm">
                        {steps.map((x) => (
                          <li key={x.stage} aria-current={x.state === 'doing' ? 'step' : undefined} className={`flex items-center gap-2 ${x.state === 'todo' ? 'text-stone-400' : x.state === 'doing' ? 'font-semibold text-white' : 'text-stone-200'}`}>
                            <span className={`material-symbols-outlined text-[18px]! ${x.state === 'done' ? 'text-teal-300' : x.state === 'doing' ? 'text-brand-300' : 'text-stone-500'}`} aria-hidden>
                              {x.state === 'done' ? 'check_circle' : x.state === 'doing' ? 'radio_button_checked' : 'radio_button_unchecked'}
                            </span>
                            {x.label}
                            <span className="sr-only">{x.state === 'done' ? ' (xong)' : x.state === 'doing' ? ' (đang làm)' : ' (chưa tới)'}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {/* aria-hidden: a screen reader should not hear a new number every second. */}
                    <p className="mt-3 text-sm tabular-nums text-stone-400" aria-hidden>Đã chạy {elapsed} giây.</p>
                  </>
                ) : showResult && result && !stale ? (
                  <>
                    <h2 ref={resultTitle} tabIndex={-1} className="break-words font-display text-lg font-bold text-white outline-none md:text-xl">
                      {projectName(result.brief.title)}
                    </h2>
                    <p className="mt-1 text-sm text-stone-300">{result.brief.scopeSummary}</p>
                    {picked?.itemCode && shownItem && (
                      <p className="mt-3 text-sm font-semibold text-stone-100">
                        {shownItem.name}
                        <span className="mt-0.5 block">
                          Giá từ <span className="tabular-nums text-brand-200">{money(shownItem.fromPriceVnd)}</span> · {daysLabel(shownItem.days)}
                        </span>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="font-display text-xs font-semibold uppercase tracking-wide text-brand-200">
                      {stale ? 'Yêu cầu đã đổi' : text ? (shownItem ? 'Có vẻ bạn cần' : 'Đang nghe bạn kể') : 'Ví dụ minh hoạ'}
                    </p>
                    <p className="mt-1 break-words font-display text-lg font-bold text-white md:text-xl">
                      {shownItem ? shownItem.name : 'Chưa đoán được loại demo'}
                    </p>
                    {shownItem ? (
                      <p className="mt-1 text-sm font-semibold text-stone-100">
                        Giá từ <span className="tabular-nums text-brand-200">{money(shownItem.fromPriceVnd)}</span> · {daysLabel(shownItem.days)}
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm text-stone-300">
                      {stale
                        ? 'Bản đặc tả vừa rồi viết cho yêu cầu cũ. Bấm "AI soạn lại" để có bản mới.'
                        : !text
                          ? `Khách kể: "${MENU[example].sampleQuestion}"`
                          : shownItem
                            ? 'Đoán theo từ khoá trong câu bạn gõ, chưa phải AI. Bấm nút để AI đọc kỹ và soạn đặc tả.'
                            : 'Chưa có từ khoá nào khớp. AI sẽ đọc kỹ khi bạn bấm nút.'}
                    </p>
                  </>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-400">Hình bên là minh hoạ loại demo, chưa phải thiết kế của bạn.</p>

            {phase === 'failed' && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-50 ring-1 ring-inset ring-red-300/40" role="alert">
                <span className="material-symbols-outlined text-red-200" aria-hidden>error</span>
                <div className="space-y-2">
                  <p className="font-display text-base font-bold text-white">AI chưa soạn được đặc tả</p>
                  <p>Dịch vụ AI tạm thời không phản hồi. Yêu cầu bạn nhập vẫn được giữ nguyên.</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button type="button" onClick={run} className="inline-flex min-h-[44px] items-center rounded-full bg-white px-4 font-display text-sm font-semibold text-brand-900 hover:bg-brand-50">Thử lại</button>
                    {hasSupport && <SupportContact className="[&_a]:text-white!" />}
                  </div>
                </div>
              </div>
            )}

            {showResult && result && !stale && (
              <>
                <div className="mt-4">
                  <button type="button" onClick={proceed} className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-white px-6 font-display text-[15px] font-semibold text-brand-900 transition hover:bg-brand-50 active:scale-[0.98]">
                    Chỉnh đặc tả & đặt đơn
                    <span className="material-symbols-outlined text-[20px]!" aria-hidden>arrow_forward</span>
                  </button>
                  <p className="mt-2 text-sm text-stone-300">
                    {status === 'anon' ? 'Bước sau cần đăng nhập; bản đặc tả này được mang theo. ' : ''}Chưa thu tiền.
                  </p>
                </div>
                <div className="home-rise mt-4 space-y-4 border-t border-white/12 pt-4">
                  <div>
                    <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-brand-200">Bạn sẽ nhận được</h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-stone-100">
                      {result.brief.features.slice(0, FEATURES_SHOWN).map((f, i) => (
                        <li key={`${i}-${f}`} className="flex items-start gap-2">
                          <span className="material-symbols-outlined mt-0.5 text-[18px]! text-teal-300" aria-hidden>check_circle</span>
                          <span className="min-w-0 break-words">{f}</span>
                        </li>
                      ))}
                    </ul>
                    {result.brief.features.length > FEATURES_SHOWN && (
                      <p className="mt-1.5 text-sm text-stone-400">và {result.brief.features.length - FEATURES_SHOWN} mục nữa, cùng phần không bao gồm và tiêu chí nghiệm thu, ở bước sau.</p>
                    )}
                  </div>
                  <p className="rounded-2xl bg-white/6 p-3 text-sm text-stone-200 ring-1 ring-inset ring-white/12">
                    {picked?.itemCode && shownItem ? (
                      <>
                        <span className="block font-display text-xs font-semibold uppercase tracking-wide text-brand-200">{picked.reason ? 'Vì sao AI đề xuất gói này' : 'Gói gợi ý theo từ khoá'}</span>
                        <span className="mt-1 block">{picked.reason ?? `${shownItem.name} được gợi ý theo từ khoá trong mô tả của bạn. Bạn đổi được gói ở bước sau.`}</span>
                      </>
                    ) : (
                      <>AI chưa chọn được gói demo cho yêu cầu này. Bạn chọn gói ở bước sau; mỗi đơn tối đa {money(MAX_ORDER_VND)}.</>
                    )}
                  </p>
                  {result.questions.length > 0 && (
                    <p className="flex items-start gap-2 text-sm text-stone-200">
                      <span className="material-symbols-outlined mt-0.5 text-[18px]! text-brand-300" aria-hidden>help</span>
                      AI còn {result.questions.length} câu hỏi để làm rõ ý bạn. Bạn trả lời hoặc bỏ qua ở bước sau.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="lg:hidden">
            <QuickAnswers />
          </div>
        </div>

        <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:mt-14 lg:grid-cols-4" aria-label="Đường đi của một đơn">
          {JOURNEY.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === journeyAt ? 'step' : undefined}
              className={`flex gap-3 rounded-2xl p-3 ring-1 ring-inset transition ${i === journeyAt ? 'bg-white/12 ring-brand-300/60' : 'bg-white/4 ring-white/10'}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-xs font-bold ${i < journeyAt ? 'bg-teal-400 text-stone-900' : i === journeyAt ? 'bg-white text-brand-900' : 'bg-white/12 text-stone-200'}`}>
                {i < journeyAt ? <span className="material-symbols-outlined text-[16px]!" aria-hidden>check</span> : i + 1}
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white">
                  {s.title}
                  {i < journeyAt && <span className="sr-only"> (xong)</span>}
                </p>
                <p className="mt-0.5 text-sm text-stone-300">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
