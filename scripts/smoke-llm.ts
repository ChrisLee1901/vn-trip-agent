// Smoke test for the Kaggle llama-server behind ngrok. Run by hand: pnpm smoke:llm [--long]
export {}; // makes this file a module (top-level await)

const fail = (msg: string): never => {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
};

// dynamic import: lib/env.ts parses process.env at load and would throw a raw trace
const { parseEnv } = await import("../lib/env.ts").catch((e: Error) => fail(e.message));
let cfg: ReturnType<typeof parseEnv>;
try {
  cfg = parseEnv(process.env);
} catch (e) {
  fail((e as Error).message);
  throw e;
}
const { LLM_BASE_URL: base, LLM_API_KEY: key, LLM_MODEL: model } = cfg;
if (!base || !key) fail("LLM_BASE_URL and LLM_API_KEY are required");

const call = (path: string, ms: number, body?: unknown) =>
  fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      "ngrok-skip-browser-warning": "true",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(ms),
  });

const chatBase = { model, chat_template_kwargs: { enable_thinking: false } };

// Streams a chat completion; returns text, TTFT (s), chunk rate, and whether it ended with [DONE].
async function stream(
  messages: unknown[],
  ms: number,
  maxTokens: number,
  stopAfter = 0,
  extra = {},
) {
  const t0 = Date.now();
  const res = await call("/v1/chat/completions", ms, {
    ...chatBase,
    messages,
    stream: true,
    max_tokens: maxTokens,
    ...extra,
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  let text = "";
  let ttft = 0;
  let chunks = 0;
  let done = false;
  let stopped = false;
  let buf = "";
  const dec = new TextDecoder();
  try {
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      buf += dec.decode(part, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) {
        if (!l.startsWith("data:")) continue;
        const d = l.slice(5).trim();
        if (d === "[DONE]") done = true;
        else {
          const c = JSON.parse(d).choices?.[0]?.delta?.content;
          if (c) {
            ttft ||= (Date.now() - t0) / 1000;
            text += c;
            chunks++;
          }
        }
      }
      if (stopAfter && Date.now() - t0 >= stopAfter * 1000) {
        stopped = true;
        break;
      }
    }
  } catch (e) {
    return {
      text,
      ttft,
      tps: 0,
      done,
      stopped,
      error: (e as Error).message,
      secs: (Date.now() - t0) / 1000,
    };
  }
  const secs = (Date.now() - t0) / 1000;
  return { text, ttft, tps: chunks / Math.max(secs - ttft, 0.001), done, stopped, error: "", secs };
}

if (process.argv.includes("--long")) {
  const r = await stream(
    [
      {
        role: "user",
        content: "Đếm từ 1 đến 20000, mỗi số một dòng, không bình luận, không dừng lại.",
      },
    ],
    300_000,
    60000, // 20000 lines need ~80k tokens, so the 65536 context, not max_tokens, is the cap
    240,
    { ignore_eos: true },
  ).catch((e: Error) => fail(e.message));
  // stopped = still streaming at 240 s (healthy); otherwise it ended early or was cut
  const why = r.error ? `cut (${r.error})` : "ended early";
  console.log(
    `${r.stopped ? "PASS" : "FAIL"} long: ${r.secs.toFixed(0)}s, ${r.text.length} chars, ${r.stopped ? "not cut" : why}`,
  );
  if (!r.stopped) console.log(`model sent: ${JSON.stringify(r.text.slice(0, 200))}`);
  process.exit(r.stopped ? 0 : 1);
}

const checks: [string, () => Promise<string>][] = [
  [
    "health",
    async () => {
      const r = await call("/health", 30_000);
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      return "200";
    },
  ],
  [
    "models",
    async () => {
      const r = await call("/v1/models", 30_000);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { data?: { id: string }[] };
      if (!j.data?.some((m) => m.id === model)) throw new Error(`model "${model}" not listed`);
      return model;
    },
  ],
  [
    "chat",
    async () => {
      const r = await stream(
        [{ role: "user", content: "Chào bạn, giới thiệu Đà Lạt trong một câu." }],
        120_000,
        200,
      );
      if (!r.text.trim()) throw new Error(r.error || "empty reply");
      if (r.text.includes("<think>")) throw new Error("reply contains <think>");
      return `TTFT ${r.ttft.toFixed(2)}s, ${r.tps.toFixed(1)} chunk/s`;
    },
  ],
  [
    "tool",
    async () => {
      const res = await call("/v1/chat/completions", 120_000, {
        ...chatBase,
        messages: [{ role: "user", content: "Thời tiết Đà Lạt hôm nay thế nào? Hãy gọi công cụ." }],
        tools: [
          {
            type: "function",
            function: {
              name: "get_weather",
              description: "Get weather for a city",
              parameters: {
                type: "object",
                properties: { city: { type: "string" } },
                required: ["city"],
              },
            },
          },
        ],
        tool_choice: "auto",
        max_tokens: 200,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as {
        choices?: { message?: { tool_calls?: { function?: { name?: string } }[] } }[];
      };
      const name = j.choices?.[0]?.message?.tool_calls?.[0]?.function?.name;
      if (name !== "get_weather") throw new Error(`tool call: ${name ?? "none"}`);
      return name;
    },
  ],
];

let failed = 0;
for (const [name, run] of checks) {
  try {
    console.log(`PASS ${name}: ${await run()}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${(e as Error).message}`);
  }
}
console.log(`${checks.length - failed}/${checks.length} PASS`);
process.exit(failed ? 1 : 0);
