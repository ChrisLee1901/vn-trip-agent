import { describe, expect, it } from "vitest";
import type { Poi } from "../../lib/trip/schema";
import { lintPois, priceRange } from "./lint";

const base: Poi = {
  id: "hue:dai-noi",
  destId: "hue",
  nameVi: "Đại Nội",
  nameEn: "Imperial City",
  category: "sight",
  lat: 16.4698,
  lon: 107.5786,
  durationMin: 120,
  priceVnd: 200_000,
  open: "07:00",
  close: "17:30",
  closedWeekdays: [],
  closedTet: false,
  indoor: false,
  source: "osm",
  provenance: { url: "https://example.org", checkedAt: "2026-12", license: "CC BY-SA 4.0" },
  estimated: { hours: false, price: false },
};
const range = { sight: [0, 500_000] } as const;
const lint = (p: Partial<Poi>, today = "2026-12-10") => lintPois([{ ...base, ...p }], today, range);

describe("lintPois", () => {
  it("clean POI has no errors or warnings", () => {
    expect(lint({})).toEqual({ errors: [], warnings: [] });
  });
  it("open >= close is an error", () => {
    expect(lint({ open: "17:30" }).errors).toHaveLength(1);
    expect(lint({ open: "18:00" }).errors).toHaveLength(1);
  });
  it("coordinates outside Vietnam are an error", () => {
    expect(lint({ lat: 48.85, lon: 2.35 }).errors).toHaveLength(1);
  });
  it("price not a multiple of 1000 is an error", () => {
    expect(lint({ priceVnd: 150_500 }).errors).toHaveLength(1);
  });
  it("price outside PRICE_RANGE[category] is an error", () => {
    expect(lint({ priceVnd: 700_000 }).errors).toHaveLength(1);
    expect(lint({ category: "food" }).errors).toHaveLength(1); // no range for category
  });
  it("durationMin outside 15–480 is an error", () => {
    expect(lint({ durationMin: 10 }).errors).toHaveLength(1);
    expect(lint({ durationMin: 481 }).errors).toHaveLength(1);
    expect(lint({ durationMin: 480 }).errors).toEqual([]);
  });
  it("provenance older than 12 months is a warning", () => {
    const r = lint({ provenance: { ...base.provenance, checkedAt: "2025-11" } });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(1);
    expect(lint({ provenance: { ...base.provenance, checkedAt: "2025-12" } }).warnings).toEqual([]);
  });
});

describe("priceRange", () => {
  it("widens p1–p99 per category and rounds to 1000", () => {
    const pois = [0, 30_000, 50_000, 100_000].map((priceVnd) => ({ ...base, priceVnd }));
    const [lo, hi] = priceRange(pois).sight ?? [-1, -1];
    expect(lo).toBe(0);
    expect(hi).toBeGreaterThanOrEqual(200_000);
    expect(hi % 1000).toBe(0);
  });
});
