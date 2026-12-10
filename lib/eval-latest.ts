import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type EvalResult = { model?: string; split?: string; metrics: Record<string, number> };

/**
 * Contract for `eval:live` (Task 6.x): latest.json is the flat `computeMetrics()` object
 * (numeric top-level fields), optionally with string `model` and `split`; a `metrics` object
 * is also accepted. Missing or malformed file means "no results yet" (`about.evalPending`).
 */
export async function readEvalLatest(
  file = join(process.cwd(), "eval", "results", "latest.json"),
): Promise<EvalResult | null> {
  try {
    const j: unknown = JSON.parse(await readFile(file, "utf8"));
    if (typeof j !== "object" || j === null || Array.isArray(j)) return null;
    const o = j as Record<string, unknown>;
    const src =
      typeof o.metrics === "object" && o.metrics !== null
        ? (o.metrics as Record<string, unknown>)
        : o;
    const metrics = Object.fromEntries(
      Object.entries(src).filter(([, v]) => typeof v === "number" && Number.isFinite(v)),
    ) as Record<string, number>;
    if (Object.keys(metrics).length === 0) return null;
    return {
      model: typeof o.model === "string" ? o.model : undefined,
      split: typeof o.split === "string" ? o.split : undefined,
      metrics,
    };
  } catch {
    return null;
  }
}
