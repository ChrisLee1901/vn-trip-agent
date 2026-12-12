# Spike Task 0.3: AI SDK 7 với llama-server qua ngrok

Chạy ngày 2026-12-09 trên Kaggle (T4 x2), model `qwen36-35b-a3b`, ngrok free qua `pyngrok==7.2.3`. Phiên bản: `ai` 7.1.1, `@ai-sdk/openai-compatible` 3.0.100.

## Kết luận (Task 3.2 và 3.4 đọc hai dòng này)

```
STREAM_TOOLS=true
ENUM_MODE=full
```

## Cấu hình đã kiểm chứng

- `baseURL` của `createOpenAICompatible` phải có `/v1` (SDK nối thêm `/chat/completions`).
- `parallel_tool_calls:false` gửi qua `transformRequestBody`; request body thực tế có cờ này.
- Cần header `ngrok-skip-browser-warning: true`.
- `pyngrok` phải ghim `==7.2.3`: bản không ghim lỗi `error_code 103 ... field domain not found`.
- Chạy lại cell: truyền token bằng `PyngrokConfig(auth_token=...)`, không dùng `set_auth_token` (lần chạy lại báo "Authtoken already set").

## Stream tool call (5 lượt qua ngrok)

- Cả 5 lượt đủ 3 lần gọi tool, 0 bị cắt, 0 lỗi, 0 bất thường trong SSE thô (index, id, name đúng; không có `function.name: null`).
- TTFT trung bình 732 ms (lượt 1 nguội 1692 ms, các lượt còn lại 481 đến 507 ms). Tổng trung bình 4961 ms (tối đa 6222 ms).
- Tool call xuất hiện ở khoảng 0,85 / 2,0 / 3,2 giây. Mỗi HTTP step có byte đầu sau 76 đến 250 ms (lượt 1 bước đầu 899 ms).
- Chế độ `long` (stream văn bản thuần, không tool): 118,9 s, 6821 chunk, có `[DONE]`, không bị cắt, khoảng lặng lớn nhất 904 ms, HTTP 200. Vậy ngrok không cắt stream khoảng 2 phút. Lưu ý: mục tiêu là 2 đến 3 phút, ta chỉ thử khoảng 2 phút. Giới hạn 119 s này còn mở: Phase 1 (Task 1.2 Step 2, `pnpm smoke:llm -- --long`) phải thử lại stream tới 240 s (mốc dừng của agent) trước khi coi ngrok là an toàn cho lượt dài.

=> `STREAM_TOOLS=true`.

## Enum id (10 lượt, xen kẽ hai biến thể, bỏ 1 lượt khởi động)

Prompt ép model ghi id `hoi-an:chua-cau-gia` (ngoài enum 200 id).

- (a) Có enum: 7 lượt model vẫn phát id ngoài enum, nghĩa là llama.cpp **không** ép enum (biến thể đối chứng không enum cũng phát id đó 10/10). Cả 7 bị AI SDK/zod từ chối là invalid tool call, không tool nào được thực thi (executed 0, lọt 0). Lớp chặn thực sự là zod của SDK cộng validator (`UNKNOWN_POI`), không phải llama.cpp.
- 3/10 lượt có enum **không có tool call nào** (khoảng 2,1 đến 2,3 s mỗi lượt). Hệ quả thiết kế: `submit_itinerary` cần ép `toolChoice` hoặc thử lại khi model không gọi tool. Chưa xác định nguyên nhân.
- (b) Độ trễ: với các lượt có tool call, trung bình/median có enum 1078 ms so với 1070 ms không enum (gần như không tăng). Trung bình thô 1463 so với 1110 ms bị đẩy lên bởi 3 lượt không gọi tool.
- Chưa đo: model phục hồi thế nào sau khi SDK từ chối id sai.
- (c) `prepareStep`: `activeTools` lọc đúng các tool gửi đi ở mỗi step (kiểm trong request body). Trả về `tools` từ `prepareStep` **không** có hiệu lực (request vẫn mang tool 200 id); kiểu `PrepareStepResult` không có trường `tools`. Muốn enum hẹp theo step phải khai báo trước nhiều tool và đổi bằng `activeTools`.

=> `ENUM_MODE=full` (enum toàn bộ dataset, tối đa 200 id).

## Task 4.5: maplibre-gl 6 với Turbopack

`react-map-gl@8.1.3` + `maplibre-gl@6.21.0` (dynamic import `ssr:false`): `pnpm build` (Turbopack) và `pnpm start` chạy được, canvas render trong e2e. Không cần lùi về `maplibre-gl@^5.24`. Tuyến vẽ dần bằng cách cắt dần toạ độ GeoJSON qua `requestAnimationFrame` (không dùng `line-dasharray`).

## Ngân sách token mỗi step (Task 6.3 Step 4)

Nguồn: `stepInputTokens` của `eval:live` ngày 2026-12-12, model `qwen` (Qwen3.6-35B-A3B Q4, `-c 65536`), `plan_v4`/`plan_v5`. 43 task (15 dev k=1 + 3 dev không dấu + 25 test k=3), 93 trial, 527 step.

| p50 | p95 | max |
|---|---|---|
| 6.274 | 8.705 | 10.084 |

Ngưỡng 80% budget bước của 35B-A3B (40k) là 32.000. p95 chỉ bằng khoảng 27% ngưỡng, max bằng khoảng 31% → **không cần** task tóm tắt cuộn (3.6 "Tóm tắt cuộn"). Giới hạn: chỉ đo prompt một lượt chat, chưa đo hội thoại nhiều lượt dài hay web digest lớn.
