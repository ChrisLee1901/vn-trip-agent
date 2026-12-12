# CLAUDE.md: vn-trip-agent (Én: trợ lý lịch trình du lịch Việt Nam)

Project portfolio (CV) gồm một AI agent lên lịch trình du lịch Việt Nam end-to-end. Chạy Next.js 16 + AI SDK 7 trên Vercel. LLM open-weight **tự host trên Kaggle** (llama.cpp `llama-server`) và được gọi qua ngrok. CI/CD bằng GitHub Actions. Khi Kaggle tắt, app chuyển sang chế độ replay.

- **Spec (vì sao làm và đã quyết gì):** `docs/superpowers/specs/2026-12-03-vn-trip-agent-design.md`
- **Plan (làm gì, theo phase):** mục lục `docs/superpowers/plans/2026-12-03-vn-trip-agent.md`; chi tiết nằm trong `docs/superpowers/plans/phases/` (`00-shared.md` cộng một file cho mỗi phase). Mỗi session chỉ đọc `00-shared.md` và file của phase đang làm. Xong bước nào thì đánh dấu `- [x]` bước đó ngay trong file phase.
- **Nghiên cứu nền (nguồn, số liệu):** `docs/research/reports/AI agent Kaggle Vercel 2026.md` (stack, model, Kaggle) và `docs/research/reports/Dữ liệu runtime và chống bịa.md` (nguồn dữ liệu, chống bịa) và `docs/research/reports/Mở rộng context cho model nhỏ.md` (context, web digest). Ghi chú chi tiết nằm ở `docs/research/research_notes/`.
- Spec và plan mâu thuẫn thì theo spec. Code và plan mâu thuẫn thì hỏi người dùng.
- Dự án anh em `../vn-labor-law-rag` có sẵn pattern Kaggle, ngrok, llama.cpp và CI. Tái dùng ý tưởng, không import code chéo.

## Luật cứng (không được vi phạm)

1. **Không** dùng API Gemini, OpenAI hay Claude để sinh câu trả lời lúc runtime. LLM duy nhất là `llama-server` trên Kaggle, gọi qua `@ai-sdk/openai-compatible`. Kaggle tắt thì **không** fallback sang model khác: chuyển sang replay.
2. LLM có thể vắng mặt bất cứ lúc nào. Mọi đường gọi LLM phải có timeout và đường offline: lỗi có mã, mascot `sleeping` hoặc `error`, nút xem replay.
3. `LLM_BASE_URL` phải qua allowlist `^https://[a-z0-9-]+\.ngrok-free\.(app|dev)$` để chống SSRF. Chỉ cho phép `127.0.0.1` khi `ALLOW_LOCAL_LLM=1`.
4. Thinking của model luôn **tắt** (`enable_thinking:false`, `--reasoning-budget 0`). KV cache giữ f16. Không bật DRY sampler. Không bật parallel tool calls.
5. **Kaggle ToS:** notebook chỉ bật khi chính chủ demo hoặc chạy eval. Cấm viết code giữ notebook sống, tự khởi động lại hay công khai URL tunnel. `/api/chat` phải nằm sau live gate (`LIVE_PASSCODE`).
6. Runtime **không** crawl hay scrape, và không gọi Nominatim, Overpass hay OSRM. Các nguồn này cùng Wikivoyage, Wikipedia, Wikidata chỉ dùng trong `scripts/bake/*`, có rate limit, User-Agent định danh và cache.
   - Gọi live lúc runtime chỉ gồm Open-Meteo forecast và `open.er-api.com`, đi qua `safeFetch` (allowlist host), có cache và fallback.
   - Tavily chỉ dùng trong `scripts/digest/*` (khi chính chủ bật Kaggle) để dựng **web digest** (xem `docs/adr/0002-web-digest.md`): domain allowlist, `sanitize` + `datamark`, reader LLM cô lập không có tool, `verifyNotes` bỏ quote không có trong nguồn, cache 7 ngày.
   - Lúc chat, agent chỉ đọc digest qua `web_digest`. Nội dung web là **không tin cậy**: bọc `<untrusted_web>`, link `[S#]` do server dựng, `verifyCitations` xóa trích dẫn lạ. Chỉ hiện ở panel "chưa kiểm chứng" và không bao giờ đổi POI, giờ hay giá.
   - Muốn thêm nguồn live khác thì phải có ADR và người dùng đồng ý.
