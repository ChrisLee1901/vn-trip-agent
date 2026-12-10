import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "./redis";

const CFG = {
  chat: [8, "10 m"],
  unlock: [5, "10 m"],
  share: [10, "1 h"],
} as const;
type Key = keyof typeof CFG;

const cache = new Map<Key, Ratelimit>();

export async function limit(key: Key, ip: string): Promise<{ success: boolean; reset: number }> {
  const redis = getRedis();
  // shortcut: không có Upstash thì không rate limit, chấp nhận vì /api/chat đã sau live gate.
  if (!redis) return { success: true, reset: 0 };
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
