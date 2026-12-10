import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createTripAgent, newTurn, tripUIStream } from "../lib/agent/agent";
import { emptyState } from "../lib/agent/state";
import { env } from "../lib/env";
import { RecordingSchema } from "../lib/replay/types";
import type { Itinerary } from "../lib/trip/schema";

const { values: a } = parseArgs({
  options: {
    id: { type: "string" },
    prompt: { type: "string" },
    "title-vi": { type: "string" },
    "title-en": { type: "string" },
    locale: { type: "string", default: "vi" },
  },
  // `pnpm record -- --x` chuyển thêm "--" vào argv; bỏ nó để parseArgs không coi phần sau là positional.
  args: process.argv.slice(2).filter((x) => x !== "--"),
});
if (!a.id || !a.prompt)
  throw new Error(
    'usage: pnpm record -- --id <id> --prompt "<...>" [--title-vi ..] [--title-en ..]',
  );
const locale = a.locale === "en" ? "en" : "vi";

// Ghi từ chính stream mà route chat gửi cho UI (tripUIStream), nên có cả data-plan-status.
const turn = newTurn(emptyState(`record-${a.id}`), Date.now());
const agent = createTripAgent({ mode: "plan", locale, turn });
const stream = tripUIStream(
  agent,
  [{ id: "u1", role: "user", parts: [{ type: "text", text: a.prompt }] }],
  undefined,
  turn,
);
const t0 = Date.now();
const chunks: { t: number; chunk: never }[] = [];
let steps = 0;
let toolCalls = 0;
let itinerary: Itinerary | null = null;
const submitIds = new Set<string>();
for await (const c of stream) {
  chunks.push({ t: Date.now() - t0, chunk: c as never });
  if (c.type === "start-step") steps++;
  if (c.type === "tool-input-available") {
    toolCalls++;
    if (c.toolName === "submit_itinerary") submitIds.add(c.toolCallId);
  }
  if (c.type === "tool-output-available" && submitIds.has(c.toolCallId)) {
    const o = c.output as { itinerary?: Itinerary };
    if (o.itinerary) itinerary = o.itinerary;
  }
}
const rec = RecordingSchema.parse({
  id: a.id,
  title: { vi: a["title-vi"] ?? a.id, en: a["title-en"] ?? a.id },
  model: env.LLM_MODEL,
  recordedAt: new Date().toISOString(),
  prompt: a.prompt,
  locale,
  chunks,
  itinerary,
  // shortcut: token usage chưa lấy được từ UI stream, ghi 0; nâng cấp khi eval cần số token.
  metrics: { steps, toolCalls, latencyMs: Date.now() - t0, inputTokens: 0, outputTokens: 0 },
});
await mkdir("data/replays", { recursive: true });
await writeFile(`data/replays/${a.id}.json`, `${JSON.stringify(rec)}\n`);
console.log(`recorded ${a.id}: ${chunks.length} chunks, ${steps} steps, itinerary=${!!itinerary}`);
