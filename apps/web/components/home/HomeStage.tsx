'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { ParticleField, framePoints, packPoints, textPoints, type Box } from '../../lib/particleField';
import { FRAMEWORKS, MENU, daysLabel, menuItemOf, type MenuItemCode } from '../../lib/pricing';
import { sketchData } from '../../lib/sketchData';
import { resolveItem, suggestItem } from '../../lib/suggestItem';
import { hasSupport } from '../../lib/support';
import SupportContact from '../SupportContact';
import LiveSketch from './LiveSketch';
import QuickAnswers from './QuickAnswers';
import TodayStrip from './TodayStrip';

const MIN_PROMPT = 10;
/** Empty box: each example is first the customer's words in light, then the product they turn into. */
const WORDS_MS = 2300;
const SHAPE_MS = 3300;
/** How long the customer's sentence stays on screen as light before it is pulled in. */
const DISSOLVE_MS = 520;
const FEATURES_SHOWN = 4;

type Phase = 'compose' | 'analyzing' | 'ready';
/** Why the last run gave nothing: the per-IP quota (429) needs another sentence than an AI outage. */
type Trouble = null | 'failed' | 'quota';

const projectName = (title: string) => title.replace(/^Đặc tả kỹ thuật:\s*/, '');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The home page turns what the customer says into their product (HON-67).
 *  - The page is a field of light. While they type, the light gathers into the outline of the kind of demo they
 *    describe (a keyword guess made in the browser; nothing is sent).
 *  - On Enter their own sentence becomes light and is pulled in while the real AI writes the spec (real steps).
 *  - The light settles into a phone that holds a sketch of THEIR product they can tap, next to the spec and the order
 *    button. The sketch is labelled as an AI sketch: it is not the demo a freelancer will build.
 * The canvas is decoration: every state is also in the page as text, and reduced motion gets still pictures.
 */
