import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "./redis";

const CFG = {
  chat: [8, "10 m"],
  unlock: [5, "10 m"],
  share: [10, "1 h"],
  mcp: [30, "10 m"],
} as const;
type Key = keyof typeof CFG;

// Vercel's edge sets x-real-ip and rewrites x-forwarded-for, so these are not client-spoofable there.
// Fallback is the last (proxy-appended) hop, never the client-supplied first entry.
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

const cache = new Map<Key, Ratelimit>();

export async function limit(key: Key, ip: string): Promise<{ success: boolean; reset: number }> {
  const redis = getRedis();
  // shortcut: không có Upstash thì không rate limit chat/share (chat đã sau live gate); riêng unlock và mcp
  // fail closed trên Vercel và trong image Docker để không brute-force được passcode. Nâng cấp: bắt buộc Upstash khi lên prod.
  if (!redis) {
    if (
      (key === "unlock" || key === "mcp") &&
      (process.env.VERCEL || process.env.RATE_LIMIT_FAIL_CLOSED)
    )
      return { success: false, reset: Date.now() + 600_000 };
    return { success: true, reset: 0 };
  }
  let rl = cache.get(key);
  if (!rl) {
    rl = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(CFG[key][0], CFG[key][1]),
      prefix: `rl:${key}`,
    });
    cache.set(key, rl);
  }
  const { success, reset } = await rl.limit(ip);
  return { success, reset };
}
