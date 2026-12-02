/**
 * Single source of truth for the product's public name and slogan.
 * Renaming the product again = edit this file (plus the logo asset and docs/BRAND.md checklist).
 * Do not hardcode a domain here: domains come from env (WEB_ORIGIN, DOMAIN, ...).
 */
export const BRAND = {
  name: 'Ai Code AI',
  /**
   * TẠM (HON-61, HON-67): founder CHƯA chốt slogan. Founder nói sản phẩm là kết nối khách hàng với freelancer, không
   * hướng tới "demo" (bình luận 2/12/2026), nên slogan nói về việc kết nối. Câu cũ: 'Đặt POC demo dưới 3 triệu.
   * Freelancer làm, xem demo rồi mới chốt.'
   * A full sentence with its own punctuation: never append to it in components.
   */
  tagline: 'Kết nối khách hàng với freelancer. Tiền giữ ký quỹ, duyệt từng mốc mới trả.',
  /** Org line used in the footer. */
  company: 'Hoàng Hải Tech',
} as const;
