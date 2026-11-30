import type { AIBrief } from '@grabcode/contracts';

// Customer edits of the AI brief before ordering (HON-67 R3). Pure: every function returns a new brief with the
// freelancer guide (claudeMdContent, later the repo's CLAUDE.md) kept in step with the lists the customer changed.

export type BriefList = 'features' | 'inScope' | 'outOfScope' | 'acceptanceCriteria';

export const ITEM_MAX = 300;
export const LIST_MAX = 12;

const GUIDE_SECTIONS: [heading: string, items: (b: AIBrief) => string[]][] = [
  ['Tính năng chính', (b) => b.features],
  ['Phạm vi', (b) => b.inScope],
  ['Ngoài phạm vi', (b) => b.outOfScope],
  ['Tiêu chí nghiệm thu', (b) => b.acceptanceCriteria.map((c) => c.text)],
];
/** A section the guide lacks is added just before this one (the working rules), or at the end. */
const GUIDE_TAIL = '## Quy tắc';

/**
 * Rewrites the guide's feature / scope / acceptance lists from the brief, adding a section the guide does not have yet
 * (the AI guide has no feature list): whatever the customer approved is what the freelancer's CLAUDE.md says.
 */
export function syncGuide(brief: AIBrief): AIBrief {
  const lines = brief.claudeMdContent.split('\n');
  for (const [heading, items] of GUIDE_SECTIONS) {
    const bullets = items(brief).map((s) => `- ${s}`);
    const start = lines.indexOf(`## ${heading}`);
    if (start < 0) {
      const tail = lines.indexOf(GUIDE_TAIL);
      if (tail < 0) lines.push('', `## ${heading}`, ...bullets);
      else lines.splice(tail, 0, `## ${heading}`, ...bullets, '');
      continue;
    }
    let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
    if (end < 0) end = lines.length;
    lines.splice(start + 1, end - start - 1, ...bullets, ...(end < lines.length ? [''] : []));
  }
  return { ...brief, claudeMdContent: lines.join('\n') };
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