export default function HomeStage() {
  const router = useRouter();
  const { status } = useAuth();
  const { money } = useCurrency();
  const [prompt, setPrompt] = useState('');
  const [focused, setFocused] = useState(false);
  const [example, setExample] = useState(0);
  /** 0 = the example is on show as words, 1 = as the product. */
  const [beat, setBeat] = useState<0 | 1>(0);
  /** Reduced motion: nothing moves by itself, so the example is shown as the product only. Known after mount. */
  const [calm, setCalm] = useState(false);
  /** The customer stopped the motion (WCAG 2.2.2: what moves by itself can be paused): examples, light and glows all stand still. */
  const [paused, setPaused] = useState(false);
  /** Nothing may move: asked for by the system setting or by the customer. Read by the animation loop through `quietNow`. */
  const quiet = calm || paused;
  const quietNow = useRef(false);
  quietNow.current = quiet;
  /** Bumped to send the focus back to the box once it is on the page again (it is not there while the AI works). */
  const [toBox, setToBox] = useState(0);
  /** The request as it was sent to the AI (the box may be edited meanwhile). */
  const [sent, setSent] = useState('');
  const [phase, setPhase] = useState<Phase>('compose');
  const [trouble, setTrouble] = useState<Trouble>(null);
  /** The sentence is on screen as light, not yet pulled in. */
  const [dissolving, setDissolving] = useState(false);
  const [stage, setStage] = useState<BriefStage | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** The AI's answer with the request it was written from and the seconds it really took. */
  const [result, setResult] = useState<(BriefOutcome & { prompt: string; seconds: number }) | null>(null);
  const [announce, setAnnounce] = useState('');
  /** Bumped when the stage changes size: the light has to find its places again. */
  const [layout, setLayout] = useState(0);

  const ctrl = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stageEl = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const formEl = useRef<HTMLDivElement>(null);
  const deviceEl = useRef<HTMLDivElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const workingTitle = useRef<HTMLHeadingElement>(null);
  const field = useRef<ParticleField | null>(null);
  /** Draws one still frame (reduced motion has no animation loop). */
  const still = useRef<() => void>(() => {});

  const text = prompt.trim();
  const canSubmit = text.length >= MIN_PROMPT;
  const analyzing = phase === 'analyzing';
  const ready = phase === 'ready' && !!result;

  // Empty box: the page shows what it does with one example after another. Stops as soon as the customer is in the box.
  const idleShow = phase === 'compose' && !text;
  const rotating = idleShow && !focused && !quiet;
  useEffect(() => setCalm(reducedMotion()), []);
  useEffect(() => {
    if (!rotating) return;
    const id = setTimeout(
      () => {
        if (beat === 0) return setBeat(1);
        setBeat(0);
        setExample((n) => (n + 1) % MENU.length);
      },
      beat === 0 ? WORDS_MS : SHAPE_MS,
    );
    return () => clearTimeout(id);
  }, [rotating, beat, example]);
  /** The light is spelling the example sentence right now. */
  const showWords = rotating && beat === 0;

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
  // Not before the sentence has gone: until then the box is still what is on screen.
  useEffect(() => {
    if (ready && !dissolving) resultTitle.current?.focus({ preventScroll: true });
  }, [ready, dissolving, result]);
  useEffect(() => {
    if (toBox) box.current?.focus();
  }, [toBox]);
  // The box the customer typed in is replaced while the AI works: the focus it held goes to the heading that says so.
  useEffect(() => {
    if (analyzing && !dissolving && document.activeElement === document.body) workingTitle.current?.focus({ preventScroll: true });
  }, [analyzing, dissolving]);

  /** Pack by keywords of what is in the box right now (no AI). */
  const guess = useMemo(() => suggestItem(text), [text]);
  /** Pack for the spec on screen: the AI's proposal with its reason, the keyword guess otherwise. */
  const picked = useMemo(
    () => (result ? resolveItem({ chosen: false, current: null, recommendation: result.recommendation, prompt: result.prompt }) : null),
    [result],
  );
  const sketch = useMemo(() => (result ? sketchData({ preview: result.preview, brief: result.brief, itemCode: picked?.itemCode ?? null }) : null), [result, picked]);
  const openQuestions = useMemo(() => (result ? usableQuestions(result.questions).length : 0), [result]);

  /** The outline the light draws while composing: the guess for what is typed, or the example on show. */
  const shownCode: MenuItemCode | null = text ? guess : MENU[example].code;
  const shownItem = menuItemOf(ready ? (picked?.itemCode ?? null) : shownCode);
  const steps = stepStates(stage);
  const doing = steps?.find((s) => s.state === 'doing');

  // ---- the light ----

  // One field for the life of the page; sized to the stage, paused when the stage is off screen or the tab is hidden.
  useEffect(() => {
    const c = canvas.current;
    const host = stageEl.current;
    const ctx = c?.getContext('2d');
    if (!c || !host || !ctx) return;
    const small = window.innerWidth < 640;
    const f = new ParticleField(small ? 1500 : 3800);
    field.current = f;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const fit = () => {
      const r = host.getBoundingClientRect();
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      f.resize(r.width, r.height);
      setLayout((n) => n + 1);
    };
    still.current = () => {
      f.settle();
      f.draw(ctx, 1);
    };
    const sized = new ResizeObserver(fit);
    sized.observe(host);
    fit();
    let visible = true;
    const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    seen.observe(host);
    let raf = 0;
    let last = performance.now();
    /** Smoothed time between frames, and how many frames in a row were too slow. */
    let pace = 16;
    let slow = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const gap = now - last;
      last = now;
      if (!visible || document.hidden || quietNow.current) return;
      f.step(Math.min(0.033, gap / 1000));
      f.draw(ctx);
      // A device that stays under about 24 frames a second for well over a second gets fewer points, as often as it
      // takes. A screen that runs at 30 on purpose (low power mode) is left alone, and so is a single long gap (tab
      // switched back, a big layout).
      if (gap < 250) pace += (gap - pace) * 0.1;
      slow = pace > 42 ? slow + 1 : 0;
      if (slow > 45) {
        f.thin();
        slow = 0;
        pace = 16;
      }
    };
    raf = requestAnimationFrame(loop);
    // The light moves away from a mouse; touch has no hover, a finger would only hide it.
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = host.getBoundingClientRect();
      f.setPointer({ x: e.clientX - r.left, y: e.clientY - r.top });
    };
    const leave = () => f.setPointer(null);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      sized.disconnect();
      seen.disconnect();
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', leave);
      field.current = null;
    };
  }, []);

  /** A box of the page in the canvas's own coordinates. */
  const boxOf = (el: Element): Box => {
    const s = stageEl.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
  };

  // Where the light goes in each state.
  useEffect(() => {
    const f = field.current;
    if (!f || !stageEl.current) return;
    if (dissolving) return; // the sentence is on screen as light: leave it there
    const area = formEl.current;
    if (ready && deviceEl.current) {
      f.setMode('drift');
      f.form(framePoints(boxOf(deviceEl.current), 34), 0.42);
    } else if (area) {
      const a = boxOf(area);
      if (analyzing) {
        f.release();
        f.setMode('vortex', { x: a.x + a.w / 2, y: a.y + a.h / 2 }, Math.min(a.w, a.h) * 0.4);
      } else if (showWords) {
        // The example as a sentence of light, in the display face of the page, centred where the product will form.
        const size = a.w < 420 ? 21 : 30;
        const w = Math.min(a.w - 24, 470);
        f.setMode('drift');
        f.form(textPoints(`“${MENU[example].sampleQuestion}”`, { x: a.x + (a.w - w) / 2, y: a.y, w, h: a.h }, `800 ${size}px "Plus Jakarta Sans", sans-serif`, size * 1.02, size * 1.4, { centred: true }), 0.85);
      } else {
        f.setMode('drift');
        f.form(packPoints(shownCode, { x: a.x + 8, y: a.y + 8, w: a.w - 16, h: a.h - 16 }), 0.72);
      }
    }
    if (quiet) still.current();
  }, [analyzing, ready, dissolving, shownCode, showWords, example, layout, quiet]);

  /** The customer's sentence turns into light exactly where it stands. false = it could not be drawn. */
  const placeSentence = () => {
    const f = field.current;
    const el = box.current;
    if (!f || !el) return false;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const b = boxOf(el);
    const padX = parseFloat(cs.paddingLeft);
    const padY = parseFloat(cs.paddingTop);
    // Only the lines the box shows: a long request scrolls inside its two rows.
    const inner = { x: b.x + padX, y: b.y + padY, w: el.clientWidth - padX - parseFloat(cs.paddingRight), h: el.clientHeight - padY - parseFloat(cs.paddingBottom) };
    const line = parseFloat(cs.lineHeight) || size * 1.5;
    // Where the browser really puts the baseline of a line in this font: asked of the page, not worked out from metrics.
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.fontWeight} ${cs.fontSize}/${line}px ${cs.fontFamily}`;
    probe.innerHTML = 'Hg<span style="display:inline-block;width:0;height:0"></span>';
    document.body.appendChild(probe);
    const baseline = probe.lastElementChild!.getBoundingClientRect().top - probe.getBoundingClientRect().top;
    probe.remove();
    const pts = textPoints(el.value, inner, `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, baseline, line, { scrolled: el.scrollTop });
    if (!pts.length) return false;
    f.setMode('drift');
    f.appearOn(pts, 0.55);
    return true;
  };
  // After the commit that started the run: the error box and anything else that left the page has already moved the
  // text box to where it will stand while the sentence is light.
  useLayoutEffect(() => {
    if (!dissolving) return;
    if (!placeSentence()) return setDissolving(false);
    const id = setTimeout(() => setDissolving(false), DISSOLVE_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dissolving]);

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
    const t0 = Date.now();
    setSent(asked);
    setDissolving(!quiet);
    setPhase('analyzing');
    setTrouble(null);
    setStage(null);
    setAnnounce('');
    requestBrief({ prompt: asked, templateId: null, framework: FRAMEWORKS[0] }, c.signal, (s) => {
      if (!c.signal.aborted) setStage((p) => laterStage(p, s));
    }).then(
      (o) => {
        if (c.signal.aborted) return;
        if (!o) return edit('');
        setResult({ ...o, prompt: asked, seconds: Math.max(1, Math.round((Date.now() - t0) / 1000)) });
        setPhase('ready');
        // The heading takes the focus and is read out: the status line must not repeat the title.
        setAnnounce('AI đã soạn xong đặc tả và dựng bản phác.');
      },
      (err) => {
        if (c.signal.aborted) return; // stopped by the customer
        console.warn('AI brief failed:', err);
        setTrouble((err as { status?: number }).status === 429 ? 'quota' : 'failed');
        edit(''); // back in the box with the request, where the alert is read out
      },
    );
  };

  /** Back to the box with the request still in it. */
  const edit = (say: string) => {
    ctrl.current?.abort();
    setDissolving(false);
    setPhase('compose');
    if (say) setAnnounce(say);
    setToBox((n) => n + 1);
  };

  const proceed = () => {
    if (!result) return;
    // The order page must show this spec, not an older draft of the same request left in this tab.
    clearDraft();
    saveHandoff({ prompt: result.prompt, brief: result.brief, recommendation: result.recommendation, questions: result.questions });
    // No `item` in the URL: the pack stays the one this page showed (the AI's proposal, or the keyword guess).
    router.push(`/order/new?${new URLSearchParams({ prompt: result.prompt }).toString()}`);
  };

  const showBox = phase === 'compose' || dissolving;
  /** On a phone, once the customer is in the box: the headline steps aside so the light and the box fit above the keyboard. */
  const compact = focused || !!text;

  return (
    <section ref={stageEl} id="dispatch" aria-labelledby="home-title" data-still={quiet ? '' : undefined} className="home-night relative isolate scroll-mt-16 overflow-clip text-white">
      {/* Decoration only: slow glow, a faint grid, and the field of light on top of them. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="home-glow home-glow-a" />
        <div className="home-glow home-glow-b" />
        <div className="home-grid absolute inset-0" />
      </div>
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />

      <div className="mx-auto flex min-h-[calc(100svh-6rem)] max-w-7xl flex-col px-4 pb-10 pt-4 md:px-8 lg:pb-14 lg:pt-8">
        {/* First thing in the stage, so it is reached before anything that moves. Not offered when the system already asks for no motion. */}
        {!calm && (
          <button type="button" onClick={() => setPaused((p) => !p)} className="mb-1 inline-flex min-h-[44px] items-center gap-1.5 self-end rounded-full px-3 text-xs font-semibold text-stone-300 hover:bg-white/10 hover:text-white">
            <span className="material-symbols-outlined text-[18px]!" aria-hidden>{paused ? 'play_arrow' : 'pause'}</span>
            {paused ? 'Bật lại chuyển động' : 'Dừng chuyển động'}
          </button>
        )}
        <TodayStrip />
        <p className="sr-only" role="status">{analyzing ? (doing ? `Bước hiện tại: ${doing.label}` : 'AI đang soạn đặc tả.') : announce}</p>

        <div className="grid flex-1 items-center gap-5 lg:grid-cols-2 lg:gap-14">
          {/* Where the light takes shape; on a phone it sits above the box, so the keyboard never hides it. */}
          <div className="order-1 flex min-w-0 flex-col items-center lg:order-2">
            {ready && sketch ? (
              <>
                {/* The light is placed around this box; the phone inside it is still scaling in, so it has its own element. */}
                <div ref={deviceEl}>
                  <div className="home-materialize">
                    <LiveSketch data={sketch} />
                  </div>
                </div>
                <p className="mt-4 max-w-sm text-center text-sm text-stone-300">
                  <span className="mb-1.5 inline-flex min-h-[28px] items-center gap-1 rounded-full bg-brand-400/20 px-2.5 font-display text-xs font-semibold text-brand-100">
                    <span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>
                    {sketch.fromAi ? `Bản phác do AI dựng trong ${result!.seconds} giây` : 'Bản phác dựng từ đặc tả AI vừa soạn'}
                  </span>
                  <span className="block">
                    Bấm thử như dùng thật. {sketch.fromAi ? 'Tên, giá và nội dung do AI tự đặt để minh hoạ' : 'Nội dung lấy từ các dòng đặc tả AI vừa soạn'}; đây chưa phải bản demo freelancer sẽ làm, và không có gì được gửi đi khi bạn bấm.
                  </span>
                </p>
              </>
            ) : (
              <div ref={formEl} className="relative h-[32svh] min-h-[210px] w-full lg:h-[560px]">
                {analyzing && !dissolving && (
                  <p aria-hidden className="home-rise absolute inset-0 grid place-items-center px-6 text-center">
                    <span>
                      <span className="block font-display text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">
                        {steps && doing ? `Bước ${steps.indexOf(doing) + 1}/${steps.length}` : 'AI đang đọc'}
                      </span>
                      <span key={doing?.label ?? 'read'} className="home-rise mt-2 block text-balance font-display text-xl font-extrabold text-white md:text-2xl">{doing?.label ?? 'Yêu cầu của bạn'}</span>
                    </span>
                  </p>
                )}
              </div>
            )}
            {/* Stays while the sentence is light (showBox), so nothing above the text box moves at that moment. */}
            {showBox && (
              <div className="mt-2 max-w-sm text-center">
                <p className="text-sm text-stone-300">
                  <span className="font-display text-xs font-semibold uppercase tracking-wide text-brand-200">{!text ? 'Ví dụ' : shownItem ? 'Có vẻ bạn cần' : 'Chưa khớp từ khoá nào'}</span>
                  {shownItem && (
                    <>
                      {' '}
                      <strong className="font-display text-white">{shownItem.name}</strong> · từ <span className="tabular-nums text-brand-200">{money(shownItem.fromPriceVnd)}</span> · {daysLabel(shownItem.days)}
                    </>
                  )}
                </p>
                <p className="mt-1 text-xs text-stone-400">
                  {!text
                    ? `Câu mẫu: "${MENU[example].sampleQuestion}"`
                    : shownItem
                      ? 'Hình trên là đoán theo từ khoá bạn gõ, chưa phải AI.'
                      : 'AI sẽ đọc kỹ khi bạn nhấn Enter.'}
                </p>
              </div>
            )}
          </div>

          <div className="order-2 min-w-0 lg:order-1">
            {/* One h1 in every state; while the AI works or the result is shown, the visible heading is an h2. */}
            {!showBox && <h1 id="home-title" className="sr-only">Kể điều bạn cần. Xem nó thành hình.</h1>}
            {showBox ? (
              <>
                <p className="hidden min-h-[28px] items-center gap-1.5 rounded-full bg-white/10 px-3 font-display text-xs font-semibold text-brand-100 ring-1 ring-inset ring-white/15 lg:inline-flex">
                  <span className="material-symbols-outlined text-[16px]!" aria-hidden>storefront</span>
                  Chợ POC demo ngắn · dưới 3 triệu đồng
                </p>
                <h1 id="home-title" className={`text-balance font-display text-[30px] font-extrabold leading-[1.1] tracking-tight md:text-5xl lg:mt-4 lg:text-[60px] ${compact ? 'max-lg:sr-only' : ''}`}>
                  Kể điều bạn cần.
                  <span className="home-ink block">Xem nó thành hình.</span>
                </h1>
                {/* tagline is a full sentence with its own punctuation and its own element (docs/BRAND.md). */}
                <p className={`mt-3 max-w-xl text-base text-stone-300 lg:text-lg ${compact ? 'max-lg:hidden' : ''}`}>{BRAND.tagline}</p>

                {/* HON-68 (Luật 134/2025/QH15, Điều 11): the customer knows this is an AI, and where the text goes, before sending. */}
                <p id="idea-notice" className={`text-xs leading-5 text-stone-400 ${compact ? 'mt-1 lg:mt-5' : 'mt-5'}`}>
                  Bạn đang trao đổi với AI, không phải người thật. {AI_DATA_NOTICE}
                </p>
                <div className="home-line mt-2 flex items-end gap-2" data-state={dissolving ? 'busy' : focused ? 'awake' : 'calm'}>
                  <label htmlFor="idea" className="sr-only">Bạn muốn làm gì?</label>
                  <textarea
                    ref={box}
                    id="idea"
                    rows={2}
                    value={prompt}
                    readOnly={dissolving}
                    spellCheck={false}
                    enterKeyHint="send"
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      field.current?.pulse(0.3);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onKeyDown={(e) => {
                      // Enter sends, Shift+Enter breaks the line; never while a Vietnamese IME is still composing a word
                      // (Safari reports the Enter that commits a composition with keyCode 229 and isComposing false).
                      if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                      e.preventDefault();
                      run();
                    }}
                    placeholder="Kể bằng lời thường điều bạn cần…"
                    aria-describedby="idea-notice idea-help"
                    // The two text colours are exclusive: with both classes present the white one wins and the sentence never fades.
                    className={`block min-h-[72px] w-full resize-none rounded-none border-0 bg-transparent px-0 py-2 text-lg leading-7 transition-colors duration-200 placeholder:text-stone-400 focus:ring-0 md:text-xl md:leading-8 ${dissolving ? 'text-transparent caret-transparent' : 'text-white'}`}
                  />
                  <button
                    type="button"
                    disabled={!canSubmit || dissolving}
                    onClick={run}
                    aria-label="Để AI soạn đặc tả và dựng bản phác"
                    className="mb-2 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-brand-900 transition hover:bg-brand-50 active:scale-95 disabled:cursor-not-allowed disabled:bg-white/12 disabled:text-stone-400"
                  >
                    <span className="material-symbols-outlined" aria-hidden>arrow_upward</span>
                  </button>
                </div>
                <p id="idea-help" className={`mt-2 text-sm ${canSubmit ? 'text-stone-300' : 'text-stone-400'}`}>
                  {canSubmit
                    ? `Nhấn Enter. Chưa cần đăng nhập, chưa thu tiền; giá chốt do người của ${BRAND.name} báo.`
                    : `Gõ ít nhất ${MIN_PROMPT} ký tự rồi nhấn Enter, hoặc chọn một câu bên dưới. Giá chốt do người của ${BRAND.name} báo.`}
                </p>

                {trouble && (
                  <div className="mt-4 flex items-start gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-50 ring-1 ring-inset ring-red-300/40" role="alert">
                    <span className="material-symbols-outlined text-red-200" aria-hidden>error</span>
                    <div className="space-y-2">
                      <p className="font-display text-base font-bold text-white">{trouble === 'quota' ? 'Đã hết lượt soạn trong giờ này' : 'AI chưa soạn được đặc tả'}</p>
                      <p>
                        {trouble === 'quota'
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

                <div className="-mx-4 mt-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:scroll-px-0 md:px-0" role="group" aria-label="Câu mẫu, bấm để dùng">
                  {MENU.map((m) => (
                    <button
                      key={m.code}
                      type="button"
                      disabled={dissolving}
                      onClick={() => {
                        setPrompt(m.sampleQuestion);
                        box.current?.focus();
                      }}
                      className="inline-flex min-h-[44px] w-56 shrink-0 snap-start items-center gap-2 rounded-2xl bg-white/6 px-3 py-2 text-left text-sm text-stone-200 ring-1 ring-inset ring-white/12 transition hover:bg-white/12 hover:text-white"
                    >
                      <span className="line-clamp-2">{m.sampleQuestion}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : analyzing ? (
              <div>
                <h2 ref={workingTitle} tabIndex={-1} className="font-display text-2xl font-extrabold text-white md:text-3xl">AI đang soạn đặc tả từ lời bạn kể…</h2>
                <blockquote className="mt-3 border-l-2 border-brand-300/60 pl-3 text-base text-stone-300">{sent}</blockquote>
                {steps && (
                  <ol className="mt-5 space-y-2 text-sm" aria-label="Các bước AI đang làm">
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
                <p className="mt-4 text-sm tabular-nums text-stone-400" aria-hidden>Đã chạy {elapsed} giây.</p>
                <button type="button" onClick={() => edit('Đã dừng. Yêu cầu bạn nhập vẫn còn.')} className="mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 font-display text-sm font-semibold text-white ring-1 ring-inset ring-white/35 transition hover:bg-white/10">
                  <span className="material-symbols-outlined text-[20px]!" aria-hidden>stop_circle</span>
                  Dừng
                </button>
              </div>
            ) : (
              result && (
                <div className="home-rise">
                  <p className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-brand-400/20 px-2.5 font-display text-xs font-semibold text-brand-100">
                    <span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>
                    Do AI soạn
                  </p>
                  {/* The focus lands here; aria-describedby makes a screen reader read the AI caution with the title (HON-68). */}
                  <h2 ref={resultTitle} tabIndex={-1} aria-describedby="home-ai-caution" className="mt-2 break-words font-display text-2xl font-extrabold leading-tight text-white md:text-4xl">
                    {projectName(result.brief.title)}
                  </h2>
                  <p className="mt-2 text-base text-stone-300">{result.brief.scopeSummary}</p>
                  {/* HON-68: said in a full sentence, because the chip alone is easy to miss. */}
                  <p id="home-ai-caution" className="mt-3 text-sm text-stone-400">Bản đặc tả này do AI soạn từ mô tả của bạn. AI có thể hiểu sai hoặc thiếu ý, hãy đọc kỹ và sửa trước khi đặt đơn.</p>

                  <div className="mt-5 rounded-2xl bg-white/6 p-4 ring-1 ring-inset ring-white/12">
                    {picked?.itemCode && shownItem ? (
                      <>
                        <p className="font-display text-xs font-semibold uppercase tracking-wide text-brand-200">{picked.reason ? 'Gói AI đề xuất' : 'Gói gợi ý theo từ khoá'}</p>
                        <p className="mt-1 font-display text-lg font-bold text-white">{shownItem.name}</p>
                        <p className="text-sm font-semibold text-stone-100">
                          Giá từ <span className="tabular-nums text-brand-200">{money(shownItem.fromPriceVnd)}</span> · {daysLabel(shownItem.days)}
                        </p>
                        <p className="mt-2 text-sm text-stone-300">{picked.reason ?? 'Gói này được gợi ý theo từ khoá trong mô tả của bạn, không phải do AI chọn. Bạn đổi được ở bước sau.'}</p>
                      </>
                    ) : (
                      <p className="text-sm text-stone-200">AI chưa chọn được gói demo cho yêu cầu này. Bạn chọn gói ở bước sau; mỗi đơn tối đa {money(MAX_ORDER_VND)}.</p>
                    )}
                  </div>

                  <button type="button" onClick={proceed} className="mt-5 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-white px-6 font-display text-base font-semibold text-brand-900 transition hover:bg-brand-50 active:scale-[0.98]">
                    Chỉnh đặc tả & đặt đơn
                    <span className="material-symbols-outlined text-[20px]!" aria-hidden>arrow_forward</span>
                  </button>
                  <p className="mt-2 text-sm text-stone-300">
                    {status === 'anon' ? 'Bước sau cần đăng nhập; bản đặc tả này được mang theo. ' : ''}Chưa thu tiền.
                  </p>

                  <h3 className="mt-6 font-display text-xs font-semibold uppercase tracking-wide text-brand-200">Bạn sẽ nhận được</h3>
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
                  {openQuestions > 0 && (
                    <p className="mt-3 flex items-start gap-2 text-sm text-stone-200">
                      <span className="material-symbols-outlined mt-0.5 text-[18px]! text-brand-300" aria-hidden>help</span>
                      AI còn {openQuestions} câu hỏi để làm rõ ý bạn. Bạn trả lời hoặc bỏ qua ở bước sau.
                    </p>
                  )}

                  <div className="mt-6 border-t border-white/12 pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Bạn đã kể</p>
                    <blockquote className="mt-1 text-sm text-stone-300">{result.prompt}</blockquote>
                    <button type="button" onClick={() => edit('Bạn có thể sửa yêu cầu rồi nhấn Enter để AI soạn lại.')} className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-200 underline underline-offset-2 hover:text-white">
                      <span className="material-symbols-outlined text-[18px]!" aria-hidden>edit</span>
                      Sửa yêu cầu, soạn lại
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        <div className="mt-8 lg:mt-10">
          <QuickAnswers />
        </div>
      </div>
    </section>
  );
}
