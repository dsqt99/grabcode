# Ai Code AI — Checklist tiến độ

> Cập nhật **ngay khi xong mỗi việc** (Nguyên tắc 5 trong `CLAUDE.md`): tick, ghi commit hash ngắn, thêm việc mới phát sinh.
> Ký hiệu: `[x]` xong · `[~]` đang làm / làm dở · `[ ]` chưa làm · 👤 cần chủ dự án làm (tài khoản, secret, quyết định).
> Thứ tự sprint theo phụ thuộc: S1 → S2 → S3 → S4 → S5 / S6 / S7.
> Mỗi việc làm theo contract-first: `contracts` → `generate` → `api` → `worker` → `app`.

**Đang ở (HON-8, branch `feat/hon-8-mvp-vn`):** MVP thị trường VN — thu tiền bằng chuyển khoản/VietQR (admin xác nhận tay), bảng việc cho freelancer, bàn giao bằng link, gỡ số liệu marketing giả, bảng giá một chỗ, vá bảo mật, deploy 1 VPS (`docs/DEPLOY.md`). Trước đó: S4 Milestone & nghiệm thu xong (giữ milestones trong jsonb; bàn giao repo chờ GitHub App để test). S3 matching chạy in-process TS, Go service hoãn. S2 chờ 👤 tài khoản SePay để test tiền thật. S0 còn việc 👤 GitHub App → test webhook → PR. S5 xong phần code (QA Gate chạy thật bằng Docker; sandbox chờ 👤 GCP). S6 realtime + chat xong; `notifier` chờ 👤 Zalo/FCM/VAPID. S7 Admin portal xong (cấu hình AI/bảng giá DB hoãn). **Tiếp theo:** nợ còn lại + việc 👤.

---

## S0 — Nền tảng (branch `feat/s0-backend-core`)

### UI POC (mock)
- [x] Scaffold Next.js 15 web + coder, design tokens, proxy same-origin — `13b2429`
- [x] Contracts ban đầu: shared types, events, seed data — `7542ec3`
- [x] Web: landing + instant dispatch — `16dc3a0`
- [x] Web: AI brief generator + escrow checkout (mock) — `8adb1b5`
- [x] Web: theo dõi đơn live, sandbox preview, chat (mock) — `fea3c7a`
- [x] Coder PWA: driver dashboard, radar, wave offer (mock) — `61a7af9`

### Backend S0
- [x] pnpm workspace (bỏ turbo), docker-compose Postgres `5433` + NATS `4223`, `.env.example` — `db08fe8`
- [x] Bỏ qua `credentials/`, `.turbo/` trong `.gitignore` — `db08fe8`
- [x] Contracts zod → OpenAPI 3.1 + JSON Schema events (`generate`) cho auth, brief, repo — `23bb6c3`
- [x] Transactional outbox + `outbox-relay` sang NATS JetStream — `f11d7d3`
- [x] Auth: email/mật khẩu (scrypt), Google, GitHub OAuth, session `gc_session`, roles, dev login — `97d247a`
- [x] Trang `/login` chung, gate theo role, `/profile` (liên hệ, Coder, doanh nghiệp, đổi mật khẩu) — `4bd49e4`
- [x] Luồng AI brief: `POST /v1/briefs` → brief-worker (LLM) → poll; fallback brief mẫu — `97d247a`, `f11d7d3`
- [x] Repo-worker GitHub App: tạo repo private, `CLAUDE.md`, branch protection, mời coder; webhook push ký HMAC — `97d247a`, `f11d7d3`
- [x] Coder workspace dùng repo thật (clone URL, trạng thái, Thử lại) — `4bd49e4`
- [x] File `CHECKLIST.md` + Nguyên tắc 5 trong `CLAUDE.md` — `89bf74e`

### Còn lại để đóng S0
- [x] 👤 Tạo GitHub App trên org `grabcode-sandbox` (quyền Administration RW, Contents RW, Metadata R; event Push), cài vào org — events `push`, webhook → smee
- [x] 👤 Điền `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, `GITHUB_APP_WEBHOOK_SECRET` trong `.env`
- [x] Webhook local qua smee.io / ngrok → `/v1/github/webhook`; test 1 đơn end-to-end (repo tạo, coder được mời, push hiện commit) — GC-1074: repo `gc-1074` private + `CLAUDE.md` + mời `dsqt99` OK, push thật qua smee → `core.repo_commits` (author `dsqt99`)
- [x] Commit `CLAUDE.md` đầu tiên không vào timeline (push tới trước READY): webhook khớp `gc-<n>` với order_repos PENDING — `d70d2bb`
- [x] Xoá dòng test `GC-3428` (FAILED) trong `core.order_repos` (migration 0006 xoá repo không có đơn) — `b73486c`
- [ ] Mở PR `feat/s0-backend-core` → `main`

---

## S1 — Order core (thay mock đơn hàng)

- [x] Contract: `Order`, `OrderStatus`, `OrderCreate`, events `order.created|funded|dispatched|delivered|accepted|disputed` — `e449228`
- [x] API: bảng `core.orders` (+ milestones của đơn) + migration — `f8665de`
- [x] API: state machine DRAFT → FUNDED → DISPATCHED → IN_PROGRESS → DELIVERED → ACCEPTED / DISPUTED, chặn chuyển trạng thái sai (409) — `f8665de`
- [x] API: `POST /v1/orders`, `GET /v1/orders/:id`, `GET /v1/orders` (khách: đơn của mình; coder: đơn được giao) — `f8665de`
- [x] API: tách module NestJS theo domain (auth, briefs, repos, orders) — hết shortcut `main.ts:15` — `f8665de`
- [x] Phân quyền `GET /v1/repos/:orderId` chỉ khách + coder của đơn — hết shortcut `repos.controller.ts:48` — `f8665de`
- [x] `POST /v1/repos` kiểm coder đúng là người được giao đơn — `f8665de`
- [x] Web: đặt đơn + trang đơn gọi API, bỏ localStorage (`ORDERS_KEY`, `loadOrders`) — `cdcb2f2`
- [x] Coder: đơn đang làm lấy từ API, bỏ `coderStore` mock — `cdcb2f2`
- [x] Coder: tier/rating lấy từ hồ sơ Coder trong core-api — hết shortcut `DriverHeader.tsx:28` — `cdcb2f2`
- [x] Test state machine (chuyển hợp lệ / bị chặn) — `f8665de`
- [x] Nợ S1: `core.order_repos` FK sang `core.orders` — `b73486c`
- [x] Nợ S1: checkout web bỏ phí 5% tự bịa, tổng = giá server (nền tảng giữ 30% qua `payoutVnd`) — `c686c0a`
- [x] Nợ S1: `OrderDto.coder.stats` (tier, số đơn, rating null tới S4) — `dcfa2a6`, `b73486c`, `c686c0a`
- [x] Nợ S1: `POST /v1/orders` bắt brief có ≥1 milestone (400); `GENERIC_MILESTONES` chỉ còn cho đơn mock cũ — `dcfa2a6`

## S2 — Ledger ký quỹ (SePay chuyển khoản ngân hàng)

- [x] Chọn cổng thanh toán: SePay (webhook biến động số dư, nội dung CK = mã đơn không gạch, VD `GC1006`) — `01911ed`
- [x] 👤 Tạo tài khoản SePay, liên kết tài khoản ngân hàng nhận, cấu hình mã thanh toán tiền tố `GC`
- [x] 👤 SePay → Webhooks: URL `{API_PUBLIC_URL}/v1/payments/sepay/webhook` (cần URL public: ngrok/smee), xác thực "API Key"; điền `SEPAY_WEBHOOK_API_KEY`, `SEPAY_BANK`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME` trong `.env` — env đủ; webhook ký bằng key thật: sai key 401, TK khác bỏ qua, đúng → FUNDED, gửi lại không cộng 2 lần; QR `qr.sepay.vn` OK. Local public: `cloudflared tunnel --url http://localhost:4000` (tắt `AUTH_DEV_LOGIN`)
- [~] Test 1 giao dịch thật end-to-end (CK nhỏ → đơn DISPATCHED) — chờ 👤 CK 10.000đ nội dung `GC1077` qua tunnel
- [x] Contract: `SepayWebhook`, `PaymentInstructions`, `Wallet`, events `escrow.deposited|released`; DRAFT → FUNDED thành cạnh SYSTEM — `01911ed`
- [x] API: ledger double-entry `core.ledger_txs` / `core.ledger_entries` (migration 0007), tx id = idempotency key (`sepay:<id>`, `release:<orderId>`, `dev:<uuid>`) — `1ff520b`
- [x] API: webhook SePay (`Authorization: Apikey`, so sánh constant-time, bỏ qua `out` / sai tài khoản, mã không khớp → `suspense`) — `1ff520b`
- [x] API: FUNDED chỉ khi escrow ≥ giá → tự DISPATCHED; bỏ shortcut client tự FUNDED (`orders.service.ts`, `viewOrder.ts` escrowStatus) — `1ff520b`, `27d94c1`
- [x] API: ACCEPTED nhả tiền: 70% vào `coder:<id>`, còn lại `platform:revenue`; `GET /v1/me/wallet` — `1ff520b`
- [x] API: `GET /v1/orders/:id/payment` (QR `qr.sepay.vn`), `POST /v1/payments/dev-deposit` (chỉ khi `AUTH_DEV_LOGIN`) — `1ff520b`
- [x] Web: panel chuyển khoản (QR, STK, nội dung, số còn thiếu, nút giả lập dev) thay ký quỹ giả — `27d94c1`
- [x] Coder: ví + thu nhập hôm nay lấy từ ledger thay ví local — `27d94c1`
- [x] Test ledger: tổng luôn cân, chia tiền nhả; smoke: CK trùng id không cộng 2 lần, CK thiếu giữ DRAFT — `1ff520b`

