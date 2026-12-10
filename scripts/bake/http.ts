// Fetch + cache file dùng chung cho scripts/bake/* (không bao giờ chạy lúc runtime).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const UA = "en-trip-agent-bake/0.1 (+https://github.com/ChrisLee1901/vn-trip-agent)";

/** GET JSON, ngủ `delayMs` trước mỗi request để giữ rate limit (mặc định 1 req/s). */
export async function getJson<T>(url: string, delayMs = 1100): Promise<T> {
  await new Promise((r) => setTimeout(r, delayMs));
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

/** Memo theo key trong scripts/bake/.cache/<name>.json; có key thì không gọi mạng. */
export async function cached<T>(name: string, key: string, fn: () => Promise<T>): Promise<T> {
  const file = `scripts/bake/.cache/${name}.json`;
  const c: Record<string, T> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  if (key in c) return c[key];
  c[key] = await fn();
  mkdirSync("scripts/bake/.cache", { recursive: true });
  writeFileSync(file, `${JSON.stringify(c, null, 2)}\n`);
  return c[key];
}
