import { describe, expect, it } from "vitest";
import {
  fxFallback,
  getClimate,
  getDestinations,
  getHolidays,
  getImage,
  getPoi,
  getPois,
  getTravel,
  haversineKm,
  intraCityMinutes,
  isTetPeriod,
  lastHolidayYear,
  resolveDestination,
} from "./index";
import { normalize } from "./normalize";

describe("normalize", () => {
  it("strips diacritics, đ and extra spaces", () => {
    expect(normalize("Đà  Lạt")).toBe("da lat");
    expect(normalize("  Hội An ")).toBe("hoi an");
  });
  it("handles NFD input", () => {
    expect(normalize("Hội An")).toBe("hoi an");
  });
});

describe("resolveDestination", () => {
  it.each([
    ["hoi an", "hoi-an"],
    ["Hội An, Quảng Nam", "hoi-an"],
    ["Quảng Nam", "hoi-an"],
    ["Đà Lạt", "da-lat"],
    ["Dalat", "da-lat"],
    ["Yên Bái", "sa-pa"],
    ["Sài Gòn", "ho-chi-minh"],
    ["TP HCM", "ho-chi-minh"],
    ["Đà Nẵng", "da-nang"],
    ["Thành phố Hồ Chí Minh", "ho-chi-minh"],
    ["TP.HCM", "ho-chi-minh"],
    ["Bà Rịa-Vũng Tàu", "ho-chi-minh"],
    ["Ba Ria Vung Tau", "ho-chi-minh"],
    ["Vũng Tàu", "ho-chi-minh"],
    ["Thừa Thiên-Huế", "hue"],
    ["Ha-Noi", "ha-noi"],
    ["Hue city", "hue"],
    ["Thành phố Đà Lạt", "da-lat"],
    ["Tỉnh Khánh Hòa", "nha-trang"],
  ])("%s -> %s", (q, id) => {
    expect(resolveDestination(q)?.id).toBe(id);
  });
  it("returns null for unknown", () => {
    expect(resolveDestination("Paris")).toBeNull();
    expect(resolveDestination("")).toBeNull();
  });
  it("no normalized name or alias points at two destinations", () => {
    const owner = new Map<string, string>();
    for (const d of getDestinations())
      for (const k of [d.id.replaceAll("-", " "), d.nameVi, d.nameEn, ...d.aliases]) {
        const n = normalize(k);
        expect(owner.get(n) ?? d.id, n).toBe(d.id);
        owner.set(n, d.id);
      }
  });
  it("has 10 destinations", () => {
    expect(getDestinations()).toHaveLength(10);
  });
});

describe("pois", () => {
  it("filters by destination, category and indoor", () => {
    expect(getPois("hoi-an").length).toBeGreaterThanOrEqual(15);
    const indoor = getPois("hoi-an", { indoor: true });
    expect(indoor.length).toBeGreaterThanOrEqual(4);
    expect(indoor.every((p) => p.indoor && p.destId === "hoi-an")).toBe(true);
    expect(getPois("hoi-an", { category: "food" }).every((p) => p.category === "food")).toBe(true);
    expect(getPois("paris")).toEqual([]);
  });
  it("getPoi by id", () => {
    const p = getPois("da-lat")[0];
    expect(getPoi(p.id)).toEqual(p);
    expect(getPoi("da-lat:khong-co")).toBeUndefined();
  });
});

describe("travel", () => {
  it("is symmetric and non-empty for ha-noi <-> sa-pa", () => {
    const t = getTravel("ha-noi", "sa-pa");
    expect(t.length).toBeGreaterThanOrEqual(1);
    expect(getTravel("sa-pa", "ha-noi")).toEqual(t);
  });
  it("same place returns []", () => {
    expect(getTravel("hue", "hue")).toEqual([]);
  });
  it("covers every destination pair", () => {
    const ids = getDestinations().map((d) => d.id);
    for (const a of ids)
      for (const b of ids) if (a !== b) expect(getTravel(a, b).length).toBeGreaterThan(0);
  });
});

