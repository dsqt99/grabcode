# HON-67 · Nghiên cứu UI/UX lấy tương tác AI làm trung tâm cho web Ai Code AI

Ngày: 30/11/2026 · Phạm vi: web khách hàng (`apps/web`) · Loại: nghiên cứu + bản yêu cầu đã sắp xếp, chưa sửa mã.

## 1. Kết luận nhanh

1. Web hiện tại là **form + trang kết quả**: khách điền form, AI trả về một bản đặc tả chỉ đọc, rồi AI biến mất khỏi phần còn lại của đơn. AI đang là một bước trong quy trình, chưa phải trung tâm.
2. Hướng đi của ngành không phải "biến cả web thành chatbot". Hướng đi là **khách nói kết quả mình muốn, AI hỏi lại đúng chỗ thiếu, rồi cùng khách chỉnh một bản đặc tả sống**, với nút bấm và thẻ lựa chọn do AI đưa ra đúng lúc.
3. Với sản phẩm có tiền ký quỹ như của mình, phần quan trọng nhất là **niềm tin**: AI nói trước sẽ làm gì, giải thích vì sao, cho sửa, cho gặp người thật, và ghi lại mọi thứ đã làm.
4. Đề xuất làm theo 3 giai đoạn, 20 yêu cầu (mục 5). Giai đoạn 1 gồm 8 yêu cầu, chỉ đụng trang chủ và trang tạo đơn.
5. Chứng cứ phần lớn là hướng dẫn của giới thực hành, ít số đo độc lập. Chỗ nào chứng cứ yếu tôi ghi rõ ở từng mục.

## 2. Web hiện tại đang ở đâu (đọc từ mã nguồn)

| Chỗ | Hiện trạng | Vấn đề so với hướng AI làm trung tâm |
|---|---|---|
| Trang chủ, khối "Bạn cần làm gì?" | Khách phải chọn gói demo trong danh sách thả xuống trước, rồi mới gõ mô tả; có chip gợi ý; có mục "Tuỳ chọn kỹ thuật" (template, công nghệ) | Bắt khách tự phân loại nhu cầu của mình trước khi AI giúp. Chủ shop không biết mình thuộc gói nào, càng không biết chọn công nghệ |
| Trang tạo đơn | AI soạn đặc tả một lần, khách chờ trước khung xám; kết quả là tài liệu chỉ đọc. Muốn đổi thì sửa câu mô tả và bấm "Phân tích lại", AI viết lại toàn bộ | AI không hỏi lại khi yêu cầu mơ hồ. Khách không sửa được từng mục. Không biết AI đã tự giả định gì. Không có lời giải thích vì sao chia mốc hay phạm vi như vậy |
| Thẻ đặc tả | Có tab "Hướng dẫn cho freelancer (CLAUDE.md)" hiện cho khách | Nội dung kỹ thuật, gây nhiễu cho khách không rành công nghệ |
| Trang đơn hàng | Thanh tiến độ, danh sách mốc, nhật ký commit, chat người với freelancer | AI vắng mặt hoàn toàn sau khi tạo đơn: không tóm tắt tiến độ bằng lời thường, không giúp nghiệm thu theo tiêu chí |
| Chờ AI | Web hỏi máy chủ lặp lại cho tới khi có kết quả | Không thấy AI đang làm bước nào, không dừng được giữa chừng |

Những điểm đang làm đúng, cần giữ: không dùng thanh tiến độ giả; AI lỗi thì báo lỗi chứ không lén thay bằng đặc tả mẫu; sửa mô tả thì khoá nút đặt đơn tới khi phân tích lại; giá chốt do người của Ai Code AI báo, không phải AI.

## 3. Ngành đang đi về đâu: 7 mô hình