## S3 — Dispatch + Matching

- [x] Contract: `DispatchOffer`/`OfferList`/`Presence`, events `dispatch.requested|offered|accepted|expired` (475ea2c)
- [x] Matching: chấm điểm coder (online + heartbeat 60s, chưa bận, chưa từ chối; ưu tiên chưa hỏi → nhận nhiều → hoạt động gần nhất), wave 3 coder / 30s (6eeec73)
  - Lệch kế hoạch: chạy in-process trong core-api (TS, sweep 2s, `FOR UPDATE SKIP LOCKED`) thay vì Go `api/matching` — máy chưa có Go/Redis
- [ ] `api/matching` Go 1.23 + Redis (tách ra khi cần latency thấp / nhiều coder)
- [x] API: `GET /v1/me/offers`, `POST /v1/offers/:id/accept|decline`; hết hạn → wave sau; chỉ 1 coder nhận được; bỏ claim `DISPATCHED→IN_PROGRESS` + open pool (6eeec73)
- [x] Coder: offer thật thay giả lập (`WaveOfferModal`) — poll `/v1/me/offers` (kiêm heartbeat) (da40a03)
- [x] Coder: trạng thái online/offline lưu server `PUT /v1/me/presence` (6eeec73, da40a03)
- [x] Test: 2 coder nhận cùng lúc → chỉ 1 thắng — `pnpm --filter @grabcode/core-api smoke:dispatch` 17 check (6eeec73, 87a517e)
- [x] Push offer qua Centrifugo thay vì poll — `2fe55c7`
- [x] Đơn đã nạp mà 30 phút không coder nào nhận → hiện ở tab Orders của admin, admin hoàn tiền + huỷ (offer mở hết hạn) — `0e34333` `e46db66` `a589ef7`
- [x] Web cảnh báo khách khi đơn chờ quá 30 phút; core-api tự huỷ + hoàn sau `AUTO_REFUND_HOURS` (mặc định 24h, quét 10 phút) — `81de9d0` `4582008`
- [x] Đồng hồ offer: API trả `secondsLeft` theo giờ DB, client đếm theo đó — `63ddacc` `5711771` `18ab6ed`

## S4 — Milestone & nghiệm thu

- [x] Contract: `MilestoneSubmit/Reject`, status `SUBMITTED`, `milestoneShare`, events `milestone.submitted|approved|rejected`, `repo.handover.requested|handed_over`, `disputeReason` — 79c13e3
- [x] Coder: nộp mốc (`POST …/milestones/:id/submit`) gắn commit SHA mới nhất; API chỉ nhận SHA có trong `core.repo_commits` của đơn (prefix → full sha) — 2dcf509, efed16b
- [x] ~~API: tách milestones sang bảng riêng~~ **Quyết định giữ jsonb** `orders.brief.milestones`: mọi thao tác mốc chạy dưới row lock `orders FOR UPDATE`, idempotency nằm ở ledger tx id `release:<order>:<milestone>` — không cần bảng riêng — 2dcf509
- [x] Web: khách duyệt / yêu cầu sửa (bắt buộc ghi chú) từng mốc → duyệt nhả đúng phần ký quỹ của mốc (`milestoneShare`, tổng khớp giá); ACCEPTED quét nhả nốt mốc chưa trả (đơn cũ) — 2dcf509, efed16b
- [x] Tranh chấp: khách mở `IN_PROGRESS|DELIVERED → DISPUTED` kèm lý do (`orders.dispute_reason`), DISPUTED chặn duyệt mốc → ký quỹ còn lại bị khoá; banner lý do trên web — 2dcf509, efed16b
- [x] Bàn giao: ACCEPTED + repo READY → outbox `repo.handover.requested` → repo-worker cho khách quyền admin, hạ coder xuống pull → `repo.handed_over` → `order_repos.handed_over_at/to` — b4f40d7. test thật GC-1074 (GitHub App): 202 → `handed_over_to=dsqt99`; khách và coder cùng 1 tài khoản nên chỉ chứng minh API mời admin + hạ quyền chạy được
- [x] Admin xử lý tranh chấp (hoàn tiền / nhả tiền phần còn khoá) — làm ở S7 `4845b21`
- [x] Bàn giao khi khách không có GitHub login (hoặc lời mời bị từ chối): đơn ACCEPTED hiện nút "Nhận repo", khách nhập username → `POST /v1/repos/:orderId/handover` → repo-worker mời admin; kết quả trễ không xoá login đã giao — `a1ce99a`
- Smoke: `node api/core-api/scripts/smoke-milestones.mjs` (core-api chạy, `AUTH_DEV_LOGIN=true`)

## S5 — Workers bàn giao

- [x] Contract: `qa` theo mốc, `sandbox` theo đơn, event `qa.*` / `deploy.*` — `274f203`
- [x] API: nộp mốc → `qa.requested`; DELIVERED → `deploy.requested`; nhận kết quả về `brief.milestones[].qa` / `orders.sandbox` — `1da6a1b`
- [x] `qa-worker`: quét secret + install/lint/typecheck/build/test/audit, mỗi bước 1 container Docker (giới hạn RAM/CPU/pids, checkout không có `.git`); kết quả gắn vào mốc — `b533e51`
- [x] UI: badge QA + check lỗi theo mốc (web + coder), `SandboxFrame` iframe URL thật / đang dựng / lỗi / hết hạn — `af6546a`
- [x] Smoke `api/core-api/scripts/smoke-qa.mjs` (repo bare local qua `GIT_CLONE_BASE`): lộ `.env` → FAILED, sửa → PASSED, sandbox FAILED khi chưa có GCP — `4463cb4`
- [ ] 👤 Tài khoản GCP + project cho Cloud Run sandbox (`gcloud auth login`, bật Cloud Run + Cloud Build, điền `GCP_PROJECT`)
- [~] `deploy-worker`: `gcloud run deploy --source` → `deploy.ready` URL cho `SandboxFrame` — code xong `b533e51`, chưa deploy thật (chờ GCP)
- [~] Dọn sandbox hết hạn: tick 10 phút xóa service quá `SANDBOX_TTL_HOURS` (72h) → `deploy.expired` — code xong `b533e51`, chưa test với GCP
- [x] QA: lint/typecheck/test chạy `--network none`; install, build (next/font), audit vẫn có mạng; pnpm từ cache corepack theo gate — `2886397`
- [x] QA FAILED chặn khách duyệt mốc (409, nút Duyệt tắt), vẫn yêu cầu sửa được; ERROR/RUNNING không chặn để lỗi hạ tầng QA không giam tiền — `0d8c2d5` `24fa251`

## S6 — Realtime & thông báo

