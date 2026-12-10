import { describe, expect, it } from "vitest";
import { summarizeRecording } from "./summarize";
import type { Recording } from "./types";

const calls = [
  { name: "search_places", s: 100, e: 400, out: { places: "x".repeat(500) } },
  { name: "get_weather", s: 500, e: 900, out: { days: [] } },
  { name: "get_travel", s: 1000, e: 1100, out: { error: "no_route" } },
  { name: "submit_itinerary", s: 1200, e: 2000, out: { ok: true } },
];
const chunks = calls.flatMap((c, i) => [
  { t: c.s, chunk: { type: "tool-input-start", toolCallId: `c${i}`, toolName: c.name } },
  {
    t: c.s + 1,
    chunk: { type: "tool-input-available", toolCallId: `c${i}`, toolName: c.name, input: { n: i } },
  },
  { t: c.e, chunk: { type: "tool-output-available", toolCallId: `c${i}`, output: c.out } },
]);
const rec = {
  chunks,
  metrics: { steps: 4, toolCalls: 4, latencyMs: 2000, inputTokens: 0, outputTokens: 0 },
} as unknown as Recording;

describe("summarizeRecording", () => {
  const s = summarizeRecording(rec);
  it("one step per tool call with tool names and durations", () => {
    expect(s.steps.map((x) => x.tool)).toEqual(calls.map((c) => c.name));
    expect(s.steps.map((x) => x.durationMs)).toEqual([300, 400, 100, 800]);
    expect(s.steps.map((x) => x.startMs)).toEqual([100, 500, 1000, 1200]);
    expect(s.totals).toBe(rec.metrics);
  });
  it("truncates previews at 200 chars and surfaces output errors", () => {
    expect(s.steps[0]?.inputPreview).toBe('{"n":0}');
    expect(s.steps[0]?.outputPreview.length).toBe(200);
    expect(s.steps[2]?.error).toBe("no_route");
    expect(s.steps[1]?.error).toBeUndefined();
  });
});

it("flags a tool call with no output as no_output", () => {
  const r = {
    chunks: [{ t: 5, chunk: { type: "tool-input-start", toolCallId: "z", toolName: "x" } }],
    metrics: rec.metrics,
  } as unknown as Recording;
  expect(summarizeRecording(r).steps[0]?.error).toBe("no_output");
});
