import { describe, expect, it } from "vitest";
import {
  getClimate,
  getDestinations,
  getPoi,
  getPois,
  getTravel,
  haversineKm,
  intraCityMinutes,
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
  ])("%s -> %s", (q, id) => {
    expect(resolveDestination(q)?.id).toBe(id);
  });
  it("returns null for unknown", () => {
    expect(resolveDestination("Paris")).toBeNull();
    expect(resolveDestination("")).toBeNull();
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
