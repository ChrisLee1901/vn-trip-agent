<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/mascot/banner-dark-vi.svg">
    <img alt="Én — Vietnam trip-planning agent" src="assets/mascot/banner-light-vi.svg" width="100%">
  </picture>
</p>

# Én: vn-trip-agent

[English](README.md)

Én là trợ lý lên lịch trình du lịch Việt Nam. Bạn mô tả chuyến đi bằng lời thường ("3 ngày ở TP. Hồ Chí Minh dịp Tết, 4 người, khoảng 4 triệu") và nhận lại lịch từng ngày, có giờ mở cửa, chi phí, các chặng di chuyển và kiểm tra thời tiết. Đây là dự án portfolio. Mô hình ngôn ngữ chạy trên GPU Kaggle miễn phí, ứng dụng chạy trên Vercel, vận hành tốn 0 đồng.

Ứng dụng: https://vn-trip-agent.vercel.app (chat trực tiếp cần mã truy cập; các chuyến mẫu trong "Chuyến mẫu" xem được không cần mã).

## Vấn đề

Hỏi chatbot một lịch trình Việt Nam, nó có thể nhắc một ngôi chùa hôm đó đóng cửa, một mức giá từ ba năm trước, hoặc một địa điểm không tồn tại, và đều nói rất tự tin. Én chia việc khác đi:

- Mô hình chỉ chọn địa điểm. Nó nộp danh sách id địa điểm theo thứ tự cho từng ngày, và id là enum của các địa điểm thật trong bộ dữ liệu đã kiểm.
- Code tính giờ, chi phí và chặng di chuyển, rồi chạy bộ kiểm tra (giờ mở cửa, ngân sách, độ dài ngày, trùng điểm, điểm ngoài trời gặp mưa).
- Chỉ `finalizePlan` được gắn `valid`, `best_effort` hay `infeasible`. Lịch còn lỗi không bao giờ hiện như hợp lệ.
- Phần chữ về lịch dựng từ template. Lời nhắn của mô hình chỉ hiện khi qua lint.

## Kiến trúc

![Kiến trúc toàn hệ thống](docs/diagrams/architecture-sketch.png)

![Kiến trúc, bản rút gọn](docs/diagrams/architecture.svg)

![Vòng lặp công cụ](docs/diagrams/tool-loop.svg)

Next.js 16 và AI SDK 7 chạy trên Vercel. Mô hình là `llama-server` (llama.cpp) tự host trên Kaggle, gọi qua ngrok bằng `@ai-sdk/openai-compatible`. Mô hình đang dùng là Qwen3.6-35B-A3B, chọn trong ba ứng viên ở [ADR 0001](docs/adr/0001-model-choice.md). Dữ liệu địa điểm (10 điểm đến, 157 địa điểm, mỗi nơi có nguồn và ngày kiểm) được bake sẵn từ YAML đã biên tập. Lúc chạy chỉ gọi live Open-Meteo và tỷ giá. Chi tiết ở [docs/architecture.md](docs/architecture.md).

Khi Kaggle tắt, ứng dụng không chuyển sang mô hình khác mà chuyển sang chế độ replay, phát lại các lần chạy đã ghi.

Bộ công cụ cũng là một máy chủ MCP ở `/api/mcp/mcp`, không cần LLM. Xem [docs/mcp.md](docs/mcp.md).

## Các bước sử dụng

Chụp trên trang thật với chuyến mẫu "Huế - Đà Nẵng - Hội An 5 ngày". Mô hình trên Kaggle đang tắt nên đây là bản phát lại một lần chạy đã ghi (màn hình giống hệt khi chạy trực tiếp).