### M1. Giao diện theo ý định (intent-first)
Người dùng nói **kết quả** muốn có, hệ thống tự lo các bước. Jakob Nielsen (3/2026) nêu một ý định dùng được gồm 3 phần: kết quả mong muốn, ràng buộc (ngân sách, thời hạn), và ranh giới uỷ quyền (AI được làm tới đâu). Ông nhấn mạnh người dùng thường **chưa biết rõ mình muốn gì**, nên giao diện phải giúp họ nhận ra dần: AI hỏi câu chẩn đoán thay vì trả kết quả chung chung, đưa vài phương án để chọn, cho xoá bớt từ một bản đầy đủ, cho chọn từ thư viện mẫu vì chọn dễ hơn mô tả. [N1]

### M2. Giao diện sinh ra có rào chắn (generative UI)
AI không chỉ trả chữ mà trả cả thành phần giao diện. Có 3 mức, tăng dần độ linh hoạt và độ rủi ro: (1) AI gọi các khối giao diện do đội mình viết sẵn; (2) AI gửi mô tả có cấu trúc, web tự ghép từ bộ thành phần đã đăng ký; (3) nhúng ứng dụng bên ngoài. Khuyến nghị chung: chọn mức theo từng màn hình, bắt đầu từ mức 1 cho luồng quan trọng. [N2]

NN/g (3/2026) cho rằng tiến bộ hữu ích nhất hiện nay rất giản dị: **nút bấm và ô tick trong hội thoại**. Hỏi từng câu một, có lựa chọn bấm được, có ô tự nhập, có nút Bỏ qua, giới hạn số câu hỏi. Cách hỏi bằng danh sách chữ đánh số bắt khách gõ lại từng câu là cách làm kém. [N3] Một nghiên cứu học thuật (đăng arXiv 8/2025, cập nhật 5/2026) ghi nhận người dùng ưa giao diện sinh ra hơn hội thoại thuần chữ, mức chênh lệch lên tới 72%; đây là một nghiên cứu đơn lẻ. [N4]

### M3. Mẫu thiết kế niềm tin cho AI tự hành (agentic UX)
Smashing Magazine (2/2026) đưa ra 6 mẫu, rất khớp với sản phẩm có tiền ký quỹ: [N5]

| Mẫu | Ý nghĩa | Dùng khi |
|---|---|---|
| Xem trước ý định | Tóm tắt bằng lời thường việc sắp làm; 3 lối: Đồng ý / Sửa / Tôi tự làm | Việc dính tới tiền hoặc khó đảo ngược |
| Núm chỉnh mức tự chủ | Người dùng chọn AI được tự làm tới đâu, theo từng loại việc | Rủi ro và sở thích người dùng khác nhau nhiều |
| Giải thích lý do | "Vì bạn nói X nên tôi làm Y" | AI tự quyết điều gì đó |
| Tín hiệu chắc chắn | Cho biết AI chắc tới đâu và phạm vi nó làm được | Chất lượng phụ thuộc đầu vào |
| Nhật ký và hoàn tác | Dòng thời gian việc AI đã làm, có nút hoàn tác | Gần như mọi hệ thống |
| Lối chuyển cấp | AI hỏi lại hoặc chuyển cho người thật thay vì đoán | Ý định mơ hồ, việc hệ trọng |

Các ngưỡng số trong bài (ví dụ trên 85% kế hoạch được chấp nhận không sửa, 5–15% phiên chuyển cấp) là đề xuất của tác giả, không phải số đo ngành.

### M4. Minh bạch trong lúc chờ
Cùng tác giả (5/2026) bổ sung: dòng trạng thái đổi chữ theo việc đang làm; **danh sách bước động** cho việc nhiều bước; nút "Xem chi tiết kỹ thuật" đóng sẵn; liên kết "xem cách tính" trên kết quả cuối; báo **thành công từng phần** thay vì báo lỗi toàn bộ; khi dịch vụ ngoài hỏng thì nói rõ dịch vụ nào hỏng. Công thức câu trạng thái: động từ + đối tượng cụ thể + giới hạn. [N6] Hướng dẫn của Google trên web.dev thêm: nhãn hành động cụ thể thay cho "Hỏi AI", luôn để người dùng chấp nhận hoặc sửa trước khi lưu, AI hỏng thì nội dung gốc vẫn dùng được. [N7]

