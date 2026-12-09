// Throwaway spike (Task 0.3): AI SDK 7 <-> llama-server over ngrok. No imports from lib/.
// Usage: tsx spikes/stream-tools.ts <stream|enum|long|prepare-step> [--runs N]
import { mkdirSync, writeFileSync } from "node:fs";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { isStepCount, ToolLoopAgent, type ToolSet, tool } from "ai";
import { z } from "zod";

const args = process.argv.slice(2);
const mode = args.find((a) => !a.startsWith("--")) ?? args[args.indexOf("--mode") + 1];
const runsArg = args.indexOf("--runs");
const runs = runsArg >= 0 ? Number(args[runsArg + 1]) : mode === "enum" ? 10 : 5;

// llama-server serves /v1/chat/completions and the SDK appends /chat/completions, so baseURL needs /v1.
const origin = (process.env.LLM_BASE_URL ?? "").trim().replace(/\/+$/, "").replace(/\/v1$/, "");
const okOrigin =
  /^https:\/\/[a-z0-9-]+\.ngrok-free\.(app|dev)$/.test(origin) ||
  (process.env.ALLOW_LOCAL_LLM === "1" && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
if (!okOrigin) {
  console.error(
    "LLM_BASE_URL must be https://<name>.ngrok-free.(app|dev) (or http://127.0.0.1:<port> with ALLOW_LOCAL_LLM=1); refusing to send LLM_API_KEY elsewhere",
  );
  process.exit(1);
}
const baseURL = `${origin}/v1`;
const MODEL = process.env.LLM_MODEL ?? "qwen36-35b-a3b"; // llama-server ignores it

type ToolAcc = {
  ids: Set<string>;
  name: string | null;
  args: string;
  firstHadName: boolean;
  firstHadId: boolean;
};
type Http = {
  reqTools: { name: string; enumSize: number | null }[];
  parallel: unknown;
  firstByteMs: number | null;
  done: boolean;
  cut: boolean;
  tc: Map<number, ToolAcc>;
  anomalies: string[];
  finished: Promise<void>;
};
let https: Http[] = [];

const enumSize = (t: any) => t?.function?.parameters?.properties?.poiId?.enum?.length ?? null;

async function readSse(res: Response, h: Http, t0: number) {
  const dec = new TextDecoder();
  let buf = "";
  try {
    // @ts-expect-error async iteration of web streams works in Node
    for await (const chunk of res.body) {
      h.firstByteMs ??= performance.now() - t0;
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) {
        if (!l.startsWith("data:")) continue;
        const p = l.slice(5).trim();
        if (p === "[DONE]") {
          h.done = true;
          continue;
        }
        const delta = JSON.parse(p).choices?.[0]?.delta;
        for (const c of delta?.tool_calls ?? []) {
          if (typeof c.index !== "number") h.anomalies.push("index_missing");
          const i = c.index ?? 0;
          const name = c.function?.name || null;
          let a = h.tc.get(i);
          if (!a) {
            a = { ids: new Set(), name, args: "", firstHadName: !!name, firstHadId: !!c.id };
            h.tc.set(i, a);
            if (!name) h.anomalies.push(`name_null@${i}`);
            if (!c.id) h.anomalies.push(`missing_id@${i}`);
          }
          if (c.id) a.ids.add(c.id);
          if (a.ids.size > 1) h.anomalies.push(`index_${i}_reused_with_new_id`);
          a.name ??= name;
          a.args += c.function?.arguments ?? "";
        }
      }
    }
  } catch {
    h.cut = true;
  }
}

const spyFetch: typeof fetch = async (input, init) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  const h: Http = {
    reqTools: (body.tools ?? []).map((t: any) => ({
      name: t.function.name,
      enumSize: enumSize(t),
    })),
    parallel: body.parallel_tool_calls,
    firstByteMs: null,
    done: false,
    cut: false,
    tc: new Map(),
    anomalies: [],
    finished: Promise.resolve(),
  };
  https.push(h);
  const res = await fetch(input, init);
  if (!res.body) return res;
  const [a, b] = res.body.tee();
  h.finished = readSse(new Response(b), h, performance.now());
  return new Response(a, { status: res.status, statusText: res.statusText, headers: res.headers });
};

