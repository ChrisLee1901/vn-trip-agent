import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import destinations from "../../data/destinations.json";
import holidays from "../../data/holidays.json";
import { haversineKm } from "../../lib/data/geo";
import { Holiday, Poi } from "../../lib/trip/schema";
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
  it.each(destinations.map((d) => d.id))("%s: centre within 6 km of its POI centroid", (id) => {
    const d = destinations.find((x) => x.id === id) as (typeof destinations)[number];
    const pois = all.filter((p) => p.destId === id);
    const c = {
      lat: pois.reduce((s, p) => s + p.lat, 0) / pois.length,
      lon: pois.reduce((s, p) => s + p.lon, 0) / pois.length,
    };
    // 6 km: Ninh Bình lấy tâm thành phố (ga, bến xe) còn POI dồn về Tràng An/Hoa Lư, lệch ~5,3 km
    expect(haversineKm(d, c)).toBeLessThan(6);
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

// Dòng comment `# estimated:` / `# provisional:` trong YAML phải khớp cờ trong JSON (không lệch khi sửa tay).
describe("YAML markers match JSON flags", () => {
  it("every POI with a `# estimated:` line has estimated.hours or .price, and only those", () => {
    const marked = new Set<string>();
    for (const d of destinations) {
      let slug = "";
      for (const line of readFileSync(`data/curated/pois/${d.id}.yaml`, "utf8").split("\n")) {
        slug = line.match(/- slug: (\S+)/)?.[1] ?? slug;
        if (/^\s*# estimated:/.test(line)) marked.add(`${d.id}:${slug}`);
      }
    }
    const flagged = all.filter((p) => p.estimated.hours || p.estimated.price).map((p) => p.id);
    expect(flagged.sort()).toEqual([...marked].sort());
    expect(marked.size).toBeGreaterThan(0);
  });
  it("holiday rows with `# provisional:` are exactly the provisional ones", () => {
    const marked: string[] = [];
    let date = "";
    for (const line of readFileSync("data/curated/holidays.yaml", "utf8").split("\n")) {
      date = line.match(/date: "([\d-]+)"/)?.[1] ?? date;
      if (!line.startsWith("#") && line.includes("# provisional:")) marked.push(date);
    }
    const flagged = Holiday.array()
      .parse(holidays)
      .filter((h) => h.provisional)
      .map((h) => h.date);
    expect(flagged).toEqual(marked.sort());
    expect(marked.length).toBeGreaterThan(0);
  });
});

describe("data/ATTRIBUTION.md", () => {
  it("lists every source host used in provenance and in curated YAML", () => {
    const md = readFileSync("data/ATTRIBUTION.md", "utf8");
    const urls = [
      ...all.map((p) => p.provenance.url),
      ...[
        "data/curated/holidays.yaml",
        ...destinations.map((d) => `data/curated/pois/${d.id}.yaml`),
      ].flatMap((f) => readFileSync(f, "utf8").match(/https?:\/\/[^\s,)"']+/g) ?? []),
    ];
    const hosts = new Set(urls.map((u) => new URL(u).hostname.replace(/^www\./, "")));
    expect([...hosts].filter((h) => !md.includes(h))).toEqual([]);
  });
});