describe("climate", () => {
  it("Da Lat rainy season is wetter than January", () => {
    expect(getClimate("da-lat", 7).rainProb).toBeGreaterThan(getClimate("da-lat", 1).rainProb);
  });
  it("rainProb stays plausible for every destination and month", () => {
    // ≥ 1 mm trên ERA5 cho HCM tháng 9 = 98% (thiên lệch mưa phùn); trạm đo chỉ ~75%.
    for (const d of getDestinations())
      for (let m = 1; m <= 12; m++) {
        const { rainProb, tMin, tMax } = getClimate(d.id, m);
        expect(rainProb, `${d.id} ${m}`).toBeLessThanOrEqual(92);
        expect(tMin, `${d.id} ${m}`).toBeLessThan(tMax);
      }
    expect(getClimate("ho-chi-minh", 2).rainProb).toBeLessThan(20); // mùa khô
    expect(getClimate("hue", 10).rainProb).toBeGreaterThan(50); // mùa mưa miền Trung
  });
});

describe("holidays", () => {
  it("Tết 2027 is 4–10 Feb, kind tet", () => {
    const tet = getHolidays("2027-02-01", "2027-02-15").filter((h) => h.kind === "tet");
    expect(tet.map((h) => h.date)).toEqual([
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
    ]);
  });
  it("range is inclusive and sorted", () => {
    const hs = getHolidays("2026-01-01", "2027-12-31");
    expect(hs[0].date).toBe("2026-01-01");
    expect(hs.at(-1)?.date).toBe("2027-11-24");
    expect(hs.map((h) => h.date)).toEqual(hs.map((h) => h.date).toSorted());
    expect(getHolidays("2027-03-01", "2027-03-31")).toEqual([]);
  });
  it("lastHolidayYear marks the end of coverage", () => {
    expect(lastHolidayYear).toBe(2027);
    expect(getHolidays(`${lastHolidayYear + 1}-01-01`, `${lastHolidayYear + 1}-12-31`)).toEqual([]);
  });
  it("isTetPeriod", () => {
    expect(isTetPeriod("2027-02-06")).toBe(true);
    expect(isTetPeriod("2027-03-06")).toBe(false);
    expect(isTetPeriod("2027-09-02")).toBe(false); // Quốc khánh, không phải Tết
  });
  it("rainProb stays plausible for every destination and month", () => {
    // ≥ 1 mm trên ERA5 cho HCM tháng 9 = 98% (thiên lệch mưa phùn); trạm đo chỉ ~75%.
    for (const d of getDestinations())
      for (let m = 1; m <= 12; m++) {
        const { rainProb, tMin, tMax } = getClimate(d.id, m);
        expect(rainProb, `${d.id} ${m}`).toBeLessThanOrEqual(92);
        expect(tMin, `${d.id} ${m}`).toBeLessThan(tMax);
      }
    expect(getClimate("ho-chi-minh", 2).rainProb).toBeLessThan(20); // mùa khô
    expect(getClimate("hue", 10).rainProb).toBeGreaterThan(50); // mùa mưa miền Trung
  });
});

describe("fxFallback", () => {
  it("USD base with plausible VND", () => {
    expect(fxFallback.base).toBe("USD");
    expect(fxFallback.rates.VND).toBeGreaterThan(20000);
    expect(fxFallback.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("images", () => {
  it("every destination has a credited, hotlinked image", () => {
    for (const d of getDestinations()) {
      const img = getImage(d.id);
      expect(img?.url).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\/[^?]+$/);
      expect(img?.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(img?.author).toBeTruthy();
      expect(img?.license).toBeTruthy();
    }
    expect(getImage("khong-co")).toBeUndefined();
  });
});

describe("distance", () => {
  it("haversineKm Hanoi -> HCMC ~1140 km", () => {
    const d = haversineKm({ lat: 21.0285, lon: 105.8542 }, { lat: 10.7769, lon: 106.7009 });
    expect(d).toBeGreaterThan(1130);
    expect(d).toBeLessThan(1150);
  });
  it("intraCityMinutes = ceil(km*1.3/25*60) + 10", () => {
    const [a] = getPois("hue");
    expect(intraCityMinutes(a, a)).toBe(10);
    const b = { ...a, lat: a.lat + 1 / 111.195 }; // ~1 km north
    expect(intraCityMinutes(a, b)).toBe(14);
  });
});
