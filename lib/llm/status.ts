import { env } from "../env";

export type LlmStatus = { online: boolean; model: string | null; checkedAt: number };

const TTL = 30_000;
let cache: LlmStatus | undefined;

export async function getLlmStatus(
  f: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<LlmStatus> {
  const t = now();
  if (!env.LLM_BASE_URL) return { online: false, model: null, checkedAt: t };
  if (cache && t - cache.checkedAt < TTL) return cache;
  let online = false;
  try {
    const r = await f(`${env.LLM_BASE_URL}/health`, {
      headers: { "ngrok-skip-browser-warning": "true" },
      signal: AbortSignal.timeout(2500),
    });
    online = r.status === 200;
  } catch {}
  cache = { online, model: online ? env.LLM_MODEL : null, checkedAt: t };
  return cache;
}
