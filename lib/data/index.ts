import { z } from "zod";
import climateJson from "../../data/climate.json";
import destinationsJson from "../../data/destinations.json";
import fxJson from "../../data/fx-fallback.json";
import holidaysJson from "../../data/holidays.json";
import imagesJson from "../../data/images.json";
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
import { Destination, Holiday, Poi, TravelOption } from "../trip/schema";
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

/** Tra theo tên không dấu hoặc tên tỉnh cũ; "Hội An, Quảng Nam" thử từng phần, trái sang phải; bỏ tiền tố "thành phố/tỉnh", hậu tố "city". */
export function resolveDestination(q: string): Destination | null {
  for (const part of [q, ...q.split(",")]) {
    const k = normalize(part);
    const hit = index.get(k) ?? index.get(k.replace(/^(thanh pho|tp|tinh) | (city|province)$/, ""));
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

/** Trung bình theo tháng 2016–2025; rainProb = % ngày mưa ≥ 3 mm (ERA5, xem scripts/bake/climate.ts). Throw nếu destId lạ. */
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

const holidays = Holiday.array().parse(holidaysJson); // đã sắp theo ngày lúc bake

/** Năm cuối có dữ liệu lễ (2028 cố ý chưa ghi). Chuyến đi sau năm này: getHolidays/isTetPeriod không biết lễ, phải báo người dùng. */
export const lastHolidayYear = Number(holidays.at(-1)?.date.slice(0, 4));

/** Ngày lễ trong [start, end] (bao gồm hai đầu), YYYY-MM-DD. Dữ liệu 2026–2027. */
export function getHolidays(start: string, end: string): Holiday[] {
  return holidays.filter((h) => h.date >= start && h.date <= end);
}

/** Ngày thuộc kỳ nghỉ Tết Nguyên đán. shortcut: chỉ 2026–2027, thêm năm vào holidays.yaml khi có lịch mới. */
export function isTetPeriod(date: string): boolean {
  return holidays.some((h) => h.date === date && h.kind === "tet");
}

/** Snapshot tỷ giá (fawazahmed0) dùng khi open.er-api.com lỗi. */
export const fxFallback = z
  .object({
    base: z.literal("USD"),
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    rates: z.record(z.string(), z.number().positive()),
  })
  .parse(fxJson);

const Image = z.object({
  url: z.url(),
  width: z.number().int(),
  height: z.number().int(),
  author: z.string().min(1),
  license: z.string().min(1),
  sourceUrl: z.url(),
});
const images = z.record(z.string(), Image).parse(imagesJson);

/** Ảnh Commons hotlink kèm credit, theo id điểm đến hoặc poiId. */
export function getImage(id: string): z.infer<typeof Image> | undefined {
  return images[id];
}

/** Đường vòng ×1,3, 25 km/h, +10 phút gửi xe/đi bộ. */
export function intraCityMinutes(a: Poi, b: Poi): number {
  return Math.ceil(((haversineKm(a, b) * 1.3) / 25) * 60) + 10;
}

/** Mọi id POI, cho z.enum của submit_itinerary (ENUM_MODE=full, docs/spikes.md). */
export const POI_IDS = pois.map((p) => p.id) as [string, ...string[]];
