'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@grabcode/contracts';
import { useChatAssist, type AssistCall } from '@grabcode/auth-ui';

export default function CoderChat({
  messages,
  onSend,
  disabled,
  orderId,
  assistCall,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
  /** Both set (API mode) = the assistant bar shows. It only suggests; the coder decides what to send. */
  orderId?: string;
  assistCall?: AssistCall;
}) {
  const [text, setText] = useState('');
  const assist = useChatAssist(orderId ?? null, assistCall ?? null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };

  return (
    <div className="card p-0! overflow-hidden">
      <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-3">
        <span className="material-symbols-outlined text-brand-700" aria-hidden>chat</span>
        <h3 className="font-display text-sm font-bold">Chat với khách hàng</h3>
      </div>
      <div ref={box} className="flex max-h-56 min-h-[96px] flex-col gap-2 overflow-y-auto bg-stone-50 p-3">
        {messages.length === 0 && <p className="m-auto text-sm text-stone-500">Chưa có tin nhắn.</p>}
        {messages.map((m) => {
          const mine = m.sender === 'CODER';
          if (m.sender === 'SYSTEM')
            return (
              <p key={m.id} className="self-center chip-neutral">
                {m.text}
              </p>
            );
          return (
            <div
              key={m.id}
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                mine ? 'self-end bg-brand-700 text-white' : 'self-start border border-stone-200 bg-white text-stone-900'
              }`}
            >
              {!mine && <p className="text-xs font-semibold text-stone-600">{m.senderName}</p>}
              {m.text}
              {!mine && assist.flags.find((f) => f.messageId === m.id) && (
                <p className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-900" role="note">
                  Có vẻ ngoài phạm vi đặc tả: {assist.flags.find((f) => f.messageId === m.id)!.reason} Gợi ý của trợ lý; nếu đúng, báo khách mở đơn bổ sung.
                </p>
              )}
            </div>
          );
        })}
      </div>
      {orderId && assistCall && (
        <div className="space-y-2 px-3 pt-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-outline btn-sm" disabled={assist.busy || disabled || !text.trim()} onClick={() => void assist.ask('REWRITE', text.trim())}>
              Viết lại cho khách dễ hiểu
            </button>
            <button type="button" className="btn-outline btn-sm" disabled={assist.busy || messages.length === 0} onClick={() => void assist.ask('SUMMARY')}>
              Tóm tắt chat
            </button>
            {assist.busy && <span className="self-center text-xs text-stone-600" role="status">Trợ lý đang đọc…</span>}
          </div>
          {assist.message && <p className="text-sm text-stone-700" role="status">{assist.message}</p>}
          {assist.job?.result && 'text' in assist.job.result && (
            <div className="rounded-xl bg-stone-50 p-3 text-sm" role="status">
              <p className="font-semibold">Gợi ý viết lại</p>
              <p className="mt-1 whitespace-pre-wrap">{assist.job.result.text}</p>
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
              <p className="font-semibold">Tóm tắt trao đổi</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">{assist.job.result.points.map((p) => <li key={p}>{p}</li>)}</ul>
              <p className="mt-1 text-xs text-stone-600">Trợ lý tóm tắt từ tin nhắn trong đơn, có thể sai.</p>
              <button type="button" className="btn-outline btn-sm mt-2" onClick={assist.dismiss}>Đóng</button>
            </div>
          )}
        </div>
      )}
      <form onSubmit={submit} className="flex gap-2 p-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          placeholder="Nhắn cho khách…"
          className="field flex-1"
        />
        <button type="submit" disabled={disabled || !text.trim()} className="btn-primary px-4!" aria-label="Gửi">
          <span className="material-symbols-outlined" aria-hidden>send</span>
        </button>
      </form>
    </div>
  );
}
