import { z } from "zod";
import { fxFallback } from "../data";
import { safeFetch } from "./http";

const Live = z.object({
  result: z.literal("success"),
  time_last_update_unix: z.number(),
  rates: z.record(z.string(), z.number()),
});

export async function getRate(
  from: string,
  to: string,
  f: typeof safeFetch = safeFetch,
): Promise<{ rate: number; source: "live" | "fallback"; asOf: string }> {
  const [a, b] = [from.toUpperCase(), to.toUpperCase()];
  try {
    const res = await f(`https://open.er-api.com/v6/latest/${encodeURIComponent(a)}`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`er-api ${res.status}`);
    const j = Live.parse(await res.json());
    const rate = j.rates[b];
    if (!rate) throw new Error(`no rate ${b}`);
    return {
      rate,
      source: "live",
      asOf: new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10),
    };
  } catch {
    const { rates, asOf } = fxFallback;
    if (!rates[a] || !rates[b]) throw new Error(`unsupported currency: ${a}/${b}`);
    return { rate: rates[b] / rates[a], source: "fallback", asOf };
  }
}
