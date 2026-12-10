import { describe, expect, it } from "vitest";
import { diffItinerary } from "./diff";
import { draftDaLat2Days } from "./fixtures";
import { scheduleItinerary } from "./schedule";

const make = (d1: string[]) =>
  scheduleItinerary({
    ...draftDaLat2Days,
    days: [{ destId: "da-lat", poiIds: d1 }, draftDaLat2Days.days[1]],
  }).itinerary;

describe("diffItinerary", () => {
  const before = make(["da-lat:thac-datanla", "da-lat:dinh-bao-dai"]);

  it("identical itineraries give empty arrays", () => {
    for (const d of diffItinerary(before, before)) {
      expect(d.added).toEqual([]);
      expect(d.removed).toEqual([]);
      expect(d.moved).toEqual([]);
    }
  });

  it("swapping an outdoor poi for an indoor one: 1 added, 1 removed", () => {
    const after = make(["da-lat:crazy-house", "da-lat:dinh-bao-dai"]);
    const [d1] = diffItinerary(before, after);
    expect(d1.date).toBe(before.days[0].date);
    expect(d1.added.map((i) => i.poiId)).toEqual(["da-lat:crazy-house"]);
    expect(d1.removed.map((i) => i.poiId)).toEqual(["da-lat:thac-datanla"]);
  });

  it("same poi at a different time is moved", () => {
    const after = make(["da-lat:dinh-bao-dai", "da-lat:thac-datanla"]);
    const [d1] = diffItinerary(before, after);
    expect(d1.added).toEqual([]);
    expect(d1.removed).toEqual([]);
    expect(d1.moved.map((m) => m.poiId).sort()).toEqual([
      "da-lat:dinh-bao-dai",
      "da-lat:thac-datanla",
    ]);
    const m = d1.moved.find((x) => x.poiId === "da-lat:dinh-bao-dai");
    expect(m?.from).toBe(before.days[0].items[1].start);
    expect(m?.to).toBe(after.days[0].items[0].start);
  });
});
