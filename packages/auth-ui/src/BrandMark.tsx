import { BRAND_MARK_SRC } from '@grabcode/contracts';

/** Logo vuông Ai Code AI do founder gửi (HON-67); hình nhúng ở @grabcode/contracts, dùng chung web, app freelancer và admin. */
export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <img src={BRAND_MARK_SRC} alt="" width={size} height={size} aria-hidden draggable={false} className={className} style={{ borderRadius: size * 0.22 }} />
  );
}
