import type { AIBrief } from '@grabcode/contracts';
import {
  CUSTOMER_DATA_BEGIN,
  CUSTOMER_DATA_END,
  CUSTOMER_DATA_HEADING,
  CUSTOMER_DATA_NOTICE,
  GUIDE_LISTS,
  GUIDE_RULES_HEADING,
  guideListLines,
} from '@grabcode/contracts/schemas';

// Customer edits of the AI brief before ordering (HON-67 R3). Pure: every function returns a new brief with the
// freelancer guide (claudeMdContent, later the repo's CLAUDE.md) kept in step with the lists the customer changed.

export type BriefList = 'features' | 'inScope' | 'outOfScope' | 'acceptanceCriteria';

export const ITEM_MAX = 300;
export const LIST_MAX = 12;

/**
 * Rewrites the guide's feature / scope / acceptance lists from the brief: whatever the customer approved is what the
 * freelancer's CLAUDE.md says. The lists are the last sections of the marked customer-data region (HON-73), so the
 * customer's lines stay inside it. A guide written before HON-73 (a draft restored from the session) loses its plain
 * list sections and gets the region, ahead of the working rules. core-api renders the guide again when the order is
 * created, so this is the preview the customer sees, not the security boundary.
 */
export function syncGuide(brief: AIBrief): AIBrief {
  const lines = brief.claudeMdContent.split('\n');
  const lists = guideListLines(brief);
  const end = lines.indexOf(CUSTOMER_DATA_END);
  if (end >= 0) {
    const first = lines.indexOf(`### ${GUIDE_LISTS[0][0]}`);
    const start = first >= 0 && first < end ? first : end;
    lines.splice(start, end - start, ...lists);
    return { ...brief, claudeMdContent: lines.join('\n') };
  }
  // Before HON-73: drop each plain list section (its heading up to the next `## `), the region replaces them.
  const old = new Set(GUIDE_LISTS.map(([heading]) => `## ${heading}`));
  const kept: string[] = [];
  let dropping = false;
  for (const l of lines) {
    if (l.startsWith('## ')) dropping = old.has(l);
    if (!dropping) kept.push(l);
  }
  const region = [CUSTOMER_DATA_HEADING, CUSTOMER_DATA_NOTICE, '', CUSTOMER_DATA_BEGIN, ...lists, CUSTOMER_DATA_END, ''];
  const tail = kept.indexOf(GUIDE_RULES_HEADING);
  if (tail < 0) kept.push('', ...region);
  else kept.splice(tail, 0, ...region);
  return { ...brief, claudeMdContent: kept.join('\n') };
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, ITEM_MAX);

const texts = (brief: AIBrief, list: BriefList) =>
  list === 'acceptanceCriteria' ? brief.acceptanceCriteria.map((c) => c.text) : brief[list];

function withTexts(brief: AIBrief, list: BriefList, next: string[]): AIBrief {
  if (list !== 'acceptanceCriteria') return syncGuide({ ...brief, [list]: next });
  // Ids are renumbered: nothing refers to a criterion id before the order exists.
  return syncGuide({ ...brief, acceptanceCriteria: next.map((text, i) => ({ id: `ac-${i + 1}`, text, passed: false })) });
}

/** Changes one line; an empty text removes it. */
export function editItem(brief: AIBrief, list: BriefList, index: number, text: string): AIBrief {
  const t = clean(text);
  if (!t) return removeItem(brief, list, index);
  return withTexts(brief, list, texts(brief, list).map((x, i) => (i === index ? t : x)));
}

export function removeItem(brief: AIBrief, list: BriefList, index: number): AIBrief {
  return withTexts(brief, list, texts(brief, list).filter((_, i) => i !== index));
}

/** Appends a line; ignored when empty or the list is full. */
export function addItem(brief: AIBrief, list: BriefList, text: string): AIBrief {
  const t = clean(text);
  const cur = texts(brief, list);
  if (!t || cur.length >= LIST_MAX) return brief;
  return withTexts(brief, list, [...cur, t]);
}

/** Moves a line between "trong phạm vi" and "ngoài phạm vi". */
export function moveScope(brief: AIBrief, from: 'inScope' | 'outOfScope', index: number): AIBrief {
  const to = from === 'inScope' ? 'outOfScope' : 'inScope';
  const item = brief[from][index];
  if (item === undefined || brief[to].length >= LIST_MAX) return brief;
  return syncGuide({ ...brief, [from]: brief[from].filter((_, i) => i !== index), [to]: [...brief[to], item] });
}
