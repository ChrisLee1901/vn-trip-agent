import { describe, expect, it, vi } from "vitest";
import { getDestinations, getPois } from "../data";
import { estimateTokens } from "./context";
import { emptyState, loadState, renderStateBlock, saveState, type TripState } from "./state";

const poiIds = (n: number) =>
  getDestinations()
    .flatMap((d) => getPois(d.id))
    .slice(0, n)
    .map((p) => p.id);

describe("trip state", () => {
  it("save then load returns equal state (in-memory path, redis = null)", async () => {
    const s: TripState = { ...emptyState("chat-a"), destIds: ["da-lat"], seenPoiIds: poiIds(3) };
    await saveState(s, null);
    expect(await loadState("chat-a", null)).toMatchObject({
      chatId: "chat-a",
      destIds: ["da-lat"],
      seenPoiIds: s.seenPoiIds,
    });
    expect((await loadState("never-saved", null)).seenPoiIds).toEqual([]);
  });

  it("uses key state:<chatId> with a 24 h TTL on redis, and survives redis errors", async () => {
    const set = vi.fn(async () => "OK");
    const get = vi.fn(async () => null);
    // biome-ignore lint/suspicious/noExplicitAny: partial redis fake
    const redis = { set, get } as any;
    await saveState(emptyState("c1"), redis);
    expect(set).toHaveBeenCalledWith("state:c1", expect.anything(), { ex: 86_400 });
    await loadState("c1", redis);
    expect(get).toHaveBeenCalledWith("state:c1");
    // biome-ignore lint/suspicious/noExplicitAny: failing redis fake
    const bad = { get: async () => Promise.reject(new Error("x")), set: async () => 1 } as any;
    expect((await loadState("c1", bad)).chatId).toBe("c1");
  });

  it("renders <= 1500 tokens with 40 POIs, and no prices or times", () => {
    const ids = poiIds(40);
    const s: TripState = {
      ...emptyState("c"),
      destIds: ["da-lat", "hoi-an"],
      seenPoiIds: ids,
      weather: {
        "da-lat": [{ date: "2027-03-10", rainProb: 60, tMin: 12, tMax: 22, source: "forecast" }],
      },
      lastDraft: {
        title: "t",
        startDate: "2027-03-10",
        travelers: 2,
        budgetVnd: 5_000_000,
        days: [{ destId: "da-lat", poiIds: ids.slice(0, 8) }],
      },
      lastResult: {
        ok: false,
        totalCostVnd: 1_234_000,
        violations: [
          {
            code: "CLOSED",
            severity: "error",
            dayIndex: 0,
            poiId: ids[0],
            message: "closed 08:00",
          },
        ],
      },
    };
    const block = renderStateBlock(s);
    expect(estimateTokens([{ role: "user", content: block }])).toBeLessThanOrEqual(1500);
    for (const id of ids) expect(block).toContain(id);
    expect(block).toContain("CLOSED");
    expect(block).not.toMatch(/\d{1,2}:\d{2}/);
    expect(block).not.toMatch(/vnd|1[ ,.]?234|5[ ,.]?000[ ,.]?000/i);
  });

  it("digestRefs: save/load equal, old state loads as [], render has destId/topic and no quote", async () => {
    const s: TripState = {
      ...emptyState("chat-d"),
      digestRefs: [{ destId: "da-lat", topic: "food" }],
    };
    await saveState(s, null);
    expect((await loadState("chat-d", null)).digestRefs).toEqual(s.digestRefs);
    const { digestRefs: _drop, ...old } = emptyState("chat-old");
    await saveState(old as TripState, null);
    expect((await loadState("chat-old", null)).digestRefs).toEqual([]);
    const block = renderStateBlock(s);
    expect(block).toContain("da-lat/food");
    expect(block).not.toContain("quote");
    expect(renderStateBlock(emptyState("x"))).not.toContain("web digests");
  });
});