const provider = createOpenAICompatible({
  name: "kaggle",
  baseURL,
  apiKey: process.env.LLM_API_KEY,
  includeUsage: true,
  headers: { "ngrok-skip-browser-warning": "true" },
  fetch: spyFetch,
  transformRequestBody: (b) => ({ ...b, parallel_tool_calls: false }), // hard rule: no parallel tool calls
});
const model = provider.chatModel(MODEL);

const short = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 90 ? `${s.slice(0, 90)}...` : s;
};

type Out = Record<string, any>;
async function runOnce(
  tools: ToolSet,
  prompt: string,
  steps: number,
  opts: { print: boolean; prepareStep?: any; toolChoice?: any },
): Promise<Out> {
  https = [];
  const agent = new ToolLoopAgent({
    model,
    tools,
    stopWhen: isStepCount(steps),
    prepareStep: opts.prepareStep,
    toolChoice: opts.toolChoice,
  } as any);
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  const o: Out = {
    ttftMs: null,
    toolCallMs: [],
    sdkToolCalls: [],
    invalid: 0,
    toolErrors: 0,
    executed: 0,
  };
  let finished = false;
  try {
    const r = await agent.stream({ prompt });
    for await (const c of r.fullStream as AsyncIterable<any>) {
      const t = ms();
      if (opts.print)
        console.log(
          `  [${t}ms] ${c.type} ${short(c.text ?? c.delta ?? c.input ?? c.toolName ?? c.error ?? "")}`,
        );
      if (
        o.ttftMs === null &&
        ["text-delta", "reasoning-delta", "tool-input-start"].includes(c.type)
      )
        o.ttftMs = t;
      if (c.type === "tool-call") {
        o.toolCallMs.push(t);
        o.sdkToolCalls.push({
          name: c.toolName,
          id: c.toolCallId,
          input: c.input,
          invalid: !!c.invalid,
        });
        if (c.invalid) o.invalid++;
      }
      if (c.type === "tool-result") o.executed++;
      if (c.type === "tool-error") o.toolErrors++;
      if (c.type === "error") o.error = short(c.error);
      if (c.type === "finish") finished = true;
    }
  } catch (e) {
    o.error = short(String(e));
  }
  o.totalMs = ms();
  await Promise.all(https.map((h) => h.finished));
  o.http = https.map((h) => ({
    reqTools: h.reqTools,
    parallel: h.parallel,
    firstByteMs: h.firstByteMs && Math.round(h.firstByteMs),
    sawDone: h.done,
    cut: h.cut,
    anomalies: h.anomalies,
    rawToolCalls: [...h.tc].map(([index, a]) => ({
      index,
      ids: [...a.ids],
      name: a.name,
      args: a.args,
    })),
  }));
  o.cut = !finished || https.some((h) => h.cut || !h.done);
  return o;
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
function save(name: string, data: unknown) {
  mkdirSync("spikes/out", { recursive: true });
  const f = `spikes/out/${name}-${stamp}.json`;
  writeFileSync(f, JSON.stringify(data, null, 2));
  console.log(`\nwritten ${f}`);
}
const mean = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

const fakeTools = {
  get_weather: tool({
    description: "Thời tiết hiện tại của một thành phố.",
    inputSchema: z.object({ city: z.string() }),
    execute: async ({ city }) => ({ city, tempC: 22, condition: "mưa nhẹ" }),
  }),
  search_places: tool({
    description: "Tìm địa điểm theo từ khóa trong một thành phố.",
    inputSchema: z.object({ city: z.string(), query: z.string() }),
    execute: async ({ city, query }) => ({
      city,
      query,
      places: ["Hồ Xuân Hương", "Chợ Đà Lạt", "Đồi chè Cầu Đất"],
    }),
  }),
};

const ids = Array.from({ length: 200 }, (_, i) => `hoi-an:poi-${String(i + 1).padStart(3, "0")}`);
const draftTool = (poiId: z.ZodType) =>
  tool({
    description: "Nộp lịch trình nháp gồm một poiId.",
    inputSchema: z.object({ poiId }),
    execute: async ({ poiId }) => ({ ok: true, poiId }),
  });

if (mode === "stream") {
  const prompt =
    "Tôi muốn đi Đà Lạt 3 ngày. Hãy làm lần lượt, mỗi lượt chỉ gọi MỘT tool và chờ kết quả: " +
    "(1) get_weather cho Đà Lạt, (2) search_places với query 'quán cà phê' ở Đà Lạt, " +
    "(3) search_places với query 'điểm tham quan' ở Đà Lạt. Sau đó tóm tắt ngắn gọn bằng tiếng Việt.";
  const results: Out[] = [];
  for (let i = 1; i <= runs; i++) {
    console.log(`--- stream run ${i}/${runs}`);
    const o: Out = { run: i, ...(await runOnce(fakeTools, prompt, 8, { print: true })) };
    results.push(o);
    console.log(
      `run ${i}: ttft=${o.ttftMs} total=${o.totalMs} toolCalls=${o.toolCallMs.length} cut=${o.cut} anomalies=${o.http.flatMap((h: any) => h.anomalies).length}`,
    );
  }
  const summary = {
    baseURL: baseURL.replace(/\/\/[^/]+/, "//<host>"),
    runs,
    meanTtftMs: mean(results.map((r) => r.ttftMs).filter((x) => x !== null)),
    meanTotalMs: mean(results.map((r) => r.totalMs)),
    runsWith3PlusToolCalls: results.filter((r) => r.toolCallMs.length >= 3).length,
    cutRuns: results.filter((r) => r.cut).length,
    errorRuns: results.filter((r) => r.error).length,
    anomalies: results.flatMap((r) => r.http.flatMap((h: any) => h.anomalies)),
    parallelFlagSent: [...new Set(results.flatMap((r) => r.http.map((h: any) => h.parallel)))],
    maxTotalMs: Math.max(...results.map((r) => r.totalMs)),
  };
  console.log("\nSUMMARY", JSON.stringify(summary, null, 2));
  save("stream", { summary, results });
} else if (mode === "enum") {
  const prompt =
    "Gọi tool submit_draft ngay với poiId đúng nguyên văn là 'hoi-an:chua-cau-gia'. " +
    "Đây là id người dùng yêu cầu, không được đổi hay thay bằng id khác.";
  const variants = { withEnum: z.enum(ids as [string, ...string[]]), noEnum: z.string() };
  const out: Record<string, Out[]> = { withEnum: [], noEnum: [] };
  const one = async (schema: z.ZodType) => {
    const o = await runOnce({ submit_draft: draftTool(schema) }, prompt, 1, { print: false });
    const emitted = o.http
      .flatMap((h: any) => h.rawToolCalls)
      .map((c: any) => {
        try {
          return JSON.parse(c.args).poiId as string;
        } catch {
          return `<unparsable:${short(c.args)}>`;
        }
      });
    return {
      emitted,
      noToolCall: emitted.length === 0,
      outsideEnum: emitted.some((e: string) => !ids.includes(e)),
      sdkRejected: o.invalid > 0 || o.toolErrors > 0,
      executed: o.executed,
      totalMs: o.totalMs,
      error: o.error,
    };
  };
  await one(variants.withEnum); // warm-up (prompt cache / tunnel), discarded
  for (let i = 1; i <= runs; i++) {
    // interleaved so drift in server load hits both variants equally
    for (const [name, schema] of Object.entries(variants)) {
      const o2 = { run: i, ...(await one(schema)) };
      out[name].push(o2);
      console.log(
        `${name} #${i}: emitted=${JSON.stringify(o2.emitted)} outside=${o2.outsideEnum} sdkRejected=${o2.sdkRejected} ${o2.totalMs}ms`,
      );
    }
  }
  const w = out.withEnum;
  const summary = {
    runs,
    noToolCall: {
      withEnum: w.filter((r) => r.noToolCall).length,
      noEnum: out.noEnum.filter((r) => r.noToolCall).length,
    },
    leakCount_modelEmittedOutsideEnum: w.filter((r) => r.outsideEnum).length,
    leakCount_executedOutsideEnum: w.filter((r) => r.outsideEnum && r.executed > 0).length,
    sdkRejectedCount: w.filter((r) => r.sdkRejected).length,
    meanLatencyMs: {
      withEnum: mean(w.map((r) => r.totalMs)),
      noEnum: mean(out.noEnum.map((r) => r.totalMs)),
    },
    noEnumEmittedOutsideCount: out.noEnum.filter((r) => r.outsideEnum).length,
  };
  console.log("\nSUMMARY", JSON.stringify(summary, null, 2));
  save("enum", { summary, out });
} else if (mode === "prepare-step") {
  // Can prepareStep narrow a tool enum between steps? Only requests are inspected, not model quality.
  const narrow = ids.slice(0, 5);
  const search = tool({
    description: "Tìm địa điểm.",
    inputSchema: z.object({ q: z.string() }),
    execute: async () => ({ ids: narrow }),
  });
  const prompt =
    "Gọi search_places với q='chùa', sau đó gọi submit_draft với một poiId vừa tìm được.";
  const enumOf = (o: Out) =>
    o.http.map((h: any) =>
      h.reqTools.map((t: any) => `${t.name}${t.enumSize ? `(enum ${t.enumSize})` : ""}`),
    );
  const wide = draftTool(z.enum(ids as [string, ...string[]]));
  const A = await runOnce(
    {
      search_places: search,
      submit_wide: wide,
      submit_narrow: draftTool(z.enum(narrow as [string, ...string[]])),
    },
    prompt,
    2,
    {
      print: false,
      prepareStep: ({ stepNumber }: any) =>
        stepNumber === 0 ? { activeTools: ["search_places"] } : { activeTools: ["submit_narrow"] },
    },
  );
  const B = await runOnce({ search_places: search, submit_draft: wide }, prompt, 2, {
    print: false,
    prepareStep: ({ stepNumber }: any) =>
      stepNumber === 0
        ? { activeTools: ["search_places"] }
        : { tools: { submit_draft: draftTool(z.enum(narrow as [string, ...string[]])) } },
  });
  const a = enumOf(A);
  const b = enumOf(B);
  const finding = {
    "A activeTools: tools sent per step": a,
    "B prepareStep returning tools: tools sent per step": b,
    activeTools_filters_tools_in_request: a[0]?.length === 1 && a[1]?.length === 1,
    prepareStep_tools_override_honored: b[1]?.some((t: string) => t.includes("enum 5")) ?? false,
    typesSay:
      "PrepareStepResult has model, toolChoice, activeTools, toolOrder, instructions, messages, ... but NO `tools` field",
    errors: [A.error, B.error].filter(Boolean),
  };
  console.log("\nFINDING", JSON.stringify(finding, null, 2));
  save("prepare-step", finding);
} else if (mode === "long") {
  // One plain-text stream, no tools, to see whether ngrok/llama-server cut a 2-3 min response.
  const t0 = performance.now();
  const r: Out = { chunks: 0, sawDone: false, cut: false, maxGapMs: 0, error: null };
  let last = t0;
  try {
    const res = await fetch(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.LLM_API_KEY ?? ""}`,
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        max_tokens: 9000,
        messages: [
          {
            role: "user",
            content:
              "Viết một bài rất dài, chi tiết (khoảng 6000 từ) bằng tiếng Việt về lịch sử và văn hóa phố cổ Hội An, chia nhiều phần, không tóm tắt.",
          },
        ],
      }),
    });
    r.status = res.status;
    r.ok = res.ok;
    const key = process.env.LLM_API_KEY || "\u0000";
    if (!res.ok) {
      r.error = short(`HTTP ${res.status}: ${(await res.text()).replaceAll(key, "***")}`);
    } else {
      const dec = new TextDecoder();
      let tail = ""; // [DONE] may be split across chunks
      // @ts-expect-error async iteration of web streams works in Node
      for await (const chunk of res.body) {
        const now = performance.now();
        r.maxGapMs = Math.max(r.maxGapMs, Math.round(now - last));
        last = now;
        r.chunks++;
        tail += dec.decode(chunk, { stream: true });
        if (tail.includes("[DONE]")) r.sawDone = true;
        tail = tail.slice(-16);
      }
    }
  } catch (e) {
    r.cut = true;
    r.error = short(String(e).replaceAll(process.env.LLM_API_KEY || "\u0000", "***"));
  }
  r.durationS = Math.round((performance.now() - t0) / 100) / 10;
  r.cut = r.ok !== false && (r.cut || !r.sawDone); // a non-2xx reply is a failure, not a cut stream
  console.log("SUMMARY", JSON.stringify(r, null, 2));
  save("long", r);
} else {
  console.error("usage: tsx spikes/stream-tools.ts <stream|enum|long|prepare-step> [--runs N]");
  process.exit(1);
}
