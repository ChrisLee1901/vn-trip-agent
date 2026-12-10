import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { elapsedOver, estimateTokens, maskOldToolResults } from "./context";

const opts = { budget: 40_000, threshold: 0.6, keepLast: 4 } as const;
const big = "x".repeat(9_000); // ~3k token mỗi kết quả

function convo(n: number, payload = big): ModelMessage[] {
  const msgs: ModelMessage[] = [{ role: "user", content: "plan" }];
  for (let i = 0; i < n; i++) {
    msgs.push({
      role: "assistant",
      content: [{ type: "tool-call", toolCallId: `c${i}`, toolName: "search_places", input: {} }],
    });
    msgs.push({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: `c${i}`,
          toolName: "search_places",
          output: { type: "json", value: { destId: "da-lat", places: [{ id: payload }] } },
        },
      ],
    });
  }
  return msgs;
}
const outputs = (m: ModelMessage[]) =>
  m.flatMap((x) =>
    x.role === "tool" ? x.content.flatMap((p) => (p.type === "tool-result" ? [p.output] : [])) : [],
  );

describe("maskOldToolResults", () => {
  it("masks all but the 4 newest of 10 results; keeps count and order", () => {
    const msgs = convo(10);
    const out = maskOldToolResults(msgs, opts);
    const o = outputs(out) as { value: { masked?: boolean } }[];
    expect(o.filter((x) => x.value.masked)).toHaveLength(6);
    expect(o.slice(0, 6).every((x) => x.value.masked)).toBe(true);
    expect(o.slice(6).every((x) => !x.value.masked)).toBe(true);
    expect(out).toHaveLength(msgs.length);
    expect(out.map((m) => m.role)).toEqual(msgs.map((m) => m.role));
    const stub = (o[0] as { value: { summary: string; tool: string; see: string } }).value;
    expect(stub.tool).toBe("search_places");
    expect(stub.see).toBe("TRIP_STATE");
    expect(stub.summary.length).toBeLessThanOrEqual(120);
    // tool-call/tool-result pair giữ nguyên
    expect(JSON.stringify(out.filter((m) => m.role === "assistant"))).toBe(
      JSON.stringify(msgs.filter((m) => m.role === "assistant")),
    );
  });

  it("returns the same reference under the threshold", () => {
    const msgs = convo(10, "tiny");
    expect(maskOldToolResults(msgs, opts)).toBe(msgs);
  });

  it("is deterministic and idempotent", () => {
    const msgs = convo(10);
    const a = maskOldToolResults(msgs, opts);
    expect(JSON.stringify(maskOldToolResults(msgs, opts))).toBe(JSON.stringify(a));
    expect(JSON.stringify(maskOldToolResults(a, opts))).toBe(JSON.stringify(a));
  });
});

describe("estimateTokens / elapsedOver", () => {
  it("uses lastInputTokens as a floor", () => {
    expect(estimateTokens(convo(2, "tiny"), 30_000)).toBeGreaterThanOrEqual(30_000);
    expect(estimateTokens([{ role: "user", content: "a".repeat(300) }])).toBe(101);
  });
  it("elapsedOver compares to the injected clock", () => {
    expect(elapsedOver(240_000, 0, () => 240_001)({ steps: [] })).toBe(true);
    expect(elapsedOver(240_000, 0, () => 239_999)({ steps: [] })).toBe(false);
  });
});