### M5. Không bắt người dùng ngồi chờ
Phản hồi đầu tiên nên tới trong khoảng 2–3 giây (chữ hiện dần). Việc dài hơn 10–15 giây nên chạy nền: nhận việc, cho khách làm việc khác, báo khi xong, quay lại vẫn thấy kết quả. Phải có nút Dừng. Các ngưỡng này là kinh nghiệm thực hành từ một bài viết kỹ thuật, không phải tiêu chuẩn. [N8]

### M6. Chuẩn kỹ thuật đang hình thành
- **A2UI 1.0** (Google, công bố 11/11/2026): AI gửi bản mô tả giao diện, ứng dụng vẽ bằng thành phần của chính mình và chỉ những thành phần đã đăng ký; có bản cho React. [N9]
- **AG-UI**: giao thức sự kiện nối AI với giao diện. **MCP Apps**: giao diện nhúng trong các trợ lý như Claude, Gemini. Ba thứ bổ sung nhau, chưa có tổ chức tiêu chuẩn nào chốt. [N10]
- **WebMCP**: trang web khai báo "công cụ" để trợ lý AI của người dùng thao tác hộ (ví dụ đặt đơn). Chrome đang thử nghiệm công khai từ bản 149 (5/2026); mới là bản nháp của nhóm cộng đồng W3C. [N11]

### M7. Sàn việc làm tự do đã đi trước một bước
Upwork: khách gõ một hai câu, AI (Uma) viết bản đăng việc để khách chỉnh; Upwork tự công bố hơn 70% khách mới dùng tính năng này. [N12] Fiverr: AI viết lại bản mô tả ngắn thành bản brief rồi ghép freelancer phù hợp. [N13] Web mình đã ngang mức này. Khoảng trống để vượt lên là phần **sau khi tạo đơn**: theo dõi và nghiệm thu có AI đồng hành, cộng ký quỹ theo mốc.

### Ràng buộc pháp lý tại Việt Nam
Luật Trí tuệ nhân tạo số 134/2025/QH15 có hiệu lực từ 1/3/2026. Điều 11 yêu cầu người dùng phải biết mình đang tương tác với AI và nội dung do AI tạo phải được gắn nhãn; hệ thống chạy trước ngày đó có thời gian chuyển tiếp. Tôi chưa đọc được nguyên văn điều khoản và chưa thấy nghị định hướng dẫn, nên phần này cần Legal Counsel xác nhận trước khi thiết kế chốt. [N14]

## 4. Hình dung đích đến cho Ai Code AI

Một câu: **khách nói điều mình cần bằng lời thường, AI là người tư vấn dẫn khách từ ý tưởng tới bản demo, và mọi màn hình là kết quả của cuộc trao đổi đó.**

- **Đặt đơn** = một ô nhập lớn. AI hỏi tối đa 3 câu có lựa chọn bấm sẵn. Bên cạnh là bản đặc tả sống hiện dần ra, khách bấm thẳng vào để bỏ, thêm, sửa từng mục. Trên điện thoại: hội thoại ở trên, đặc tả là tấm kéo lên từ dưới.
- **Theo dõi đơn** = AI làm người phiên dịch: "Hôm nay freelancer đã xong form đặt hàng, còn nút Zalo", thay cho nhật ký commit.
- **Nghiệm thu** = AI dựng danh sách kiểm từ tiêu chí nghiệm thu, khách tick từng mục khi xem demo; AI soạn giúp ghi chú yêu cầu sửa. Quyết định duyệt và giải ngân luôn là của khách.

## 5. Yêu cầu đã sắp xếp

### Giai đoạn 1 (P0): trang chủ và trang tạo đơn