7. **Model không bao giờ viết giờ hay giá.** Model chỉ nộp `ItineraryDraft` (danh sách `poiId` có thứ tự, enum id thật). Giờ, chi phí và chặng do `scheduleItinerary` tính, sau đó chạy `validateItinerary`. Trạng thái `valid`/`best_effort`/`infeasible` chỉ do `finalizePlan` tính. Không bao giờ hiển thị lịch còn lỗi như thể hợp lệ (false-valid = 0). Phần chữ về lịch dựng từ template; lời nhắn của model chỉ hiện khi qua `lintSummary`.
8. Secrets chỉ nằm trong Kaggle Secrets, Vercel env hoặc GitHub Secrets. Không commit `.env*` (trừ `.env.example`), token hay URL ngrok kèm key.
9. Không commit hay push khi người dùng chưa yêu cầu. Làm trên nhánh, merge qua PR để check `ci-ok` chạy.

## Quy ước

- **Kiểu dữ liệu chuẩn** nằm ở `lib/trip/schema.ts` (zod): `Destination`, `Poi`, `Itinerary`, `Day`, `Item`, `Leg`, `DayWeather`, `TravelOption`, `Holiday`. Không định nghĩa lại ở chỗ khác.
- **ID:** điểm đến là slug (`da-lat`), POI là `<destId>:<slug>` (`hoi-an:chua-cau`). Tiền là số nguyên VND. Ngày `YYYY-MM-DD`, giờ `HH:MM`, múi giờ `Asia/Ho_Chi_Minh`.
- **34 tỉnh sau sáp nhập 2025:** `Destination.province` dùng tên mới, tên cũ đưa vào `aliases`. Tra mọi tên qua `resolveDestination` (không dấu, NFC).
- **Dữ liệu** `data/*.json` được sinh từ `data/curated/*.yaml` bằng `pnpm bake`. Sửa YAML rồi bake lại, đừng sửa JSON tay. Mỗi POI có `provenance {url, checkedAt, license}`. `lintPois` phải sạch lỗi (giờ, toạ độ, giá theo loại, bội số 1.000đ). Mọi nguồn ghi trong `data/ATTRIBUTION.md`.
- **Prompt** nằm ở `lib/agent/prompts/*_vN.md`. Muốn sửa thì tạo version mới, không sửa đè.
- **Agent:** `ToolLoopAgent` dừng khi `submit_itinerary` trả `ok` hoặc chạm `isStepCount(14)`. Từ step 12 ép `toolChoice` về `submit_itinerary`. `execute` của tool không throw mà trả `{error}`.
- **Context:** `llama-server -c 65536`, KV f16, `-fa on`, không context shift. Mỗi bước prompt ≤ 40k token (35B-A3B) hoặc ≤ 32k (9B). Tool trả gọn, dữ liệu đầy đủ nằm trong `TripState` (Upstash `state:<chatId>`). Từ 60% ngân sách thì `maskOldToolResults` (stub, không xóa). System prompt và tool schema giữ nguyên từng byte để dùng lại prompt cache; khối TripState đặt cuối. Dừng ở 240 s kèm nút "Tiếp tục".
- **Eval:** chỉnh prompt trên split `dev`, chỉ báo số liệu trên split `test`. Đổi prompt hoặc model thì chạy lại `eval:live` và cập nhật `eval/results/latest.json` cùng README.
- Copy UI và lỗi có **song ngữ** `messages/vi.json` và `messages/en.json` (mặc định `vi`, hai file phải đủ key như nhau). Identifier trong code bằng tiếng Anh. API trả mã lỗi (`llm_offline`, `live_locked`…), client tự dịch sang thông báo.
- **UI:** theo `docs/design-system.md` (do skill `hallmark` chốt). Tránh tím gradient, glassmorphism và copy kiểu "AI-powered". Animation dùng `motion`, luôn tôn trọng `prefers-reduced-motion`. Mascot Én là bộ SVG tự chuyển động trong `public/mascot/` (xem `docs/MASCOT.md`), tư thế lấy từ `mascotStateFrom`.
- **Stack:** Node 22, pnpm, TS strict, Biome, Vitest (`MockLanguageModelV4` và `simulateReadableStream` cho agent), Playwright (fake LLM ở `e2e/fake-llm.ts`). Thư mục `kaggle/` dùng Python 3.11, uv và pytest. Unit test không gọi mạng thật.
- Code tối giản (ponytail): không thêm abstraction hay option "để sau". Shortcut có giới hạn đã biết thì ghi comment `// shortcut: <giới hạn>, <khi nào nâng cấp>`.

