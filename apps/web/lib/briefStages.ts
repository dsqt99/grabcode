import { BRIEF_STAGES, type BriefStage } from '@grabcode/contracts/schemas';

// The steps of the AI's work as the server reports them (HON-69 R4). The list is only ever drawn from a stage the
// server really reported: no stage (older server, endpoint that cannot stream) = no list, the page shows seconds.

export const STAGE_LABEL: Record<BriefStage, string> = {
  SUMMARY: 'Tóm tắt yêu cầu',
  FEATURES: 'Liệt kê tính năng',
  SCOPE: 'Chia phạm vi làm và không làm',
  ACCEPTANCE: 'Viết tiêu chí nghiệm thu',
  MILESTONES: 'Chia mốc bàn giao',
};

export type StepState = 'done' | 'doing' | 'todo';

/** Every step with its state: steps before the reported one are done (the AI has moved past them). */
export function stepStates(stage: BriefStage | null | undefined): { stage: BriefStage; label: string; state: StepState }[] | null {
  if (!stage) return null;
  const at = BRIEF_STAGES.indexOf(stage);
  if (at < 0) return null; // a stage this page does not know (newer server): show seconds, do not guess
  return BRIEF_STAGES.map((s, i) => ({ stage: s, label: STAGE_LABEL[s], state: i < at ? 'done' : i === at ? 'doing' : 'todo' }));
}

/** Keeps the furthest stage: polls can arrive out of date, the list must never step back. */
export function laterStage(prev: BriefStage | null, next: BriefStage | null | undefined): BriefStage | null {
  if (!next || BRIEF_STAGES.indexOf(next) < 0) return prev;
  return !prev || BRIEF_STAGES.indexOf(next) > BRIEF_STAGES.indexOf(prev) ? next : prev;
}