| Mã | Yêu cầu | Căn cứ | Đạt khi |
|---|---|---|---|
| R1 | **Ô nhập ý định là trung tâm trang chủ.** Khách gõ nhu cầu trước; AI đề xuất gói phù hợp kèm lý do, khách đổi được. Bỏ bước chọn gói trước. Bỏ "Tuỳ chọn kỹ thuật" khỏi luồng khách | M1 | Khách tạo được đơn mà không cần hiểu tên gói hay công nghệ |
| R2 | **AI hỏi lại có cấu trúc** khi mô tả còn thiếu: mỗi lần 1 câu, tối đa 3 câu, có lựa chọn bấm được + ô tự nhập + nút Bỏ qua | M1, M2 | Không có câu hỏi dạng chữ đánh số; khách bỏ qua hết vẫn nhận được đặc tả |
| R3 | **Đặc tả sống, sửa trực tiếp.** Bỏ hoặc thêm tính năng, chuyển mục giữa "trong phạm vi" và "ngoài phạm vi", sửa câu chữ; AI chỉ cập nhật phần liên quan. Có lịch sử để quay lại bản trước | M1, M3 | Đổi một mục không làm cả bản bị viết lại; quay lại được bản trước |
| R4 | **Thấy AI đang làm gì.** Đặc tả hiện dần từng phần, kèm danh sách bước (Đọc yêu cầu → Xác định phạm vi → Chia mốc → Viết tiêu chí nghiệm thu). Có nút Dừng. Tiếp tục không dùng tiến độ giả | M4, M5 | Khách thấy phản hồi đầu tiên trong vài giây; dừng được giữa chừng |
| R5 | **Xác nhận trước khi đặt đơn.** Tóm tắt bằng lời thường: sẽ nhận được gì, không gồm gì, giá từ bao nhiêu, tiền được giữ thế nào. Ba lối: Đặt đơn / Sửa / Nhờ người thật tư vấn | M3 | Người dùng thử kể lại được mình sắp mua gì sau khi đọc |
| R6 | **Nhãn AI rõ ràng và lối gặp người thật** (Zalo) ở mọi chỗ AI xuất hiện | M3, pháp lý | Legal Counsel xác nhận đủ theo Điều 11 |
| R7 | **Ẩn nội dung kỹ thuật** (tab CLAUDE.md) khỏi khách; chỉ còn sau nút "Xem chi tiết kỹ thuật" đóng sẵn | M4 | Màn hình mặc định không có thuật ngữ lập trình |
| R8 | **Lỗi tử tế.** AI lỗi thì giữ nguyên phần khách đã nhập và phần đã soạn xong, nói rõ phần nào hỏng, chỉ thử lại phần đó | M4 | Không có trường hợp khách mất nội dung đã nhập |

### Giai đoạn 2 (P1): AI đồng hành suốt vòng đời đơn

| Mã | Yêu cầu | Căn cứ |
|---|---|---|
| R9 | **Giải thích lý do** cho gói, phạm vi, mốc: "Vì bạn nói cần đặt hàng qua Zalo nên…" | M3 |
| R10 | **Nêu rõ giả định.** AI đánh dấu những điểm nó tự đoán và hỏi "đúng không?" (tôi đề xuất cách này thay cho con số phần trăm, vì khách không rành kỹ thuật khó hiểu một con số) | M3 |
| R11 | **Trợ lý trên trang đơn**: tóm tắt tiến độ bằng lời thường từ commit và mốc; trả lời "đơn của tôi tới đâu rồi"; nhắc việc khách cần làm | M4, M7 |
| R12 | **Hỗ trợ nghiệm thu**: danh sách kiểm từ tiêu chí nghiệm thu; soạn giúp ghi chú yêu cầu sửa. AI không tự duyệt, không tự giải ngân | M3 |
| R13 | **Không chặn người dùng**: việc AI lâu thì chạy nền, báo qua thông báo đẩy hoặc Zalo khi xong | M5 |
| R14 | **Nhập bằng ảnh, giọng nói tiếng Việt, đường link mẫu** | M1 |
| R15 | **Trí nhớ có kiểm soát**: nhớ ngành hàng, sở thích của khách; khách xem, sửa, xoá được | M1 |
| R16 | **Chọn thay vì mô tả**: thư viện demo mẫu; AI đưa 2–3 phương án phạm vi để khách chọn | M1 |

