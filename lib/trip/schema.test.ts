import { describe, expect, it } from "vitest";
import { Itinerary, ItineraryDraft } from "./schema";

const day = {
  date: "2027-02-12",
  destId: "hoi-an",
  items: [{ poiId: "hoi-an:chua-cau", start: "09:00", durationMin: 60, costVnd: 0 }],
};
const ok = { title: "t", startDate: "2027-02-12", travelers: 2, budgetVnd: 5_000_000, days: [day] };

describe("Itinerary", () => {
  it("accepts a valid itinerary", () => {
    expect(Itinerary.parse(ok)).toEqual(ok);
  });
  it("rejects bad values", () => {
    expect(() => Itinerary.parse({ ...ok, budgetVnd: 1.5 })).toThrow();
    expect(() =>
      Itinerary.parse({ ...ok, days: [{ ...day, items: [{ ...day.items[0], start: "25:00" }] }] }),
    ).toThrow();
    expect(() => Itinerary.parse({ ...ok, days: [] })).toThrow();
    expect(() => Itinerary.parse({ ...ok, travelers: 0 })).toThrow();
  });
});

describe("ItineraryDraft", () => {
  it("limits poiIds to 1-8", () => {
    const d = {
      title: "t",
      startDate: "2027-02-12",
      travelers: 1,
      budgetVnd: 1000,
      days: [{ destId: "hoi-an", poiIds: [] }],
    };
    expect(() => ItineraryDraft.parse(d)).toThrow();
    expect(
      ItineraryDraft.parse({ ...d, days: [{ destId: "hoi-an", poiIds: ["hoi-an:a"] }] }),
    ).toBeTruthy();
  });
});
