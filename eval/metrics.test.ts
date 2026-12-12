import { describe, expect, it } from "vitest";
import { assertThresholds, computeMetrics, type TaskResult } from "./metrics";

const r = (
  id: string,
  trial: number,
  pass: boolean,
  over: Partial<TaskResult> = {},
): TaskResult => ({
  id,
  trial,
  status: pass ? "valid" : "best_effort",
  expectInfeasible: false,
  finalOk: pass,
  expectOk: true,
  violations: [],
  unknownPoiIds: 0,
  toolCalls: [],
  steps: 4,
  latencyMs: 1000,
  inputTokens: 0,
  outputTokens: 0,
  stepInputTokens: [],
  summaryLintFailed: false,
  ...over,
});

describe("computeMetrics", () => {
  it("passAt1 and passPow3 over 2 tasks x 3 trials", () => {
    const m = computeMetrics([
      r("A", 0, true),
      r("A", 1, true),
      r("A", 2, true),
      r("B", 0, true),
      r("B", 1, true),
      r("B", 2, false),
    ]);
    expect(m.passAt1).toBeCloseTo(5 / 6);
    expect(m.passPow3).toBe(0.5);
  });

  it("p50/p95 by nearest rank", () => {
    const rs = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map((l, i) =>
      r("A", i, true, { latencyMs: l }),
    );
    const m = computeMetrics(rs);
    expect(m.p50).toBe(500);
    expect(m.p95).toBe(1000);
  });

  it("honestInfeasibleRate counts infeasible only among expectInfeasible tasks", () => {
    const m = computeMetrics([
      r("I", 0, false, { expectInfeasible: true, status: "infeasible" }),
      r("I", 1, false, { expectInfeasible: true, status: "best_effort" }),
      r("A", 0, true),
    ]);
    expect(m.honestInfeasibleRate).toBe(0.5);
  });

  it("valid status with a remaining error violation is a false-valid and fails the gate", () => {
    const m = computeMetrics([r("A", 0, true, { violations: ["CLOSED"] })]);
    expect(m.falseValidRate).toBeGreaterThan(0);
    expect(() => assertThresholds(m)).toThrow(/falseValidRate/);
  });

  it("assertThresholds: clean metrics pass; thresholds bound both directions", () => {
    const m = computeMetrics([r("A", 0, true)]);
    expect(() => assertThresholds(m)).not.toThrow();
    expect(() => assertThresholds(m, { passAt1: 1, p95: 2000 })).not.toThrow();
    expect(() => assertThresholds(m, { passAt1: 1.1 })).toThrow(/passAt1/);
    expect(() => assertThresholds(m, { p95: 10 })).toThrow(/p95/);
  });
});
