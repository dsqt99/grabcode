import { onRealtimeHint, type AIBrief } from '@grabcode/contracts';
import type { BriefAnswer, BriefJob, BriefPreview, BriefQuestion, BriefRecommendation, BriefScopeCheck, BriefStage, ChatList, ChatMessage, OrderCreate, OrderDto, OrderList, OrderRepo, OrderStatus, PaymentInstructions, RealtimeHint, RefundAccount, RefundAccountResponse } from '@grabcode/contracts/schemas';

import type { AssistCall } from '@grabcode/auth-ui';
import { usableScopeCheck } from './scopeCheck';

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const POLL_MS = 1500;
const TIMEOUT_MS = 120_000;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

async function call(path: string, signal: AbortSignal | undefined, init?: RequestInit): Promise<BriefJob> {
  const res = await fetch(`${API_URL}${path}`, { ...init, signal, credentials: 'include', headers: { 'content-type': 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`core-api ${res.status}`), { status: res.status });
  return res.json();
}

/** What the AI sent back: the spec, the pack it proposes (with why), and follow-up questions (empty on older servers). */
export interface BriefOutcome {
  brief: AIBrief;
  recommendation: BriefRecommendation | null;
  questions: BriefQuestion[];
  /** Content of the clickable sketch on the home page (HON-67); null on a server that does not write one yet. */
  preview: BriefPreview | null;
  /** HON-76 A1: does the request fit one order; null when the server did not check. */
  scopeCheck: BriefScopeCheck | null;
}

/**
 * Ask core-api for an AI brief (async job: POST, then poll until READY/FAILED).
 * Returns null when no API is configured; throws on FAILED, timeout or network error.
 * onStage gets the step the AI is really on, only when the server reports one (HON-69 R4).
 */
export async function requestBrief(
  input: { prompt: string; templateId: string | null; framework: string; answers?: BriefAnswer[] },
  signal: AbortSignal,
  onStage?: (stage: BriefStage) => void,
): Promise<BriefOutcome | null> {
  if (!API_URL || !input.prompt.trim()) return null;
  // Not tied to `signal`: aborting this request would leave a job on the server with an id the browser never learned,
  // so "Dừng" in the first moment could not cancel it. It returns at once; the abort is handled right below.
  let job = await call('/v1/briefs', undefined, { method: 'POST', body: JSON.stringify(input) });
  // HON-73: "Dừng" (or a newer run taking over) also cancels the job on the server, so it stops counting against the
  // IP quota and its late result is dropped. Best effort: a failed cancel only means the job runs out as before.
  const id = job.id;
  const cancel = () => void fetch(`${API_URL}/v1/briefs/${id}/cancel`, { method: 'POST', credentials: 'include', keepalive: true }).catch(() => {});
  if (signal.aborted) {
    cancel();
    signal.throwIfAborted();
  }
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const deadline = Date.now() + TIMEOUT_MS;
    while (job.status === 'PENDING') {
      if (job.stage) onStage?.(job.stage);
      if (Date.now() > deadline) throw new Error('brief timeout');
      await sleep(POLL_MS, signal);
      job = await call(`/v1/briefs/${job.id}`, signal);
    }
  } finally {
    signal.removeEventListener('abort', cancel);
  }
  if (job.status !== 'READY' || !job.brief) throw new Error(job.error ?? 'brief failed');
  return { brief: job.brief, recommendation: job.recommendation ?? null, questions: job.questions ?? [], preview: job.preview ?? null, scopeCheck: usableScopeCheck(job.scopeCheck) };
}

// ---- Orders (S1). All need the gc_session cookie; only used when API_URL is set. ----

export const ordersApiEnabled = !!API_URL;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { ...init, credentials: 'include', headers: { 'content-type': 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`core-api ${res.status}`), { status: res.status });
  return res.json();
}

export const createOrder = (input: OrderCreate) => api<OrderDto>('/v1/orders', { method: 'POST', body: JSON.stringify(input) });
/** Own orders as customer plus orders assigned as coder: filter on customer.id for "Đơn của tôi". */
export const listOrders = () => api<OrderList>('/v1/orders?scope=mine').then((r) => r.orders);
export const getOrder = (id: string) => api<OrderDto>(`/v1/orders/${encodeURIComponent(id)}`);
export const transitionOrder = (id: string, status: OrderStatus, reason?: string) =>
  api<OrderDto>(`/v1/orders/${encodeURIComponent(id)}/transitions`, { method: 'POST', body: JSON.stringify({ status, reason }) });
/** S4: customer approves (releases the milestone's escrow share) or sends it back with a note. */
export const reviewMilestone = (id: string, milestoneId: string, approve: boolean, note?: string) =>
  api<OrderDto>(`/v1/orders/${encodeURIComponent(id)}/milestones/${encodeURIComponent(milestoneId)}/${approve ? 'approve' : 'reject'}`, {
    method: 'POST',
    body: JSON.stringify(approve ? {} : { note }),
  });
/** Repo + commits of the order; null until the coder has opened one. */
export const getOrderRepo = (id: string) => api<OrderRepo>(`/v1/repos/${encodeURIComponent(id)}`).catch(() => null);
/** ACCEPTED order without a customer GitHub login: give the repo (admin) to this login. */
export const handoverRepo = (id: string, githubLogin: string) =>
  api<OrderRepo>(`/v1/repos/${encodeURIComponent(id)}/handover`, { method: 'POST', body: JSON.stringify({ githubLogin }) });

// ---- Escrow (S2): customer pays by bank transfer, SePay webhook funds the order. ----
export const getOrderPayment = (id: string) => api<PaymentInstructions>(`/v1/orders/${encodeURIComponent(id)}/payment`);
/** "Tôi đã chuyển khoản": tells ops to check the bank (once per order); nothing is booked until an admin confirms. */
export const reportTransfer = (id: string) => api<PaymentInstructions>(`/v1/orders/${encodeURIComponent(id)}/payment/reported`, { method: 'POST' });
/** Customer's bank account for refunds of this order (B2); admins transfer refunds there. */
export const getRefundAccount = (id: string) => api<RefundAccountResponse>(`/v1/orders/${encodeURIComponent(id)}/refund-account`).then((r) => r.refundAccount);
export const putRefundAccount = (id: string, account: RefundAccount) =>
  api<RefundAccountResponse>(`/v1/orders/${encodeURIComponent(id)}/refund-account`, { method: 'PUT', body: JSON.stringify(account) }).then((r) => r.refundAccount!);
/** Dev only (AUTH_DEV_LOGIN): simulate the transfer of the remaining amount. */
export const devDeposit = (orderId: string) => api<PaymentInstructions>('/v1/payments/dev-deposit', { method: 'POST', body: JSON.stringify({ orderId }) });

// ---- Realtime & chat (S6). Hints only: on a hint, refetch over REST. ----
export const getMessages = (id: string) => api<ChatList>(`/v1/orders/${encodeURIComponent(id)}/messages`).then((r) => r.messages);
export const sendMessage = (id: string, text: string) =>
  api<ChatMessage>(`/v1/orders/${encodeURIComponent(id)}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
/** Hints pushed to the signed-in user (no-op in mock mode). */
export const onHint = (fn: (h: RealtimeHint) => void) => (API_URL ? onRealtimeHint(API_URL, fn) : () => {});

/** Chat assistant (HON-76 C1): suggestions only, nothing is sent for the customer. */
export const assistCall: AssistCall = <T,>(method: 'GET' | 'POST', path: string, body?: unknown) =>
  api<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
