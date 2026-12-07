'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@grabcode/contracts';
import { useChatAssist, type AssistCall } from '@grabcode/auth-ui';
import { formatTime } from '../lib/orderView';

export default function OrderChatBox({
  messages,
  onSend,
  coderName,
  orderId,
  assistCall,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  coderName?: string;
  /** Both set (API mode) = the assistant bar shows. HON-76 C1: it only suggests, the customer decides what to send. */
  orderId?: string;
  assistCall?: AssistCall;
}) {
  const [text, setText] = useState('');
  const assist = useChatAssist(orderId ?? null, assistCall ?? null);
  const [hidden, setHidden] = useState<string[]>([]);
  const flagOf = (id: string) => assist.flags.find((f) => f.messageId === id && !hidden.includes(f.jobId));
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = endRef.current?.parentElement;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <section aria-labelledby="chat-title" className="card flex flex-col p-0!">
      <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
        <span className="material-symbols-outlined text-brand-700" aria-hidden>chat</span>
        <h2 id="chat-title" className="font-display text-base font-bold text-stone-900">Chat {coderName ? `với ${coderName}` : 'đơn hàng'}</h2>
      </div>
      <div className="h-80 space-y-3 overflow-y-auto p-4 md:h-96" role="log" aria-live="polite" aria-label="Tin nhắn" tabIndex={0}>
        {messages.map((m) =>
          m.sender === 'SYSTEM' ? (
            <p key={m.id} className="chip-neutral mx-auto h-auto w-fit max-w-full whitespace-normal rounded-xl py-1 text-center font-sans font-normal">{m.text}</p>
          ) : (
            <div key={m.id} className={`flex flex-col ${m.sender === 'CUSTOMER' ? 'items-end' : 'items-start'}`}>
              <div className={`max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-2xl px-3 py-2 text-sm ${m.sender === 'CUSTOMER' ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-stone-100 text-stone-900'}`}>
                {m.text}
              </div>
              <span className="mt-0.5 text-xs text-stone-600">{m.senderName} · {formatTime(m.timestamp)}</span>
              {(() => {
                const f = m.sender === 'CUSTOMER' ? flagOf(m.id) : undefined;
                if (!f) return null;
                return (
                  <div className="banner-warn mt-1 max-w-[85%] p-3! text-sm" role="note">
                    <p className="font-semibold">Có vẻ ngoài phạm vi đơn này</p>
                    <p>{f.reason}</p>
                    <p className="text-xs text-stone-600">Đây chỉ là gợi ý của trợ lý, chưa có đơn nào được tạo. Giá và ngày giao do bảng giá và quản trị viên quyết.</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <a
                        href={`/order/new?prompt=${encodeURIComponent(f.suggestedOrderTitle ?? f.reason)}`}
                        target="_blank"
                        rel="noopener"
                        className="btn-outline btn-sm"
                        onClick={() => assist.answer(f.jobId, true)}
                      >
                        Tạo đơn bổ sung
                      </a>
                      <button type="button" className="btn-outline btn-sm" onClick={() => (assist.answer(f.jobId, false), setHidden([...hidden, f.jobId]))}>
                        Bỏ qua
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )
        )}
        <div ref={endRef} />
      </div>
      {orderId && assistCall && (
        <div className="space-y-2 border-t border-stone-200 px-3 pt-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-outline btn-sm" disabled={assist.busy || !text.trim()} onClick={() => void assist.ask('REWRITE', text.trim())}>
              Viết lại cho dễ hiểu
            </button>
            <button type="button" className="btn-outline btn-sm" disabled={assist.busy || messages.length === 0} onClick={() => void assist.ask('SUMMARY')}>
              Tóm tắt chat
            </button>
            {assist.busy && <span className="self-center text-xs text-stone-600" role="status">Trợ lý đang đọc…</span>}
          </div>
          {assist.message && <p className="text-sm text-stone-700" role="status">{assist.message}</p>}
          {assist.job?.result && 'text' in assist.job.result && (
            <div className="rounded-xl bg-stone-50 p-3 text-sm" role="status">
              <p className="font-semibold text-stone-900">Gợi ý viết lại</p>
              <p className="mt-1 whitespace-pre-wrap text-stone-800">{assist.job.result.text}</p>
              <p className="mt-1 text-xs text-stone-600">Trợ lý chỉ gợi ý. Bạn xem lại rồi tự bấm gửi.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => {
                    const j = assist.job!;
                    setText((j.result as { text: string }).text);
                    assist.answer(j.id, true);
                    assist.dismiss();
                  }}
                >
                  Dùng bản này
                </button>
                <button type="button" className="btn-outline btn-sm" onClick={() => (assist.answer(assist.job!.id, false), assist.dismiss())}>
                  Giữ tin của tôi
                </button>
              </div>
            </div>
          )}
          {assist.job?.result && 'points' in assist.job.result && (
            <div className="rounded-xl bg-stone-50 p-3 text-sm" role="status">
              <p className="font-semibold text-stone-900">Tóm tắt trao đổi</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-stone-800">
                {assist.job.result.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
              <p className="mt-1 text-xs text-stone-600">Trợ lý tóm tắt từ tin nhắn trong đơn, có thể sai. Cần chắc thì hỏi lại freelancer.</p>
              <button type="button" className="btn-outline btn-sm mt-2" onClick={assist.dismiss}>Đóng</button>
            </div>
          )}
        </div>
      )}
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-stone-200 p-3">
        <label htmlFor="chat-input" className="sr-only">Nhập tin nhắn</label>
        <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nhắn cho freelancer..." className="field min-w-0 flex-1 rounded-full!" />
        <button type="submit" className="btn-primary min-h-[48px]! w-12 shrink-0 px-0!" aria-label="Gửi tin nhắn" disabled={!text.trim()}>
          <span className="material-symbols-outlined text-[20px]!" aria-hidden>send</span>
        </button>
      </form>
    </section>
  );
}
