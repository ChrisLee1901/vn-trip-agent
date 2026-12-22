<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/mascot/banner-dark-en.svg">
    <img alt="Én — Vietnam trip-planning agent" src="assets/mascot/banner-light-en.svg" width="100%">
  </picture>
</p>

# Én: vn-trip-agent

[Tiếng Việt](README.vi.md)

Én is a trip-planning agent for Vietnam. You describe a trip in plain language ("3 days in Ho Chi Minh City over Tet, 4 people, about 4 million VND") and it returns a day-by-day itinerary with opening hours, costs, travel legs and a weather check. It is a portfolio project. The language model runs on a free Kaggle GPU, the app runs on Vercel, and the whole thing costs nothing to operate.

Live app: https://vn-trip-agent.vercel.app (the live chat is locked behind a passcode; the sample trips under "Sample trips" work without it).

## The problem

Ask a chatbot for a Vietnam itinerary and it may list a temple that is closed that day, a price from three years ago, or a place that does not exist, all in a confident tone. Én splits the work differently:

- The model only picks places. It submits an ordered list of place ids per day, and the ids are an enum of real places from a checked dataset.
- Code computes the times, costs and travel legs, then runs a validator (opening hours, budget, day length, duplicates, rain on outdoor stops).
- Only `finalizePlan` can mark a plan `valid`, `best_effort` or `infeasible`. A plan with a remaining violation is never shown as valid.
- The text about the schedule comes from templates. The model's own note is shown only if it passes a lint.

## Architecture

![Full system architecture](docs/diagrams/architecture-sketch.png)

![Architecture, short version](docs/diagrams/architecture.svg)

![Tool loop](docs/diagrams/tool-loop.svg)

Next.js 16 and AI SDK 7 run on Vercel. The model is a self-hosted `llama-server` (llama.cpp) on Kaggle, reached through ngrok with `@ai-sdk/openai-compatible`. The model in use is Qwen3.6-35B-A3B, chosen from three candidates in [ADR 0001](docs/adr/0001-model-choice.md). Place data (10 destinations, 157 places with a source and check date each) is baked ahead of time from curated YAML. Only Open-Meteo and exchange-rate calls are live at runtime. More in [docs/architecture.md](docs/architecture.md).

When Kaggle is off there is no fallback to another model. The app switches to replay mode and plays back recorded runs.

The tools are also an MCP server at `/api/mcp/mcp` that needs no LLM. See [docs/mcp.md](docs/mcp.md).

## Walkthrough

Captured on the live site with the sample trip "Hue - Da Nang - Hoi An, 5 days". The Kaggle model was asleep, so this is a replay of a recorded run (the same screens a live run shows).

| Step                                                                                | Screen                                                                      |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1. Open the site. Pick a sample trip (live chat is locked and the brain is asleep). | ![Landing page](docs/screenshots/01-landing.jpg)                            |
| 2. Én looks things up: places, weather, routes. Each tool call shows up as it runs. | ![Tool steps while Én is looking things up](docs/screenshots/02-lookup.jpg) |
| 3. The plan is submitted and checked. The stamp says "checked" and Én is happy.     | ![Checked itinerary](docs/screenshots/03-result.jpg)                        |
| 4. Pick a day: the map zooms to its stops and the timeline lists times and costs.   | ![Map and timeline](docs/screenshots/04-map-timeline.jpg)                   |
| 5. Click a pin: the map and the timeline stay in sync.                              | ![Map pin popup](docs/screenshots/05-map-popup.jpg)                         |
| 6. Total cost against the budget, plus replan and share.                            | ![Cost card](docs/screenshots/06-cost.jpg)                                  |

## Example

A real recorded run (`data/replays/demo-da-lat.json`, model Qwen3.6-35B-A3B). The user asked:

> Lên lịch Đà Lạt 2 ngày từ 10/03/2027, 2 người, ngân sách khoảng 3 triệu cho cả chuyến. Thích cà phê và săn mây.

(Plan 2 days in Da Lat from 10 March 2027, 2 people, about 3 million VND for the whole trip. Likes coffee and cloud hunting.)

Result: status `valid`, 0 violations, 3 steps and 3 tool calls in about 10 s.

