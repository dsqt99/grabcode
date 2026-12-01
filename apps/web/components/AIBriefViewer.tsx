'use client';

import { useId, useState } from 'react';
import { BRAND, type AIBrief } from '@grabcode/contracts';
import type { BriefStage } from '@grabcode/contracts/schemas';
import { stepStates } from '../lib/briefStages';
import { ITEM_MAX, LIST_MAX, addItem, editItem, moveScope, removeItem, type BriefList } from '../lib/briefEdit';

interface Props {
  brief: AIBrief | null;
  analyzing: boolean;
  /** Seconds since this analysis started: a real clock, not a progress estimate. */
  elapsed: number;
  /** Step the AI is really on, as the server reports it; absent = not reported (older server, endpoint without streaming). */
  stage?: BriefStage | null;
  onStop: () => void;
  /** The customer changed a line of the brief (HON-67 R3). */
  onChange: (next: AIBrief) => void;
  /** The shown brief differs from what the AI wrote. */
  edited: boolean;
  /** Absent when there is nothing to undo / nothing to reset. */
  onUndo?: () => void;
  onReset?: () => void;
}

function GroupTitle({ children }: { children: string }) {
  return <h3 className="mb-1 font-display text-xs font-bold uppercase tracking-wide text-stone-600">{children}</h3>;
}

interface ListProps {
  items: string[];
  icon: string;
  tone: string;
  addLabel: string;
  onEdit: (index: number, text: string) => void;
  onRemove: (index: number) => void;
  onAdd: (text: string) => void;
  /** Extra action while editing a line (scope lists: move it to the other list). */
  move?: { label: string; run: (index: number) => void };
}

/** Key of a list's content: the list remounts (open editor closed) whenever its lines change, so an open editor never points at a shifted index. */
const sig = (items: string[]) => items.join('\n');

/** A list the customer edits in place: tap a line to change it, × to drop it. One line is open at a time. */
function EditableList({ items, icon, tone, addLabel, onEdit, onRemove, onAdd, move }: ListProps) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState('');
  const fieldId = useId();

  const open = (target: number | 'new') => {
    setDraft(target === 'new' ? '' : items[target]);
    setEditing(target);
  };
  const close = () => setEditing(null);
  const save = () => {
    if (editing === 'new') onAdd(draft);
    else if (editing !== null) onEdit(editing, draft);
    close();
  };

  const editor = (
    <form
      className="min-w-0 flex-1 space-y-2 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor={fieldId} className="sr-only">Nội dung dòng này</label>
      <textarea
        id={fieldId}
        autoFocus
        rows={2}
        maxLength={ITEM_MAX}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') close();
        }}
        className="field resize-none"
      />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary btn-sm">Xong</button>
        {move && typeof editing === 'number' && (
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => {
              move.run(editing);
              close();
            }}
          >
            {move.label}
          </button>
        )}
        <button type="button" className="btn-ghost btn-sm" onClick={close}>Huỷ</button>
      </div>
    </form>
  );

  return (
    <>
      <ul>
        {items.map((t, i) => (
          <li key={`${i}-${t}`} className="flex items-start gap-1">
            <span className={`material-symbols-outlined mt-3 text-[20px]! ${tone}`} aria-hidden>{icon}</span>
            {editing === i ? (
              editor
            ) : (
              <>
                <button type="button" onClick={() => open(i)} aria-label={`Sửa: ${t}`} className="min-h-[44px] min-w-0 flex-1 rounded-lg px-1 py-2.5 text-left text-sm text-stone-700 wrap-break-word hover:bg-stone-50">
                  {t}
                </button>
                <button type="button" onClick={() => onRemove(i)} aria-label={`Bỏ: ${t}`} className="btn-icon">
                  <span className="material-symbols-outlined text-[20px]!" aria-hidden>close</span>
                </button>
              </>
            )}
          </li>
        ))}
        {editing === 'new' && (
          <li className="flex items-start gap-1">
            <span className={`material-symbols-outlined mt-3 text-[20px]! ${tone}`} aria-hidden>{icon}</span>
            {editor}
          </li>
        )}
      </ul>
      {editing !== 'new' && items.length < LIST_MAX && (
        <button type="button" onClick={() => open('new')} className="btn-ghost btn-sm -ml-2 text-brand-800">
          <span className="material-symbols-outlined text-[20px]!" aria-hidden>add</span>
          {addLabel}
        </button>
      )}
    </>
  );
}

