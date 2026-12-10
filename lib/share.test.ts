import type { Redis } from "@upstash/redis";
import { describe, expect, it, vi } from "vitest";
import { validItinerary } from "./trip/fixtures";

const state = vi.hoisted(() => ({ redis: null as unknown }));
vi.mock("./redis", () => ({ getRedis: () => state.redis }));
vi.mock("./ratelimit", () => ({
  clientIp: () => "ip",
  limit: async () => ({ success: true, reset: 0 }),
}));

import { POST } from "@/app/api/trips/route";
import { loadTrip, saveTrip } from "./share";

const fake = () => {
  const m = new Map<string, unknown>();
  const r = {
    set: vi.fn(async (k: string, v: unknown) => void m.set(k, v)),
    get: vi.fn(async (k: string) => m.get(k) ?? null),
  };
  return { r, redis: r as unknown as Redis };
};
const post = (body: string) => POST(new Request("http://x/api/trips", { method: "POST", body }));

describe("share", () => {
  it("save then load round-trips", async () => {
    const { redis } = fake();
    const it = validItinerary();
    const id = await saveTrip(it, redis);
    expect(id).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(await loadTrip(id, redis)).toEqual(it);
  });
  it("saveTrip rejects without redis", async () => {
    await expect(saveTrip(validItinerary(), null)).rejects.toThrow("share_unavailable");
  });
  it("loadTrip rejects bad ids without calling redis", async () => {
    const { r, redis } = fake();
    for (const id of ["../../x", "short", "a".repeat(11), "abc def_12!"])
      expect(await loadTrip(id, redis)).toBeNull();
    expect(r.get).not.toHaveBeenCalled();
  });
  it("loadTrip unknown id is null; stored junk is null", async () => {
    const { r, redis } = fake();
    expect(await loadTrip("abcdefghij", redis)).toBeNull();
    await r.set("trip:abcdefghij", { nope: 1 });
    expect(await loadTrip("abcdefghij", redis)).toBeNull();
  });
});

describe("POST /api/trips", () => {
  it("503 share_unavailable without redis", async () => {
    state.redis = null;
    const res = await post(JSON.stringify(validItinerary()));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "share_unavailable" });
  });
  it("400 on bad schema and bad json, 413 over 32 KB", async () => {
    state.redis = fake().redis;
    expect((await post(JSON.stringify({ title: "x" }))).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
    expect((await post(JSON.stringify({ pad: "x".repeat(40 * 1024) }))).status).toBe(413);
  });
  it("200 returns id and url, and the trip loads back", async () => {
    const { redis } = fake();
    state.redis = redis;
    const it = validItinerary();
    const res = await post(JSON.stringify(it));
    expect(res.status).toBe(200);
    const { id, url } = await res.json();
    expect(url).toContain(`/trip/${id}`);
    expect(await loadTrip(id, redis)).toEqual({ ...it, title: "Đà Lạt · 2 ngày" });
  });
});