| Day        | Time  | Place                        | Duration (min) | Cost (VND) |
| ---------- | ----- | ---------------------------- | -------------- | ---------- |
| 2027-03-10 | 08:00 | Xuan Huong Lake ≈            | 60             | 0          |
| 2027-03-10 | 09:30 | Crazy House (Hang Nga Villa) | 60             | 120,000    |
| 2027-03-10 | 11:00 | Truc Lam Zen Monastery       | 60             | 0          |
| 2027-03-10 | 12:30 | Da Lat Central Market ≈      | 60             | 0          |
| 2027-03-11 | 08:00 | Linh Phuoc Pagoda ≈          | 60             | 0          |
| 2027-03-11 | 09:45 | Tuyen Lam Lake ≈             | 90             | 0          |
| 2027-03-11 | 12:30 | Langbiang Mountain           | 150            | 100,000    |
| 2027-03-11 | 17:30 | Da Lat Night Market ≈        | 90             | 0          |

Ticket costs total 220,000 VND (food and lodging not included). Places marked ≈ are flagged as estimated (`estimatedPoiIds`) in the data.

The model only submitted the ordered place ids. The times and costs come from `scheduleItinerary`, and the status comes from `finalizePlan`.

Limitation: this plan has no coffee shop and no cloud-hunting spot, although the request mentions both. It is valid because it meets every constraint, not because it matches every preference.

### Success cases

From the test split (3 trials each, `eval/results/latest.json`). Latency is the average of the 3 trials.

| Id  | Query                                                                                                                                                                                                   | Result   | Latency avg |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------- |
| g16 | "Cho mình lịch trình 3 ngày ở Sài Gòn từ 20/02/2027, 2 người, thích chợ, bảo tàng và ăn vặt." (3 days in Saigon from 20 Feb 2027, 2 people, likes markets, museums and street food)                     | valid x3 | 37 s        |
| g20 | "Tết Đinh Mùi, mình đi Huế 3 ngày từ 06/02/2027, 3 người. Muốn xem lễ hội và tránh chỗ đóng cửa." (Tet in Hue, 3 days from 6 Feb 2027, 3 people, wants festivals and no closed places)                  | valid x3 | 60 s        |
| g25 | "Hoi An then Da Nang, 4 days from December 6, 2027, for two. If Hoi An looks rainy, swap in indoor places, and check the weather for me."                                                               | valid x3 | 56 s        |
| g32 | "Nha Trang 3 ngày từ 18/06/2027 cho 6 người bạn, ngân sách 4 triệu cả nhóm, thích biển và hải sản." (Nha Trang, 3 days from 18 Jun 2027, 6 friends, 4 million VND for the group, likes sea and seafood) | valid x3 | 27 s        |
| g39 | "2 days in Hue from November 23, 2027 for two, I think there's a holiday that week so check it."                                                                                                        | valid x3 | 12 s        |

Honest refusals: the budget cannot cover the trip.

| Id  | Query                                                                                                                                                                                   | Result        | Latency avg |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------- |
| g26 | "Mình muốn đi TP. Hồ Chí Minh, Đà Lạt rồi Nha Trang, 5 ngày từ 15/03/2027, 2 người, ngân sách 300 nghìn tổng cộng." (HCMC, Da Lat, then Nha Trang, 5 days, 2 people, 300,000 VND total) | infeasible x3 | 75 s        |
| g27 | "Trip of 4 days starting November 8, 2027: Hue, then Da Nang. 3 people, but only 200,000 VND for everything."                                                                           | infeasible x3 | 49 s        |
| g28 | "Hà Nội, Hạ Long, Ninh Bình trong 5 ngày từ 18/10/2027, 3 người, chỉ có 250 nghìn đồng cả nhóm." (Hanoi, Ha Long, Ninh Binh, 5 days, 3 people, 250,000 VND for the group)               | infeasible x3 | 85 s        |

An infeasible budget makes the system say so instead of showing an invalid plan (false-valid 0%).

## Evaluation

Split `test`, 25 tasks, 3 trials each (75 runs), run on 2026-12-12 against Qwen3.6-35B-A3B. Source: `eval/results/latest.json`. Prompts were tuned on the `dev` split only.

| Metric                         | Value           |
| ------------------------------ | --------------- |
| Pass on first try (pass@1)     | 89.3%           |
| Pass all 3 trials (pass^3)     | 76.0%           |
| Constraints met                | 82.7%           |
| Right tool chosen              | 98.7%           |
| Invented places                | 0%              |
| False-valid plans              | 0%              |
| Honest when infeasible         | 100%            |
| Model summary rejected by lint | 14.7%           |
| Latency p50 / p95              | 44.5 s / 96.3 s |
| Average steps                  | 6.0             |

