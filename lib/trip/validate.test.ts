import { describe, expect, it } from "vitest";
import { getDestinations, getPoi, getPois, lastHolidayYear } from "../data";
import { draftDaLat2Days, validItinerary } from "./fixtures";
import { scheduleItinerary } from "./schedule";
import type { Day, Itinerary } from "./schema";
import { fromMin, toMin } from "./time";
import { finalizePlan, type Violation, type ViolationCode, validateItinerary } from "./validate";

const codes = (vs: Violation[]) => vs.map((v) => v.code);
const withDay = (it: Itinerary, i: number, f: (d: Day) => Day): Itinerary => ({
  ...it,
  days: it.days.map((d, j) => (j === i ? f(d) : d)),
});
const setItem = (it: Itinerary, di: number, ii: number, patch: Partial<Day["items"][number]>) =>
  withDay(it, di, (d) => ({
    ...d,
    items: d.items.map((x, k) => (k === ii ? { ...x, ...patch } : x)),
  }));
const oneDay = (
  date: string,
  destId: string,
  poiId: string,
  start: string,
  durationMin: number,
): Itinerary => ({
  title: "t",
  startDate: date,
  travelers: 1,
  budgetVnd: 100_000_000,
  days: [{ date, destId, items: [{ poiId, start, durationMin, costVnd: 0 }] }],
});
const has = (it: Itinerary, code: ViolationCode, ctx = {}) =>
  codes(validateItinerary(it, ctx).violations).includes(code);