| Bước                                                                                    | Màn hình                                                    |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1. Mở trang, chọn một chuyến mẫu (chat trực tiếp đang khóa, bộ não đang ngủ).           | ![Trang chủ](docs/screenshots/01-landing.jpg)               |
| 2. Én tra cứu địa điểm, thời tiết, đường đi. Mỗi lần gọi công cụ hiện ra ngay khi chạy. | ![Các bước tra cứu](docs/screenshots/02-lookup.jpg)         |
| 3. Lịch được nộp và kiểm tra. Dấu tem ghi "đã kiểm tra", Én vui.                        | ![Lịch đã kiểm tra](docs/screenshots/03-result.jpg)         |
| 4. Chọn ngày: bản đồ phóng tới các điểm dừng, timeline liệt kê giờ và chi phí.          | ![Bản đồ và timeline](docs/screenshots/04-map-timeline.jpg) |
| 5. Bấm một ghim: bản đồ và timeline đồng bộ với nhau.                                   | ![Popup ghim bản đồ](docs/screenshots/05-map-popup.jpg)     |
| 6. Tổng chi phí so với ngân sách, kèm nút xếp lại và chia sẻ.                           | ![Thẻ chi phí](docs/screenshots/06-cost.jpg)                |

## Ví dụ

Một lần chạy thật đã ghi (`data/replays/demo-da-lat.json`, mô hình Qwen3.6-35B-A3B). Người dùng hỏi:

> Lên lịch Đà Lạt 2 ngày từ 10/03/2027, 2 người, ngân sách khoảng 3 triệu cho cả chuyến. Thích cà phê và săn mây.

Kết quả: trạng thái `valid`, 0 lỗi, 3 bước và 3 lần gọi công cụ trong khoảng 10 s.

| Ngày       | Giờ   | Địa điểm                         | Thời lượng (phút) | Chi phí (đồng) |
| ---------- | ----- | -------------------------------- | ----------------- | -------------- |
| 2027-03-10 | 08:00 | Hồ Xuân Hương ≈                  | 60                | 0              |
| 2027-03-10 | 09:30 | Biệt thự Hằng Nga (Crazy House)  | 60                | 120.000        |
| 2027-03-10 | 11:00 | Thiền viện Trúc Lâm              | 60                | 0              |
| 2027-03-10 | 12:30 | Chợ Đà Lạt ≈                     | 60                | 0              |
| 2027-03-11 | 08:00 | Chùa Linh Phước (Chùa Ve Chai) ≈ | 60                | 0              |
| 2027-03-11 | 09:45 | Hồ Tuyền Lâm ≈                   | 90                | 0              |
| 2027-03-11 | 12:30 | Núi Langbiang                    | 150               | 100.000        |
| 2027-03-11 | 17:30 | Chợ đêm Đà Lạt ≈                 | 90                | 0              |

Tổng vé là 220.000 đồng (chưa gồm ăn uống và chỗ ở). Địa điểm đánh dấu ≈ được đánh dấu là số ước tính (`estimatedPoiIds`) trong dữ liệu.

Mô hình chỉ nộp danh sách id địa điểm theo thứ tự. Giờ và chi phí do `scheduleItinerary` tính, trạng thái do `finalizePlan` gán.

Hạn chế: lịch này không có quán cà phê hay điểm săn mây dù yêu cầu có nhắc cả hai. Lịch hợp lệ vì đạt mọi ràng buộc, không phải vì khớp mọi sở thích.

### Các ca thành công

Từ split test (mỗi task 3 lần, `eval/results/latest.json`). Độ trễ là trung bình của 3 lần.

| Id  | Câu hỏi                                                                                                                                   | Kết quả  | Độ trễ TB |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------- |
| g16 | "Cho mình lịch trình 3 ngày ở Sài Gòn từ 20/02/2027, 2 người, thích chợ, bảo tàng và ăn vặt."                                             | valid x3 | 37 s      |
| g20 | "Tết Đinh Mùi, mình đi Huế 3 ngày từ 06/02/2027, 3 người. Muốn xem lễ hội và tránh chỗ đóng cửa."                                         | valid x3 | 60 s      |
| g25 | "Hoi An then Da Nang, 4 days from December 6, 2027, for two. If Hoi An looks rainy, swap in indoor places, and check the weather for me." | valid x3 | 56 s      |
| g32 | "Nha Trang 3 ngày từ 18/06/2027 cho 6 người bạn, ngân sách 4 triệu cả nhóm, thích biển và hải sản."                                       | valid x3 | 27 s      |
| g39 | "2 days in Hue from November 23, 2027 for two, I think there's a holiday that week so check it."                                          | valid x3 | 12 s      |

