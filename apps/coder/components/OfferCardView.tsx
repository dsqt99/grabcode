import { OFFER_DIFFICULTY_LABEL, offerHoursLabel, type OfferCard } from '@grabcode/contracts/schemas';

/**
 * HON-77 B1: the 30-second card. AI-written, shown as a hint ("AI gợi ý"); the money is shown above it by the caller
 * from the order, never from here. Renders nothing without a card, so offers and the job board look as before.
 */
export default function OfferCardView({ card, compact = false }: { card: OfferCard | null | undefined; compact?: boolean }) {
  if (!card) return null;
  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-sm" aria-label="Thẻ xem nhanh">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">Xem nhanh · AI gợi ý</p>
      <p className="text-stone-800">{card.summary}</p>
      <div className="flex flex-wrap gap-2">
        <span className="chip-neutral">Độ khó: {OFFER_DIFFICULTY_LABEL[card.difficulty]}</span>
        <span className="chip-neutral">
          <span className="material-symbols-outlined text-[14px]!" aria-hidden>schedule</span> Làm {offerHoursLabel(card)}
        </span>
      </div>
      {card.tech.length > 0 && <p className="text-stone-700"><span className="font-semibold">Cần dùng:</span> {card.tech.join(', ')}</p>}
      {card.risks.length > 0 && (
        <div className="text-stone-700">
          <p className="font-semibold">Chỗ cần để ý:</p>
          <ul className={`list-disc pl-5 ${compact ? 'line-clamp-3' : ''}`}>
            {card.risks.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
