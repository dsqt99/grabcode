import { ROW_VERDICT_LABEL, buildAcceptanceRows, type AcceptanceRow, type RowVerdict } from '@grabcode/contracts/schemas';
import type { AcceptanceCriterion, Milestone } from '@grabcode/contracts';

// HON-76 A4: what the freelancer declared per acceptance criterion, in a table the customer can read. The status of every row
// is decided by code from the freelancer's own words and links; the AI only adds a plain sentence. Nothing here says "đạt":
// nobody has opened the product for the customer.

const CHIP: Record<RowVerdict, string> = {
  PROVEN: 'chip-success',
  NO_PROOF: 'chip-warn',
  PARTIAL: 'chip-warn',
  NOT_MET: 'chip-danger',
  NOT_CLAIMED: 'chip-neutral',
};

const safeHttp = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

/** The AI text of an earlier submit is never shown: it must belong to this submit. */
export function plainOf(m: Milestone, row: AcceptanceRow): string | null {
  if (!m.aiReport || m.aiReport.forSubmittedAt !== m.submittedAt) return null;
  return m.aiReport.rows.find((r) => r.criterionId === row.criterionId)?.plain ?? null;
}

export default function AcceptanceReport({ milestone: m, criteria }: { milestone: Milestone; criteria: AcceptanceCriterion[] }) {
  if (criteria.length === 0) return null;
  const rows = buildAcceptanceRows(criteria, m.claims);
  const proven = rows.filter((r) => r.verdict === 'PROVEN').length;
  const summary = m.aiReport && m.aiReport.forSubmittedAt === m.submittedAt ? m.aiReport.summary : null;
  return (
    <section aria-labelledby={`acc-${m.id}`} className="space-y-2">
      <h3 id={`acc-${m.id}`} className="font-display text-base font-bold text-stone-900">Báo cáo nghiệm thu theo tiêu chí</h3>
      <p className="text-sm text-stone-600">
        Freelancer tự khai từng tiêu chí. Bạn nên mở bản bàn giao và tự xem trước khi duyệt: báo cáo này chưa phải là đã có người kiểm.
      </p>
      <p className="text-sm font-semibold text-stone-800">Freelancer báo xong và có bằng chứng: {proven} trên {rows.length} tiêu chí.</p>
      {summary && <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{summary} <span className="text-xs text-stone-500">(AI viết lại lời khai cho dễ đọc)</span></p>}
      <ul className="space-y-2">
        {rows.map((r) => {
          const plain = plainOf(m, r);
          const url = safeHttp(r.evidenceUrl);
          return (
            <li key={r.criterionId} className="rounded-xl border border-stone-200 p-3">
              <p className="text-sm font-semibold text-stone-900">{r.text}</p>
              <p className="mt-1"><span className={CHIP[r.verdict]}>{ROW_VERDICT_LABEL[r.verdict]}</span></p>
              {plain && <p className="mt-1 text-sm text-stone-700">{plain}</p>}
              {r.evidence && <p className="mt-1 break-words text-xs text-stone-600">Freelancer ghi: “{r.evidence}”</p>}
              {url && (
                <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-800 underline">Xem bằng chứng</a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