describe("validateItinerary", () => {
  it("clean itinerary is ok", () => {
    const r = validateItinerary(validItinerary(), {});
    expect(r).toMatchObject({ ok: true, violations: [], totalCostVnd: 360_000 });
    expect(r).not.toHaveProperty("status");
  });

  it("UNKNOWN_POI from item and from ctx.dropped", () => {
    expect(has(setItem(validItinerary(), 0, 0, { poiId: "da-lat:khong-co" }), "UNKNOWN_POI")).toBe(
      true,
    );
    const r = validateItinerary(validItinerary(), {
      dropped: [{ dayIndex: 0, poiId: "da-lat:khong-co", code: "UNKNOWN_POI" }],
    });
    expect(r.ok).toBe(false);
    expect(codes(r.violations)).toEqual(["UNKNOWN_POI"]);
  });

  it("WRONG_CITY", () => {
    expect(
      has(setItem(validItinerary(), 0, 0, { poiId: "ha-noi:ho-hoan-kiem" }), "WRONG_CITY"),
    ).toBe(true);
    expect(has(validItinerary(), "WRONG_CITY")).toBe(false);
  });

  it("DUPLICATE_POI", () => {
    const r = validateItinerary(
      setItem(validItinerary(), 1, 0, { poiId: "da-lat:crazy-house" }),
      {},
    );
    expect(r.violations.filter((v) => v.code === "DUPLICATE_POI")).toMatchObject([
      { dayIndex: 1, poiId: "da-lat:crazy-house" },
    ]);
    expect(has(validItinerary(), "DUPLICATE_POI")).toBe(false);
  });

  it("CLOSED by hour", () => {
    const it = setItem(validItinerary(), 0, 2, { start: "16:30", durationMin: 60 });
    expect(has(it, "CLOSED")).toBe(true);
    expect(has(validItinerary(), "CLOSED")).toBe(false);
  });

  it("CLOSED by opening hour", () => {
    expect(has(setItem(validItinerary(), 0, 0, { start: "07:00" }), "CLOSED")).toBe(true);
  });

  it("CLOSED by weekday", () => {
    expect(has(oneDay("2027-03-08", "ha-noi", "ha-noi:lang-bac", "08:00", 60), "CLOSED")).toBe(
      true,
    );
    expect(has(oneDay("2027-03-10", "ha-noi", "ha-noi:lang-bac", "08:00", 60), "CLOSED")).toBe(
      false,
    );
    expect(has(oneDay("2027-03-09", "da-nang", "da-nang:cau-rong", "20:30", 30), "CLOSED")).toBe(
      true,
    );
    expect(has(oneDay("2027-03-13", "da-nang", "da-nang:cau-rong", "20:30", 30), "CLOSED")).toBe(
      false,
    );
  });

  it("estimated-hours safety margin", () => {
    const all = getDestinations().flatMap((d) => getPois(d.id));
    const ok = (p: (typeof all)[number]) =>
      p.closedWeekdays.length === 0 &&
      toMin(p.close) <= 1320 &&
      toMin(p.close) - p.durationMin - 30 >= Math.max(toMin(p.open), 420);
    const pReal = all.find((p) => !p.estimated.hours && ok(p));
    const pEst = all.find((p) => p.estimated.hours && ok(p));
    expect(pReal && pEst).toBeTruthy();
    if (!pReal || !pEst) return;
    const flush = (p: typeof pReal) =>
      oneDay("2027-03-10", p.destId, p.id, fromMin(toMin(p.close) - p.durationMin), p.durationMin);
    const real = validateItinerary(flush(pReal), {});
    expect(real.violations).toEqual([]);
    expect(finalizePlan(real)).toBe("valid");
    const est = validateItinerary(flush(pEst), {});
    expect(codes(est.violations)).toEqual(["CLOSED"]);
    expect(finalizePlan(est)).toBe("best_effort");
    const back = oneDay(
      "2027-03-10",
      pEst.destId,
      pEst.id,
      fromMin(toMin(pEst.close) - pEst.durationMin - 30),
      pEst.durationMin,
    );
    expect(has(back, "CLOSED")).toBe(false);
  });

  it("TET_CLOSED", () => {
    expect(
      has(oneDay("2027-02-06", "da-lat", "da-lat:cho-dem-da-lat", "17:30", 60), "TET_CLOSED"),
    ).toBe(true);
    expect(has(validItinerary(), "TET_CLOSED")).toBe(false);
  });

  it("OVERLAP between items", () => {
    expect(has(setItem(validItinerary(), 0, 1, { start: "09:30" }), "OVERLAP")).toBe(true);
    expect(has(validItinerary(), "OVERLAP")).toBe(false);
  });

  it("OVERLAP with legIn arrival", () => {
    const it = scheduleItinerary({
      ...draftDaLat2Days,
      days: [
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da"] },
      ],
    }).itinerary;
    expect(has(it, "OVERLAP")).toBe(false);
    expect(has(setItem(it, 1, 0, { start: "10:00" }), "OVERLAP")).toBe(true);
  });

  it("DAY_OVERFLOW: item, ctx.dropped, late leg", () => {
    expect(has(setItem(validItinerary(), 1, 2, { start: "21:00" }), "DAY_OVERFLOW")).toBe(true);
    expect(has(validItinerary(), "DAY_OVERFLOW")).toBe(false);
    expect(
      has(validItinerary(), "DAY_OVERFLOW", {
        dropped: [{ dayIndex: 0, poiId: "x:y", code: "DAY_OVERFLOW" }],
      }),
    ).toBe(true);
    const train = scheduleItinerary({
      ...draftDaLat2Days,
      days: [
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "ho-chi-minh", poiIds: ["ho-chi-minh:cho-ben-thanh"], legMode: "train" },
      ],
    });
    expect(has(train.itinerary, "DAY_OVERFLOW")).toBe(true);
  });

  it("MISSING_LEG", () => {
    expect(
      has(
        withDay(validItinerary(), 1, (d) => ({ ...d, destId: "nha-trang" })),
        "MISSING_LEG",
      ),
    ).toBe(true);
    const hs = scheduleItinerary({
      ...draftDaLat2Days,
      days: [
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da"] },
      ],
    }).itinerary;
    expect(has(hs, "MISSING_LEG")).toBe(false);
  });

  it("OUTDOOR_RAIN is a warning only", () => {
    const w = (rainProb: number) => [
      { date: "2027-03-10", rainProb, tMin: 10, tMax: 20, source: "forecast" as const },
    ];
    const r = validateItinerary(validItinerary(), { weather: w(80) });
    expect(r.violations.filter((v) => v.code === "OUTDOOR_RAIN")).toMatchObject([
      { poiId: "da-lat:thac-datanla", severity: "warning" },
    ]);
    expect(r.ok).toBe(true);
    expect(finalizePlan(r)).toBe("valid");
    expect(has(validItinerary(), "OUTDOOR_RAIN", { weather: w(60) })).toBe(false);
  });

  it("OVER_BUDGET", () => {
    const r = validateItinerary({ ...validItinerary(), budgetVnd: 300_000 }, {});
    expect(codes(r.violations)).toEqual(["OVER_BUDGET"]);
    expect(r.ok).toBe(false);
  });

  it("INFEASIBLE_BUDGET replaces OVER_BUDGET", () => {
    const d = {
      ...draftDaLat2Days,
      days: [
        { destId: "ha-noi", poiIds: ["ha-noi:ho-hoan-kiem", "ha-noi:chua-tran-quoc"] },
        { destId: "ha-noi", poiIds: ["ha-noi:ho-tay", "ha-noi:chua-mot-cot"] },
        { destId: "sa-pa", poiIds: ["sa-pa:nha-tho-da", "sa-pa:ho-sa-pa"] },
      ],
    };
    const low = validateItinerary(scheduleItinerary({ ...d, budgetVnd: 100_000 }).itinerary, {});
    expect(codes(low.violations)).toContain("INFEASIBLE_BUDGET");
    expect(codes(low.violations)).not.toContain("OVER_BUDGET");
    expect(low.violations.find((v) => v.code === "INFEASIBLE_BUDGET")?.message).toContain("460000");
    const enough = validateItinerary(scheduleItinerary({ ...d, budgetVnd: 500_000 }).itinerary, {});
    expect(codes(enough.violations)).not.toContain("INFEASIBLE_BUDGET");
    expect(codes(enough.violations)).not.toContain("OVER_BUDGET");
  });

  it("NO_HOLIDAY_DATA", () => {
    expect(lastHolidayYear).toBe(2027);
    const r = validateItinerary(
      scheduleItinerary({ ...draftDaLat2Days, startDate: "2027-12-31" }).itinerary,
      {},
    );
    expect(r.violations.filter((v) => v.code === "NO_HOLIDAY_DATA")).toMatchObject([
      { dayIndex: 1, severity: "warning" },
    ]);
    expect(r.ok).toBe(true);
    expect(finalizePlan(r)).toBe("best_effort");
    const earlier = validateItinerary(
      scheduleItinerary({ ...draftDaLat2Days, startDate: "2027-12-30" }).itinerary,
      {},
    );
    expect(codes(earlier.violations)).not.toContain("NO_HOLIDAY_DATA");
  });

  it("estimatedPoiIds matches data and does not affect ok", () => {
    const it = validItinerary();
    const expected = [...new Set(it.days.flatMap((d) => d.items.map((i) => i.poiId)))].filter(
      (id) => {
        const e = getPoi(id)?.estimated;
        return e?.hours || e?.price;
      },
    );
    const r = validateItinerary(it, {});
    expect([...r.estimatedPoiIds].sort()).toEqual(expected.sort());
    expect(r.ok).toBe(true);
  });
});

describe("finalizePlan", () => {
  const v = (code: ViolationCode, severity: "error" | "warning" = "error"): Violation => ({
    code,
    severity,
    dayIndex: 0,
    message: "",
  });
  it("maps violations to status", () => {
    expect(finalizePlan(null)).toBe("best_effort");
    expect(finalizePlan({ violations: [v("INFEASIBLE_BUDGET")] })).toBe("infeasible");
    expect(finalizePlan({ violations: [v("CLOSED")] })).toBe("best_effort");
    expect(
      finalizePlan({ ok: true, violations: [v("CLOSED")] } as { violations: Violation[] }),
    ).toBe("best_effort");
    expect(finalizePlan({ violations: [v("OUTDOOR_RAIN", "warning")] })).toBe("valid");
    expect(finalizePlan({ violations: [v("NO_HOLIDAY_DATA", "warning")] })).toBe("best_effort");
    expect(finalizePlan({ violations: [] })).toBe("valid");
  });
});
