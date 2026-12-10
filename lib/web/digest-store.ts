import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getRedis } from "../redis";
import { type Topic, type WebDigest, WebDigestSchema } from "./types";

export const DIGEST_TTL_S = 7 * 24 * 3600;
export const digestKey = (destId: string, topic: Topic) => `digest:${destId}:${topic}`;
// WEB_DIGEST_DIR chỉ để e2e dùng fixture; mặc định là data/web-digests đã commit.
export const digestDir = () =>
  process.env.WEB_DIGEST_DIR ?? join(process.cwd(), "data", "web-digests");

const parse = (raw: unknown): WebDigest | null => {
  try {
    const r = WebDigestSchema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
};

/** Upstash (TTL 7 ngày) trước, hết hạn hoặc lỗi thì rơi về file đã commit. UI tính tuổi từ builtAt. */
export async function loadDigest(
  destId: string,
  topic: Topic,
  redis: ReturnType<typeof getRedis> = getRedis(),
): Promise<WebDigest | null> {
  try {
    const hit = parse(await redis?.get(digestKey(destId, topic)));
    if (hit) return hit;
  } catch {}
  if (!/^[a-z0-9-]+$/.test(destId)) return null;
  try {
    return parse(await readFile(join(digestDir(), `${destId}-${topic}.json`), "utf8"));
  } catch {
    return null;
  }
}
