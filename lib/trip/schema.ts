import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// shortcut: không qua nửa đêm (close > open, tối đa 23:59), quán bar bị cắt ≤ 23:30; thêm close "24:xx" nếu cần POI đêm muộn.
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const vnd = z.number().int().nonnegative();
const mode = z.enum(["bus", "sleeper_bus", "train", "flight", "car"]);

export const Destination = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  nameVi: z.string(),
  nameEn: z.string(),
  province: z.string(), // tên 34 tỉnh sau sáp nhập 2025
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  aliases: z.array(z.string()), // gồm tỉnh cũ
});
export type Destination = z.infer<typeof Destination>;

export const Poi = z.object({
  id: z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/),
  destId: z.string(),
  nameVi: z.string(),
  nameEn: z.string(),
  category: z.enum(["sight", "food", "nature", "culture", "shopping", "night"]),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  durationMin: z.number().int().positive(),
  priceVnd: vnd,
  open: hhmm,
  close: hhmm,
  closedWeekdays: z.array(z.number().int().min(0).max(6)), // 0 = CN
  closedTet: z.boolean(),
  indoor: z.boolean(),
  source: z.enum(["osm", "overture", "wikidata", "curated"]),
  imageId: z.string().optional(),
  provenance: z.object({
    url: z.string(),
    checkedAt: z.string().regex(/^\d{4}-\d{2}$/),
    license: z.string(),
  }),
  wikivoyageUrl: z.string().optional(),
  // true = con số ước lượng (điểm tương đương hoặc chuẩn theo loại), không phải số chính thức; UI hiện "≈".
  estimated: z
    .object({ hours: z.boolean(), price: z.boolean() })
    .default({ hours: false, price: false }),
});
export type Poi = z.infer<typeof Poi>;

export const DayWeather = z.object({
  date,
  rainProb: z.number().min(0).max(100),
  tMin: z.number(),
  tMax: z.number(),
  source: z.enum(["forecast", "climate"]),
});
export type DayWeather = z.infer<typeof DayWeather>;

export const TravelOption = z.object({
  mode,
  durationMin: z.number().int().positive(),
  priceVnd: vnd,
});
export type TravelOption = z.infer<typeof TravelOption>;

export const Holiday = z.object({
  date,
  nameVi: z.string(),
  nameEn: z.string(),
  kind: z.enum(["tet", "national"]),
  provisional: z.boolean().default(false), // true = chưa có thông báo nghỉ chính thức, ghi theo luật định
});
export type Holiday = z.infer<typeof Holiday>;

export const Item = z.object({
  poiId: z.string(),
  start: hhmm,
  durationMin: z.number().int().positive(),
  costVnd: vnd,
  note: z.string().optional(),
});
export type Item = z.infer<typeof Item>;

export const Leg = z.object({
  from: z.string(),
  mode,
  departAt: hhmm,
  durationMin: z.number().int().positive(),
  costVnd: vnd,
});
export type Leg = z.infer<typeof Leg>;

export const Day = z.object({
  date,
  destId: z.string(),
  legIn: Leg.optional(),
  items: z.array(Item),
});
export type Day = z.infer<typeof Day>;

const trip = {
  title: z.string(),
  startDate: date,
  travelers: z.number().int().min(1).max(10),
  budgetVnd: vnd,
};

/** Bản đã xếp lịch, chỉ do scheduleItinerary tạo ra. */
export const Itinerary = z.object({ ...trip, days: z.array(Day).min(1).max(10) });
export type Itinerary = z.infer<typeof Itinerary>;

/** Thứ duy nhất model được nộp. */
export const ItineraryDraft = z.object({
  ...trip,
  days: z
    .array(
      z.object({
        destId: z.string(),
        poiIds: z.array(z.string()).min(1).max(8), // có thứ tự
        legMode: mode.optional(),
      }),
    )
    .min(1)
    .max(10),
});
export type ItineraryDraft = z.infer<typeof ItineraryDraft>;

export const PlanStatus = z.enum(["valid", "best_effort", "infeasible"]);
export type PlanStatus = z.infer<typeof PlanStatus>;
