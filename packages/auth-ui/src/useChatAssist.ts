'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistJob, ScopeFlag } from '@grabcode/contracts/schemas';

// HON-76 C1: chat assistant client logic shared by the customer web and the coder app. The assistant only suggests: this hook
// never sends a chat message. `call` is the app's own fetch to core-api (cookie session).
export type AssistCall = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;

const POLL_MS = 1500;
const GIVE_UP_MS = 45_000;
const FLAGS_MS = 8000;

export function useChatAssist(orderId: string | null, call: AssistCall | null) {
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<AssistJob | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [flags, setFlags] = useState<ScopeFlag[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const base = orderId ? `/v1/orders/${encodeURIComponent(orderId)}/assist` : null;

  // Scope flags arrive some seconds after a customer message: look again every few seconds while the chat is open.
  useEffect(() => {
    if (!base || !call) return;
    let stop = false;
    const load = () => call<{ flags: ScopeFlag[] }>('GET', `${base}/flags`).then((r) => !stop && setFlags(r.flags), () => {});
    void load();
    const t = setInterval(load, FLAGS_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [base, call]);

  const ask = useCallback(
    async (kind: 'REWRITE' | 'SUMMARY', text?: string) => {
      if (!base || !call || busy) return;
      setBusy(true);
      setJob(null);
      setMessage(null);
      try {
        let j = await call<AssistJob>('POST', base, { kind, ...(text ? { text } : {}) });
        const until = Date.now() + GIVE_UP_MS;
        while (alive.current && j.status === 'PENDING' && Date.now() < until) {
          await new Promise((r) => setTimeout(r, POLL_MS));
          j = await call<AssistJob>('GET', `${base}/${j.id}`);
        }
        if (!alive.current) return;
        if (j.status === 'READY' && j.result) setJob(j);
        else setMessage(j.status === 'FAILED' ? 'Trợ lý chưa gợi ý được lần này. Bạn cứ gửi tin như thường nhé.' : 'Trợ lý trả lời chậm. Bạn cứ gửi tin như thường nhé.');
      } catch (e) {
        if (alive.current) setMessage((e as { status?: number }).status === 503 ? 'Trợ lý chat đang tắt.' : (e as { status?: number }).status === 429 ? 'Bạn hỏi trợ lý hơi nhiều, thử lại sau ít phút.' : 'Trợ lý đang bận. Bạn cứ gửi tin như thường nhé.');
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [base, call, busy],
  );

  /** Took (true) or left (false) a suggestion. Fire and forget: measuring must never get in the person's way. */
  const answer = useCallback(
    (jobId: string, accepted: boolean) => {
      if (base && call) void call('POST', `${base}/${jobId}/answer`, { accepted }).catch(() => {});
    },
    [base, call],
  );

  const dismiss = useCallback(() => {
    setJob(null);
    setMessage(null);
  }, []);

  return { busy, job, message, flags, ask, answer, dismiss };
}
