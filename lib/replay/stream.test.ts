import type { UIMessageChunk } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { replayStream } from "./stream";
import { type Recording, RecordingSchema } from "./types";

const c = (t: number, id: string) => ({
  t,
  chunk: { type: "text-delta", id, delta: id } as UIMessageChunk,
});
const rec = (chunks: Recording["chunks"]): Recording => ({
  id: "x",
  title: { vi: "a", en: "b" },
  model: "m",
  recordedAt: "2026-12-10T00:00:00Z",
  prompt: "p",
  locale: "vi",
  chunks,
  itinerary: null,
  metrics: { steps: 0, toolCalls: 0, latencyMs: 0, inputTokens: 0, outputTokens: 0 },
});

afterEach(() => vi.useRealTimers());

describe("replayStream", () => {
  it("keeps order, divides gaps by speed, caps each gap at 1500ms", async () => {
    vi.useFakeTimers();
    const out: string[] = [];
    const done = (async () => {
      for await (const ch of replayStream(rec([c(0, "a"), c(1000, "b"), c(9000, "c")]), 2))
        out.push((ch as { id: string }).id);
    })();
    await vi.advanceTimersByTimeAsync(0);
    expect(out).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(499);
    expect(out).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toEqual(["a", "b"]);
    await vi.advanceTimersByTimeAsync(1499);
    expect(out).toEqual(["a", "b"]);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(out).toEqual(["a", "b", "c"]);
  });
});

describe("RecordingSchema", () => {
  it("accepts a valid recording and throws on invalid", () => {
    expect(() => RecordingSchema.parse(rec([c(0, "a")]))).not.toThrow();
    expect(() => RecordingSchema.parse({ id: "../x" })).toThrow();
    expect(() => RecordingSchema.parse({ ...rec([]), chunks: [{ t: -1, chunk: {} }] })).toThrow();
  });
});
