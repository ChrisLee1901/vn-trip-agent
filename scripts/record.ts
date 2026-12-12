import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createTripAgent, newTurn, tripUIStream } from "../lib/agent/agent";
import { emptyState } from "../lib/agent/state";
import { env } from "../lib/env";
import { trackSubmit } from "../lib/replay/track";
import { RecordingSchema } from "../lib/replay/types";

const { values: a } = parseArgs({
  options: {
    id: { type: "string" },
    prompt: { type: "string" },
    "title-vi": { type: "string" },
    "title-en": { type: "string" },
    locale: { type: "string", default: "vi" },
    /** Đường dẫn recording gốc: ghi chế độ replan trên lịch của nó. */
    base: { type: "string" },
  },
  // `pnpm record -- --x` chuyển thêm "--" vào argv; bỏ nó để parseArgs không coi phần sau là positional.
  args: process.argv.slice(2).filter((x) => x !== "--"),
});
if (!a.id || !a.prompt)
  throw new Error(
    'usage: pnpm record -- --id <id> --prompt "<...>" [--title-vi ..] [--title-en ..] [--base <recording.json>]',
  );
const locale = a.locale === "en" ? "en" : "vi";

// Ghi từ chính stream mà route chat gửi cho UI (tripUIStream), nên có cả data-plan-status.
const turn = newTurn(emptyState(`record-${a.id}`), Date.now());
const base = a.base
  ? (RecordingSchema.parse(JSON.parse(await readFile(a.base, "utf8"))).itinerary ?? undefined)
  : undefined;
const agent = createTripAgent({
  mode: base ? "replan" : "plan",
  itinerary: base,
  locale,
  turn,
});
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
const track = trackSubmit();
for await (const c of stream) {
  chunks.push({ t: Date.now() - t0, chunk: c as never });
  if (c.type === "start-step") steps++;
  if (c.type === "tool-input-available") toolCalls++;
  track.push(c as never);
}
const { itinerary } = track;
if (track.error || !track.sawSubmit || !itinerary) {
  console.error(
    `record ${a.id} failed (error chunk=${track.error}, submit seen=${track.sawSubmit}, itinerary=${!!itinerary}); not writing replay`,
  );
  process.exit(1);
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
