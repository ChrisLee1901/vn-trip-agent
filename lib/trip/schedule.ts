import { getPoi, getPois, getTravel, intraCityMinutes } from "../data";
import type { Day, Item, Itinerary, ItineraryDraft, Leg, TravelOption } from "./schema";
import {
  addDays,
  ceil15,
  DAY_END,
  fromMin,
  LATEST_ARRIVAL,
  LEG_BUFFER_MIN,
  LEG_DEPART,
  SCHEDULE_START,
  toMin,
} from "./time";

export type DroppedPoi = { dayIndex: number; poiId: string; code: "UNKNOWN_POI" | "DAY_OVERFLOW" };

const cheapest = (o: TravelOption[]) => o.reduce((a, b) => (b.priceVnd < a.priceVnd ? b : a));

function pickLeg(opts: TravelOption[], legMode?: TravelOption["mode"]): TravelOption {
  const wanted = opts.find((o) => o.mode === legMode);
  if (wanted) return wanted;
  const inTime = opts.filter((o) => LEG_DEPART + o.durationMin + LEG_BUFFER_MIN <= LATEST_ARRIVAL);
  if (inTime.length) return cheapest(inTime);
  return opts.reduce((a, b) => (b.durationMin < a.durationMin ? b : a));
}

/** Model chọn POI + thứ tự; giờ, giá, chặng do code tính. Hàm thuần. */
export function scheduleItinerary(d: ItineraryDraft): {
  itinerary: Itinerary;
  droppedPoiIds: DroppedPoi[];
} {
  const droppedPoiIds: DroppedPoi[] = [];
  const days: Day[] = d.days.map((dd, i) => {
    const day: Day = { date: addDays(d.startDate, i), destId: dd.destId, items: [] };
    let cursor = SCHEDULE_START;
    const prevDest = i > 0 ? d.days[i - 1].destId : undefined;
    if (prevDest !== undefined && prevDest !== dd.destId) {
      const opts = getTravel(prevDest, dd.destId);
      if (opts.length) {
        const o = pickLeg(opts, dd.legMode);
        // shortcut: không mô phỏng xe/tàu đêm (đi tối hôm trước), làm khi eval cho thấy nhiều DAY_OVERFLOW ở chặng dài.
        day.legIn = {
          from: prevDest,
          mode: o.mode,
          departAt: "07:00",
          durationMin: o.durationMin,
          costVnd: o.priceVnd * d.travelers,
        } satisfies Leg;
        cursor = ceil15(LEG_DEPART + o.durationMin + LEG_BUFFER_MIN);
      }
    }
    let prev: { poi: NonNullable<ReturnType<typeof getPoi>>; end: number } | undefined;
    let overflow = false;
    for (const poiId of dd.poiIds) {
      const poi = getPoi(poiId);
      if (!poi) {
        droppedPoiIds.push({ dayIndex: i, poiId, code: "UNKNOWN_POI" });
        continue;
      }
      // shortcut: không tính đường từ chỗ ở tới item đầu (Ninh Bình, TP.HCM, Đà Nẵng lạc quan hơn), làm khi có dữ liệu chỗ ở.
      const start = ceil15(
        Math.max(prev ? prev.end + intraCityMinutes(prev.poi, poi) : cursor, toMin(poi.open)),
      );
      if (overflow || start + poi.durationMin > DAY_END) {
        overflow = true;
        droppedPoiIds.push({ dayIndex: i, poiId, code: "DAY_OVERFLOW" });
        continue;
      }
      day.items.push({
        poiId,
        start: fromMin(start),
        durationMin: poi.durationMin,
        costVnd: poi.priceVnd * d.travelers,
      } satisfies Item);
      prev = { poi, end: start + poi.durationMin };
    }
    return day;
  });
  const { days: _drop, ...trip } = d;
  return { itinerary: { ...trip, days }, droppedPoiIds };
}

/** Cận dưới chi phí chuyến (chặng rẻ nhất + 2 POI rẻ nhất mỗi ngày, không lặp), chưa gồm ăn ở. */
export function minTripCostVnd(days: { destId: string }[], travelers: number): number {
  let sum = 0;
  const count = new Map<string, number>();
  days.forEach((day, i) => {
    count.set(day.destId, (count.get(day.destId) ?? 0) + 1);
    const prev = days[i - 1]?.destId;
    if (prev && prev !== day.destId) {
      const opts = getTravel(prev, day.destId);
      if (opts.length) sum += cheapest(opts).priceVnd;
    }
  });
  for (const [destId, n] of count) {
    const prices = getPois(destId)
      .map((p) => p.priceVnd)
      .sort((a, b) => a - b);
    sum += prices.slice(0, 2 * n).reduce((s, p) => s + p, 0);
  }
  return sum * travelers;
}