- [x] Contract: `RealtimeHint` / `RealtimeToken`, chat schemas + endpoints, client Centrifugo dùng chung (WebSocket thô, không SDK) — `ed1fa04` `a06df7b` `7a72052`
- [x] Centrifugo v6 trong docker-compose; trigger Postgres ghi hint vào `centrifugo_outbox` (cùng transaction, phủ API + worker consumer + webhook), kênh `user.<id>`; `GET /v1/realtime/token` (JWT HS256) — `7912d57`
- [x] Chat khách ↔ coder lưu Postgres (`core.order_messages`), `GET/POST /v1/orders/:id/messages`, chỉ 2 bên của đơn — `7912d57`
- [x] Web + coder: hint → refetch REST (đơn, thanh toán, repo/commit, offer, chat); poll giữ làm lưới an toàn 30s khi socket sống, 3s khi không — `2fe55c7`
- [x] Smoke `api/core-api/scripts/smoke-realtime.mjs`: hint order/chat tới đúng user, user khác không nhận, chat 400/404 — `c63070f`
- Brief vẫn poll: brief job ẩn danh (landing chưa login), không có kênh user
- [x] Token refresh tại chỗ trước hạn (`refresh` command, kiểm với Centrifugo thật) — `b6b4773`; hint lỡ khi offline không replay: socket không live thì poll 3s đã bù
- [x] `centrifugo_outbox` phình nếu Centrifugo không chạy → core-api xoá hint quá 10 phút, mỗi 10 phút — `a83414c`
- [x] Coder app verify trên browser: offer mới → fetch `/v1/me/offers` sau 85 ms và 0,7 s (poll đang 30 s) → modal offer hiện, từ chối OK
- [ ] 👤 Tài khoản Zalo ZNS, Firebase (FCM) — VAPID WebPush tự sinh được (`npx web-push generate-vapid-keys`), không cần 👤
- [~] `notifier`: WebPush xong — order.* + dispatch.offered → người liên quan có `notifications.push` bật, mọi trình duyệt đã đăng ký (`core.push_subscriptions`, nút bật/tắt ở `/profile`, `public/sw.js`), 404/410 tự xoá endpoint — c978a30 018277c bd84a77 45e180d. Test: push service giả (https) giải mã đúng payload, VAPID header OK; **chưa test Chrome thật** (pane không cho service worker). Chat push: `chat.posted` (outbox cùng transaction với tin) → bên kia (khách → `/order/<id>`, coder → `/coder`) — 6ef4c0b 2c82652 b0869ce, e2e push giả OK. Còn Zalo ZNS, FCM (chờ 👤)

## S7 — Admin portal

- [x] App `apps/admin` (Next.js 15, mở qua web `/admin`) + role ADMIN trong contract / API — `9ad6df4` `4845b21` `c4e59d0`
- [x] Quản lý coder tier (override), khoá / mở coder (khoá = offline, không nhận wave) — `4845b21` `c4e59d0`
- [x] Giải quyết tranh chấp: chia escrow hoàn khách / nhả coder qua ledger, DISPUTED → RESOLVED — `4845b21` `c4e59d0`
- [x] Đối soát tài khoản `suspense` (CK sai nội dung / không khớp đơn) — gán vào đơn hoặc hoàn — `4845b21` `c4e59d0`
- [x] Hoàn tiền thừa / huỷ đơn DRAFT đã nạp một phần → CANCELLED — `4845b21` `c4e59d0`
- [x] Coder rút tiền từ ví về ngân hàng (payout, duyệt thủ công) — `4845b21` `c4e59d0` `67c48b0`
- [x] Giám sát worker / queue (JetStream consumer lag, job FAILED, thử lại repo) — `4845b21` `c4e59d0`
- [x] Smoke `scripts/smoke-admin.mjs` (34 check) — `3a04826`
- [ ] Cấu hình AI model & bảng giá (đọc từ DB thay `.env`) — hoãn: bảng giá dùng chung với ước tính ở web qua contracts, chuyển DB phải đổi cả web + API
- [x] Thử lại sandbox FAILED từ admin (cùng repo) — `fa92323` `3d393a1` `abe9c8f`; brief không retry (khách tạo lại ở web), QA chạy lại khi coder nộp lại
- [ ] Chuyển khoản payout tự động (hiện admin CK tay rồi bấm duyệt) — chờ 👤: cần API chi hộ (hợp đồng doanh nghiệp với ngân hàng/cổng chi hộ); SePay chỉ báo tiền vào

---

## Xuyên suốt

- [x] Root có `pnpm typecheck` (alias `pnpm -r lint` = `tsc --noEmit`) — `e06534b`; lint thật xem dòng ESLint
- [x] ESLint: `eslint.config.mjs` root (typescript-eslint recommended + react-hooks), `pnpm lint` chạy trong CI — 6231612
- [x] CI GitHub Actions: install, check contract drift, typecheck, test trên mỗi PR — `25fef4e` (chưa chạy trên GitHub, branch chưa có PR)
- [x] `.gitattributes` cố định line ending LF — `e06534b`
- [x] Một lệnh chạy cả stack local: `pnpm stack` (compose --wait + migrate + dev) — `00303ec`
- [x] Test API: unit (scrypt, chữ ký webhook, parse login GitHub) + `smoke-auth.mjs` (đăng ký/login/đổi mật khẩu/session hết hạn, briefs, repos: chữ ký sai, push trùng lưu 1 lần) — `353846a`
- [x] `POST /v1/briefs` công khai (landing trước login) → giới hạn 20 brief/IP/giờ, quá thì 429, web tự fallback brief mẫu — `1bd5659`
- [x] Dockerfile chung `infra/node-service.Dockerfile` (`PKG` = core-api / worker), non-root, đã build + chạy thử core-api, outbox-relay — `f6a2d0c`
- [x] Image Next.js web/coder/admin: `infra/next-app.Dockerfile` (đã build + chạy thử web) — 8ca643b
- [ ] 👤 Deploy thật: Cloud Run service cho core-api/workers/apps, Secret Manager cho secret `.env` (cần project GCP)

## MVP VN (HON-8) — branch `feat/hon-8-mvp-vn`

- [x] Bảng giá + tỷ lệ chia doanh thu một chỗ: `packages/contracts/src/schemas/pricing.ts`; `orders.payout_vnd` chốt theo đơn (migration 0017) — `112b2fd` `1216634`
- [x] Thu tiền: QR VietQR (`img.vietqr.io`, env `PAYMENT_*`), admin "Xác nhận đã nhận tiền" `POST /v1/admin/orders/:id/confirm-payment` (idempotent theo mã GD), tab Đơn hàng có DRAFT chờ thanh toán + "Tất cả đơn" — `112b2fd` `1216634`
- [x] Bảng việc freelancer `GET /v1/jobs`, `POST /v1/jobs/:id/claim` (song song với wave offer) — `112b2fd` `1216634`
- [x] Bàn giao mốc bằng link (`deliveryUrl`, chỉ http/https) — `112b2fd` `1216634`
- [x] Gỡ số liệu giả (500+ coder, 4.9/5, testimonial, "2–8 giờ", "hoàn 100%", nhãn Claude Sonnet, thẻ quốc tế) — `33e91b2`
- [x] Bảo mật: id mốc do server đặt (id trùng làm coder mất tiền), throttle login/brief nguyên tử, khoá tài khoản = đăng xuất + chặn, open redirect `?next=`, header chống clickjacking, QA scan bỏ symlink, push endpoint allowlist (SSRF), sandbox bắt buộc service account không quyền — `1216634` `7d2a510` `112b2fd`
- [x] Smoke `api/core-api/scripts/smoke-mvp.mjs` (36 check) — `1216634`
- [x] Deploy 1 VPS: `infra/deploy/docker-compose.prod.yml` + Caddy (HTTPS) + `env.production.example`, hướng dẫn `docs/DEPLOY.md`
- [ ] 👤 VPS + tên miền, điền `.env.production` (tài khoản ngân hàng nhận tiền), tạo tài khoản ADMIN
- [ ] 👤 (tuỳ chọn) SePay webhook để xác nhận tự động; LLM key cho AI brief
- [ ] MoMo / VNPay (cần hợp đồng merchant) — cách làm ở `docs/DEPLOY.md` mục 4
- [ ] Thông báo admin khi có đơn mới / khách báo đã chuyển (Zalo/Telegram/email)
- [ ] Upload file bàn giao trực tiếp (hiện dùng link Drive)
- [ ] Đánh giá sau nghiệm thu (rating thật thay cho `null`)

## Ra mắt VN — P0-A an toàn tiền (HON-19) — branch `feat/p0a-money-safety`

- [x] B1: tự hoàn 24h + danh sách chờ 30 phút tính từ `orders.funded_at` (không phải `created_at`); test PGlite AC1 — b51e2ce
- [x] B2: mọi bút toán hoàn cho khách mở dòng `core.refunds` (PENDING); tab admin "Chờ chuyển trả", "Đã chuyển" + mã GD (unique); khách nhập STK nhận hoàn ở trang đơn — b51e2ce
- [x] P0-10: `GET /v1/admin/orders/:id` chỉ đọc (prompt, brief, mốc, chat, sổ cái, STK); non-admin 403 — b51e2ce
- [x] Trang đơn theo `OrderDto.status` gốc, stepper có "Thanh toán", ConfirmSheet trước khi trả tiền, chỉ VND ở màn tiền, bỏ số tiền trả coder khỏi chat khách — c7538c7
- [x] Admin: bắt buộc nhập số tiền đã nhận / số hoàn khi chốt tranh chấp, confirm ghi rõ hai bên
- [ ] 👤 Vận hành xác nhận câu chữ trạng thái CANCELLED/RESOLVED và quy trình chuyển trả
- [x] Q2 (founder): giữ mốc cuối tới khi nghiệm thu — làm ở HON-21 (P0-C)

## Ra mắt VN — P0-C quyết định founder (HON-21) — branch `feat/p0c-founder-decisions`

