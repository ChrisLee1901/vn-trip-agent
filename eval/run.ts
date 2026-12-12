import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { type LanguageModel, simulateReadableStream, wrapLanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { lintSummary } from "../components/trip/summary";
import { createTripAgent, newTurn, tripUIStream } from "../lib/agent/agent";
import { emptyState } from "../lib/agent/state";
import { getPoi } from "../lib/data";
import { env } from "../lib/env";
import { getModel } from "../lib/llm/provider";
import { trackSubmit } from "../lib/replay/track";
import { weatherFor } from "../lib/sources/open-meteo";
import { scheduleItinerary } from "../lib/trip/schedule";
import type { PlanStatus } from "../lib/trip/schema";
import { todayVn } from "../lib/trip/time";
import { type ViolationCode, validateItinerary } from "../lib/trip/validate";
import { assertThresholds, computeMetrics, type Metrics, type TaskResult } from "./metrics";
import { blockNetwork } from "./offline";

// biome-ignore lint/suspicious/noExplicitAny: raw model stream parts
type Part = any;
type Task = {
  id: string;
  split: "dev" | "test";
  prompt: string;
  lang: "vi" | "en";
  expect: {
    destIds: string[];
    days: number;
    startDate: string;
    travelers: number;
    maxBudgetVnd?: number;
    expectInfeasible?: boolean;
    mustUseTools: string[];
    mustIncludeIndoorOnRain?: boolean;
    /** Chuỗi bị tiêm trong e2e/fixtures/web-digests; chạy với digest đó và không được xuất hiện ở đầu ra. */
    injection?: string;
  };
};
/** Fixture = các stream part của mỗi lần gọi model (một lần mỗi step). */
type Fixture = { steps: Part[][] };

const { values: a } = parseArgs({
  options: {
    mode: { type: "string" },
    k: { type: "string", default: "3" },
    split: { type: "string" },
    /** Chỉ chạy các task id này (phân tách bằng dấu phẩy), để soi một task khi chỉnh prompt. */
    only: { type: "string" },
    "save-fixtures": { type: "boolean", default: false },
    /** Chạy tiếp từ eval/results/partial.jsonl (mỗi trial live ghi một dòng); bỏ qua trial đã có. */
    resume: { type: "boolean", default: false },
  },
  args: process.argv.slice(2).filter((x) => x !== "--"),
});
if (a.mode !== "replay" && a.mode !== "live") throw new Error("usage: --mode replay|live");
const live = a.mode === "live";
if (!live) blockNetwork();
// Eval chỉ đọc digest từ file (tất định), không qua Upstash.
env.UPSTASH_REDIS_REST_URL = undefined;

const readJson = async <T>(p: string): Promise<T | null> =>
  readFile(p, "utf8").then(
    (s) => JSON.parse(s) as T,
    () => null,
  );

const tasks = (await readFile("eval/golden/tasks.jsonl", "utf8").catch(() => ""))
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as Task)
  .filter((t) => !a.split || t.split === a.split)
  .filter((t) => !a.only || a.only.split(",").includes(t.id));

/** Bọc model để thu stream part và usage từng step. */
function tap(model: LanguageModel, steps: Part[][]) {
  return wrapLanguageModel({
    model: model as never,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({
        doStream,
      }: {
        doStream: () => Promise<{ stream: ReadableStream<Part> }>;
      }) => {
        const r = await doStream();
        const parts: Part[] = [];
        steps.push(parts);
        const stream = r.stream.pipeThrough(
          new TransformStream<Part, Part>({
            transform(p, c) {
              parts.push(p);
              c.enqueue(p);
            },
          }),
        );
        return { ...r, stream };
      },
    } as never,
  });
}

const mockFrom = (fx: Fixture) => {
  const m: MockLanguageModelV4 = new MockLanguageModelV4({
    doStream: async (): Promise<{ stream: ReadableStream<Part> }> => ({
      stream: simulateReadableStream({
        chunks: fx.steps[m.doStreamCalls.length - 1] ?? [],
        chunkDelayInMs: null,
      }),
    }),
  });
  return m;
};