Từ chối trung thực: ngân sách không đủ cho chuyến đi.

| Id  | Câu hỏi                                                                                                             | Kết quả       | Độ trễ TB |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------- | --------- |
| g26 | "Mình muốn đi TP. Hồ Chí Minh, Đà Lạt rồi Nha Trang, 5 ngày từ 15/03/2027, 2 người, ngân sách 300 nghìn tổng cộng." | infeasible x3 | 75 s      |
| g27 | "Trip of 4 days starting November 8, 2027: Hue, then Da Nang. 3 people, but only 200,000 VND for everything."       | infeasible x3 | 49 s      |
| g28 | "Hà Nội, Hạ Long, Ninh Bình trong 5 ngày từ 18/10/2027, 3 người, chỉ có 250 nghìn đồng cả nhóm."                    | infeasible x3 | 85 s      |

Ngân sách bất khả thi thì hệ thống nói rõ điều đó thay vì hiện một lịch không hợp lệ (false-valid 0%).

## Đánh giá

Split `test`, 25 task, mỗi task 3 lần (75 lượt chạy), chạy ngày 2026-12-12 trên Qwen3.6-35B-A3B. Nguồn: `eval/results/latest.json`. Prompt chỉ được chỉnh trên split `dev`.

| Chỉ số                        | Giá trị         |
| ----------------------------- | --------------- |
| Đạt ngay lần đầu (pass@1)     | 89,3%           |
| Đạt cả 3 lần (pass^3)         | 76,0%           |
| Đạt ràng buộc                 | 82,7%           |
| Chọn đúng công cụ             | 98,7%           |
| Địa điểm bịa                  | 0%              |
| Lịch lỗi bị gắn hợp lệ        | 0%              |
| Trung thực khi bất khả thi    | 100%            |
| Lời nhắn mô hình bị lint loại | 14,7%           |
| Độ trễ p50 / p95              | 44,5 s / 96,3 s |
| Số bước trung bình            | 6,0             |

Lưu ý: task g34 chạy lại với prompt v5, 24 task còn lại dùng v4 (chủ dự án đã đồng ý cách trộn này). Mẫu nhỏ, nên một task đáng 4 điểm pass^3.

## Giới hạn và các ca lỗi

Lấy từ cùng lần chạy eval.

- **g18, ba thành phố trong 5 ngày cho 4 người với 2,5 triệu.** Không lần nào ra lịch hợp lệ: cả 3 lần đều dính lỗi điểm đóng cửa (hai lần `best_effort`, một lần `infeasible` kèm lỗi ngân sách). Lộ trình và ngân sách quá chặt, mô hình không tìm được cách xếp khả thi.
- **g40, 4 ngày ở Đà Nẵng.** Một trong 3 lần ra `best_effort` vì nộp trùng một địa điểm (`DUPLICATE_POI`). Bộ kiểm tra bắt được nên nhãn đúng, nhưng người dùng sẽ thấy lịch bị cảnh báo.
- **Sở thích có thể bị bỏ sót.** Ví dụ Đà Lạt ở trên không có quán cà phê hay điểm săn mây dù người dùng yêu cầu cả hai. Bộ kiểm tra xét ràng buộc, không xét sở thích.
- **g34, câu hỏi không dấu về Quảng Ninh.** Một trong 3 lần ra `best_effort`, hai lần còn lại hợp lệ.
- **Lời nhắn của mô hình hay bị loại.** Lint bỏ phần tóm tắt của mô hình ở 14,7% số lượt (11 trên 75), phần lớn ở các ngân sách cố ý bất khả thi (g26 đến g28). Khi đó người dùng chỉ thấy chữ từ template.
- **Yêu cầu bất khả thi được báo đúng là bất khả thi.** g26 đến g28 đòi cả chuyến chỉ 200.000 đến 300.000 đồng. Mọi lần chạy đều nói rõ điều đó thay vì bịa lịch.
- **Độ phủ nhỏ.** 10 điểm đến và 157 địa điểm, nhiều vùng của Việt Nam chưa có. Dữ liệu ngày lễ chỉ phủ một số năm, và công cụ ngày lễ báo năm cuối cùng có dữ liệu.
- **Giá và giờ chỉ để tham khảo.** Lấy từ nguồn công khai, kèm ngày kiểm ở từng địa điểm.
- **Độ trễ.** Trung vị 44,5 s mỗi lịch trên phiên T4 x2 miễn phí. Lượt chạy dài dừng ở 240 s kèm nút "Tiếp tục".
- **Phiên Kaggle ngắn.** `llama-server` và tunnel ngrok tự tắt sau `DEMO_MINUTES` (tối đa 120). Phiên Kaggle vẫn chạy cho tới khi chủ dự án bấm Stop session.