### Giai đoạn 3 (P2): nền tảng và mở rộng

| Mã | Yêu cầu | Căn cứ |
|---|---|---|
| R17 | AI chọn giao diện từ bộ thành phần đã đăng ký; đánh giá A2UI và AG-UI khi làm | M2, M6 |
| R18 | Web sẵn sàng cho trợ lý AI của khách đặt đơn hộ (WebMCP), chờ chuẩn ổn định | M6 |
| R19 | Núm chỉnh mức tự chủ cho phía vận hành (admin), không áp cho khách | M3 |
| R20 | Mang các mẫu trên sang app freelancer (hỏi đáp về brief) và admin (AI gợi ý báo giá, người duyệt) | M7 |

### Yêu cầu chung cho mọi giai đoạn
- Ưu tiên điện thoại, tiếng Việt, vùng bấm đủ lớn; nội dung hiện dần phải đọc được bằng trình đọc màn hình.
- Người quyết định cuối luôn là con người ở ba điểm: giá chốt, duyệt mốc, giải ngân.
- Giới hạn chi phí AI cho mỗi phiên; khách chưa đăng nhập có hạn mức thấp hơn.
- Dữ liệu khách đưa cho AI (ảnh, giọng nói, trí nhớ) cần Legal Counsel rà theo quy định bảo vệ dữ liệu cá nhân.

## 6. Những điều không nên làm

- **Không biến cả web thành một khung chat.** Tiền, mốc, trạng thái đơn cần màn hình cố định, đoán trước được. NN/g cảnh báo giao diện đổi liên tục làm người dùng mất thói quen. [N15]
- **Không để AI tự vẽ giao diện tuỳ ý ở luồng thanh toán.**
- **Không hỏi dồn.** Quá 3 câu là khách bỏ.
- **Không tin rằng ô nhập lớn tự nó tăng chuyển đổi.** Tôi không tìm được số đo nào chứng minh; một thử nghiệm của Contentsquare còn cho kết quả trang chủ thường thắng về chuyển đổi. R1 nên chạy thử A/B. [N16]
- **Không hiện nhật ký thô của AI** cho khách.

## 7. Đo thế nào

| Chỉ số | Vì sao |
|---|---|
| Tỉ lệ từ gõ mô tả tới tạo đơn | Thước đo chính của giai đoạn 1 |
| Thời gian tới khi thấy phản hồi đầu tiên của AI | R4 |
| Tỉ lệ đặc tả được chấp nhận mà không sửa; số lần sửa mỗi đơn | Chất lượng AI hiểu ý |
| Tỉ lệ phiên chuyển sang người thật | Quá thấp có thể do nút khó tìm, quá cao là AI yếu |
| Tỉ lệ đơn bị yêu cầu sửa hoặc tranh chấp | Đặc tả tốt hơn phải kéo số này xuống; đây là lợi ích kinh doanh thật |

Hiện chưa có số nền cho các chỉ số này; cần đo trước khi đổi giao diện để có cái so sánh.

## 8. Ghi chú kỹ thuật (để CTO thẩm định)

- Đặc tả hiện dần đòi đổi cách lấy kết quả: hiện web hỏi lặp `/v1/briefs/{id}`. Cần kênh sự kiện từ `brief-worker` ra trình duyệt. Theo quy tắc của dự án, phải thêm sự kiện vào `contracts/` trước và không gọi AI trong `core-api`.
- Sửa từng mục (R3) cần đặc tả có mã định danh cho từng mục và có phiên bản.
- Thư viện giao diện hội thoại cho Next.js được nhắc nhiều: Vercel AI SDK kèm AI Elements, assistant-ui, CopilotKit. Thông tin phiên bản giữa các nguồn không khớp nhau, nên chọn lúc bắt tay làm, không chốt từ tài liệu này. [N17]

