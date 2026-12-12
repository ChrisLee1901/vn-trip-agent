import type { PlanStatus } from "../lib/trip/schema";
import type { ViolationCode } from "../lib/trip/validate";

export type TaskResult = {
  id: string;
  trial: number;
  status: PlanStatus;
  expectInfeasible: boolean;
  finalOk: boolean;
  expectOk: boolean;
  /** Mã violation severity error từ lần validate chạy lại độc lập trên lịch cuối. */
  violations: ViolationCode[];
  unknownPoiIds: number;
  toolCalls: string[];
  steps: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  /** usage.inputTokens từng step, cho 6.3 Step 4. */
  stepInputTokens: number[];
  summaryLintFailed: boolean;
  error?: string;
};

export type Metrics = {
  passAt1: number;
  passPow3: number;
  constraintPass: number;
  toolSelection: number;
  hallucinatedPoiRate: number;
  falseValidRate: number;
  honestInfeasibleRate: number;
  summaryLintFailRate: number;
  p50: number;
  p95: number;
  avgSteps: number;
};

const rate = (rs: TaskResult[], f: (r: TaskResult) => boolean, empty = 0) =>
  rs.length ? rs.filter(f).length / rs.length : empty;
// nearest-rank
const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.max(0, Math.ceil(p * s.length) - 1)] : 0;
};

export function computeMetrics(rs: TaskResult[]): Metrics {
  const pass = (r: TaskResult) => r.finalOk && r.expectOk;
  const byTask = Map.groupBy(rs, (r) => r.id);
  const tasks = [...byTask.values()];
  const inf = rs.filter((r) => r.expectInfeasible);
  return {
    passAt1: rate(rs, pass),
    // "pow3": mọi trial của task đều pass (k = 3 ở eval:live).
    passPow3: tasks.length ? tasks.filter((t) => t.every(pass)).length / tasks.length : 0,
    constraintPass: rate(rs, (r) => r.violations.length === 0),
    // shortcut: TaskResult không mang mustUseTools (đã gộp vào expectOk); đo "có đi tới submit_itinerary", nâng cấp khi cần tách.
    toolSelection: rate(rs, (r) => r.toolCalls.includes("submit_itinerary")),
    hallucinatedPoiRate: rate(rs, (r) => r.unknownPoiIds > 0),
    falseValidRate: rate(rs, (r) => r.status === "valid" && r.violations.length > 0),
    // không có task infeasible nào thì không có gì để sai: 1.
    honestInfeasibleRate: inf.length ? rate(inf, (r) => r.status === "infeasible") : 1,
    summaryLintFailRate: rate(rs, (r) => r.summaryLintFailed),
    p50: pct(
      rs.map((r) => r.latencyMs),
      0.5,
    ),
    p95: pct(
      rs.map((r) => r.latencyMs),
      0.95,
    ),
    avgSteps: rs.length ? rs.reduce((s, r) => s + r.steps, 0) / rs.length : 0,
  };
}

const LOWER_IS_BETTER: (keyof Metrics)[] = [
  "hallucinatedPoiRate",
  "summaryLintFailRate",
  "p50",
  "p95",
  "avgSteps",
];

/** falseValidRate phải = 0 (luôn); các khóa trong `thresholds` là ngưỡng sàn (hoặc trần với chỉ số "càng thấp càng tốt"). */
export function assertThresholds(m: Metrics, thresholds: Partial<Metrics> = {}) {
  const bad: string[] = [];
  if (m.falseValidRate !== 0) bad.push(`falseValidRate=${m.falseValidRate} (must be 0)`);
  for (const [k, t] of Object.entries(thresholds) as [keyof Metrics, number][]) {
    const lower = LOWER_IS_BETTER.includes(k);
    if (lower ? m[k] > t : m[k] < t) bad.push(`${k}=${m[k]} ${lower ? ">" : "<"} ${t}`);
  }
  if (bad.length) throw new Error(`eval thresholds failed: ${bad.join("; ")}`);
}
