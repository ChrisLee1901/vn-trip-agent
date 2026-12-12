# Architecture

Én is one Next.js 16 app on Vercel plus one self-hosted model on Kaggle.

![Full system architecture](diagrams/architecture-sketch.png)

![Architecture, short version](diagrams/architecture.svg)

## Parts

- **Browser.** Next.js UI in Vietnamese and English. It streams the chat, shows the itinerary, map, weather and a status badge for the model. When the model is offline it plays recorded runs (`data/replays`) instead.
- **`/api/chat`.** Node route handler on Vercel. It checks the live gate cookie (`LIVE_PASSCODE`) and a per-IP rate limit, then runs the agent. The route stops at 240 s and the UI offers "Continue".
- **Agent loop.** A `ToolLoopAgent` from AI SDK 7. It stops when `submit_itinerary` returns `ok` or at step 14. The system prompt and tool schema stay byte-identical between steps so llama-server reuses its prompt cache, and the trip state goes last. From 60% of the token budget, old tool results are replaced with short stubs.
- **LLM.** `llama-server` (llama.cpp) on Kaggle, reached through ngrok and `@ai-sdk/openai-compatible`. The base URL must match an ngrok allowlist. Thinking is off. Model choice: [ADR 0001](adr/0001-model-choice.md). Notebook lifetime: [ADR 0003](adr/0003-kaggle-bounded-hold.md). Runbook: [runbook-kaggle.md](runbook-kaggle.md).
- **Tools and data.** `search_places`, `get_weather`, `get_travel`, `convert_currency`, `get_holidays` and `web_digest`. Place, travel, climate and holiday data are JSON baked from `data/curated/*.yaml` with `pnpm bake`. Only Open-Meteo and the exchange-rate API are called live, through an allowlisted fetch with cache and fallback. `web_digest` reads a pre-built, source-checked digest (see [ADR 0002](adr/0002-web-digest.md)); web text is untrusted and never changes places, times or prices.
- **Scheduler and validator.** `submit_itinerary` takes a draft of ordered place ids. `scheduleItinerary` computes times, costs and legs, `validateItinerary` checks them, and `finalizePlan` alone sets `valid`, `best_effort` or `infeasible`.
- **Replays.** Five recorded runs, played back with the same stream format as live chat. Share links and the run viewer (`/runs`) use the same stored data.
- **MCP.** The same tools are exposed at `/api/mcp/mcp`, with no LLM. See [mcp.md](mcp.md).

## Tool loop

![Tool loop](diagrams/tool-loop.svg)

1. The model reads the prompt and the trip state, then calls data tools.
2. It submits a draft: place ids per day, never times or prices.
3. Code schedules the draft and validates it. The reply lists violations (closed place, over budget, duplicate, day overflow, rain on an outdoor stop).
4. If there are violations the model fixes the draft and submits again. From step 12 the call is forced to `submit_itinerary`.
5. `finalizePlan` sets the status. A plan with remaining violations is shown as `best_effort` or `infeasible`, never as valid.

## When the model is offline

The model can disappear at any time. Every call to it has a timeout, the UI stops its spinner within a few seconds, the mascot changes to `sleeping` or `error`, and a button opens the recorded trips. There is no fallback to another model.