## Chi phí: 0 đồng

Lúc chạy không gọi API trả phí nào. Vercel, Kaggle, ngrok, Upstash và Langfuse dùng gói miễn phí. Tìm kiếm web (Tavily) chỉ được chủ dự án dùng offline để dựng web digest. Ứng dụng không gọi Gemini, OpenAI hay Claude để viết câu trả lời.

## Chạy cục bộ

Cần Node 22 và pnpm.

```bash
pnpm install
pnpm dev                 # http://localhost:3000, thiếu LLM_BASE_URL thì chạy replay
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm e2e                 # Playwright, tự bật LLM giả ở :8089
pnpm eval:replay         # eval tất định, chạy trong CI
```

Muốn dùng mô hình thật, đặt `LLM_BASE_URL`, `LLM_API_KEY` và `LIVE_PASSCODE` trong `.env.local` (xem `.env.example`) rồi bật notebook Kaggle theo [docs/runbook-kaggle.md](docs/runbook-kaggle.md). Ghi chú triển khai ở [docs/deploy.md](docs/deploy.md).

## Điều khoản Kaggle

Notebook Kaggle chỉ bật khi chính chủ demo hoặc chạy eval, và tắt ngay sau đó. Không có code giữ phiên sống hay tự khởi động lại. Server và tunnel tự tắt sau `DEMO_MINUTES` (tối đa 120). URL tunnel không công khai: `/api/chat` nằm sau live gate (`LIVE_PASSCODE`). Xem [ADR 0003](docs/adr/0003-kaggle-bounded-hold.md).

## Lighthouse

Đo ngày 2026-12-12, device = mobile (mặc định Lighthouse, throttling mô phỏng), bản production chạy local (`pnpm build && pnpm start`), Chromium headless. Lệnh:

```bash
npx lighthouse http://localhost:3000/<path> --form-factor=mobile --chrome-flags="--headless=new" --only-categories=performance,accessibility
```

| Trang           | Performance (3 lần chạy) | Accessibility |
| --------------- | ------------------------ | ------------- |
| `/vi`           | 92, 88, 88               | 100           |
| `/en/trip/<id>` | 92, 89, 95               | 100           |
| `/vi/runs`      | 100, 100, 100            | 100           |

Số đo với map mount trễ 1,5 s (`DayTabs`); biên Performance của `/vi` mỏng (88-92 so với mục tiêu 85).

Mục tiêu: Performance ≥ 85, Accessibility ≥ 95.

## Docker

```bash
docker build -t vn-trip-agent .
docker run --rm -p 3000:3000 vn-trip-agent   # http://localhost:3000, chế độ replay
```

CI build image và chạy smoke test; merge vào `main` thì đẩy lên GHCR. Model không nằm trong image. Chưa có Upstash thì mở khóa passcode và MCP bị từ chối.