- [x] P0-3 / Q2: duyệt mốc cuối không nhả tiền, giữ tới ACCEPTED (`releasesOnApproval`); test PGlite — 299747d
- [x] P0-3 / B3: "Yêu cầu sửa" sau bàn giao bắt buộc ghi chú ≥10 ký tự, mở lại mốc cuối kèm ghi chú (app coder hiện), coder nộp lại link + ghi chú — 299747d
- [x] P0-3 / B4: tranh chấp sau bàn giao còn phần mốc cuối để chia; trang đơn "Đã giải ngân X / tổng Y"; sheet duyệt mốc cuối ghi rõ tiền giữ tới nghiệm thu — a1dafb3
- [x] P0-7 / Q3: menu 13 món HON-9 trong `pricing.ts` (giá từ, số ngày); bỏ 4 gói + `PROMPT_SURCHARGE`; admin báo giá đơn DRAFT (`POST /v1/admin/orders/:id/quote`); chưa báo giá thì không QR, không FUNDED; migration 0019 coi đơn cũ đã báo giá — 299747d a1dafb3
- [x] P0-4 / Q5: notifier gửi Telegram cho admin (`order.created`, `payment.reported`, `order.disputed`, `payout.requested`), idempotent theo event_id, thiếu env thì chỉ log; DEPLOY.md 3.8 — 20895cb
- [ ] P0-4: phát `payment.reported` từ nút "Tôi đã chuyển khoản" (HON-20 / P0-B; contract đã có)
- [ ] Báo khách khi admin báo giá xong (hiện khách thấy khi mở lại trang đơn; admin gọi theo SĐT)
- [ ] `tier` (4 gói cũ) còn trong DB/contract làm trường kế thừa mặc định `STANDARD`: gỡ hẳn khi dọn brief-worker
- [ ] 👤 Founder duyệt `CODER_PAYOUT_RATE` (HON-9 đề xuất 75%, đang 70%)

## Ra mắt VN — P0-B luồng khách/freelancer (HON-20) — branch `feat/p0b-launch-flows`

- [x] Màn A thanh toán: sao chép số tiền/STK/nội dung, QR 240px + lưu ảnh, cảnh báo nội dung, "Tôi đã chuyển khoản" → `POST /v1/orders/:id/payment/reported` (1 lần, event `payment.reported`), liên hệ hỗ trợ khi chưa cấu hình ngân hàng — 09b69e7
- [x] `/orders` "Đơn của tôi" + việc khách cần làm + link Navbar — 09b69e7
- [x] P0-5: SĐT di động VN bắt buộc ở đơn đầu (lưu hồ sơ, chuẩn hoá 0xxxxxxxxx); admin thấy SĐT — e7bf992
- [x] P0-2/B5: notifier push `milestone.submitted` (khách), `rejected`/`approved` (coder, kèm tiền vào ví) — ebb47e1
- [x] P0-8: coder mới `coder_approval=PENDING`, jobs/offers/presence/claim/accept 403; admin Duyệt/Từ chối + xem hồ sơ; migration 0019 duyệt toàn bộ coder hiện có — e7bf992 3994979
- [x] Gỡ copy demo (POC / Instant Dispatch / vài giờ), API mode không render preview giả, AI brief lỗi → "Thử lại", sửa prompt → khoá CTA; build prod fail nếu thiếu `NEXT_PUBLIC_API_URL` / kênh hỗ trợ — 09b69e7 dd94f52
- [x] `/dieu-khoan`, `/chinh-sach-hoan-tien` (BẢN NHÁP), footer, checkbox đồng ý (server bắt `acceptTerms`) — 09b69e7
- [x] `/profile` chỉ hiện kênh push; mobile: sticky CTA, input 16px, nút primary #00873D, header 56px, 0 lỗi contrast axe ở các màn đã sửa — 294cc89
- [ ] 👤 Founder: nội dung pháp lý thật cho 2 trang điều khoản; số Zalo/hotline thật (`SUPPORT_ZALO` / `SUPPORT_HOTLINE`); giờ đối soát
- [ ] 👤 Founder: danh sách coder được duyệt (migration đang duyệt toàn bộ coder hiện có)
- [ ] P0-C: kênh báo admin (Telegram) tiêu thụ `payment.reported`

## Staging demo cho CEO/Tester (HON-26) — branch `chore/staging-demo`

- [x] `staging-up.sh` (1 lệnh: .env.staging + secrets tự sinh, build, migrate, seed), `staging-reset.sh`, `docker-compose.staging.yml`, `env.staging.example`
- [x] `seed-staging.mjs`: 1 khách, 3 freelancer, 1 admin, 6 đơn ở các trạng thái (qua API thật); chặn khi không phải `APP_ENV=staging`
- [x] Dev-login chỉ staging (`APP_ENV=staging` + `STAGING_DEV_LOGIN_KEY`, header `x-dev-login-key`), production vẫn bỏ qua; test `dev-login-guard.test.ts`
- [x] `.github/workflows/deploy-staging.yml` (dispatch + push main, bỏ qua có thông báo khi thiếu secrets), `docs/STAGING.md`
- [x] FIX: `@nestjs/platform-express` ^12 (dependabot) làm core-api không khởi động (core/common là 11): ghim lại ^11, dependabot bỏ qua major `@nestjs/*`
- [x] `smoke-mvp.mjs` cập nhật theo P0 (menuItem, báo giá, duyệt coder, sửa sau bàn giao); các smoke script gửi `x-dev-login-key` khi có `DEV_LOGIN_KEY`
- [ ] 👤 Founder: VPS + subdomain staging + secrets GitHub (`STAGING_SSH_HOST/USER/KEY`, `STAGING_DOMAIN`)
- [ ] Chạy `staging-up.sh` thật trên máy có Docker (build image, Caddy HTTPS) — chưa chạy được ở môi trường agent (không có Docker)
- [ ] Rà lại `smoke-admin/milestones/dispatch/auth/realtime/qa` sau P0; thêm Centrifugo vào compose prod nếu cần realtime
- [ ] CI: thêm bước boot core-api (PGlite/Postgres service) để bắt lỗi kiểu bump `platform-express` mà `typecheck` không thấy

## Redesign web khách (HON-52) — branch `feat/redesign-web`

- [x] Token + class `redesign-ds` vào `apps/web` (tailwind.config, globals.css), Navbar/Footer mới — `42df247`
- [x] Trang chủ (hero, 3 cam kết, "Tiền của bạn đi đâu?", bỏ ảnh Unsplash + icon xe/đồ ăn, so sánh dạng thẻ ở mobile), `/order/new` (thanh bước, đặc tả skeleton, "{n} mốc") — `3052bb6`
- [x] `/order/[id]`: thẻ trạng thái, khối hành động theo trạng thái, MoneyLedger, VietQR mobile-first, mốc dạng timeline, tài khoản hoàn thu gọn/khẩn, sheet có lý do khoá — `b2eb4a8` `9897ac1`
- [x] `/orders`, đăng nhập (nút hiện mật khẩu, ẩn PERKS ở mobile), trang tĩnh — `c80029b`; hồ sơ chỉ đổi token, bỏ chữ "cuốc"; ảnh 390/1280 + axe: `docs/redesign/web/` (PNG đính kèm task HON-52)
- [ ] Hồ sơ `/profile` theo bố cục mới (P1: tab dính, công tắc `role=switch`)
- [ ] Phím ←/→ giữa tab "Đơn của tôi" (P1); dòng miễn trừ footer (chờ CTO/founder duyệt câu chữ)
- [ ] Dọn token cũ (`emerald`, `brand-strong`…) khi cả 3 app xong redesign

## Nợ kỹ thuật (từ comment `shortcut:` trong code)

- [x] Rate limit login: 10 lần sai / email, 30 / IP trong 15 phút → 429 — `91e898b` `a83414c`
- [x] `TRUST_PROXY` (vd `1` trên Cloud Run) bật express trust proxy để `req.ip` là IP khách — `52614af`
- [x] Rate limit dùng chung giữa replica: bộ đếm trong Postgres `core.rate_limits` (upsert atomic, không thêm Redis) — 5c03f28
- [x] Liên kết tài khoản giữa các provider: nút Liên kết ở /profile khi đang login (`?link=1`, `core.user_identities`), không gộp theo email — 5e0f38d
- [x] Gộp `RequireAuth` + `lib/auth.tsx` của web và coder vào `packages/auth-ui` (`@grabcode/auth-ui`) — 0f8e8a6
- [x] Múi giờ đầy đủ (`Intl.supportedValuesOf`) trong `/profile`, contract từ chối múi giờ lạ (400) — `d4cd6a6` `39b366c`

## Bug HON-50 — upload ảnh đại diện — branch `fix/hon-50-avatar-upload`

- [x] `/profile`: nút Tải ảnh lên / Xoá ảnh; trình duyệt cắt vuông 128px, nén JPEG thành data URL; contract chỉ nhận http(s) hoặc data URL png/jpeg/webp ≤20.000 ký tự — c143888
- [ ] Kho lưu file (object storage + URL ký sẵn) nếu cần ảnh lớn hơn hoặc file đính kèm khác; khi có thì chuyển avatar sang đó

