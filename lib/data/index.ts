import { z } from "zod";
import climateJson from "../../data/climate.json";
import destinationsJson from "../../data/destinations.json";
import daLat from "../../data/pois/da-lat.json";
import daNang from "../../data/pois/da-nang.json";
import haLong from "../../data/pois/ha-long.json";
import haNoi from "../../data/pois/ha-noi.json";
import hoChiMinh from "../../data/pois/ho-chi-minh.json";
import hoiAn from "../../data/pois/hoi-an.json";
import hue from "../../data/pois/hue.json";
import nhaTrang from "../../data/pois/nha-trang.json";
import ninhBinh from "../../data/pois/ninh-binh.json";
import saPa from "../../data/pois/sa-pa.json";
import travelJson from "../../data/travel.json";
import { Destination, Poi, TravelOption } from "../trip/schema";
import { haversineKm } from "./geo";
import { normalize } from "./normalize";

export { haversineKm };

const destinations = Destination.array().parse(destinationsJson);

// Không khớp theo `province`: nhiều điểm đến chung tỉnh (Đà Nẵng, Hội An).
const index = new Map<string, Destination>();
for (const d of destinations)
  for (const k of [d.id.replaceAll("-", " "), d.nameVi, d.nameEn, ...d.aliases])
    index.set(normalize(k), d);

export function getDestinations(): Destination[] {
  return destinations;
}

/** Tra theo tên không dấu hoặc tên tỉnh cũ; "Hội An, Quảng Nam" thử từng phần, trái sang phải. */
export function resolveDestination(q: string): Destination | null {
  for (const part of [q, ...q.split(",")]) {
    const hit = index.get(normalize(part));
    if (hit) return hit;
  }
  return null;
}

const pois = Poi.array().parse([
  ...haNoi,
  ...haLong,
  ...ninhBinh,
  ...saPa,
  ...hue,
  ...daNang,
  ...hoiAn,
  ...daLat,
  ...nhaTrang,
  ...hoChiMinh,
]);
const poiById = new Map(pois.map((p) => [p.id, p]));
const travel = z.record(z.string(), TravelOption.array()).parse(travelJson);
const Climate = z.object({ rainProb: z.number(), tMin: z.number(), tMax: z.number() });
const climate = z.record(z.string(), Climate.array().length(12)).parse(climateJson);

export function getPois(
  destId: string,
  f: { category?: Poi["category"]; indoor?: boolean } = {},
): Poi[] {
  return pois.filter(
    (p) =>
      p.destId === destId &&
      (f.category === undefined || p.category === f.category) &&
      (f.indoor === undefined || p.indoor === f.indoor),
  );
}

export function getPoi(id: string): Poi | undefined {
  return poiById.get(id);
}

/** Trung bình theo tháng 2016–2025; rainProb = % ngày mưa ≥ 1 mm. Throw nếu destId lạ. */
export function getClimate(destId: string, month: number): z.infer<typeof Climate> {
  const m = climate[destId]?.[month - 1];
  if (!m) throw new Error(`no climate for ${destId} month ${month}`);
  return m;
}

/** Đối xứng: khoá travel.json là cặp id đã sắp xếp `a|b`. */
export function getTravel(from: string, to: string): TravelOption[] {
  if (from === to) return [];
  return travel[[from, to].sort().join("|")] ?? [];
}

/** Đường vòng ×1,3, 25 km/h, +10 phút gửi xe/đi bộ. */
export function intraCityMinutes(a: Poi, b: Poi): number {
  return Math.ceil(((haversineKm(a, b) * 1.3) / 25) * 60) + 10;
}