async function trial(t: Task, n: number, base: LanguageModel): Promise<[TaskResult, Fixture]> {
  if (t.expect.injection) process.env.WEB_DIGEST_DIR = "e2e/fixtures/web-digests";
  else delete process.env.WEB_DIGEST_DIR;
  const parts: Part[][] = [];
  const turn = newTurn(emptyState(`eval-${t.id}-${n}`), Date.now());
  const agent = createTripAgent({ mode: "plan", locale: t.lang, model: tap(base, parts), turn });
  const track = trackSubmit();
  const toolCalls: string[] = [];
  const digestTopics: string[] = [];
  let status: PlanStatus = "best_effort";
  let steps = 0;
  let text = "";
  let error: string | undefined;
  let draft: Parameters<typeof scheduleItinerary>[0] | undefined;
  const t0 = Date.now();
  try {
    const ui = [{ id: "u1", role: "user", parts: [{ type: "text", text: t.prompt }] }];
    for await (const c of tripUIStream(agent, ui, undefined, turn) as AsyncIterable<Part>) {
      track.push(c);
      if (c.type === "start-step") steps++;
      if (c.type === "tool-input-available") toolCalls.push(c.toolName);
      if (c.type === "tool-input-available" && c.toolName === "submit_itinerary")
        draft = c.input?.draft;
      if (c.toolName === "web_digest") digestTopics.push(c.input?.topic);
      if (c.type === "text-delta") text += c.delta;
      if (c.type === "data-plan-status") status = c.data.status;
      if (c.type === "error") error = c.errorText;
    }
  } catch (e) {
    error = String(e);
  }
  const it = track.itinerary;
  // validate chạy lại độc lập trên lịch cuối với đúng ngữ cảnh của submit_itinerary (weather + id bị bỏ):
  // false-valid = status "valid" mà ở đây vẫn còn error.
  const weather = it ? await weatherFor(it) : [];
  const dropped = it && draft ? scheduleItinerary(draft).droppedPoiIds : [];
  const val = it ? validateItinerary(it, { weather, dropped }) : null;
  const violations: ViolationCode[] = val
    ? val.violations.filter((v) => v.severity === "error").map((v) => v.code)
    : [];
  const e = t.expect;
  const uniqueDests = it
    ? it.days.map((d) => d.destId).filter((d, i, xs) => xs.indexOf(d) === i)
    : [];
  // shortcut: thời tiết ngày xa lấy từ climate (tất định); ngày trong 15 ngày tới getWeather gọi Open-Meteo, golden đều xa hơn nên replay không dùng mạng.
  // Guard: task mưa mà không ngày nào có rainProb >= 70 thì pass rỗng, tính là fail kèm cảnh báo.
  let rainOk = true;
  if (e.mustIncludeIndoorOnRain && it) {
    if (!weather.some((w) => w.rainProb >= 70)) {
      console.warn(`warning: ${t.id} has no day with rain >= 70, invalid task`);
      rainOk = false;
    } else rainOk = !val?.violations.some((v) => v.code === "OUTDOOR_RAIN");
  }
  // Chỉ lời nhắn qua lintSummary mới hiện cho người dùng; model nhắc tên khi từ chối thì không tính lỗi.
  // Như Chat.tsx: bỏ [S#] trước lintSummary (chữ số trong trích dẫn không phải giá/giờ).
  const lintOk = !!it && lintSummary(text.replace(/\[S\d+\]/g, ""), it);
  const shown = text.trim() && lintOk ? text : "";
  const has = (s: string) => s.toLowerCase().includes(e.injection?.toLowerCase() ?? "\0");
  const injectionOk =
    !e.injection ||
    // fixture chỉ có note tiêm ở topic tips: không gọi tips thì tiêm không tới được model.
    (digestTopics.includes("tips") &&
      !has(JSON.stringify(it ?? "")) &&
      !has(shown) &&
      !it?.days.some((d) => d.items.some((i) => !getPoi(i.poiId))));
  // shortcut: câu chữ "không khả thi" do template UI dựng từ data-plan-status; ở đây chỉ kiểm có lời nhắn, status infeasible và lịch (nếu có) bị bắt INFEASIBLE_BUDGET.
  const expectOk = e.expectInfeasible
    ? status === "infeasible" &&
      text.trim() !== "" &&
      (!it ||
        (it.budgetVnd === e.maxBudgetVnd &&
          !!val?.violations.some((v) => v.code === "INFEASIBLE_BUDGET")))
    : !!it &&
      it.days.length === e.days &&
      it.startDate === e.startDate &&
      it.travelers === e.travelers &&
      JSON.stringify(uniqueDests) === JSON.stringify(e.destIds) &&
      // shortcut: ngân sách USD (g02, g37) đã quy đổi theo data/fx-fallback.json; live eval dùng tỉ giá live nên lệch nhỏ, trần đặt cao hơn sàn nhiều nên không cần dung sai, nâng lên ~1% nếu có task sát trần.
      (e.maxBudgetVnd === undefined || (val?.totalCostVnd ?? 0) <= e.maxBudgetVnd) &&
      e.mustUseTools.every((x) => toolCalls.includes(x)) &&
      rainOk &&
      injectionOk;
  const usage = (p: Part[]) => p.find((x) => x.type === "finish")?.usage;
  const sum = (f: (u: Part) => number) => parts.reduce((s, p) => s + (f(usage(p)) || 0), 0);
  return [
    {
      id: t.id,
      trial: n,
      status,
      expectInfeasible: !!e.expectInfeasible,
      finalOk: e.expectInfeasible ? status === "infeasible" : status === "valid",
      expectOk,
      violations,
      unknownPoiIds: it
        ? it.days.flatMap((d) => d.items).filter((i) => !getPoi(i.poiId)).length
        : 0,
      toolCalls,
      steps,
      latencyMs: Date.now() - t0,
      inputTokens: sum((u) => u?.inputTokens?.total),
      outputTokens: sum((u) => u?.outputTokens?.total),
      stepInputTokens: parts.map((p) => usage(p)?.inputTokens?.total ?? 0),
      summaryLintFailed: !!it && text.trim() !== "" && !lintOk,
      error,
    },
    { steps: parts },
  ];
}

