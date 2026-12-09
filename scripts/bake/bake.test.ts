import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import destinations from "../../data/destinations.json";
import { Poi } from "../../lib/trip/schema";
import { lintPois } from "./lint";

const files = readdirSync("data/pois").filter((f) => f.endsWith(".json"));
const all = files.flatMap((f) =>
  Poi.array().parse(JSON.parse(readFileSync(`data/pois/${f}`, "utf8"))),
);

describe("data/pois", () => {
  it("has one file per destination", () => {
    expect(files.map((f) => f.replace(".json", "")).sort()).toEqual(
      destinations.map((d) => d.id).sort(),
    );
  });
  it.each(destinations.map((d) => d.id))("%s: ≥15 POI, ≥4 indoor, ids prefixed", (id) => {
    const pois = all.filter((p) => p.destId === id);
    expect(pois.length).toBeGreaterThanOrEqual(15);
    expect(pois.filter((p) => p.indoor).length).toBeGreaterThanOrEqual(4);
    expect(pois.every((p) => p.id.startsWith(`${id}:`))).toBe(true);
  });
  it("ids are unique", () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  });
  it("coordinates lie in the Vietnam bbox", () => {
    for (const p of all) {
      expect(p.lat, p.id).toBeGreaterThanOrEqual(8);
      expect(p.lat, p.id).toBeLessThanOrEqual(24);
      expect(p.lon, p.id).toBeGreaterThanOrEqual(102);
      expect(p.lon, p.id).toBeLessThanOrEqual(110);
    }
  });
  it("Vietnamese names are NFC", () => {
    for (const p of all) expect(p.nameVi).toBe(p.nameVi.normalize("NFC"));
  });
  it("passes lintPois with no errors", () => {
    expect(lintPois(all, "2026-12-10").errors).toEqual([]);
  });
});