## Lệnh thường dùng

```bash
pnpm install
pnpm dev                                   # :3000 (thiếu LLM_BASE_URL → chế độ replay)
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm e2e                                   # Playwright, tự bật fake LLM :8089
pnpm eval:replay                           # eval tất định, chạy trong CI
pnpm eval:live -- --k 3 --split test       # cần Kaggle bật
pnpm bake                                  # sinh data/*.json từ data/curated
pnpm record -- --id <id> --prompt "..."    # ghi replay (cần Kaggle)
pnpm digest -- --all                       # dựng web digest (cần Kaggle + TAVILY_API_KEY)
pnpm smoke:llm                             # kiểm Kaggle endpoint (cần LLM_BASE_URL, LLM_API_KEY)

# Kaggle notebooks
uv run --project kaggle pytest kaggle/tests -q
uv run --project kaggle python kaggle/build_notebooks.py   # sinh lại serve.ipynb, bench.ipynb
```

## Biến môi trường

| Biến                                                              | Nơi đặt                                  | Dùng cho                                 |
| ----------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`                        | Vercel, `.env.local`                     | llama-server trên Kaggle qua ngrok       |
| `LIVE_PASSCODE`                                                   | Vercel                                   | Mở khóa chat live (live gate)            |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`              | Vercel                                   | Rate limit, link chia sẻ `trip:<id>`     |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Vercel                                   | Tracing                                  |
| `NEXT_PUBLIC_SITE_URL`                                            | Vercel                                   | Metadata, URL chia sẻ                    |
| `TAVILY_API_KEY`                                                  | chỉ `.env.local` (không đặt trên Vercel) | `pnpm digest` dựng web digest            |
| `ALLOW_LOCAL_LLM`                                                 | CI, local                                | Cho phép `http://127.0.0.1:*` (fake LLM) |
| `NGROK_AUTHTOKEN`, `NGROK_DOMAIN`, `LLM_API_KEY`, `HF_TOKEN`      | Kaggle Secrets                           | Notebook serve                           |
| `VERCEL_AUTOMATION_BYPASS_SECRET`                                 | GitHub Secrets                           | Playwright trên preview                  |

## Kaggle

- `kaggle/serve.ipynb` được sinh từ `kaggle/src/*.py` bằng `build_notebooks.py`. Sửa source rồi sinh lại, đừng sửa notebook tay (test sync sẽ fail).
- Dataset private duy nhất: `llamacpp-sm75-bin` (tái dùng từ dự án luật lao động). GGUF tải từ Hugging Face vào `/kaggle/temp` lúc chạy notebook. Model đang dùng ghi ở `docs/adr/0001-model-choice.md`.
- Runbook bật và tắt: `docs/runbook-kaggle.md`. Xong demo phải **Stop session**.
- `serve.ipynb` không giữ cell chạy: server và ngrok chạy nền, `threading.Timer` tắt sau `DEMO_MINUTES` (≤ 120), không heartbeat, không tự khởi động lại (`docs/adr/0003-kaggle-bounded-hold.md`).