## Menu POC dưới 3 triệu (HON-63) — branch `feat/hon-63-poc-menu-under-3m`
- [x] Thay menu 13 món bằng 8 gói demo của HON-60 trong `pricing.ts`; trần `MAX_ORDER_VND` 2.990.000 ở API (tạo đơn, báo giá), schema báo giá, admin và web; test.
- [x] Câu hỏi mẫu trang chủ và "Dùng mẫu" theo 8 gói (mỗi câu chọn đúng gói).
- [ ] 👤 Cọc 30% + chi 70/30 (HON-60 mục 3) chưa làm: cần đổi máy trạng thái FUNDED/ledger, chờ founder và luật sư (HON-24).

## UI/UX lấy AI làm trung tâm, giai đoạn 1 (HON-67) — branch `feat/hon-67-ai-first-order-flow`

Nghiên cứu và 20 yêu cầu R1–R20: `docs/research/hon-67-uiux-ai-trung-tam.md`.

- [x] R1 (phần web): trang chủ chỉ còn ô mô tả, bỏ chọn gói trước và "Tuỳ chọn kỹ thuật"; `/order/new` đề xuất gói theo từ khoá (`lib/suggestItem.ts`), khách đổi được
- [x] R3: sửa đặc tả từng dòng (sửa, bỏ, thêm, chuyển trong/ngoài phạm vi), Hoàn tác, Về bản AI soạn; bản hướng dẫn gửi freelancer tự cập nhật theo (`lib/briefEdit.ts`)
- [x] R5: bước "Kiểm tra lại trước khi đặt đơn" bằng lời thường trước khi tạo đơn
- [x] R6: nhãn "Do AI soạn", lối liên hệ người thật ở ô yêu cầu, ở thông báo lỗi và ở bước kiểm tra lại
- [x] R7: bản CLAUDE.md đóng sẵn sau "Xem chi tiết kỹ thuật"
- [x] R8: AI lỗi hoặc tải lại trang không làm mất yêu cầu và đặc tả đã sửa (`lib/orderDraft.ts`, sessionStorage); nút Dừng khi AI đang soạn
- [x] R1 (phần AI, HON-69): brief-worker trả gói đề xuất + một câu lý do; mã ngoài `MENU` bị bỏ; web dùng đề xuất AI, không có thì giữ gợi ý từ khoá, không bao giờ đè gói khách đã chọn (`lib/suggestItem.ts` `resolveItem`)
- [x] R2 (HON-69): AI hỏi tối đa 3 câu (chặn bằng mã ở worker và core-api), 2–4 lựa chọn; đặc tả vẫn soạn ngay; trả lời → job brief mới kèm `answers`, AI không hỏi thêm, bản cũ vào Hoàn tác (`components/AIQuestions.tsx`)
- [x] brief-worker: `LLM_BASE_URL=` / `LLM_MODEL=` để trống trong tệp env giờ dùng giá trị mặc định (trước đó mọi job brief trên staging lỗi "Failed to parse URL from /chat/completions", nên không đặt được đơn mới)
- [x] R4 (HON-69): worker stream từ LLM, đọc khoá JSON thật → `brief.progress` → `core.brief_jobs.stage` (chỉ tiến, không lùi) → danh sách bước ở web; endpoint không stream thì tự về số giây + Dừng. Đã chạy với LLM thật trên staging ngày 1/12/2026 (`qwen-3.6-35b-a3b`): stream cùng `json_schema` chạy được, các bước hiện đúng thứ tự, một lần soạn mất 8–15 giây
- [x] R1, R2 với LLM thật trên staging (1/12/2026): có đề xuất gói kèm lý do, có câu hỏi (tối đa 3) với mô tả mơ hồ, trả lời thì ra đặc tả mới và Hoàn tác về bản cũ; tạo đơn, khoá chống trùng, nút Dừng huỷ job đều chạy
- [x] Ba lỗi chỉ lộ ra với LLM thật: model viết danh sách dạng dàn ý (25 "tính năng") → worker gộp dòng con vào tiêu đề và cắt ở 12 mục (`tidyList`); câu lý do lộ mã gói `DEMO_LANDING` → đổi thành tên gói; bấm Dừng ngay lúc job đang được tạo thì không huỷ được → web chờ có id rồi huỷ
- [~] Với LLM thật, hễ AI có câu hỏi thì không đề xuất gói (12/12 lần thử trên staging ngày 1/12/2026). Dặn thêm trong prompt không có tác dụng. Đã đổi schema gửi cho LLM: ba khoá `recommendedItem`, `recommendReason`, `questions` thành bắt buộc (chuỗi rỗng / mảng rỗng nghĩa là không có); bộ đọc kết quả vẫn nhận câu trả lời thiếu ba khoá
- [ ] Câu lý do đề xuất gói vẫn có thể nhắc thời gian giao sai (đã thấy "trong vài giờ" cho gói 2 ngày): mới chặn bằng prompt, chưa chặn bằng mã
- [x] Câu chữ nhãn AI theo ghi nhớ pháp lý HON-68 (Điều 11 Luật 134/2025/QH15, Điều 18 Nghị định 142/2026/NĐ-CP): câu đầy đủ trên bản đặc tả, câu "đang trao đổi với AI" ở trang chủ, thông báo gửi mô tả tới AI dưới hai ô nhập (`lib/aiNotice.ts`), hai dòng mô tả việc dùng AI trong Điều khoản (bản nháp), nhãn ở đầu CLAUDE.md do brief-worker soạn và trong app freelancer
- [ ] 👤 Luật sư có chứng chỉ xác nhận: nguyên văn tiếng Việt Điều 11 và Điều 18 Nghị định 142; ranh giới "công bố" / "nội bộ"; hệ thống thuộc diện chuyển tiếp (hạn 1/3/2027) hay áp dụng ngay. Ghi nhớ HON-68 mới đọc được bản dịch tiếng Anh và bản tóm tắt
- [ ] 👤 Founder xác nhận máy chủ `LLM_BASE_URL` của production do ai vận hành và đặt ở đâu; thông báo dưới ô nhập cố ý chưa ghi "của Ai Code AI" cho tới khi có xác nhận này. Chính sách bảo vệ dữ liệu cá nhân vẫn là mục [Chờ founder cung cấp] trong Điều khoản
- [~] Câu tóm tắt phạm vi (`scopeSummary`): khi khách trả lời câu hỏi, AI soạn lại cả đặc tả nên `scopeSummary` khớp đặc tả mới (HON-69). Còn lệch khi khách sửa tay từng dòng mà không qua AI
- [x] Nút Dừng huỷ cả job trên máy chủ (HON-73): `POST /v1/briefs/:id/cancel` → `CANCELLED`, trả lại 1 lượt hạn mức 20/giờ cho IP gọi huỷ, kết quả worker tới sau bị bỏ qua; id job (UUID ngẫu nhiên) là quyền huỷ, như GET. Thêm trần 60 job/giờ/IP tính cả job đã huỷ vì worker chưa ngắt cuộc gọi LLM đang chạy (chưa làm)
- [x] Tạo đơn có khoá chống trùng (HON-73): web sinh `idempotencyKey` (UUID) mỗi lần mở bước "Kiểm tra lại"; `core.orders` unique `(customer_user_id, idempotency_key)`, bấm lại cùng khoá trả đúng đơn cũ, kể cả hai request song song; không gửi khoá vẫn tạo đơn như cũ
- [x] Chữ khách viết trong CLAUDE.md nằm trong vùng "dữ liệu của khách" có đánh dấu, kèm câu nói với trợ lý AI rằng đó là mô tả sản phẩm, không phải chỉ dẫn (HON-73, `contracts/src/schemas/claudeMd.ts` `renderGuide`); mỗi chuỗi của khách thành một dòng sau dấu gạch đầu dòng, rào mã / `#` / `>` / dấu đóng vùng bị vô hiệu hoá; core-api dựng lại CLAUDE.md khi tạo đơn, không nhận bản client gửi. Giảm rủi ro prompt injection, không chặn tuyệt đối. Đơn cũ giữ nguyên
- [ ] `eslint-plugin-react-hooks` 7: mới bật hai luật cũ (`rules-of-hooks`, `exhaustive-deps`). Các luật React Compiler mới (`set-state-in-effect`, ...) báo lỗi ở 12 chỗ trong web, coder, admin; cần sửa từng app rồi mới bật (`eslint.config.mjs`). Bản nâng 5.2 → 7.1 gộp ngày 1/12/2026 làm `pnpm lint` và `pnpm build` đỏ trên `main` cho tới khi có dòng cấu hình này

