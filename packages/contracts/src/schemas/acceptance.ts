import { z } from 'zod';

// HON-76 A4: acceptance report of a submitted milestone. The coder declares, per acceptance criterion, what he did and
// where the proof is; the table is built by code from that and from the QA Gate result. The AI only rewrites the table in
// plain words: it never sets a status, and nothing here says "passed" without proof.

export const CLAIM_STATUSES = ['MET', 'PARTIAL', 'NOT_MET'] as const;
export const ClaimStatusSchema = z.enum(CLAIM_STATUSES);
export const CLAIMS_MAX = 30;

/** What the coder says about ONE criterion of the spec (id = AcceptanceCriterion.id), with a note or a link as proof. */
export const CriterionClaimSchema = z.object({
  criterionId: z.string().min(1).max(40),
  status: ClaimStatusSchema,
  evidence: z.string().trim().max(500).nullish(),
});
export type CriterionClaim = z.infer<typeof CriterionClaimSchema>;
export const CriterionClaimsSchema = z.array(CriterionClaimSchema).max(CLAIMS_MAX);

/** What the customer reads for one criterion. Code decides it; the words of the AI never change it. */
export const ROW_VERDICTS = ['PROVEN', 'NO_PROOF', 'PARTIAL', 'NOT_MET', 'NOT_CLAIMED'] as const;
export type RowVerdict = (typeof ROW_VERDICTS)[number];

export const ROW_VERDICT_LABEL: Record<RowVerdict, string> = {
  PROVEN: 'Coder báo xong, có bằng chứng',
  NO_PROOF: 'Coder báo xong, chưa có bằng chứng',
  PARTIAL: 'Coder báo mới làm một phần',
  NOT_MET: 'Coder báo chưa làm được',
  NOT_CLAIMED: 'Chưa kiểm được: coder chưa khai',
};

export interface AcceptanceRow {
  criterionId: string;
  text: string;
  verdict: RowVerdict;
  evidence: string | null;
  /** First http(s) link found in the evidence, for a clickable "xem bằng chứng". */
  evidenceUrl: string | null;
}

const URL_RE = /https?:\/\/[^\s<>"')]+/i;

/**
 * The table, from the spec's criteria and what the coder declared. A criterion nobody declared is "not checked yet", a
 * "done" without a note or link is "no proof": nothing is ever promoted to proven by the AI.
 */
export function buildAcceptanceRows(criteria: { id: string; text: string }[], claims: CriterionClaim[] | undefined): AcceptanceRow[] {
  const byId = new Map((claims ?? []).map((c) => [c.criterionId, c]));
  return criteria.map((c) => {
    const claim = byId.get(c.id);
    const evidence = claim?.evidence?.trim() || null;
    const verdict: RowVerdict = !claim
      ? 'NOT_CLAIMED'
      : claim.status === 'NOT_MET'
        ? 'NOT_MET'
        : claim.status === 'PARTIAL'
          ? 'PARTIAL'
          : evidence
            ? 'PROVEN'
            : 'NO_PROOF';
    return { criterionId: c.id, text: c.text, verdict, evidence, evidenceUrl: evidence?.match(URL_RE)?.[0] ?? null };
  });
}

/** The AI's plain-words version of the table: one short sentence per criterion plus a short overall line. Both optional. */
export const AcceptanceReportTextSchema = z.object({
  summary: z.string().trim().max(400).nullable(),
  rows: z.array(z.object({ criterionId: z.string(), plain: z.string().trim().max(200) })).max(CLAIMS_MAX),
});
export type AcceptanceReportText = z.infer<typeof AcceptanceReportTextSchema>;

/** Stored on the milestone. `forSubmittedAt` ties it to one submit: a resubmit makes it stale and it is not shown. */
export const AcceptanceAiTextSchema = AcceptanceReportTextSchema.extend({ forSubmittedAt: z.string(), model: z.string().nullable() });
export type AcceptanceAiText = z.infer<typeof AcceptanceAiTextSchema>;

// Words that would declare a criterion met / checked. Only a coder's claim WITH proof may be described as "done", and no
// sentence may say that anything was checked: nobody (and no AI) has opened the product here.
const SAYS_DONE = /(đạt|hoàn thành|đã xong|xong rồi|làm xong|đã làm|đúng yêu cầu|hoạt động tốt|chạy tốt|không có lỗi|không lỗi)/i;
const SAYS_CHECKED = /(đã kiểm|kiểm tra xong|đã xác nhận|xác minh|đã thử|đã chạy thử)/i;
const CONTROL = /[\u0000-\u001f\u007f]+/g;
const tidy = (t: string) => t.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();

/**
 * Cleans what the model wrote before it is stored or shown (the model only phrases; code owns every verdict):
 * unknown criterion ids and links are dropped; a sentence that says "done" for a row that is not proven, or that says
 * anything was checked, is dropped; the overall line is dropped when it says "done" while some row is not proven.
 * null when nothing is left.
 */
export function cleanReportText(rows: Pick<AcceptanceRow, 'criterionId' | 'verdict'>[], raw: unknown): AcceptanceReportText | null {
  const parsed = AcceptanceReportTextSchema.safeParse(raw);
  if (!parsed.success) return null;
  const verdictOf = new Map(rows.map((r) => [r.criterionId, r.verdict]));
  const seen = new Set<string>();
  const out: AcceptanceReportText['rows'] = [];
  for (const r of parsed.data.rows) {
    const plain = tidy(r.plain);
    const v = verdictOf.get(r.criterionId);
    if (!v || seen.has(r.criterionId) || !plain || /https?:/i.test(plain) || SAYS_CHECKED.test(plain) || (v !== 'PROVEN' && SAYS_DONE.test(plain))) continue;
    seen.add(r.criterionId);
    out.push({ criterionId: r.criterionId, plain });
  }
  let summary = parsed.data.summary ? tidy(parsed.data.summary) : null;
  const allProven = rows.length > 0 && rows.every((r) => r.verdict === 'PROVEN');
  if (summary && (/https?:/i.test(summary) || SAYS_CHECKED.test(summary) || (!allProven && SAYS_DONE.test(summary)))) summary = null;
  return summary || out.length ? { summary: summary || null, rows: out } : null;
}