## 9. Việc cần sếp quyết

1. Có bắt đầu giai đoạn 1 (R1–R8) không? Nếu có, tôi giao UI/UX Designer vẽ luồng và BA viết user story, CTO thẩm định kỹ thuật, rồi mới tới lập trình.
2. R1 (đổi trang chủ sang ô nhập ý định): làm thẳng hay chạy thử A/B song song với trang hiện tại? Tôi nghiêng về A/B.
3. Phạm vi: chỉ web khách trước (đề xuất), hay làm cùng lúc app freelancer và admin?

## Nguồn

- [N1] Jakob Nielsen, "Intent by Discovery", 26/3/2026: https://jakobnielsenphd.substack.com/p/intent-ux
- [N2] Brian Love, "The landscape of generative UI in 2026": https://dev.to/blove/the-landscape-of-generative-ui-in-2026-ad6
- [N3] Kate Moran (NN/g), "The Most Exciting Development in GenUI: Buttons and Checkboxes", 6/3/2026: https://www.nngroup.com/articles/genui-buttons-and-checkboxes/
- [N4] Chen và cộng sự, "Generative Interfaces for Language Models": https://arxiv.org/abs/2508.19227
- [N5] Victor Yocco, "Designing For Agentic AI", Smashing Magazine, 2/2026: https://smashingmagazine.com/2026/02/designing-agentic-ai-practical-ux-patterns/
- [N6] Victor Yocco, "Practical Interface Patterns For AI Transparency (Part 2)", 13/5/2026: https://smashingmagazine.com/2026/05/practical-interface-patterns-ai-transparency/
- [N7] web.dev, "UX patterns" (khoá Learn AI): https://web.dev/learn/ai/ux-patterns.md.txt
- [N8] Tian Pan, "Non-Blocking AI: Async UX Patterns", 5/5/2026: https://tianpan.co/blog/2026-05-05-non-blocking-ai-async-ux-patterns-agents
- [N9] Google, "A2UI 1.0": https://developers.googleblog.com/en/a2ui-1-0-generative-ui
- [N10] AG-UI: https://github.com/ag-ui-protocol/ag-ui · A2UI và MCP Apps: https://developers.googleblog.com/a2ui-and-mcp-apps/
- [N11] WebMCP: https://venturebeat.com/infrastructure/google-chrome-ships-webmcp-in-early-preview-turning-every-website-into-a · https://w3c-cg.github.io/aikr/webMCP/webmcp-technical-notes.html
- [N12] Upwork, cập nhật mùa xuân 2026 (tôi chỉ đọc được phần trích trong kết quả tìm kiếm, trang gốc chặn truy cập): https://upwork.com/blog/updates-spring-2026
- [N13] Fiverr, "Post a project brief": https://help.fiverr.com/hc/en-us/articles/37552341279633-Post-a-project-brief-get-tailored-offers-for-your-project
- [N14] Luật 134/2025/QH15: https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Luat-Tri-tue-nhan-tao-2025-so-134-2025-QH15-679013.aspx · https://luatminhkhue.vn/quy-dinh-bat-buoc-gan-nhan-minh-bach-cho-noi-dung-tao-bang-ai-tu-1-3-2026.aspx
- [N15] Kate Moran, Sarah Gibbons (NN/g), "Generative UI and Outcome-Oriented Design", 22/3/2024: https://www.nngroup.com/articles/generative-ui/
- [N16] Kyle Poyar, "The new UX era": https://www.growthunhinged.com/p/the-new-ux-era · Contentsquare: https://contentsquare.com/blog/homepage-ab-test-learnings/
- [N17] So sánh thư viện giao diện hội thoại 2026: https://dev.to/alexander_lukashov/i-evaluated-every-ai-chat-ui-library-in-2026-heres-what-i-found-and-what-i-built-4p10
