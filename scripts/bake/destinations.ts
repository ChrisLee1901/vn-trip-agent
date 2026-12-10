// Sinh data/destinations.json từ data/curated/destinations.yaml. Toạ độ: lat/lon ghi tay nếu có, không thì Nominatim (1 req/s, cache file).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import { Destination } from "../../lib/trip/schema.ts";
import { UA } from "./http.ts";

const CACHE = "scripts/bake/.cache/nominatim.json";

const Curated = Destination.partial({ lat: true, lon: true }).extend({ query: z.string() }).array();
type Coord = { lat: number; lon: number };

const cache: Record<string, Coord> = existsSync(CACHE)
  ? JSON.parse(readFileSync(CACHE, "utf8"))
  : {};
const curated = Curated.parse(parse(readFileSync("data/curated/destinations.yaml", "utf8")));

async function geocode(q: string): Promise<Coord> {
  const hit = cache[q];
  if (hit) return hit;
  await new Promise((r) => setTimeout(r, 1100)); // 1 req/s
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Nominatim ${res.status} for "${q}"`);
  const [first] = (await res.json()) as { lat: string; lon: string }[];
  if (!first) throw new Error(`Nominatim: no result for "${q}"`);
  const c = {
    lat: Number(Number(first.lat).toFixed(4)),
    lon: Number(Number(first.lon).toFixed(4)),
  };
  cache[q] = c;
  mkdirSync("scripts/bake/.cache", { recursive: true });
  writeFileSync(CACHE, `${JSON.stringify(cache, null, 2)}\n`);
  return c;
}

const out: z.infer<typeof Destination>[] = [];
for (const { query, ...d } of curated)
  out.push(Destination.parse(d.lat !== undefined ? d : { ...d, ...(await geocode(query)) }));
writeFileSync("data/destinations.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${out.length} destinations`);
