'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { BriefAnswer, BriefQuestion } from '@grabcode/contracts/schemas';
import { answerOf } from '../lib/briefQuestions';
import { AI_ANSWER_NOTICE } from '../lib/aiNotice';

interface Props {
  questions: BriefQuestion[];
  /** Every question is answered or skipped. Skipped ones are simply missing from `answers`; none = nothing to send. */
  onDone: (answers: BriefAnswer[]) => void;
  disabled?: boolean;
}

/**
 * The AI's follow-up questions, one at a time (HON-69 R2): tap an option, type your own, or skip. The spec on the
 * page already exists, so skipping every question leaves the customer with a spec they can order from.
 */
export default function AIQuestions({ questions, onDone, disabled }: Props) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<BriefAnswer[]>([]);
  const [typed, setTyped] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const id = useId();
  const q = questions[at];

  // After the first question, focus follows to the new one so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [at]);

  if (!q) return null;

  const next = (answer: BriefAnswer | null) => {
    const all = answer ? [...answers, answer] : answers;
    setTyped('');
    if (at + 1 >= questions.length) onDone(all);
    else {
      setAnswers(all);
      setAt(at + 1);
    }
  };

  return (
    <section aria-labelledby={`${id}-t`} className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip-info"><span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>Do AI hỏi</span>
        <p className="text-sm text-stone-600">Câu {at + 1}/{questions.length} · không bắt buộc</p>
      </div>
      <p className="text-sm text-stone-700">Đặc tả bên dưới đã soạn theo giả định hợp lý. Trả lời để AI soạn lại cho đúng ý bạn, hoặc bỏ qua. Phần bạn tự sửa vẫn lấy lại được bằng Hoàn tác.</p>
      {/* No live region: focus moves here for each new question, so it is read once, with its number. */}
      <h2 id={`${id}-t`} ref={heading} tabIndex={-1} className="font-display text-base font-bold text-stone-900 outline-none focus-visible:ring-2 focus-visible:ring-brand-600">
        <span className="sr-only">Câu {at + 1}/{questions.length}: </span>{q.text}
      </h2>
      <div role="group" aria-labelledby={`${id}-t`} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {q.options.map((o, i) => (
          <button key={i} type="button" disabled={disabled} onClick={() => next(answerOf(q, o))} className="btn-outline btn-sm h-auto! min-h-[44px] w-full rounded-xl! py-2.5 whitespace-normal text-left sm:w-auto">
            {o}
          </button>
        ))}
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          const a = answerOf(q, typed);
          if (a) next(a);
        }}
      >
        <label htmlFor={`${id}-own`} className="sr-only">Hoặc tự nhập câu trả lời</label>
        <input id={`${id}-own`} type="text" enterKeyHint="send" maxLength={300} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Hoặc tự nhập câu trả lời…" className="field min-w-0 flex-1" disabled={disabled} aria-describedby={`${id}-data`} />
        <button type="submit" disabled={disabled || !typed.trim()} className="btn-secondary btn-sm shrink-0">Trả lời</button>
      </form>
      <p id={`${id}-data`} className="help mt-0">{AI_ANSWER_NOTICE}</p>
      <button type="button" disabled={disabled} onClick={() => next(null)} className="btn-ghost btn-sm">
        {at + 1 < questions.length ? 'Bỏ qua câu này' : answers.length ? 'Bỏ qua câu này, soạn lại theo câu đã trả lời' : 'Bỏ qua, dùng đặc tả này'}
      </button>
    </section>
  );
}
