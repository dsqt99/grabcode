'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BRAND } from '@grabcode/contracts';
import { MAX_ORDER_VND, type BriefStage } from '@grabcode/contracts/schemas';
import { useAuth } from '@grabcode/auth-ui';
import { AI_DATA_NOTICE } from '../../lib/aiNotice';
import { ordersApiEnabled, requestBrief, type BriefOutcome } from '../../lib/api';
import { usableQuestions } from '../../lib/briefQuestions';
import { laterStage, stepStates } from '../../lib/briefStages';
import { useCurrency } from '../../lib/currency';
import { saveHandoff } from '../../lib/homeHandoff';
import { clearDraft } from '../../lib/orderDraft';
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

/** idle = nothing running; failed keeps why: the per-IP quota (429) needs another sentence than an AI outage. */
type Phase = 'idle' | 'analyzing' | 'failed' | 'quota';

const JOURNEY = [
  { title: 'Kể việc bạn cần', text: 'Bằng lời thường, ngay ở ô này.' },
  { title: 'AI soạn đặc tả', text: 'Hiện ra ngay tại đây; bước sau bạn sửa được từng dòng.' },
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
  /** The customer paused the rotating examples (WCAG 2.2.2: content that moves by itself can be stopped). */
  const [paused, setPaused] = useState(false);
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
  /** A spec is on screen and it was written from exactly what is in the box: only then can it be ordered. */
  const fresh = !analyzing && !!result && result.prompt === text;
  /** There is a spec, but the box says something else now: it must be written again first. */
  const stale = !analyzing && !!result && !!text && result.prompt !== text;

  // Empty box: the page shows what it does with one example after another. Stops as soon as the customer is in the box.
  const idleShow = !text && !analyzing;
  const rotating = idleShow && !focused && !paused;
  useEffect(() => {
    if (!rotating || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setExample((n) => (n + 1) % MENU.length), EXAMPLE_MS);
    return () => clearInterval(id);
  }, [rotating]);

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
  // Not while the customer is typing in the box: their next keys must not go nowhere.
  useEffect(() => {
    if (result && document.activeElement !== box.current) resultTitle.current?.focus();
  }, [result]);

  /** Pack by keywords of what is in the box right now (no AI). */
  const guess = useMemo(() => suggestItem(text), [text]);
  /** Pack for the spec on screen: the AI's proposal with its reason, the keyword guess otherwise. */
  const picked = useMemo(
    () => (result ? resolveItem({ chosen: false, current: null, recommendation: result.recommendation, prompt: result.prompt }) : null),
    [result],
  );
  const openQuestions = useMemo(() => (result ? usableQuestions(result.questions).length : 0), [result]);

  const shownCode: MenuItemCode | null = fresh ? (picked?.itemCode ?? null) : text ? guess : MENU[example].code;
  const shownItem = menuItemOf(shownCode);
  const steps = stepStates(stage);
  const doing = steps?.find((s) => s.state === 'doing');

  const run = () => {
    if (!canSubmit || analyzing) return;
    if (!ordersApiEnabled) {
      // No API (a developer's machine): the order page simulates the whole flow, as before. An untouched sample
      // question belongs to exactly one demo pack (HON-60): carry that pack along.
      const q = new URLSearchParams({ prompt: text });
      const sample = MENU.find((m) => m.sampleQuestion === text);
      if (sample) q.set('item', sample.code);
      return router.push(`/order/new?${q.toString()}`);
    }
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
        if (c.signal.aborted) return;
        setPhase('idle');
        if (!o) return;
        setResult({ ...o, prompt: asked });
        // The heading takes the focus and is read out: the status line must not repeat the title.
        setAnnounce('AI đã soạn xong đặc tả.');
      },
      (err) => {
        if (c.signal.aborted) return; // stopped by the customer
        console.warn('AI brief failed:', err);
        setPhase((err as { status?: number }).status === 429 ? 'quota' : 'failed');
      },
    );
  };

  const stop = () => {
    ctrl.current?.abort();
    setPhase('idle');
    setAnnounce('Đã dừng. Yêu cầu bạn nhập vẫn còn.');
    box.current?.focus();
  };

  const proceed = () => {
    if (!result || !fresh) return;
    // The order page must show this spec, not an older draft of the same request left in this tab.
    clearDraft();
    saveHandoff({ prompt: result.prompt, brief: result.brief, recommendation: result.recommendation, questions: result.questions });
    // No `item` in the URL: the pack stays the one this page showed (the AI's proposal, or the keyword guess).
    router.push(`/order/new?${new URLSearchParams({ prompt: result.prompt }).toString()}`);
  };

  const journeyAt = analyzing || fresh ? 1 : 0;
  const aura = analyzing ? 'busy' : focused || !!text ? 'awake' : 'calm';

  return (
    <section id="dispatch" aria-labelledby="home-title" className="home-night relative isolate scroll-mt-20 overflow-clip text-white">
      {/* Decoration only: slow light and a faint grid. Still with reduced motion. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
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
                {/* HON-68 (Luật 134/2025/QH15, Điều 11): the customer knows this is an AI, and where the text goes, before the button. */}
                <p id="idea-ai" className="mt-1 text-sm text-stone-300">Bạn đang trao đổi với AI, không phải người thật. Giá chốt do người của {BRAND.name} báo.</p>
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
                  className="mt-2 block w-full resize-none rounded-2xl border-white/15 bg-white/5 px-4 py-3 text-base text-white placeholder:text-stone-400 focus:border-brand-300 md:text-base"
                />
                <p id="idea-data" className="mt-2 text-sm text-stone-400">{AI_DATA_NOTICE}</p>
                <div className="-mx-4 mt-2 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1 md:-mx-5 md:scroll-px-5 md:px-5" role="group" aria-label="Gợi ý nhanh">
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

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  {/* Stays in place and only goes disabled while the AI works ("Dừng" is next to the steps): a double
                      click on it must not start a run and stop it again. */}
                  <button
                    type="button"
                    disabled={!canSubmit || analyzing}
                    onClick={run}
                    aria-describedby="idea-help"
                    // One main action at a time: once a fresh spec is on screen, the main action is "Chỉnh đặc tả & đặt đơn".
                    className={`inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 font-display text-[15px] font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/12 disabled:text-stone-400 disabled:ring-0 disabled:active:scale-100 ${
                      fresh ? 'text-white ring-1 ring-inset ring-white/35 hover:bg-white/10' : 'bg-white text-brand-900 hover:bg-brand-50'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]!" aria-hidden>auto_awesome</span>
                    {analyzing ? 'AI đang soạn…' : result ? 'AI soạn lại' : 'AI soạn đặc tả ngay'}
                  </button>
                  <p id="idea-help" className={`text-sm ${canSubmit ? 'text-stone-300' : 'font-semibold text-amber-300'}`}>
                    {canSubmit
                      ? `Chưa cần đăng nhập, chưa thu tiền. ${BRAND.name} báo giá chốt trước khi bạn chuyển khoản.`
                      : 'Nhập ít nhất 10 ký tự hoặc chọn một gợi ý để tiếp tục.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 hidden lg:block">
              <QuickAnswers />
            </div>
          </div>

          {/* The work itself, next to the words: what the customer is about to get. */}
          <div ref={canvas} className="min-w-0 scroll-mt-24 rounded-3xl bg-white/6 p-4 ring-1 ring-inset ring-white/14 md:p-6 lg:sticky lg:top-24">
            <p className="sr-only" role="status">{analyzing ? (doing ? `Bước hiện tại: ${doing.label}` : 'AI đang soạn đặc tả.') : announce}</p>

            {fresh && (
              <p className="mb-3 inline-flex min-h-[28px] items-center gap-1 rounded-full bg-brand-400/20 px-2.5 font-display text-xs font-semibold text-brand-100">
                <span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>
                Do AI soạn
              </p>
            )}
            <div className="flex gap-4 sm:gap-5">
              <DemoSketch code={shownCode} title={fresh && result ? projectName(result.brief.title) : (shownItem?.name ?? 'Bản demo của bạn')} scanning={analyzing} />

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
                    <button type="button" onClick={stop} className="mt-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 font-display text-sm font-semibold text-white ring-1 ring-inset ring-white/35 transition hover:bg-white/10">
                      <span className="material-symbols-outlined text-[20px]!" aria-hidden>stop_circle</span>
                      Dừng
                    </button>
                  </>
                ) : fresh && result ? (
                  <>
                    {/* The focus lands here; aria-describedby makes a screen reader read the AI caution with the title (HON-68). */}
                    <h2 ref={resultTitle} tabIndex={-1} aria-describedby="home-ai-caution" className="break-words font-display text-lg font-bold text-white md:text-xl">
                      {projectName(result.brief.title)}
                    </h2>
                    <p className="mt-1 text-sm text-stone-300">{result.brief.scopeSummary}</p>
                    {picked?.itemCode && shownItem && (
                      <p className="mt-3 text-sm font-semibold text-stone-100">
                        <span className="block font-display text-xs font-semibold uppercase tracking-wide text-brand-200">{picked.reason ? 'Gói AI đề xuất' : 'Gói gợi ý theo từ khoá'}</span>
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
                      {!text ? 'Ví dụ minh hoạ' : stale ? 'Yêu cầu đã đổi' : shownItem ? 'Có vẻ bạn cần' : 'Chưa khớp từ khoá nào'}
                    </p>
                    <p className="mt-1 break-words font-display text-lg font-bold text-white md:text-xl">{shownItem ? shownItem.name : 'Chưa đoán được loại demo'}</p>
                    {shownItem ? (
                      <p className="mt-1 text-sm font-semibold text-stone-100">
                        Giá từ <span className="tabular-nums text-brand-200">{money(shownItem.fromPriceVnd)}</span> · {daysLabel(shownItem.days)}
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm text-stone-300">
                      {!text
                        ? `Khách kể: "${MENU[example].sampleQuestion}"`
                        : `${stale ? 'Bản đặc tả vừa rồi viết cho yêu cầu cũ. ' : ''}${
                            shownItem ? 'Gói trên là đoán theo từ khoá trong câu bạn gõ, chưa phải AI.' : 'Chưa có từ khoá nào khớp.'
                          } Bấm "${result ? 'AI soạn lại' : 'AI soạn đặc tả ngay'}" để AI đọc kỹ và soạn đặc tả.`}
                    </p>
                    {idleShow && !focused && (
                      <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-200 ring-1 ring-inset ring-white/20 hover:bg-white/10 motion-reduce:hidden">
                        <span className="material-symbols-outlined text-[18px]!" aria-hidden>{paused ? 'play_arrow' : 'pause'}</span>
                        {paused ? 'Xem tiếp ví dụ' : 'Dừng đổi ví dụ'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-400">Hình bên là minh hoạ loại demo, chưa phải thiết kế của bạn.</p>

            {(phase === 'failed' || phase === 'quota') && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-50 ring-1 ring-inset ring-red-300/40" role="alert">
                <span className="material-symbols-outlined text-red-200" aria-hidden>error</span>
                <div className="space-y-2">
                  <p className="font-display text-base font-bold text-white">{phase === 'quota' ? 'Đã hết lượt soạn trong giờ này' : 'AI chưa soạn được đặc tả'}</p>
                  <p>
                    {phase === 'quota'
                      ? 'Mỗi địa chỉ mạng được AI soạn một số lần mỗi giờ. Yêu cầu bạn nhập vẫn được giữ nguyên; hãy thử lại sau ít phút.'
                      : 'Dịch vụ AI tạm thời không phản hồi. Yêu cầu bạn nhập vẫn được giữ nguyên.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button type="button" disabled={!canSubmit} onClick={run} className="inline-flex min-h-[44px] items-center rounded-full bg-white px-4 font-display text-sm font-semibold text-brand-900 hover:bg-brand-50 disabled:cursor-not-allowed disabled:bg-white/20 disabled:text-stone-300">Thử lại</button>
                    {hasSupport && <SupportContact className="[&_a]:text-white!" />}
                  </div>
                </div>
              </div>
            )}

            {fresh && result && (
              <>
                {/* HON-68: said in a full sentence, because the chip alone is easy to miss. Read with the title (aria-describedby). */}
                <p id="home-ai-caution" className="mt-4 text-sm text-stone-300">Bản đặc tả này do AI soạn từ mô tả của bạn. AI có thể hiểu sai hoặc thiếu ý, hãy đọc kỹ và sửa trước khi đặt đơn.</p>
                <div className="mt-3">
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
                        <span className="mt-1 block">{picked.reason ?? `${shownItem.name} được gợi ý theo từ khoá trong mô tả của bạn, không phải do AI chọn. Bạn đổi được gói ở bước sau.`}</span>
                      </>
                    ) : (
                      <>AI chưa chọn được gói demo cho yêu cầu này. Bạn chọn gói ở bước sau; mỗi đơn tối đa {money(MAX_ORDER_VND)}.</>
                    )}
                  </p>
                  {openQuestions > 0 && (
                    <p className="flex items-start gap-2 text-sm text-stone-200">
                      <span className="material-symbols-outlined mt-0.5 text-[18px]! text-brand-300" aria-hidden>help</span>
                      AI còn {openQuestions} câu hỏi để làm rõ ý bạn. Bạn trả lời hoặc bỏ qua ở bước sau.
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
