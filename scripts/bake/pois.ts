// POI: (1) lấy ứng viên OSM qua Overpass mirror → data/curated/pois/<destId>.raw.json (xoá file để lấy lại);
// (2) hợp YAML tuyển tay với toạ độ OSM (raw, hoặc Nominatim lookup theo ref)/Wikidata → data/pois/<destId>.json; (3) lintPois, fail nếu còn error.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import destinations from "../../data/destinations.json" with { type: "json" };
import { haversineKm } from "../../lib/data/geo.ts";
import { Poi } from "../../lib/trip/schema.ts";
import { cached, getJson } from "./http.ts";
import { lintPois, type PriceRange, priceRange } from "./lint.ts";
import { wikidata, wikivoyagePage, wikivoyageUrl } from "./wiki.ts";

const OVERPASS = "https://ovp.dresel.systems/api-as/interpreter";
const RANGE_FILE = "scripts/bake/price-range.json";
const KEEP = [
  "tourism",
  "historic",
  "amenity",
  "natural",
  "leisure",
  "shop",
  "wikidata",
  "opening_hours",
  "fee",
  "charge",
];

type Raw = {
  ref: string;
  name: string;
  nameEn?: string;
  lat: number;
  lon: number;
  tags: Record<string, string>;
};
type Element = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
};

const Curated = z.object({
  wikivoyage: z.string(), // tên trang Wikivoyage tiếng Anh của điểm đến
  radiusKm: z.number().positive(), // bán kính lấy ứng viên quanh tâm điểm đến
  pois: z.array(
    Poi.omit({
      id: true,
      destId: true,
      lat: true,
      lon: true,
      source: true,
      wikivoyageUrl: true,
      estimated: true,
    }).extend({
      estimatedHours: z.boolean().default(false), // đi kèm dòng `# estimated: <căn cứ>`
      estimatedPrice: z.boolean().default(false),
      slug: z.string().regex(/^[a-z0-9-]+$/),
      osm: z
        .string()
        .regex(/^(node|way|relation)\/\d+$/)
        .optional(),
      wikidata: z
        .string()
        .regex(/^Q\d+$/)
        .optional(),
    }),
  ),
});

async function fetchRaw(d: { lat: number; lon: number }, radiusKm: number): Promise<Raw[]> {
  const a = `(around:${radiusKm * 1000},${d.lat},${d.lon})`;
  const q = `[out:json][timeout:180];(
nwr["name"]["tourism"~"^(attraction|museum|viewpoint|gallery|theme_park|zoo|aquarium)$"]${a};
nwr["name"]["historic"]${a};
nwr["name"]["wikidata"]["amenity"~"^(marketplace|place_of_worship|theatre)$"]${a};
nwr["name"]["wikidata"]["natural"]${a};
nwr["name"]["wikidata"]["leisure"]${a};
nwr["name"]["shop"="mall"]${a};
);out center tags;`;
  const j = await getJson<{ elements: Element[] }>(`${OVERPASS}?data=${encodeURIComponent(q)}`);
  return j.elements
    .map((e) => {
      const c = e.center ?? { lat: e.lat as number, lon: e.lon as number };
      return {
        ref: `${e.type}/${e.id}`,
        name: e.tags.name.normalize("NFC"),
        nameEn: e.tags["name:en"],
        lat: Number(c.lat.toFixed(5)),
        lon: Number(c.lon.toFixed(5)),
        tags: Object.fromEntries(KEEP.filter((k) => e.tags[k]).map((k) => [k, e.tags[k]])),
      };
    })
    .sort((x, y) => x.ref.localeCompare(y.ref));
}

/** Phần tử OSM không có trong raw (mirror thiếu dữ liệu): tra toạ độ qua Nominatim lookup, 1 req/s, cache. */
function osmLookup(ref: string): Promise<{ lat: number; lon: number }> {
  return cached("osm-lookup", ref, async () => {
    const [type, id] = ref.split("/");
    const [e] = await getJson<{ lat: string; lon: string }[]>(
      `https://nominatim.openstreetmap.org/lookup?format=jsonv2&osm_ids=${type[0].toUpperCase()}${id}`,
    );
    if (!e) throw new Error(`Nominatim lookup: ${ref} not found`);
    return { lat: Number(Number(e.lat).toFixed(5)), lon: Number(Number(e.lon).toFixed(5)) };
  });
}