export default function AIBriefViewer({ brief, analyzing, elapsed, stage, onStop, onChange, edited, onUndo, onReset }: Props) {
  if (analyzing) {
    const steps = stepStates(stage);
    const doing = steps?.find((x) => x.state === 'doing');
    // Skeleton shaped like the brief; no fake progress bar (it never matched the real analysis time).
    return (
      <div className="card space-y-4">
        {/* Outside aria-busy and always present, so every change of step is announced, the first one included. */}
        <p className="sr-only" role="status">{doing ? `Bước hiện tại: ${doing.label}` : 'AI đang soạn đặc tả.'}</p>
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <span className="material-symbols-outlined text-brand-600" aria-hidden>auto_awesome</span>
            AI đang soạn đặc tả từ yêu cầu của bạn…
          </p>
          <button type="button" onClick={onStop} className="btn-outline btn-sm shrink-0">
            <span className="material-symbols-outlined text-[20px]!" aria-hidden>stop_circle</span>
            Dừng
          </button>
        </div>
        {steps ? (
          // Only the step in progress is announced, and only when it changes.
          <>
            <ol className="space-y-1.5 text-sm" aria-label="Các bước AI đang làm">
              {steps.map((x) => (
                <li key={x.stage} aria-current={x.state === 'doing' ? 'step' : undefined} className={`flex min-h-[28px] items-center gap-2 ${x.state === 'todo' ? 'text-stone-500' : x.state === 'doing' ? 'font-semibold text-stone-900' : 'text-stone-700'}`}>
                  <span className={`material-symbols-outlined text-[20px]! ${x.state === 'done' ? 'text-teal-600' : x.state === 'doing' ? 'text-brand-600 motion-safe:animate-spin' : 'text-stone-400'}`} aria-hidden>
                    {x.state === 'done' ? 'check_circle' : x.state === 'doing' ? 'progress_activity' : 'radio_button_unchecked'}
                  </span>
                  {x.label}
                  <span className="sr-only">{x.state === 'done' ? ' (xong)' : x.state === 'doing' ? ' (đang làm)' : ' (chưa tới)'}</span>
                </li>
              ))}
            </ol>
          </>
        ) : null}
        {/* aria-hidden: a screen reader should not hear a new number every second. */}
        <p className="text-sm tabular-nums text-stone-600" aria-hidden>Đã chạy {elapsed} giây.</p>
        <div className="space-y-4" aria-busy="true">
        <div className="skeleton h-6 w-3/5" />
        <div className="space-y-2">
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-11/12" />
          <div className="skeleton h-4 w-4/5" />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
        </div>
      </div>
    );
  }

  if (!brief) {
    return (
      <div className="card text-sm text-stone-700">
        <p className="font-display text-base font-bold text-stone-900">Chưa có đặc tả</p>
        <p className="mt-1">Viết yêu cầu ở ô phía trên rồi bấm Soạn đặc tả. Phần bạn đã nhập vẫn được giữ.</p>
      </div>
    );
  }

  const list = (name: BriefList) => ({
    onEdit: (i: number, text: string) => onChange(editItem(brief, name, i, text)),
    onRemove: (i: number) => onChange(removeItem(brief, name, i)),
    onAdd: (text: string) => onChange(addItem(brief, name, text)),
  });

  return (
    <div className="card p-0!">
      <div className="border-b border-stone-200 p-4 md:p-6">
        <div className="mb-2 flex flex-wrap gap-2">
          {/* The customer must know this text comes from an AI, not a person (HON-67 R6). */}
          <span className="chip-info"><span className="material-symbols-outlined text-[16px]!" aria-hidden>smart_toy</span>Do AI soạn</span>
          {edited && <span className="chip-warn"><span className="material-symbols-outlined text-[16px]!" aria-hidden>edit</span>Bạn đã sửa</span>}
        </div>
        {/* HON-68: said in a full sentence before the spec, because the chip alone is easy to miss. */}
        <p className="mb-3 text-sm text-stone-700">Bản đặc tả này do AI soạn từ mô tả của bạn. AI có thể hiểu sai hoặc thiếu ý, hãy đọc kỹ và sửa trước khi đặt đơn.</p>
        <h2 className="font-display text-lg font-bold text-stone-900 md:text-xl">{brief.title}</h2>
        <p className="mt-1 text-sm text-stone-600">{brief.scopeSummary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm text-stone-600">Bấm vào từng dòng để sửa, bấm × để bỏ.</p>
          {onUndo && (
            <button type="button" onClick={onUndo} className="btn-ghost btn-sm">
              <span className="material-symbols-outlined text-[20px]!" aria-hidden>undo</span>
              Hoàn tác
            </button>
          )}
          {onReset && (
            <button type="button" onClick={onReset} className="btn-ghost btn-sm">
              <span className="material-symbols-outlined text-[20px]!" aria-hidden>restart_alt</span>
              Về bản AI soạn
            </button>
          )}
        </div>
      </div>

      <div className="space-y-6 p-4 md:p-6">
        <section aria-label="Bạn sẽ nhận được">
          <GroupTitle>Bạn sẽ nhận được</GroupTitle>
          <EditableList key={sig(brief.features)} items={brief.features} icon="check_circle" tone="text-teal-700" addLabel="Thêm tính năng" {...list('features')} />
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <section aria-label="Trong phạm vi">
            <GroupTitle>Trong phạm vi</GroupTitle>
            <EditableList
              key={sig(brief.inScope)}
              items={brief.inScope}
              icon="add_circle"
              tone="text-teal-700"
              addLabel="Thêm mục"
              {...list('inScope')}
              move={brief.outOfScope.length < LIST_MAX ? { label: 'Chuyển ra ngoài phạm vi', run: (i) => onChange(moveScope(brief, 'inScope', i)) } : undefined}
            />
          </section>
          <section aria-label="Ngoài phạm vi">
            <GroupTitle>Ngoài phạm vi</GroupTitle>
            <EditableList
              key={sig(brief.outOfScope)}
              items={brief.outOfScope}
              icon="do_not_disturb_on"
              tone="text-stone-500"
              addLabel="Thêm mục"
              {...list('outOfScope')}
              move={brief.inScope.length < LIST_MAX ? { label: 'Đưa vào phạm vi', run: (i) => onChange(moveScope(brief, 'outOfScope', i)) } : undefined}
            />
          </section>
        </div>

        <section aria-label="Tiêu chí nghiệm thu">
          <GroupTitle>Tiêu chí nghiệm thu</GroupTitle>
          <EditableList key={sig(brief.acceptanceCriteria.map((c) => c.text))} items={brief.acceptanceCriteria.map((c) => c.text)} icon="check_box_outline_blank" tone="text-stone-500" addLabel="Thêm tiêu chí" {...list('acceptanceCriteria')} />
        </section>

        <section aria-label="Mốc thanh toán">
          <GroupTitle>{`${brief.milestones.length} mốc bàn giao`}</GroupTitle>
          <p className="mb-3 text-sm text-stone-600">Mốc và tỉ lệ trả tiền do {BRAND.name} đặt, không sửa ở bước này.</p>
          <ol className="grid gap-3 md:grid-cols-3">
            {brief.milestones.map((m) => (
              <li key={m.id} className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="chip-dark">{m.id}</span>
                  <span className="font-display text-lg font-extrabold tabular-nums text-brand-800">{m.weightPercent}%</span>
                </div>
                <p className="mt-2 font-display text-sm font-bold text-stone-900">{m.title}</p>
                <p className="mt-1 text-sm text-stone-600">{m.description}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* The freelancer guide is developer text: closed unless the customer asks for it (HON-67 R7). */}
        <details className="group rounded-xl border border-stone-200">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-4 font-display text-sm font-semibold text-stone-900">
            Xem chi tiết kỹ thuật (bản hướng dẫn gửi freelancer)
            <span className="material-symbols-outlined text-stone-600 transition group-open:rotate-180" aria-hidden>expand_more</span>
          </summary>
          <pre className="m-4 mt-0 overflow-x-auto whitespace-pre-wrap rounded-xl bg-ink p-4 font-mono text-xs leading-relaxed text-stone-200">{brief.claudeMdContent}</pre>
        </details>
      </div>
    </div>
  );
}