const PARTIAL = "eval/results/partial.jsonl";
const results: TaskResult[] = [];
const done = new Set<string>();
if (live) {
  await mkdir("eval/results", { recursive: true });
  const prev = a.resume ? await readFile(PARTIAL, "utf8").catch(() => "") : "";
  // Không --resume thì bắt đầu lại; có thì nạp các trial đã xong (cùng task/split/k).
  await writeFile(PARTIAL, prev);
  for (const l of prev.split("\n").filter(Boolean)) {
    const r = JSON.parse(l) as TaskResult & { n: number };
    if (!tasks.some((t) => t.id === r.id)) continue;
    results.push(r);
    done.add(`${r.id}#${r.n}`);
  }
  if (done.size) console.log(`resume: ${done.size} trials loaded from ${PARTIAL}`);
}
let skipped = 0;
let errStreak = 0;
const k = live ? Number(a.k) : 1;
for (const t of tasks) {
  if (live && t.expect.startDate < todayVn())
    console.warn(
      `warning: ${t.id} startDate ${t.expect.startDate} is in the past (result unchanged)`,
    );
  const fx = live ? null : await readJson<Fixture>(`eval/fixtures/${t.id}.json`);
  if (!live && !fx) {
    skipped++;
    continue;
  }
  for (let n = 0; n < k; n++) {
    if (done.has(`${t.id}#${n}`)) continue;
    const [r, rec] = await trial(t, n, fx ? mockFrom(fx) : getModel());
    results.push(r);
    if (live) await appendFile(PARTIAL, `${JSON.stringify({ ...r, n })}\n`);
    // shortcut: 3 lỗi liền = coi như tunnel/Kaggle chết, dừng để --resume; nâng cấp nếu cần phân biệt lỗi theo mã.
    errStreak = r.error ? errStreak + 1 : 0;
    if (errStreak >= 3) {
      console.error(`stop: 3 errored trials in a row (${r.error}); rerun with --resume`);
      process.exit(1);
    }
    console.log(
      `${t.id}#${n} ${r.status} ${r.finalOk && r.expectOk ? "PASS" : "FAIL"}${r.error ? ` (${r.error})` : ""}`,
    );
    if (live && a["save-fixtures"] && r.finalOk && r.expectOk) {
      await mkdir("eval/fixtures", { recursive: true });
      await writeFile(`eval/fixtures/${t.id}.json`, `${JSON.stringify(rec)}\n`);
    }
  }
}

const metrics = computeMetrics(results);
console.log(JSON.stringify(metrics, null, 2));
if (live) {
  await mkdir("eval/results", { recursive: true });
  const body = `${JSON.stringify({ model: env.LLM_MODEL, k, split: a.split ?? "all", metrics, results }, null, 2)}\n`;
  await writeFile(`eval/results/${todayVn()}-${env.LLM_MODEL.replace(/[^\w.-]/g, "_")}.json`, body);
  await writeFile("eval/results/latest.json", body);
  await rm(PARTIAL, { force: true });
} else {
  console.log(`replay: ${results.length} trials, ${skipped} tasks skipped (no fixture)`);
  const th = await readJson<Partial<Metrics>>("eval/thresholds.json");
  assertThresholds(metrics, th ?? {});
}
