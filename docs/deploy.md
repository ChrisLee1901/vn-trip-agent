# Deploy (Vercel)

Production: https://vn-trip-agent.vercel.app (Git integration, nhánh `main`, Node 22, Next.js).

## Env (Production + Preview)

`LLM_BASE_URL`, `LLM_API_KEY` (Sensitive), `LLM_MODEL`, `LIVE_PASSCODE` (Sensitive, >= 8 ký tự),
`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`,
`LANGFUSE_BASE_URL`, `NEXT_PUBLIC_SITE_URL`.
`TAVILY_API_KEY` không đặt trên Vercel (chỉ `.env.local` khi chạy `pnpm digest`).

## Kiểm tra production (Kaggle tắt)

- `/api/health` -> `{"llm":{"online":false,"model":null},"live":false}`
- `/vi` có mascot `sleeping`
- `/vi/runs` liệt kê 5 recording và kết quả eval mới nhất
- `POST /api/mcp/mcp` (`tools/list`) trả danh sách tool (`search_places`, `get_weather`, ...)

## Không có preview e2e

Đã thử `repository_dispatch` và `deployment_status`: Vercel không tạo GitHub Deployment cho repo này, chỉ đặt
commit status `Vercel` (không kèm URL preview), nên không event nào tới GitHub. Đã bỏ `preview-e2e`.
Job `web` trong `ci` chạy e2e với fake LLM trên mỗi PR; `ci-ok` là check bắt buộc duy nhất.
Muốn có lại: dùng `VERCEL_TOKEN` để tra URL preview từ id deployment, hoặc trigger bằng `status` event.

## Không dùng BotID

BotID Basic phải tích hợp code, thêm CSP và bypass cho e2e. `/api/chat`, `/api/live/unlock`, `/api/trips` đã có live gate và rate limit theo IP nên bỏ. Thêm lại nếu thấy lạm dụng.
