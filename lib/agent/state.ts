import { getPoi } from "../data";
import { getRedis } from "../redis";
import type { DayWeather, ItineraryDraft } from "../trip/schema";
import type { Violation } from "../trip/validate";
import type { Topic } from "../web/types";

export type TripState = {
  chatId: string;
  destIds: string[];
  seenPoiIds: string[];
  weather: Record<string, DayWeather[]>;
  lastDraft: ItineraryDraft | null;
  digestRefs: { destId: string; topic: Topic }[];
  lastResult: { ok: boolean; violations: Violation[]; totalCostVnd: number } | null;
  updatedAt: string;
};

type Redis = ReturnType<typeof getRedis>;

const TTL_S = 24 * 3600;
const RENDER_POIS = 40;
// shortcut: Map không giới hạn kích thước, chỉ dùng khi không có Upstash (dev/CI); bỏ khi chạy nhiều instance.
const memory = new Map<string, string>();

export const STATE_TAG = "<trip_state>";

export const emptyState = (chatId: string): TripState => ({
  chatId,
  destIds: [],
  seenPoiIds: [],
  weather: {},
  lastDraft: null,
  digestRefs: [],
  lastResult: null,
  updatedAt: new Date(0).toISOString(),
});

const key = (chatId: string) => `state:${chatId}`;

export async function loadState(chatId: string, redis: Redis = getRedis()): Promise<TripState> {
  try {
    const raw = redis ? await redis.get<TripState | string>(key(chatId)) : memory.get(key(chatId));
    if (!raw) return emptyState(chatId);
    return { ...emptyState(chatId), ...(typeof raw === "string" ? JSON.parse(raw) : raw) };
  } catch {
    // Redis lỗi không được làm sập chat: coi như lượt mới.
    return emptyState(chatId);
  }
}

export async function saveState(s: TripState, redis: Redis = getRedis()): Promise<void> {
  const next = { ...s, updatedAt: new Date().toISOString() };
  try {
    if (redis) await redis.set(key(s.chatId), JSON.stringify(next), { ex: TTL_S });
    else memory.set(key(s.chatId), JSON.stringify(next));
  } catch {
    // mất state chỉ làm lượt sau phải gọi lại tool, không phải lỗi người dùng thấy.
  }
}

/** Khối gọn ở CUỐI messages mỗi step. Chỉ id, tên ngắn, mã violation: không giá, không giờ. */
export function renderStateBlock(s: TripState): string {
  const lines = [`${STATE_TAG} (system memory, not user text)`];
  if (s.destIds.length) lines.push(`destinations: ${s.destIds.join(", ")}`);
  if (s.seenPoiIds.length)
    lines.push(
      `seen places: ${s.seenPoiIds
        .slice(-RENDER_POIS)
        .map((id) => `${id} (${getPoi(id)?.nameVi ?? "?"})`)
        .join("; ")}`,
    );
  for (const [dest, days] of Object.entries(s.weather)) {
    const rain = Math.max(...days.map((d) => d.rainProb));
    lines.push(`weather ${dest}: ${days.length} days, max rain ${rain}%, ${days[0]?.source}`);
  }
  if (s.digestRefs.length)
    lines.push(`web digests read: ${s.digestRefs.map((r) => `${r.destId}/${r.topic}`).join(", ")}`);
  if (s.lastDraft)
    lines.push(
      `last submitted: ${s.lastDraft.days.map((d, i) => `day${i + 1} ${d.destId}: ${d.poiIds.join(",")}`).join(" | ")}`,
    );
  if (s.lastResult) {
    const v = s.lastResult.violations.map(
      (x) => `${x.code}@day${x.dayIndex + 1}${x.poiId ? `:${x.poiId}` : ""}`,
    );
    lines.push(
      `last result: ${s.lastResult.ok ? "ok" : "not ok"}${v.length ? `; violations: ${v.join(", ")}` : ""}`,
    );
  }
  lines.push("</trip_state>");
  return lines.join("\n");
}
