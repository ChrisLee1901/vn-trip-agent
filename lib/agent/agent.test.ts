import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { draftDaLat2Days } from "../trip/fixtures";
import { createTripAgent, tripUIStream } from "./agent";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
// biome-ignore lint/suspicious/noExplicitAny: mock stream parts
type Part = any;
const finish = (reason: "tool-calls" | "stop"): Part => ({
  type: "finish",
  finishReason: { unified: reason, raw: reason },
  usage,
});
const callStep = (n: number, toolName: string, input: unknown): Part[] => [
  { type: "stream-start", warnings: [] },
  { type: "tool-call", toolCallId: `c${n}`, toolName, input: JSON.stringify(input) },
  finish("tool-calls"),
];
const textStep = (text: string): Part[] => [
  { type: "stream-start", warnings: [] },
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta: text },
  { type: "text-end", id: "t" },
  finish("stop"),
];

function scripted(steps: Part[][] | ((n: number) => Part[])): MockLanguageModelV4 {
  const model: MockLanguageModelV4 = new MockLanguageModelV4({
    doStream: async (): Promise<{ stream: ReadableStream<Part> }> => {
      const n = model.doStreamCalls.length - 1;
      const chunks = typeof steps === "function" ? steps(n) : steps[n];
      return { stream: simulateReadableStream({ chunks, chunkDelayInMs: null }) };
    },
  });
  return model;
}

const user = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "Đà Lạt 2 ngày" }] },
] as never[];

async function run(
  model: MockLanguageModelV4,
  timeout?: Parameters<typeof createTripAgent>[0]["timeout"],
) {
  const agent = createTripAgent({ mode: "plan", locale: "vi", model, timeout });
  const chunks: Part[] = [];
  const reader = tripUIStream(agent, user).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
  const status = chunks.find((c) => c.type === "data-plan-status")?.data;
  return { chunks, status };
}

describe("tool loop agent", () => {
  it("stops after a valid submit; invented poi first, then valid", async () => {
    const bad = { ...draftDaLat2Days, days: [{ destId: "da-lat", poiIds: ["da-lat:khong-co"] }] };
    const model = scripted([
      callStep(0, "search_places", { destination: "Đà Lạt" }),
      callStep(1, "get_weather", { destination: "Đà Lạt", startDate: "2027-03-10", days: 2 }),
      callStep(2, "submit_itinerary", { draft: bad }),
      callStep(3, "submit_itinerary", { draft: draftDaLat2Days }),
    ]);
    const { chunks, status } = await run(model);
    expect(model.doStreamCalls).toHaveLength(4);
    const calls = chunks.filter(
      (c) => c.type === "tool-input-available" || c.type === "tool-input-error",
    );
    expect(calls.map((c) => c.toolName)).toEqual([
      "search_places",
      "get_weather",
      "submit_itinerary",
      "submit_itinerary",
    ]);
    expect(status.status).toBe("valid");
  });

  it("forces submit_itinerary from step 12 and stops at 14", async () => {
    const model = scripted((n) =>
      n < 12
        ? callStep(n, "search_places", { destination: "Đà Lạt" })
        : callStep(n, "submit_itinerary", {
            draft: {
              ...draftDaLat2Days,
              days: [{ destId: "da-lat", poiIds: ["da-lat:khong-co"] }],
            },
          }),
    );
    await run(model);
    expect(model.doStreamCalls).toHaveLength(14);
    expect(model.doStreamCalls[11].toolChoice).not.toEqual({
      type: "tool",
      toolName: "submit_itinerary",
    });
    expect(model.doStreamCalls[12].toolChoice).toEqual({
      type: "tool",
      toolName: "submit_itinerary",
    });
  });

  it("text-only answer: one step, no throw, best_effort", async () => {
    const model = scripted([textStep("Xin chào")]);
    const { status } = await run(model);
    expect(model.doStreamCalls).toHaveLength(1);
    expect(status.status).toBe("best_effort");
  });

  it("false-valid = 0: model claims perfect but last submit has CLOSED", async () => {
    const closed = {
      ...draftDaLat2Days,
      budgetVnd: 50_000_000,
      days: [{ destId: "da-nang", poiIds: ["da-nang:cau-rong"] }], // closed Wed
    };
    const model = scripted([
      callStep(0, "submit_itinerary", { draft: closed }),
      textStep("Lịch trình hoàn hảo!"),
    ]);
    const { status } = await run(model);
    expect(status.violations.map((v: { code: string }) => v.code)).toContain("CLOSED");
    expect(status.status).toBe("best_effort");
  });

  it("failed submit clears a stale infeasible status", async () => {
    const tiny = {
      ...draftDaLat2Days,
      budgetVnd: 100_000,
      days: [
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem", "ha-noi:chua-tran-quoc"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da", "sa-pa:ho-sa-pa"] },
      ],
    };
    const bad = { ...draftDaLat2Days, days: [{ destId: "da-lat", poiIds: ["da-lat:khong-co"] }] };
    const model = scripted([
      callStep(0, "submit_itinerary", { draft: tiny }),
      callStep(1, "submit_itinerary", { draft: bad }),
      textStep("xong"),
    ]);
    const first = await run(
      scripted([callStep(0, "submit_itinerary", { draft: tiny }), textStep("x")]),
    );
    expect(first.status.status).toBe("infeasible");
    const { status } = await run(model);
    expect(status.status).toBe("best_effort");
  });

  it("hung stream ends with llm_dropped in < 1 s", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: "stream-start", warnings: [] });
          },
        }),
      }),
    });
    const t0 = Date.now();
    const { chunks } = await run(model, { chunkMs: 50, firstChunkMs: 50 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(chunks.filter((c) => c.type === "error").map((c) => c.errorText)).toEqual([
      "llm_dropped",
    ]);
    expect(chunks.filter((c) => c.type === "data-plan-status")).toHaveLength(1);
  });
});
