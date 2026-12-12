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

## Preview e2e

`preview-e2e.yml` chạy khi Vercel gửi `repository_dispatch` `vercel.deployment.success`, cần GitHub secret
`VERCEL_AUTOMATION_BYPASS_SECRET` (Deployment Protection > Protection Bypass for Automation).
Workflow chỉ hiệu lực sau khi vào `main`. Tên field payload (`client_payload.url`, `client_payload.git.sha`)
chưa kiểm ở dispatch thật. Nếu status `preview-e2e` không hiện trên PR thì để mức advisory,
chỉ bắt buộc `ci-ok`.

## Không dùng BotID

BotID Basic phải tích hợp code, thêm CSP và bypass cho e2e. `/api/chat`, `/api/live/unlock`, `/api/trips` đã có live gate và rate limit theo IP nên bỏ. Thêm lại nếu thấy lạm dụng.

Preview e2e probe: PR thử để kiểm payload repository_dispatch.
