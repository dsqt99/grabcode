# Đổi tên sản phẩm (checklist)

Tên, slogan, tên công ty hiển thị: `packages/contracts/src/brand.ts` (`BRAND`). Đổi tên lần sau = sửa file này, rồi:

1. `apps/web/public/sw.js` — chuỗi `title: 'Ai Code AI'` (file tĩnh, không import được `BRAND`).
2. Logo (HON-67): founder gửi logo vuông "Ai Code AI" (tệp gốc 160 x 160 ở `assets/brand/logo-aicodeai-160.png`) và ảnh bìa `assets/brand/anh-bia.jpg` (nền navy, chữ viết tay trắng, hình cầu và tam giác cyan/mint; từ 2/12/2026 trang chủ không dùng nó làm nền nữa vì founder thấy lỗi, chỉ giữ màu navy và màu nhấn cyan/mint của ảnh). Wordmark `apps/web/components/Logo.tsx` tự tách `BRAND.name` thành 2 màu (chữ HTML nên luôn đúng `brand.ts`) và đứng cạnh logo vuông. Logo vuông là `BrandMark` ở `packages/auth-ui/src/BrandMark.tsx`, vẽ từ `BRAND_MARK_SRC` (PNG 96 px nhúng dạng data URI ở `packages/contracts/src/brandMark.ts`) nên web, app freelancer và admin dùng chung một hình. Cùng hình ở `apps/web/app/icon.png`, `apps/web/app/apple-icon.png`, `apps/coder/app/icon.png`, `apps/coder/public/icon-{192,512,maskable-512}.png` (xuất bằng `sharp` từ tệp 160 px, nên hơi mờ ở cỡ lớn; maskable thu nội dung vào 80% trên nền `#0442b1`). Thay logo = thay `assets/brand/logo-aicodeai-160.png`, xuất lại 96 px cho `brandMark.ts` và các tệp trên. Có bản vector hoặc từ 512 px thì dùng bản đó.
   Slogan `BRAND.tagline` là câu hoàn chỉnh, tự có dấu câu: component không bao giờ nối thêm dấu câu hay ghép nó vào giữa câu khác; luôn đặt trong phần tử riêng.
3. Docs trong `docs/` và `CHECKLIST.md`, `CLAUDE.md`, `DESIGN.md` (tìm tên cũ bằng grep).
4. Tên miền: không hardcode; dùng env `WEB_ORIGIN`, `DOMAIN`, `API_PUBLIC_URL`, `STAGING_DOMAIN`.

Cố ý giữ tên kỹ thuật nội bộ `grabcode` (scope `@grabcode/*`, user/DB Postgres, stream NATS `GRABCODE`, tên bảng/key localStorage, repo GitHub): người dùng không thấy, đổi cần migration/quyền admin.