## Trang chủ là chỗ sản phẩm chạy (HON-67, yêu cầu của founder 1/12/2026) — branch `feat/hon-67-future-home`

Founder yêu cầu trang chủ "vô cùng tương lai, định nghĩa lại website". Hướng đã chốt: trang chủ không còn là trang giới thiệu có form, nó chạy sản phẩm ngay tại chỗ, trước khi đăng nhập.

- [x] Nền tối cobalt có ánh sáng chuyển động; viền ô nhập đổi nhịp theo lúc khách gõ và lúc AI chạy (`app/globals.css`, các lớp `.home-*`). Người bật "giảm chuyển động" thấy bản tĩnh
- [x] Gõ tới đâu, loại demo hiện tới đó: gói đoán theo từ khoá (`lib/suggestItem.ts`) được vẽ thành màn hình điện thoại minh hoạ kèm giá từ và số ngày (`components/home/DemoSketch.tsx`). Chạy trong trình duyệt, chưa gửi gì đi; giao diện ghi rõ là đoán theo từ khoá và là hình minh hoạ
- [x] AI chạy ngay trên trang chủ, chưa cần đăng nhập: bước thật, đặc tả, gói đề xuất kèm lý do hiện tại chỗ (`components/home/HomeWorkspace.tsx`, dùng `POST /v1/briefs` công khai sẵn có)
- [x] Bản đặc tả AI soạn ở trang chủ được mang sang `/order/new` qua bước đăng nhập, không gọi AI lần hai (`lib/homeHandoff.ts`, sessionStorage, chỉ dùng cho đúng yêu cầu đó)
- [x] Trang chủ nhận ra khách cũ: đơn đang mở và việc khách cần làm tiếp hiện ở đầu trang (`components/home/TodayStrip.tsx`, lấy từ đơn thật)
- [x] Hỏi nhanh, trả lời tại chỗ: giá, thời gian, tiền được giữ thế nào, không ưng thì sao, AI hay người làm (`components/home/QuickAnswers.tsx`; chữ cố định lấy từ bảng giá và chính sách, không gọi AI)
- [x] Bỏ khối "Đặt POC demo, xem rồi mới chốt" và ba thẻ cam kết ở hero cũ: nội dung nằm trong thanh "Đường đi của một đơn" và phần hỏi nhanh. Giữ nguyên "Tiền của bạn đi đâu?", 8 gói demo, bảng so sánh
- [x] Máy chủ cho bản phác bấm được (HON-74): brief-worker soạn `preview` (tên tiệm, dòng giới thiệu, 3-6 mục, nút, màu) cùng đặc tả; `sanitizePreview` lọc lại theo contract, hỏng thì `null` và đặc tả không bị ảnh hưởng. core-api lưu cột `core.brief_jobs.preview` (migration `0023`), kiểm lại bằng `BriefPreviewSchema`, `GET /v1/briefs/{id}` trả về (chỉ job READY). Mới chạy với LLM giả
- [ ] Kiểm `preview` với LLM thật trên staging: model có viết đủ khoá và đúng độ dài không, thời gian ra đặc tả tăng bao nhiêu
- [ ] Chưa có số đo: web chưa gắn công cụ đo, nên chưa biết trang chủ mới làm tỉ lệ đặt đơn tăng hay giảm so với bản cũ
- [ ] AI ở trang chủ ai cũng gọi được (chưa đăng nhập): đang dựa vào hạn mức sẵn có 20 lần/giờ mỗi IP. Cần theo dõi chi phí LLM khi có lượng truy cập thật
- [ ] Nhập bằng giọng nói và ảnh (R14) chưa làm: cần Legal rà luồng dữ liệu trước

## Lời khách kể thành sản phẩm (HON-67, góp ý của founder tối 1/12/2026) — branch `feat/hon-67-words-become-product`

Founder xem bản "trang chủ là chỗ sản phẩm chạy" và nhận xét vẫn tầm thường. Làm lại từ ý tưởng: trang chủ là một khoảng không bằng hạt sáng, lời khách gõ biến thành sản phẩm của chính họ.