const all: Poi[] = [];
const byDest = new Map<string, Poi[]>(); // chỉ ghi file sau khi lintPois sạch
const missing: string[] = [];
for (const d of destinations) {
  const yamlFile = `data/curated/pois/${d.id}.yaml`;
  const rawFile = `data/curated/pois/${d.id}.raw.json`;
  const curated = existsSync(yamlFile)
    ? Curated.parse(parse(readFileSync(yamlFile, "utf8")))
    : null;
  if (!existsSync(rawFile)) {
    const raw = await fetchRaw(d, curated?.radiusKm ?? 15);
    writeFileSync(rawFile, `${JSON.stringify(raw, null, 1)}\n`);
    console.log(`${d.id}: ${raw.length} raw candidates`);
  }
  if (!curated) {
    missing.push(yamlFile);
    continue;
  }
  const raw = new Map((JSON.parse(readFileSync(rawFile, "utf8")) as Raw[]).map((r) => [r.ref, r]));
  const destPage = await wikivoyagePage(curated.wikivoyage);
  const out: Poi[] = [];
  for (const { slug, osm, wikidata: qid, estimatedHours, estimatedPrice, ...p } of curated.pois) {
    const id = `${d.id}:${slug}`;
    const o = osm ? (raw.get(osm) ?? (await osmLookup(osm))) : undefined;
    const w = qid ? await wikidata(qid) : undefined;
    const c = o ?? (w?.lat !== undefined ? { lat: w.lat, lon: w.lon as number } : undefined);
    if (!c) throw new Error(`${id}: no coordinates (need osm ref or wikidata with P625)`);
    if (o && w?.lat !== undefined && haversineKm(o, { lat: w.lat, lon: w.lon as number }) > 1.5)
      console.warn(`warn ${id}: OSM and Wikidata coordinates differ > 1.5 km`);
    out.push(
      Poi.parse({
        id,
        destId: d.id,
        ...p,
        nameVi: p.nameVi.normalize("NFC"),
        lat: c.lat,
        lon: c.lon,
        source: o ? "osm" : "wikidata",
        // không có trang Wikivoyage riêng thì dùng trang của điểm đến (hiện là mọi POI)
        wikivoyageUrl: w?.wikivoyage ? wikivoyageUrl(w.wikivoyage) : destPage,
        estimated: { hours: estimatedHours, price: estimatedPrice },
      }),
    );
  }
  byDest.set(d.id, out);
  all.push(...out);
  console.log(`${d.id}: ${out.length} POI`);
}
if (missing.length) {
  console.error(
    `curate these first (pick from the .raw.json next to them):\n${missing.join("\n")}`,
  );
  process.exit(1);
}

// Khoảng giá của lần bake trước bắt lỗi gõ ở dữ liệu mới; sau khi sạch thì tính lại từ dữ liệu hiện tại.
const prev: PriceRange | undefined = existsSync(RANGE_FILE)
  ? JSON.parse(readFileSync(RANGE_FILE, "utf8"))
  : undefined;
const today = new Date().toISOString().slice(0, 10);
const { errors, warnings } = lintPois(all, today, prev ?? priceRange(all));
for (const w of warnings) console.warn(`warn ${w}`);
if (errors.length) {
  console.error(errors.join("\n"));
  console.error(
    `lintPois: ${errors.length} error(s). If a new price is right, delete ${RANGE_FILE} and re-bake.`,
  );
  process.exit(1);
}
for (const [id, out] of byDest)
  writeFileSync(`data/pois/${id}.json`, `${JSON.stringify(out, null, 2)}\n`);
writeFileSync(RANGE_FILE, `${JSON.stringify(priceRange(all), null, 2)}\n`);
console.log(`lintPois: ${all.length} POI, 0 errors, ${warnings.length} warnings`);
