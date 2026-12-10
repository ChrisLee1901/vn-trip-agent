// Ma trận di chuyển giữa 10 điểm đến → data/travel.json, khoá là cặp id đã sắp xếp `a|b`.
// OSRM public: 1 request/cặp, 1 req/s, cache file. Mode/giá lấy từ data/curated/travel.yaml (ước tính).
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import destinations from "../../data/destinations.json" with { type: "json" };
import { haversineKm } from "../../lib/data/geo.ts";
import { TravelOption } from "../../lib/trip/schema.ts";
import { cached, getJson } from "./http.ts";

const Road = z.object({
  timeFactor: z.number(),
  vndPerKm: z.number(),
  minVnd: z.number(),
  minKm: z.number().optional(),
  maxKm: z.number().optional(),
});
const Table = z.object({
  car: Road,
  bus: Road,
  sleeper_bus: Road,
  train: z.object({
    minVnd: z.number(),
    minKm: z.number(),
    transferMin: z.record(z.string(), z.number()),
    lines: z.array(z.object({ kmh: z.number(), vndPerKm: z.number(), stops: z.array(z.string()) })),
  }),
  flight: z.object({
    kmh: z.number(),
    overheadMin: z.number(),
    baseVnd: z.number(),
    vndPerKm: z.number(),
    airports: z.record(z.string(), z.object({ code: z.string(), transferMin: z.number() })),
    routes: z.array(z.string()),
  }),
});
const t = Table.parse(parse(readFileSync("data/curated/travel.yaml", "utf8")));

const min5 = (m: number) => Math.ceil(m / 5) * 5;
const vnd10k = (v: number) => Math.round(v / 10_000) * 10_000;

type D = (typeof destinations)[number];
const out: Record<string, TravelOption[]> = {};
for (const [i, a] of destinations.entries())
  for (const b of destinations.slice(i + 1)) {
    const key = [a.id, b.id].sort().join("|");
    const [x, y] = key.split("|").map((id) => destinations.find((d) => d.id === id) as D);
    // khoá cache gồm toạ độ: sửa tâm điểm đến thì cặp đó tự lấy lại
    const route = await cached("osrm", `${key}@${x.lat},${x.lon};${y.lat},${y.lon}`, async () => {
      const j = await getJson<{ routes: { distance: number; duration: number }[] }>(
        `https://router.project-osrm.org/route/v1/driving/${x.lon},${x.lat};${y.lon},${y.lat}?overview=false`,
      );
      return {
        km: Math.round(j.routes[0].distance / 1000),
        min: Math.round(j.routes[0].duration / 60),
      };
    });
    const opts: TravelOption[] = [];
    for (const mode of ["bus", "sleeper_bus", "car"] as const) {
      const r = t[mode];
      if (route.km < (r.minKm ?? 0) || route.km > (r.maxKm ?? Infinity)) continue;
      opts.push({
        mode,
        durationMin: min5(route.min * r.timeFactor),
        priceVnd: vnd10k(Math.max(r.minVnd, route.km * r.vndPerKm)),
      });
    }
    const line = t.train.lines.find((l) => l.stops.includes(x.id) && l.stops.includes(y.id));
    if (line && route.km >= t.train.minKm)
      opts.push({
        mode: "train",
        durationMin: min5(
          (route.km / line.kmh) * 60 +
            (t.train.transferMin[x.id] ?? 0) +
            (t.train.transferMin[y.id] ?? 0),
        ),
        priceVnd: vnd10k(Math.max(t.train.minVnd, route.km * line.vndPerKm)),
      });
    const [ax, ay] = [t.flight.airports[x.id], t.flight.airports[y.id]];
    if (
      ax &&
      ay &&
      t.flight.routes.some((r) => [`${ax.code}-${ay.code}`, `${ay.code}-${ax.code}`].includes(r))
    ) {
      const air = haversineKm(x, y);
      opts.push({
        mode: "flight",
        durationMin: min5(
          (air / t.flight.kmh) * 60 + 30 + t.flight.overheadMin + ax.transferMin + ay.transferMin,
        ),
        priceVnd: vnd10k(t.flight.baseVnd + air * t.flight.vndPerKm),
      });
    }
    out[key] = TravelOption.array().min(1).parse(opts);
  }
writeFileSync("data/travel.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${Object.keys(out).length} destination pairs`);