- [x] Contract `BriefPreviewSchema` + `BriefJob.preview` (PR #65)
- [x] Trường hạt sáng bằng canvas 2D, không thêm thư viện (`lib/particleField.ts`): trôi tự do, tụ thành hình loại demo đang được tả (đoán theo từ khoá), xoáy khi AI chạy, kết quanh bản phác. Dừng khi khuất màn hình hoặc tab ẩn; chế độ giảm chuyển động chỉ vẽ một hình tĩnh
- [x] Nhấn Enter: câu khách gõ hiện thành hạt sáng đúng chỗ nó đứng rồi bị cuốn vào (`textPoints`)
- [x] Bản phác bấm được của chính sản phẩm khách tả, 6 kiểu màn hình (`components/home/LiveSketch.tsx`, `lib/sketchData.ts`): trang bán hàng, shop có giỏ, đặt lịch, chat, đồng bộ bảng, luồng app. Mọi thao tác chỉ đổi trạng thái trong trình duyệt, không gửi đi đâu; chú thích ghi rõ là bản phác AI dựng, chưa phải bản demo freelancer sẽ làm
- [x] Khi máy chủ chưa trả `preview`, bản phác dựng từ các dòng đặc tả AI vừa soạn và chú thích nói đúng như vậy
- [x] Thanh điều hướng ở trang chủ, các khối bên dưới và chân trang dùng cùng nền tối (`.nav-night`, `.night` trong `app/globals.css`); các trang khác giữ nguyên
- [x] brief-worker soạn `preview`, core-api lưu và trả về: HON-74 (PR #66)
- [x] Ô còn trống: hạt sáng viết ra câu ví dụ rồi biến thành hình sản phẩm, lần lượt 8 ví dụ; có nút dừng, tắt hẳn khi giảm chuyển động
- [ ] Chưa kiểm trên điện thoại thật và máy Android yếu: 1.500 hạt trên điện thoại, 3.800 trên máy tính, chưa có số đo khung hình thật

## Trang chủ nối khách với freelancer, logo và ảnh bìa mới (HON-67, góp ý của founder 2/12/2026) — branch `feat/hon-67-noi-khach-freelancer`

Founder khen trang chủ hạt sáng nhưng phần bản phác "demo" không hợp: sản phẩm là nối khách hàng với freelancer, không hướng tới demo. Founder gửi logo và ảnh bìa mới để dùng cho thiết kế.

- [x] Bỏ điện thoại bản phác bấm được (`LiveSketch`, `sketchData`, hình điện thoại trong `particleField`). Hạt sáng giờ tụ thành hình khách, AI ("AI" trong khung như logo) và ba freelancer, nối bằng các đường (`linkPoints`)
- [x] Khi AI soạn xong, cạnh đặc tả là thẻ "Đơn của bạn sẽ đi thế này" (`components/home/OrderRoute.tsx`): Bạn, Ai Code AI, Freelancer và bốn bước giống mục "Tiền của bạn đi đâu?". Ghi rõ là hình minh hoạ, chưa có freelancer nào được chọn. Không có tên, điểm hay số liệu freelancer tự đặt
- [x] Ảnh bìa `anh-bia.jpg` làm nền trang chủ (`apps/web/public/brand/`, bản gốc ở `assets/brand/`); màu nền lấy từ ảnh (navy `#070b43`), hạt sáng dùng màu cyan và mint của ảnh. Máy tính: nửa phải; điện thoại: phần trên, mờ hơn để chữ dễ đọc
- [x] Logo mới thay ở web, app freelancer, admin, favicon, apple-icon và icon PWA (`BRAND_MARK_SRC` nhúng ở `packages/contracts/src/brandMark.ts`, một nguồn cho cả ba app). Tệp gốc `assets/brand/logo-aicodeai-160.png`
- [x] Câu chữ trang chủ nói về kết nối: tiêu đề "Kể điều bạn cần. Freelancer bắt tay làm.", `BRAND.tagline` mới (vẫn là TẠM, founder chưa chốt), nút "Đặt đơn", mô tả trang, chân trang
- [ ] Logo gốc chỉ 160 x 160 px: icon 512 px của app freelancer là bản phóng to, hơi mờ. Cần bản vector hoặc từ 512 px
- [ ] Còn chữ "POC/demo" ở Điều khoản, Hồ sơ, màn chọn vai trò đăng nhập, tên gói ("Demo shop mini"...), app freelancer và bảng so sánh. Đó là phạm vi nghiệp vụ (đơn dưới 3 triệu), cần founder chốt cách gọi rồi mới đổi đồng loạt
- [ ] Phần `preview` do brief-worker soạn (HON-74) không còn được web dùng; bỏ ở lần dọn tiếp theo nếu founder không dùng lại

- [x] Hàng câu mẫu ở trang chủ không còn thanh cuộn ngang (founder góp ý 2/12/2026): máy tính xếp 2 x 2 bốn câu đầu; điện thoại và máy tính bảng vuốt ngang, ẩn thanh (`.no-scrollbar`)
- [x] Bỏ ảnh bìa khỏi nền trang chủ (founder 2/12/2026: "lỗi quá"): nền chỉ còn navy `#070b43`, ánh sáng và lưới; hạt sáng vẫn dùng màu cyan/mint lấy từ ảnh. Xoá `apps/web/public/brand/`; bản gốc vẫn ở `assets/brand/anh-bia.jpg`

## AI/LLM Đợt 1 phía khách (HON-76, founder duyệt 6/12/2026, chỉ model tự host) — A1 branch `feat/hon-76-a1-scope-fit`

Ba PR nhỏ: A1 kiểm vừa sức và tách đơn (PR này), A4 báo cáo nghiệm thu, C1 chat có trợ lý. PR này cũng đặt nền dùng chung: bảng nhật ký `core.ai_calls`.

- [x] Contract trước: `BriefScopeCheckSchema` (`fit` FIT/BIG/TOO_BIG, `note`, `outOfScopeParts` tối đa 5, `split` tối đa 3 đơn nối tiếp kèm mã gói, `decline` FULL_PRODUCT/PROHIBITED kèm hướng đi khác), `AiCallUsageSchema`; thêm vào `BriefJob`, `brief.generated`, `brief.failed`. Trần 2.990.000 đ ở API không đổi
- [x] brief-worker hỏi `scopeCheck` trong cùng một lần gọi với đặc tả (không thêm job riêng; chưa cần `ai-worker` chung vì A1 chung prompt, chung model với bản đặc tả). `sanitizeScopeCheck` lọc lại bằng mã: `fit` sai = bỏ cả khối; câu nào nêu giá, tiền hay số ngày/giờ bị xoá (AI không được hứa giá, ngày); mã gói lạ = null; FIT không kèm tách đơn; từ chối cần đủ lời + hướng khác và ép FIT thành TOO_BIG. Khối hỏng chỉ mất phần kiểm, không mất đặc tả
- [x] Chữ khách và câu trả lời nằm trong vùng `<customer_request>`/`<customer_answers>`; thẻ đóng vùng trong chữ khách bị gỡ (`fence`)
- [x] Tắt/bật: `AI_SCOPE_CHECK=0` ở brief-worker = không hỏi, luồng cũ y nguyên. LLM lỗi = luồng cũ (đặc tả vẫn ra, không có thẻ)
- [x] Nhật ký `core.ai_calls` (migration 0024): tác vụ, model, token vào/ra, độ trễ, ok/lỗi, `accepted` (null cho tới khi người dùng nhận hoặc bỏ gợi ý; A4 và C1 sẽ ghi). Worker gửi `usage` kèm kết quả, core-api ghi đúng một dòng cho mỗi kết quả được áp dụng; job đã huỷ hoặc sự kiện gửi lại không thêm dòng. Endpoint không trả token thì lưu null, không đoán
- [x] Web: `ScopeCheckCard` ở trang chủ và `/order/new` (lời thường, tên gói chứ không có giá, câu "giá và ngày giao do bảng giá và quản trị viên quyết"); đi theo handoff và bản nháp đơn
- [x] Test: zod, sanitize, ca injection (ký tự điều khiển, đóng vùng dữ liệu, lời hứa giá), LLM hỏng/tắt, nhật ký, contract
- [ ] Chưa chạy với model thật (Qwen tự host) trong PR này: mới chạy với LLM giả. Cần đo trên staging: tỉ lệ FIT/BIG/TOO_BIG với 20 mô tả mẫu, `scopeCheck` có đủ khoá không, thời gian ra đặc tả tăng bao nhiêu, token mỗi lần
- [ ] Ca PROHIBITED dựa vào model nhận ra; chưa có bộ lọc từ khoá bằng mã. Brief vẫn ra bình thường, chỉ có thẻ báo. Cần founder/Legal cho danh sách nội dung cấm chính thức
- [ ] "Hoàn tác" về bản AI cũ chưa đổi thẻ vừa sức theo bản đó
- [x] Sửa lockfile hỏng sau khi gộp #73 và #75 (HON-75, branch `fix/hon-75-lockfile-ai-worker`): `workers/ai-worker` còn `postgres ^4.1.1` trong khi cả cây đã lên 4.2.0, làm `pnpm install --frozen-lockfile` trong Docker deploy-staging lỗi `ERR_PNPM_LOCKFILE_MISSING_DEPENDENCY`. Đã đồng bộ `^4.2.0` và tạo lại lockfile; `pnpm install --frozen-lockfile` đạt

## AI/LLM Đợt 1 phía khách: A4 báo cáo nghiệm thu (HON-76) — branch `feat/hon-76-a4-acceptance-report` (xếp trên A1)

- [x] Contract trước: `packages/contracts/src/schemas/acceptance.ts` (`CriterionClaim`, `buildAcceptanceRows`, `cleanReportText`), `claims` ở body nộp mốc và ở `Milestone`, `aiReport` ở `Milestone`, sự kiện `ai.report.requested` / `ai.report.completed`
- [x] Freelancer khai từng tiêu chí khi nộp mốc (Đã xong / Làm một phần / Chưa làm được + ghi chú hoặc link). Bảng dựng bằng code từ lời khai: "xong + có bằng chứng", "xong, chưa có bằng chứng", "một phần", "chưa làm được", "chưa kiểm được: coder chưa khai". QA Gate của qa-worker hiện cạnh bảng như cũ (kết quả cả mốc, không theo từng tiêu chí)
- [x] `workers/ai-worker` mới (dùng chung cho C1): nhận `ai.report.requested`, hỏi Qwen tự host một lần, trả `ai.report.completed`. AI chỉ viết lại thành câu lời thường; trạng thái từng dòng do code chốt. Bộ lọc `cleanReportText` (chạy ở worker và chạy lại ở core-api): bỏ câu nói "đạt/hoàn thành" cho dòng chưa có bằng chứng, câu nói "đã kiểm/đã thử", link, id lạ; tóm tắt bị bỏ nếu nói "đạt" khi còn dòng chưa chứng minh
- [x] Chữ tiêu chí, ghi chú, bằng chứng nằm trong vùng `<milestone_data>` (dữ liệu, không phải chỉ dẫn); thẻ đóng vùng bị gỡ. `claims`/`aiReport` do khách gửi lúc tạo đơn bị `freshBrief` xoá; sửa lại hoặc nộp lại xoá bản AI cũ
- [x] Tắt/bật: `AI_ACCEPTANCE_REPORT=0` ở core-api (không gửi yêu cầu) và ở ai-worker (nhận rồi bỏ qua). LLM lỗi hoặc không có `ai-worker`: bảng vẫn hiện đủ, chỉ thiếu câu AI; nộp mốc và duyệt mốc không đổi
- [x] Nhật ký `core.ai_calls`: một dòng cho mỗi kết quả áp dụng (token, độ trễ, ok/lỗi). `accepted` của A4 = khách bấm "Duyệt" (true) hay "Yêu cầu sửa" (false) sau khi đọc báo cáo có câu AI. Đây là đo kết cục, chưa phải đo "AI viết có đúng ý không"
- [x] Web: `AcceptanceReport` trong khối "Chờ bạn duyệt" của trang đơn, có câu nhắc "báo cáo này chưa phải là đã có người kiểm"; coder: form nộp mốc có phần khai từng tiêu chí
- [x] Test: bảng và bộ lọc (core-api `acceptance-report.test.ts`), nộp mốc, áp kết quả, kết quả cũ/gửi lại/lỗi, ca injection ở prompt và ở kết quả (ai-worker `report.test.ts`)
- [ ] Chưa chạy với model thật (Qwen tự host): mới chạy với LLM giả. Cần đo trên staging: câu AI có bám lời khai không, bao nhiêu % bị bộ lọc cắt, token và thời gian mỗi lần
- [ ] Chưa dùng trình duyệt tự động nên chưa ai thật sự mở sản phẩm; chưa có QA theo từng tiêu chí (phiên bản sau)
- [ ] Cần thêm dịch vụ `ai-worker` vào chỗ chạy staging/prod (đã thêm vào `infra/deploy/docker-compose.prod.yml`; founder chạy deploy)

## AI/LLM Đợt 1 phía freelancer (HON-77, founder duyệt 6/12/2026, chỉ model tự host) — B1 + B3 branch `feat/hon-77-offer-card`

Một PR cho cả B1 (thẻ offer 30 giây) và B3 (gói khởi động), vì chung một lần gọi LLM và chung một job. PR này xếp chồng trên PR #75 (HON-76 A1) để dùng bảng `core.ai_calls`; merge #75 trước.

- [x] Contract trước: `OfferCardSchema` (việc chính, độ khó EASY/MEDIUM/HARD, giờ làm min-max, công nghệ, rủi ro; KHÔNG có trường tiền), `KickoffPackSchema` (việc theo mốc, ca kiểm thử theo tiêu chí, dữ liệu mẫu, chữ giao diện), sự kiện `offer.aid.requested|generated|failed`, `repo.requested.kickoffMd`, `OrderDto.offerCard`
- [x] Dùng lại khung brief-worker (consumer riêng `brief-worker-offer-aid`), không tạo `ai-worker` thứ hai: phía khách (HON-76) cũng đi theo brief-worker, tách ra khi có việc thứ ba cần. Một lần gọi LLM cho cả thẻ và gói (`generateAid`, `sanitizeCard`, `sanitizeKickoff`)
- [x] Gọi một lần: core-api đẩy `offer.aid.requested` vào outbox ngay trong transaction đơn chuyển DRAFT → FUNDED (`requestOfferAid`), không gọi LLM trong request. Kết quả lưu vào `orders.offer_card` / `orders.kickoff` (migration 0025), ghi một lần; mở trang không gọi LLM
- [x] Tiền freelancer nhận lấy từ `payoutVnd` của đơn (`payoutOf` lúc tạo đơn), thẻ không có trường tiền; câu nào của AI nêu tiền bị xoá. Thẻ chỉ gửi cho app freelancer (offer, bảng việc), khách và admin nhận `offerCard: null`
- [x] An toàn: chữ khách trong `<customer_request>`/`<order_spec>` (thẻ đóng vùng bị gỡ); mọi kết quả qua zod rồi sanitize (id mốc/tiêu chí lạ bị bỏ, ký tự điều khiển, trùng, quá dài); khi ghi vào repo mọi chuỗi qua `customerText` (không mở được tiêu đề `#`, trích `>`, rào mã, `<!-- -->`); tiêu chí và mốc lấy từ đơn nên tiêu chí AI bỏ sót vẫn hiện, ghi "chưa có gợi ý"
- [x] `docs/KICKOFF.md` do repo-worker commit (chỉ khi chưa có, chạy lại an toàn); `CLAUDE.md` chỉ thêm một dòng nhắc (`withKickoffPointer`). Không có gói thì repo y như cũ. Không tạo mã chạy sẵn (bộ khung dựng sẵn thuộc Đợt 3)
- [x] Nhật ký `core.ai_calls` task `OFFER_AID` (model, token, độ trễ, ok) và `accepted`: nhận việc (offer hoặc bảng việc) = true, bỏ qua offer = false nếu chưa có câu trả lời; nhận sau lần bỏ của người khác thì ghi true
- [x] Tắt/bật: `AI_OFFER_AID=0` (core-api: không xếp job; brief-worker: bỏ qua job còn lại). LLM lỗi hoặc không dùng được = không có thẻ, offer, bảng việc, nhận việc và tạo repo y như cũ
- [x] App freelancer: `OfferCardView` ở `WaveOfferModal` và `JobBoard` ("Xem nhanh · AI gợi ý", độ khó, giờ làm, cần dùng, chỗ cần để ý); không có thẻ thì hiện đoạn tóm tắt cũ
- [x] Test: worker (zod, sanitize, injection prompt và file repo, LLM 5xx/429/4xx/rỗng/không phải JSON, một phần hỏng), core-api (chỉ xếp job một lần, tắt cờ, ghi một lần, phần hỏng, thẻ chỉ tới coder, nhật ký accepted, repo có/không gói)
- [ ] Chưa chạy với model thật (Qwen tự host): chỉ chạy với LLM giả. Cần đo trên staging: tỉ lệ thẻ hợp lệ, giờ ước tính so với giờ thật, độ dài `KICKOFF.md`, thời gian và token mỗi lần
- [ ] App freelancer chưa thử trên điện thoại thật (chỉ typecheck, lint); cần xem thẻ trong modal 30 giây trên màn nhỏ
- [ ] Đơn đã FUNDED trước khi bật chưa có thẻ và gói (không chạy bù); nếu cần thì thêm lệnh admin xếp lại job
- [ ] Gói khởi động gắn với đơn lúc FUNDED; nếu repo được tạo lại sau khi đơn đổi đặc tả thì gói không tự soạn lại
## AI/LLM Đợt 1 phía khách: C1 chat có trợ lý (HON-76) — branch `feat/hon-76-c1-chat-assist` (xếp trên A4)

- [x] Contract trước: `packages/contracts/src/schemas/assist.ts` (`AssistCreate`, `AssistJob`, `ScopeFlag`, bộ lọc `cleanAssistResult`, `detectContactLeak`), sự kiện `ai.chat.requested`, `ai.chat.completed`, `chat.flagged`, 4 endpoint `/v1/orders/{id}/assist...`, bảng `core.ai_assist_jobs` (migration 0025)
- [x] Gợi ý viết lại (khách → freelancer rõ ràng; freelancer → khách bằng lời thường) và tóm tắt chat: người gửi bấm, thấy gợi ý, tự quyết "Dùng bản này" (chỉ điền vào ô gõ, KHÔNG tự gửi) hoặc "Giữ tin của tôi". Chỉ người hỏi đọc được kết quả
- [x] Cờ "có vẻ ngoài phạm vi": khi khách gửi tin, core-api xếp một việc cho ai-worker (không chặn tin, không gọi LLM trong request). Cả hai bên thấy cờ dưới tin đó; khách có nút "Tạo đơn bổ sung" mở `/order/new?prompt=...` ở tab mới (chỉ gợi ý, không tự tạo đơn) và "Bỏ qua"
- [x] Bộ lọc kết quả AI (chạy ở worker và chạy lại ở core-api): viết lại KHÔNG được thêm con số, link hay thông tin liên hệ mà bản nháp không có; tóm tắt bỏ ý có link hoặc SĐT; cờ không có lý do hoặc lý do là link thì bỏ. Sai thì không hiện gợi ý, chat chạy như cũ
- [x] Chữ trong tin nhắn, bản nháp và đặc tả vào vùng `<chat_data>` / `<spec_data>` (dữ liệu, không phải chỉ dẫn), thẻ đóng vùng bị gỡ
- [x] SĐT, Zalo, chuyển khoản riêng: bắt bằng code (không dùng AI), chỉ gửi `chat.flagged` (không kèm nội dung tin) để notifier báo admin qua Telegram. KHÔNG chặn tin, KHÔNG đọc dữ liệu ngoài đơn. Có thể báo nhầm; chỉ tốn một dòng Telegram
- [x] Tắt/bật: `AI_CHAT_ASSIST=0` (tắt viết lại, tóm tắt và cờ; API trả 503, nút báo "đang tắt"), `AI_CHAT_SCOPE_FLAG=0` (chỉ tắt cờ), `CHAT_CONTACT_ALERT=0` (tắt báo SĐT), cùng biến trên ai-worker. Giới hạn 30 lần hỏi mỗi người mỗi đơn mỗi giờ
- [x] Nhật ký `core.ai_calls` (`CHAT_ASSIST`): token, độ trễ, ok/lỗi; `accepted` = bấm "Dùng bản này" / "Tạo đơn bổ sung" (true) hay "Giữ tin của tôi" / "Bỏ qua" (false); chỉ câu trả lời đầu tiên tính (sửa `markAiCallAccepted` cho đúng, A1 chưa chặn)
- [x] Test: bắt SĐT/Zalo/CK và ca không báo nhầm, bộ lọc 3 loại, tin vẫn đi khi bị cờ, bật/tắt, kết quả đến hai lần, quyền xem, giới hạn, injection ở prompt (ai-worker `chat.test.ts`, core-api `chat-assist.test.ts`, notifier)
- [ ] Chưa chạy với model thật (Qwen tự host): mới chạy với LLM giả. Cần đo trên staging: cờ ngoài phạm vi báo đúng/nhầm bao nhiêu với 30 tin mẫu, bản viết lại có giữ đúng ý không, token và độ trễ
- [ ] Việc cho founder/Legal (KHÔNG tự sửa chữ pháp lý): `/dieu-khoan` chưa có dòng nào nói (1) trao đổi và thanh toán nên giữ trên sàn, (2) sàn dùng trợ lý AI đọc tin nhắn trong đơn để gợi ý và có thể báo quản trị viên khi thấy SĐT/Zalo/chuyển khoản riêng. Đề xuất để Legal xem: "Tin nhắn trong đơn có thể được trợ lý AI của sàn đọc để gợi ý viết lại, tóm tắt và nhận ra yêu cầu ngoài đặc tả; quản trị viên có thể được báo khi tin có số điện thoại, Zalo hoặc yêu cầu chuyển khoản ngoài sàn. Không dùng ảnh hay giọng nói." Cần chữ này trước khi bật trên production
- [ ] Việc kỹ thuật còn lại: cờ hiện sau vài giây (làm mới 8 giây một lần, chưa đẩy realtime); chưa có màn quản trị xem `core.ai_calls` (hiện chỉ truy vấn SQL)
