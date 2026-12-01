import { BriefQuestionSchema, MAX_BRIEF_QUESTIONS, type BriefAnswer, type BriefQuestion } from '@grabcode/contracts/schemas';

// The AI's follow-up questions (HON-69 R2). The server already caps them at 3; the page checks again because a
// question list can also come from a saved draft written by an older or newer version.

/** Only well-formed questions, at most MAX_BRIEF_QUESTIONS. */
export function usableQuestions(v: unknown): BriefQuestion[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((q) => {
    const r = BriefQuestionSchema.safeParse(q);
    return r.success ? [r.data] : [];
  }).slice(0, MAX_BRIEF_QUESTIONS);
}

/** An answer to send back; null when the customer typed nothing (a skipped question sends nothing). */
export function answerOf(q: BriefQuestion, text: string): BriefAnswer | null {
  const answer = text.trim().slice(0, 300);
  return answer ? { question: q.text, answer } : null;
}
