'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_ORDER_VND, estimateOrder, normalizeVnPhone, payoutOf } from '@grabcode/contracts/schemas';
import { eventBus, type AIBrief, type Order, type WaveOffer } from '@grabcode/contracts';
import type { BriefAnswer, BriefQuestion, BriefRecommendation, BriefScopeCheck, BriefStage } from '@grabcode/contracts/schemas';
import AIBriefViewer from '../../../components/AIBriefViewer';
import AIQuestions from '../../../components/AIQuestions';
import { ScopeCheckCard } from '../../../components/ScopeCheckCard';
import ConfirmSheet from '../../../components/ConfirmSheet';
import EscrowCheckout from '../../../components/EscrowCheckout';
import Navbar from '../../../components/Navbar';
import SupportContact from '../../../components/SupportContact';
import { AI_DATA_NOTICE } from '../../../lib/aiNotice';
import { createOrder, ordersApiEnabled, requestBrief, type BriefOutcome } from '../../../lib/api';
import { useAuth } from '@grabcode/auth-ui';
import { genBrief } from '../../../lib/brief';
import { clearDraft, loadDraft, saveDraft, type BriefVersion } from '../../../lib/orderDraft';
import { clearHandoff, readHandoff } from '../../../lib/homeHandoff';
import { newOrderId, saveOrder } from '../../../lib/orderStore';
import { FRAMEWORKS, MENU, daysLabel, formatVnd, getTemplate, isMenuItem, menuItemOf, type MenuItem, type MenuItemCode } from '../../../lib/pricing';
import { laterStage } from '../../../lib/briefStages';
import { usableQuestions } from '../../../lib/briefQuestions';
import { resolveItem, suggestItem } from '../../../lib/suggestItem';
import { hasSupport } from '../../../lib/support';
import { BRAND } from '@grabcode/contracts';

/** Brief versions kept for "Hoàn tác". */
const HISTORY_MAX = 50;