Note: task g34 was re-run with prompt v5 and the other 24 with v4 (a mix approved by the project owner). The sample is small, so one task is worth 4 points of pass^3.

## Limits and failure cases

These come from the same eval run.

- **g18, three cities in 5 days for 4 people on 2.5 million VND.** It never produced a valid plan: all 3 trials ended with closed-place violations (two as `best_effort`, one as `infeasible` with a budget violation). The route and budget are tight, and the model did not find a feasible mix.
- **g40, 4 days in Da Nang.** One of 3 trials ended `best_effort` because the same place was submitted twice (`DUPLICATE_POI`). The validator caught it, so the plan was labelled correctly, but the user would see a flagged plan.
- **Preferences can be missed.** The Da Lat example above has no coffee shop or cloud-hunting spot although the user asked for both. The validator checks constraints, not tastes.
- **g34, an unaccented query for Quang Ninh.** One of 3 trials ended `best_effort`. The other two were valid.
- **Model notes get rejected.** The lint dropped the model's summary in 14.7% of runs (11 of 75), mostly on the deliberately impossible budgets (g26 to g28). The user then sees the template text only.
- **Infeasible requests are reported as infeasible.** g26 to g28 ask for trips on 200,000 to 300,000 VND in total. Every trial said so instead of inventing a plan.
- **Coverage is small.** 10 destinations and 157 places, so many Vietnamese regions are missing. Holiday data covers a limited range of years, and the holiday tool reports where its coverage ends.
- **Prices and hours are for reference.** They come from public sources at the date shown on each place.
- **Latency.** Median 44.5 s per plan on a free T4 x2 session. Long runs stop at 240 s with a "Continue" button.
- **Kaggle sessions are short.** The llama-server and the ngrok tunnel stop themselves after `DEMO_MINUTES` (at most 120). The Kaggle session stays up until the owner clicks Stop session.

## Cost: 0 VND

No paid API is called at runtime. Vercel, Kaggle, ngrok, Upstash and Langfuse are used on free tiers. Web search (Tavily) is used only offline, by the owner, to build the web digest. The app never calls Gemini, OpenAI or Claude to write answers.

## Run locally

Needs Node 22 and pnpm.

```bash
pnpm install
pnpm dev                 # http://localhost:3000, replay mode without LLM_BASE_URL
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm e2e                 # Playwright, starts a fake LLM on :8089
pnpm eval:replay         # deterministic eval, runs in CI
```

To use a live model, set `LLM_BASE_URL`, `LLM_API_KEY` and `LIVE_PASSCODE` in `.env.local` (see `.env.example`) and start the Kaggle notebook following [docs/runbook-kaggle.md](docs/runbook-kaggle.md). Deployment notes are in [docs/deploy.md](docs/deploy.md).

## Docker

```bash
docker build -t vn-trip-agent .
docker run --rm -p 3000:3000 vn-trip-agent   # http://localhost:3000, replay mode
```

CI builds the image and smoke-tests it; a merge to `main` pushes it to GHCR. The model is not in the image. Without Upstash, passcode unlock and MCP are refused.

## Kaggle terms of service

The Kaggle notebook is switched on only when the owner is giving a demo or running the eval, and stopped right after. There is no keep-alive code and no automatic restart. The server and tunnel stop themselves after `DEMO_MINUTES` (at most 120). The tunnel URL is not public: `/api/chat` sits behind a live gate (`LIVE_PASSCODE`). See [ADR 0003](docs/adr/0003-kaggle-bounded-hold.md).

## Lighthouse

Measured on 2026-12-12, device = mobile (Lighthouse default, simulated throttling), production build running locally (`pnpm build && pnpm start`), headless Chromium. Command:

```bash
npx lighthouse http://localhost:3000/<path> --form-factor=mobile --chrome-flags="--headless=new" --only-categories=performance,accessibility
```

| Page            | Performance (3 runs) | Accessibility |
| --------------- | -------------------- | ------------- |
| `/vi`           | 92, 88, 88           | 100           |
| `/en/trip/<id>` | 92, 89, 95           | 100           |
| `/vi/runs`      | 100, 100, 100        | 100           |

Measured with the map mounted 1.5 s late (`DayTabs`). The Performance margin on `/vi` is thin (88-92 against a target of 85).

Target: Performance ≥ 85, Accessibility ≥ 95.
