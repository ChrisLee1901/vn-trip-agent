import { describe, expect, it } from "vitest";
import { validItinerary } from "./fixtures";
import { minTripCostVnd, scheduleItinerary } from "./schedule";
import { Itinerary, type ItineraryDraft } from "./schema";

const draft = (
  days: ItineraryDraft["days"],
  startDate = "2027-03-10",
  travelers = 2,
): ItineraryDraft => ({
  title: "t",
  startDate,
  travelers,
  budgetVnd: 10_000_000,
  days,
});
const run = (d: ItineraryDraft) => {
  const r = scheduleItinerary(d);
  Itinerary.parse(r.itinerary); // no time >= 24:00
  return r;
};
const starts = (r: ReturnType<typeof run>, day = 0) =>
  r.itinerary.days[day].items.map((i) => i.start);

describe("scheduleItinerary", () => {
  it("Da Lat one day: times and costs", () => {
    const r = run(
      draft([
        {
          destId: "da-lat",
          poiIds: ["da-lat:crazy-house", "da-lat:dinh-bao-dai", "da-lat:thac-datanla"],
        },
      ]),
    );
    expect(starts(r)).toEqual(["08:30", "09:45", "11:15"]);
    expect(r.itinerary.days[0].items.map((i) => i.costVnd)).toEqual([120_000, 120_000, 100_000]);
    expect(r.itinerary.days[0].items.reduce((s, i) => s + i.costVnd, 0)).toBe(340_000);
    expect(r.droppedPoiIds).toEqual([]);
  });

  it("opening time beats cursor", () => {
    const r = run(
      draft([{ destId: "ha-noi", poiIds: ["ha-noi:lang-bac", "ha-noi:mua-roi-thang-long"] }]),
    );
    expect(starts(r)).toEqual(["08:00", "16:00"]);
  });

  it("city change: cheapest leg that arrives in time", () => {
    const r = run(
      draft([
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da", "sa-pa:ho-sa-pa"] },
      ]),
    );
    expect(r.itinerary.days[0].legIn).toBeUndefined();
    const d1 = r.itinerary.days[1];
    expect(d1.date).toBe("2027-03-11");
    expect(d1.legIn?.mode).toBe("sleeper_bus");
    expect(d1.legIn?.costVnd).toBe(460_000);
    expect(starts(r, 1)).toEqual(["13:15", "14:00"]);
  });

  it("unavailable legMode falls back to the general rule", () => {
    const r = run(
      draft([
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da"], legMode: "flight" },
      ]),
    );
    expect(r.itinerary.days[1].legIn?.mode).toBe("sleeper_bus");
  });

  it("long leg without legMode picks flight", () => {
    const r = run(
      draft([
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "ho-chi-minh", poiIds: ["ho-chi-minh:cho-ben-thanh"] },
      ]),
    );
    expect(r.itinerary.days[1].legIn?.mode).toBe("flight");
    expect(starts(r, 1)[0] >= "12:15").toBe(true);
  });

  it("legMode train honored; day overflows", () => {
    const r = run(
      draft([
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "ho-chi-minh", poiIds: ["ho-chi-minh:cho-ben-thanh"], legMode: "train" },
      ]),
    );
    const leg = r.itinerary.days[1].legIn;
    expect(leg?.mode).toBe("train");
    expect(leg?.departAt).toBe("07:00");
    expect(leg?.durationMin).toBe(1800);
    expect(r.itinerary.days[1].items).toEqual([]);
    expect(r.droppedPoiIds).toEqual([
      { dayIndex: 1, poiId: "ho-chi-minh:cho-ben-thanh", code: "DAY_OVERFLOW" },
    ]);
  });

  it("evening POI overflow drops the rest", () => {
    const r = run(
      draft(
        [{ destId: "ha-noi", poiIds: ["ha-noi:cho-dem-pho-co", "ha-noi:ho-tay"] }],
        "2027-03-13",
      ),
    );
    expect(starts(r)).toEqual(["19:00"]);
    expect(r.droppedPoiIds).toEqual([
      { dayIndex: 0, poiId: "ha-noi:ho-tay", code: "DAY_OVERFLOW" },
    ]);
  });

  it("overflow latches: a later POI that would fit is dropped too", () => {
    const fits = run(
      draft(
        [{ destId: "ha-noi", poiIds: ["ha-noi:cho-dem-pho-co", "ha-noi:ho-hoan-kiem"] }],
        "2027-03-13",
      ),
    );
    expect(starts(fits)).toEqual(["19:00", "20:45"]);
    const r = run(
      draft(
        [
          {
            destId: "ha-noi",
            poiIds: ["ha-noi:cho-dem-pho-co", "ha-noi:ho-tay", "ha-noi:ho-hoan-kiem"],
          },
        ],
        "2027-03-13",
      ),
    );
    expect(starts(r)).toEqual(["19:00"]);
    expect(r.droppedPoiIds).toEqual([
      { dayIndex: 0, poiId: "ha-noi:ho-tay", code: "DAY_OVERFLOW" },
      { dayIndex: 0, poiId: "ha-noi:ho-hoan-kiem", code: "DAY_OVERFLOW" },
    ]);
  });

  it("fixture times match the hand computation", () => {
    const days = validItinerary().days;
    expect(days.map((d) => d.items.map((i) => i.start))).toEqual([
      ["08:30", "09:45", "11:15"],
      ["08:00", "09:30", "17:30"],
    ]);
  });

  it("wrong-city POI is still scheduled (validator reports WRONG_CITY)", () => {
    const r = run(draft([{ destId: "da-lat", poiIds: ["ha-noi:ho-hoan-kiem"] }]));
    expect(r.itinerary.days[0].destId).toBe("da-lat");
    expect(r.itinerary.days[0].items.map((i) => i.poiId)).toEqual(["ha-noi:ho-hoan-kiem"]);
    expect(r.droppedPoiIds).toEqual([]);
  });

  it("unknown POI is dropped without shifting times", () => {
    const base = run(
      draft([{ destId: "da-lat", poiIds: ["da-lat:crazy-house", "da-lat:dinh-bao-dai"] }]),
    );
    const r = run(
      draft([
        {
          destId: "da-lat",
          poiIds: ["da-lat:crazy-house", "da-lat:khong-co", "da-lat:dinh-bao-dai"],
        },
      ]),
    );
    expect(r.droppedPoiIds).toEqual([
      { dayIndex: 0, poiId: "da-lat:khong-co", code: "UNKNOWN_POI" },
    ]);
    expect(r.itinerary.days).toEqual(base.itinerary.days);
  });
});

describe("minTripCostVnd", () => {
  it("cheapest leg only when free POIs suffice", () => {
    expect(
      minTripCostVnd([{ destId: "ha-noi" }, { destId: "ha-noi" }, { destId: "sa-pa" }], 2),
    ).toBe(460_000);
  });
  it("does not repeat POIs", () => {
    expect(minTripCostVnd(Array(4).fill({ destId: "da-lat" }), 2)).toBe(20_000);
  });
  it("picks cheapest option", () => {
    expect(minTripCostVnd([{ destId: "da-lat" }, { destId: "ha-noi" }], 1)).toBe(1_530_000);
  });
});
