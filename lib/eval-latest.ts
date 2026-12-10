import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const EvalResult = z.object({
  model: z.string(),
  split: z.string(),
  metrics: z.record(z.string(), z.number()),
});
export type EvalResult = z.infer<typeof EvalResult>;

/** Missing or malformed file means "no results yet": the about page shows `about.evalPending`. */
export async function readEvalLatest(
  file = join(process.cwd(), "eval", "results", "latest.json"),
): Promise<EvalResult | null> {
  try {
    const r = EvalResult.safeParse(JSON.parse(await readFile(file, "utf8")));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