function NewOrder() {
  const router = useRouter();
  const { me } = useAuth();
  const sp = useSearchParams();
  const urlItem = sp.get('item');
  const templateId = sp.get('template');
  const framework = sp.get('framework') ?? FRAMEWORKS[0];
  const initialPrompt = sp.get('prompt') ?? '';
  /** Account + request this page was opened with: a saved draft only comes back for the same ones. */
  const seed = [me?.id ?? '', initialPrompt, urlItem ?? '', templateId ?? '', framework].join('|');

  const [prompt, setPrompt] = useState(initialPrompt);
  // HON-67 R1: the customer describes the job first; the pack is proposed from the description and stays changeable.
  const [itemCode, setItemCode] = useState<MenuItemCode | null>(() => (isMenuItem(urlItem) ? urlItem : suggestItem(initialPrompt)));
  /** The pack came from the URL or the picker: a new analysis must not swap it. */
  const [itemChosen, setItemChosen] = useState(() => isMenuItem(urlItem));
  const [pickerOpen, setPickerOpen] = useState(false);
  /** HON-69 R1: the pack the AI proposed with its reason; shown only while the pack on screen is still that one. */
  const [rec, setRec] = useState<BriefRecommendation | null>(null);
  /** HON-69 R2: questions the customer has not answered or skipped yet. */
  const [questions, setQuestions] = useState<BriefQuestion[]>([]);
  /** HON-76 A1: the AI's fit check of the analysed request (advice only). */
  const [scopeCheck, setScopeCheck] = useState<BriefScopeCheck | null>(null);
  /** HON-69 R4: step the AI is really on (null = the server reports none: seconds + Dừng only). */
  const [stage, setStage] = useState<BriefStage | null>(null);
  /** Answers waiting for the next analysis, with the request they belong to; kept until it succeeds so "Thử lại" resends them. */
  const pendingAnswers = useRef<{ answers: BriefAnswer[]; prompt: string } | null>(null);
  /** Read inside the async result: a pack picked while the AI was working must not be swapped afterwards. */
  const chosenRef = useRef(false);
  /** Spoken once when an analysis ends (screen readers); empty while one runs and after a reload. */
  const [announce, setAnnounce] = useState('');
  /** Focus goes here when the question card goes away, so keyboard and screen-reader users are not thrown to the top. */
  const briefBox = useRef<HTMLDivElement>(null);
  /** The brief on screen (AI text plus the customer's edits) with the request it was analysed from. */
  const [current, setCurrent] = useState<BriefVersion | null>(null);
  /** The brief as the AI last wrote it. */
  const [ai, setAi] = useState<BriefVersion | null>(null);
  const [history, setHistory] = useState<BriefVersion[]>([]);
  /** The saved draft has been looked up: from here on the page may write its own. */
  const [hydrated, setHydrated] = useState(false);
  const brief = current?.brief ?? null;
  /** Request the shown brief was made from: a different request in the box locks the order until it is analysed again. */
  const analyzedPrompt = current?.prompt ?? null;
  const [analyzing, setAnalyzing] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [briefFailed, setBriefFailed] = useState(false);
  const [run, setRun] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // P0-5: asked once, while the profile has no valid Vietnamese mobile. P0-9: terms ticked before every order.
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const needPhone = ordersApiEnabled && !(me?.phone && normalizeVnPhone(me.phone));
  const validPhone = normalizeVnPhone(phone);
  const ctrl = useRef<AbortController | null>(null);
  /** HON-73: one key per opening of "Kiểm tra lại", so "Thử lại" after a lost response returns the same order. */
  const orderKey = useRef<string | null>(null);
  chosenRef.current = itemChosen;

  useEffect(() => {
    let asked = prompt;
    // Brief on screen when this run starts (nothing can edit it while the analysis runs): goes to the undo history.
    const before = current;
    if (run === 0) {
      // Reload / back from login: what the customer typed and edited comes back, without a new AI call (HON-67 R8).
      const d = loadDraft(seed);
      setHydrated(true);
      if (d) {
        asked = d.prompt;
        setPrompt(d.prompt);
        setItemCode(d.itemCode);
        setItemChosen(d.itemChosen);
        setRec(d.rec);
        setQuestions(d.questions);
        setScopeCheck(d.scopeCheck ?? null);
        if (d.current) {
          setCurrent(d.current);
          setAi(d.ai ?? d.current);
          setAnalyzing(false);
          return;
        }
      }
      // The AI already wrote this brief on the home page, before login (HON-67 home): show it, do not ask twice.
      // Only for the request the page was opened with (a draft may carry an edited one), and never for a template.
      const h = templateId || asked !== initialPrompt ? null : readHandoff(asked);
      if (h) {
        const chosen = d ? d.itemChosen : itemChosen;
        const pick = resolveItem({ chosen, current: d ? d.itemCode : itemCode, recommendation: h.recommendation, prompt: asked });
        if (!chosen) setItemCode(pick.itemCode);
        setRec(pick.reason && pick.itemCode ? { itemCode: pick.itemCode, reason: pick.reason } : null);
        setQuestions(h.questions);
        setScopeCheck(h.scopeCheck ?? null);
        const version = { brief: h.brief, prompt: asked };
        setCurrent(version);
        setAi(version);
        setAnalyzing(false);
        return;
      }
    }
    if (!asked.trim()) {
      setAnalyzing(false);
      return;
    }
    // Answers to the AI's questions re-run the analysis of the request the questions came from.
    const withAnswers = pendingAnswers.current;
    if (withAnswers) asked = withAnswers.prompt;
    setAnalyzing(true);
    setBriefFailed(false);
    setStage(null);
    setQuestions([]);
    setAnnounce('');
    const suggested = suggestItem(asked);
    // A proposal follows the request: no keyword in the new request means no proposal, the customer picks.
    if (run > 0 && !itemChosen) setItemCode(suggested);
    const sampleItem = itemCode ?? suggested ?? MENU[0].code;
    const c = new AbortController();
    ctrl.current = c;
    requestBrief({ prompt: asked, templateId, framework, ...(withAnswers ? { answers: withAnswers.answers } : {}) }, c.signal, (s) => {
      if (!c.signal.aborted) setStage((p) => laterStage(p, s));
    })
      // No API configured (local demo): simulated 2s analysis with the template brief, no proposal, no questions.
      .then((o) => o ?? new Promise<BriefOutcome>((r) => setTimeout(() => r({ brief: genBrief(asked, sampleItem, templateId, framework), recommendation: null, questions: [], preview: null, scopeCheck: null }), 2000)))
      .then(
        (o) => {
          if (c.signal.aborted) return;
          const b = o.brief;
          pendingAnswers.current = null;
          // The old spec, including the customer's hand edits, goes to "Hoàn tác" before the new one replaces it.
          if (before) setHistory((h) => [...h, before].slice(-HISTORY_MAX));
          // AI proposal when there is one, keywords otherwise; a pack the customer picked is never replaced.
          const pick = resolveItem({ chosen: chosenRef.current, current: itemCode, recommendation: o.recommendation, prompt: asked });
          if (!chosenRef.current) setItemCode(pick.itemCode);
          setRec(pick.reason && pick.itemCode ? { itemCode: pick.itemCode, reason: pick.reason } : null);
          const qs = usableQuestions(o.questions);
          setQuestions(qs);
          setScopeCheck(o.scopeCheck);
          setAnnounce(qs.length ? `Đã soạn xong đặc tả. AI có ${qs.length} câu hỏi thêm, không bắt buộc.` : 'Đã soạn xong đặc tả.');
          const version = { brief: b, prompt: asked };
          setCurrent(version);
          setAi(version);
          setAnalyzing(false);
        },
        (err) => {
          if (c.signal.aborted) return; // stopped by the customer, or a newer run took over
          // P0-11: never swap in a sample brief silently; the customer would pay for a spec nobody wrote for them.
          // HON-67 R8: the request and the brief already on screen stay as they are.
          console.warn('AI brief failed:', err);
          setBriefFailed(true);
          setAnalyzing(false);
        },
      );
    return () => c.abort();
    // Re-run only when the user requests a new analysis (run) or inputs from URL change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, templateId, framework]);

  // Real seconds since the analysis started; the backend reports no stages yet, so no step list is shown.
  useEffect(() => {
    if (!analyzing) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [analyzing, run]);

  useEffect(() => {
    if (!hydrated) return; // never overwrite a saved draft before it has been restored
    saveDraft({ seed, prompt, current, ai, itemCode, itemChosen, rec, questions, scopeCheck });
    // From here the draft (tied to this account) carries the brief; the home page's copy is no longer needed.
    if (current) clearHandoff();
  }, [hydrated, seed, prompt, current, ai, itemCode, itemChosen, rec, questions, scopeCheck]);

  const openConfirm = () => {
    // randomUUID needs a secure context (https / localhost); without it the order goes out keyless, as before HON-73.
    orderKey.current = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null;
    setError(null);
    setConfirming(true);
  };
  const stop = () => {
    ctrl.current?.abort();
    setAnalyzing(false);
  };
  /** Every change of the brief on screen goes through here, so "Hoàn tác" can always step back. */
  const show = (next: BriefVersion) => {
    if (!current) return;
    setHistory((h) => [...h, current].slice(-HISTORY_MAX));
    setCurrent(next);
  };
  const changeBrief = (next: AIBrief) => {
    if (current && next !== current.brief) show({ brief: next, prompt: current.prompt });
  };
  // Undo may step back across a re-analysis: the older brief returns with the request it was made from, and the
  // "request changed" lock below then keeps an order from mixing one request with another request's brief.
  const undo = () => {
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setCurrent(prev);
  };
  // By content: a draft restored after a reload holds two separate copies of an unedited brief.
  const edited = useMemo(() => !!current && !!ai && JSON.stringify(current.brief) !== JSON.stringify(ai.brief), [current, ai]);

  const tpl = getTemplate(templateId);
  const item = (menuItemOf(itemCode) ?? null) as (MenuItem & { code: MenuItemCode }) | null;
  const stale = !!brief && analyzedPrompt !== null && prompt.trim() !== analyzedPrompt.trim();
  const blocker = !brief || analyzing
    ? null
    : stale
      ? 'Bạn đã sửa yêu cầu — bấm "Phân tích lại" để cập nhật đặc tả.'
      : !item
        ? 'Chọn gói demo để tiếp tục.'
        : brief.features.length === 0
          ? 'Đặc tả cần ít nhất một tính năng.'
          : needPhone && !validPhone
            ? `Nhập số điện thoại để ${BRAND.name} liên hệ về đơn.`
            : !agreed
              ? 'Tích đồng ý điều khoản để tạo đơn.'
              : null;

  const dispatch = async () => {
    if (!brief || stale || !item) return;
    setSubmitting(true);
    if (ordersApiEnabled) {
      // DRAFT at the item's "giá từ"; the order page shows the transfer QR once an admin quoted the price.
      setError(null);
      try {
        const created = await createOrder({
          prompt,
          menuItem: item.code,
          templateId,
          framework,
          brief,
          acceptTerms: true,
          ...(needPhone && validPhone ? { phone: validPhone } : {}),
          ...(orderKey.current ? { idempotencyKey: orderKey.current } : {}),
        });
        clearDraft();
        router.push(`/order/${created.id}`);
      } catch (e) {
        console.error(e);
        // ConfirmSheet wraps this as "Chưa thực hiện được: … Thử lại."
        setError((e as { status?: number }).status === 400 ? 'thông tin chưa hợp lệ, hãy kiểm tra số điện thoại' : 'máy chủ chưa tạo được đơn');
        setSubmitting(false);
      }
      return;
    }
    // "Giá từ" of the item: the server creates the order with it and an admin quotes the final price before payment.
    const est = estimateOrder(item.code);
    const id = newOrderId();
    const now = new Date().toISOString();
    const order: Order = {
      id,
      tier: 'STANDARD',
      title: brief.title.replace(/^Đặc tả kỹ thuật:\s*/, ''),
      customerName: me?.name ?? 'Khách hàng',
      customerPrompt: prompt,
      templateId: tpl?.id,
      templateName: tpl?.title,
      framework,
      priceVnd: est.priceVnd,
      escrowStatus: 'ESCROW_LOCKED',
      status: 'DISPATCHING',
      brief,
      createdAt: now,
      etaHours: est.etaHours,
      commits: [],
    };
    const offer: WaveOffer = {
      id: `offer-${id}`,
      orderId: id,
      title: order.title,
      tier: 'STANDARD',
      customerName: order.customerName,
      netPayoutVnd: payoutOf(est.priceVnd),
      deadlineHours: est.etaHours,
      summary: brief.scopeSummary,
      expiresInSeconds: 30,
      createdAt: now,
      templateName: tpl?.title,
    };
    saveOrder(order);
    eventBus.publish({ type: 'ORDER_DISPATCHED', payload: { order, offer }, timestamp: now });
    clearDraft();
    router.push(`/order/${id}`);
  };

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
        <OrderSteps />
        <div className="mb-6 mt-4">
          <h1 className="font-display text-2xl font-extrabold text-stone-900 md:text-3xl">Chỉnh đặc tả & đặt đơn</h1>
          <p className="mt-2 text-sm text-stone-600">Đây là bản demo chạy thử, không phải sản phẩm đầy đủ. Mỗi đơn tối đa {formatVnd(MAX_ORDER_VND)}.</p>
        </div>

        <div className="grid gap-4 md:gap-6 lg:grid-cols-[1fr_400px] lg:gap-8">
          <div className="min-w-0 space-y-4 md:space-y-6">
            <div className="card space-y-3">
              <label htmlFor="prompt" className="label">Yêu cầu của bạn</label>
              <textarea id="prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} className="field resize-none" placeholder="Mô tả demo bạn cần (một tính năng chính)…" aria-describedby="prompt-data" />
              <p id="prompt-data" className="help mt-0">{AI_DATA_NOTICE}</p>
              {stale && (
                <p className="banner-warn" role="status">
                  <span className="material-symbols-outlined text-[20px]!" aria-hidden>info</span>
                  Bạn đã sửa yêu cầu — bấm Phân tích lại để cập nhật đặc tả.
                </p>
              )}
              <button type="button" onClick={() => ((pendingAnswers.current = null), setRun((n) => n + 1))} disabled={analyzing || !prompt.trim()} className="btn-outline btn-sm">
                <span className="material-symbols-outlined text-[20px]!" aria-hidden>{brief ? 'refresh' : 'auto_awesome'}</span>
                {brief ? 'Phân tích lại' : 'Soạn đặc tả'}
              </button>
              {hasSupport && (
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-stone-600">
                  Muốn trao đổi với người thật?
                  <SupportContact />
                </p>
              )}
            </div>

            <PackageCard
              item={item}
              suggested={!itemChosen && !!item}
              reason={!itemChosen && rec && rec.itemCode === item?.code ? rec.reason : null}
              open={pickerOpen || !item}
              onToggle={() => setPickerOpen((o) => !o)}
              onPick={(code) => {
                setItemCode(code);
                setItemChosen(true);
                setRec(null);
                setPickerOpen(false);
              }}
            />

            {briefFailed && (
              <div className="banner-danger" role="alert">
                <span className="material-symbols-outlined" aria-hidden>error</span>
                <div className="space-y-2">
                  <p className="font-display text-base font-bold">AI chưa soạn được đặc tả</p>
                  <p>Dịch vụ AI tạm thời không phản hồi. Yêu cầu bạn nhập{brief ? ' và bản đặc tả bên dưới' : ''} vẫn được giữ nguyên.</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button type="button" className="btn-primary btn-sm" onClick={() => setRun((n) => n + 1)}>Thử lại</button>
                    <SupportContact />
                  </div>
                </div>
              </div>
            )}
            {!analyzing && !stale && <ScopeCheckCard check={scopeCheck} tone="light" />}
            {!analyzing && questions.length > 0 && !stale && (
              <AIQuestions
                key={questions.map((q) => q.id + q.text).join('|')}
                questions={questions}
                onDone={(answers) => {
                  setQuestions([]);
                  briefBox.current?.focus();
                  // Nothing answered = every question skipped: the spec on screen is what the customer orders from.
                  if (answers.length && analyzedPrompt) {
                    pendingAnswers.current = { answers, prompt: analyzedPrompt };
                    setRun((n) => n + 1);
                  }
                }}
              />
            )}
            <p className="sr-only" role="status">{announce}</p>
            <div ref={briefBox} tabIndex={-1} role="region" aria-label="Đặc tả do AI soạn" className="outline-none">
            <AIBriefViewer
              brief={brief}
              analyzing={analyzing}
              elapsed={elapsed}
              stage={stage}
              onStop={stop}
              onChange={changeBrief}
              edited={edited}
              onUndo={history.length ? undo : undefined}
              onReset={edited && ai ? () => show(ai) : undefined}
            />
            </div>
          </div>

          <EscrowCheckout item={item} disabled={!brief || analyzing || !!blocker} hint={blocker} onConfirm={openConfirm}>
            {needPhone && (
              <div>
                <label htmlFor="phone" className="label">Số điện thoại (Zalo)</label>
                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912 345 678"
                  aria-invalid={!!phone && !validPhone}
                  aria-describedby="phone-help"
                  className="field"
                />
                {phone && !validPhone ? (
                  <span id="phone-help" className="error-text">Số di động Việt Nam chưa hợp lệ (10 số, bắt đầu 03/05/07/08/09).</span>
                ) : (
                  <span id="phone-help" className="help">{BRAND.name} gọi / nhắn Zalo khi cần xác nhận đơn. Lưu vào hồ sơ của bạn.</span>
                )}
              </div>
            )}
            <label className="check-row text-sm text-stone-700">
              <input type="checkbox" className="check" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                Tôi đồng ý{' '}
                <Link href="/dieu-khoan" target="_blank" className="font-semibold text-brand-800 underline">Điều khoản sử dụng</Link> và{' '}
                <Link href="/chinh-sach-hoan-tien" target="_blank" className="font-semibold text-brand-800 underline">Chính sách hoàn tiền</Link>.
              </span>
            </label>
          </EscrowCheckout>
        </div>
      </main>

      {/* HON-67 R5: say in plain words what is being ordered before the order exists. */}
      {brief && item && (
        <ConfirmSheet
          open={confirming}
          title="Kiểm tra lại trước khi đặt đơn"
          confirmLabel="Đặt đơn"
          cancelLabel="Sửa lại"
          busy={submitting}
          error={error}
          onConfirm={dispatch}
          onClose={() => setConfirming(false)}
        >
          <p>
            Bạn sắp đặt <strong className="text-stone-900">{brief.title.replace(/^Đặc tả kỹ thuật:\s*/, '')}</strong> ({item.name}).
          </p>
          <SummaryList title="Bạn sẽ nhận được" items={brief.features} />
          <SummaryList title="Không bao gồm" items={brief.outOfScope} />
          <p>
            Giá từ <strong className="text-stone-900">{formatVnd(item.fromPriceVnd)}</strong>, {daysLabel(item.days)}. {BRAND.name} báo giá chốt, bạn chỉ chuyển khoản sau khi thấy giá đó.
          </p>
          <p>
            Tiền được {BRAND.name} giữ. Freelancer nhận tiền khi bạn duyệt từng mốc; mốc cuối chỉ được trả khi bạn nghiệm thu cả đơn.
          </p>
          <p className="font-semibold text-stone-900">Bước này chưa thu tiền.</p>
          {hasSupport && (
            <p className="flex flex-wrap items-center gap-x-2">
              Chưa chắc chắn? Hỏi người của {BRAND.name}:
              <SupportContact />
            </p>
          )}
        </ConfirmSheet>
      )}
    </>
  );
}

function SummaryList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="font-semibold text-stone-900">{title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {items.map((t, i) => (
          <li key={`${i}-${t}`}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

interface PackageCardProps {
  item: MenuItem | null;
  /** The pack was proposed from the description, not picked by the customer. */
  suggested: boolean;
  /** Why the AI proposed this pack, in the AI's own sentence; null when the proposal came from keywords. */
  reason: string | null;
  open: boolean;
  onToggle: () => void;
  onPick: (code: MenuItemCode) => void;
}

/** The demo pack of this order: proposed from the request, changeable (HON-67 R1). */
function PackageCard({ item, suggested, reason, open, onToggle, onPick }: PackageCardProps) {
  return (
    <section aria-labelledby="pack-title" className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="pack-title" className="label">{suggested ? 'Gói demo đề xuất' : 'Gói demo'}</h2>
          {suggested && reason && (
            <span className="chip-info mb-1.5"><span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>Do AI đề xuất</span>
          )}
          {item ? (
            <>
              <p className="font-display font-bold text-stone-900">{item.name}</p>
              <p className="mt-1 text-sm text-stone-600">{item.scope}</p>
              <p className="mt-2 text-sm font-semibold text-stone-900">
                Giá từ <span className="tabular-nums text-brand-800">{formatVnd(item.fromPriceVnd)}</span> · {daysLabel(item.days)}
              </p>
            </>
          ) : (
            <p className="text-sm text-stone-700">Chưa đoán được gói phù hợp từ mô tả. Bạn chọn giúp gói gần nhất bên dưới.</p>
          )}
        </div>
        {item && (
          <button type="button" onClick={onToggle} aria-expanded={open} aria-controls="pack-list" className="btn-outline btn-sm shrink-0">
            {open ? 'Đóng' : 'Đổi gói'}
          </button>
        )}
      </div>
      {suggested && reason && (
        <p className="help mt-0">
          {reason}
          <span className="mt-1 block">Chưa đúng thì bấm Đổi gói.</span>
        </p>
      )}
      {suggested && !reason && <p className="help mt-0">Gợi ý theo từ khoá trong mô tả của bạn. Chưa đúng thì bấm Đổi gói.</p>}
      {open && (
        <fieldset id="pack-list" className="space-y-2">
          <legend className="sr-only">Chọn gói demo</legend>
          {MENU.map((m) => (
            <label key={m.code} className="check-row text-sm">
              <input type="radio" name="pack" className="check rounded-full!" checked={m.code === item?.code} onChange={() => onPick(m.code)} />
              <span className="min-w-0">
                <span className="block font-semibold text-stone-900">{m.name}</span>
                <span className="block tabular-nums text-stone-600">Giá từ {formatVnd(m.fromPriceVnd)} · {daysLabel(m.days)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}

const ORDER_STEPS = ['Mô tả', 'Xem đặc tả', `${BRAND.name} báo giá`, 'Chuyển khoản'];
const CURRENT_STEP = 1;

/** Static order-flow steps: where the money step comes (redesign-web-home §2). */
function OrderSteps() {
  return (
    <nav aria-label="Các bước đặt đơn">
      <p className="text-sm font-semibold text-stone-900 md:hidden">Bước {CURRENT_STEP + 1}/{ORDER_STEPS.length} · Xem đặc tả & tạo đơn</p>
      <div className="mt-2 grid grid-cols-4 gap-1 md:hidden" aria-hidden>
        {ORDER_STEPS.map((s, i) => (
          <span key={s} className={`h-1.5 rounded-full ${i <= CURRENT_STEP ? 'bg-brand-600' : 'bg-stone-200'}`} />
        ))}
      </div>
      <ol className="hidden items-center gap-2 text-sm md:flex">
        {ORDER_STEPS.map((s, i) => (
          <li key={s} aria-current={i === CURRENT_STEP ? 'step' : undefined} className="flex items-center gap-2">
            <span
              className={`grid h-7 w-7 place-items-center rounded-full font-display text-xs font-bold ${
                i < CURRENT_STEP ? 'bg-teal-600 text-white' : i === CURRENT_STEP ? 'bg-brand-700 text-white' : 'bg-stone-200 text-stone-700'
              }`}
            >
              {i < CURRENT_STEP ? <span className="material-symbols-outlined text-[16px]!" aria-label="Xong">check</span> : i + 1}
            </span>
            <span className={i === CURRENT_STEP ? 'font-semibold text-stone-900' : 'text-stone-600'}>{s}</span>
            {i < ORDER_STEPS.length - 1 && <span className="h-px w-8 bg-stone-300" aria-hidden />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 md:px-8 lg:grid-cols-[1fr_400px]" aria-busy="true">
          <span className="sr-only">Đang tải…</span>
          <div className="skeleton h-80" />
          <div className="skeleton h-64" />
        </div>
      }
    >
      <NewOrder />
    </Suspense>
  );
}
