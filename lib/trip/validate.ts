import { getPoi, intraCityMinutes, isTetPeriod, lastHolidayYear } from "../data";
import { type DroppedPoi, minTripCostVnd } from "./schedule";
import type { DayWeather, Itinerary, PlanStatus } from "./schema";
import { DAY_END, DAY_START, toMin, weekdayOf } from "./time";

export type ViolationCode =
  | "UNKNOWN_POI"
  | "WRONG_CITY"
  | "OVER_BUDGET"
  | "CLOSED"
  | "OVERLAP"
  | "DAY_OVERFLOW"
  | "MISSING_LEG"
  | "TET_CLOSED"
  | "OUTDOOR_RAIN"
  | "DUPLICATE_POI"
  | "INFEASIBLE_BUDGET"
  | "NO_HOLIDAY_DATA";

export type Violation = {
  code: ViolationCode;
  severity: "error" | "warning";
  dayIndex: number;
  poiId?: string;
  message: string;
};

export const ESTIMATED_CLOSE_MARGIN_MIN = 30;

const WARNINGS: ViolationCode[] = ["OUTDOOR_RAIN", "NO_HOLIDAY_DATA"];

export function validateItinerary(
  it: Itinerary,
  ctx: { weather?: DayWeather[]; dropped?: DroppedPoi[] },
): { ok: boolean; violations: Violation[]; totalCostVnd: number; estimatedPoiIds: string[] } {
  const violations: Violation[] = [];
  const add = (code: ViolationCode, dayIndex: number, message: string, poiId?: string) =>
    violations.push({
      code,
      severity: WARNINGS.includes(code) ? "warning" : "error",
      dayIndex,
      poiId,
      message,
    });

  for (const d of ctx.dropped ?? [])
    add(
      d.code,
      d.dayIndex,
      d.code === "UNKNOWN_POI"
        ? `unknown poiId ${d.poiId}`
        : `${d.poiId} does not fit before 22:00; drop or move it`,
      d.poiId,
    );

  const seen = new Set<string>();
  const estimated = new Set<string>();
  let total = 0;
  let noHoliday = false;

  it.days.forEach((day, i) => {
    const prevDest = it.days[i - 1]?.destId;
    if (i > 0 && prevDest !== day.destId && !day.legIn)
      add("MISSING_LEG", i, `no travel leg from ${prevDest} to ${day.destId}`);
    let arrive = 0;
    if (day.legIn) {
      total += day.legIn.costVnd;
      arrive = toMin(day.legIn.departAt) + day.legIn.durationMin;
      if (arrive > DAY_END)
        add("DAY_OVERFLOW", i, `leg arrives after 22:00 (${arrive} min from midnight)`);
    }
    if (!noHoliday && Number(day.date.slice(0, 4)) > lastHolidayYear) {
      noHoliday = true;
      add("NO_HOLIDAY_DATA", i, `no holiday data after ${lastHolidayYear}`);
    }
    const weather = ctx.weather?.find((w) => w.date === day.date);
    let prev: { poi: NonNullable<ReturnType<typeof getPoi>>; end: number } | undefined;
    for (const item of day.items) {
      total += item.costVnd;
      const poi = getPoi(item.poiId);
      if (!poi) {
        add("UNKNOWN_POI", i, `unknown poiId ${item.poiId}`, item.poiId);
        prev = undefined;
        continue;
      }
      if (poi.estimated.hours || poi.estimated.price) estimated.add(poi.id);
      const start = toMin(item.start);
      const end = start + item.durationMin;
      if (poi.destId !== day.destId)
        add("WRONG_CITY", i, `${poi.id} is in ${poi.destId}, not ${day.destId}`, poi.id);
      if (seen.has(poi.id)) add("DUPLICATE_POI", i, `${poi.id} already used`, poi.id);
      seen.add(poi.id);
      const margin = poi.estimated.hours ? ESTIMATED_CLOSE_MARGIN_MIN : 0;
      if (start < toMin(poi.open)) add("CLOSED", i, `opens at ${poi.open}`, poi.id);
      if (end > toMin(poi.close) - margin)
        add(
          "CLOSED",
          i,
          margin
            ? `estimated hours: must end ${margin} min before close (${poi.close})`
            : `closes at ${poi.close}`,
          poi.id,
        );
      const wd = weekdayOf(day.date);
      // Model không tự tính thứ từ ngày được: nói rõ ngày nào là thứ mấy.
      if (poi.closedWeekdays.includes(wd))
        add(
          "CLOSED",
          i,
          `closed on weekday ${wd}; day ${i} (${day.date}) is weekday ${wd}: move it to another day or drop it`,
          poi.id,
        );
      if (isTetPeriod(day.date) && poi.closedTet)
        add("TET_CLOSED", i, `${poi.id} closed during Tet`, poi.id);
      // shortcut: isTetPeriod gồm cả kỳ nghỉ hành chính trong khi đa số POI chỉ đóng mùng 1–3; báo thừa, không gây false-valid.
      const earliest = prev ? prev.end + intraCityMinutes(prev.poi, poi) : day.legIn ? arrive : 0;
      if (start < earliest)
        add(
          "OVERLAP",
          i,
          `starts ${item.start}, earliest possible is ${earliest} min from midnight`,
          poi.id,
        );
      if (start < DAY_START || end > DAY_END)
        add("DAY_OVERFLOW", i, `${poi.id} must fit within 07:00-22:00`, poi.id);
      if (weather && weather.rainProb >= 70 && !poi.indoor)
        add(
          "OUTDOOR_RAIN",
          i,
          `${poi.id} is outdoor, rain probability ${weather.rainProb}%`,
          poi.id,
        );
      prev = { poi, end };
    }
  });

  if (total > it.budgetVnd) {
    const min = minTripCostVnd(it.days, it.travelers);
    if (min > it.budgetVnd)
      add(
        "INFEASIBLE_BUDGET",
        0,
        `budget ${it.budgetVnd} is below the minimum ${min} VND (excl. food & lodging)`,
      );
    else add("OVER_BUDGET", 0, `total ${total} exceeds budget ${it.budgetVnd} VND`);
  }

  return {
    ok: !violations.some((v) => v.severity === "error"),
    violations,
    totalCostVnd: total,
    estimatedPoiIds: [...estimated],
  };
}

/** Trạng thái chỉ do hàm này tính; đọc `violations`, bỏ qua `ok`. */
export function finalizePlan(result: { violations: Violation[] } | null): PlanStatus {
  if (!result) return "best_effort";
  const v = result.violations;
  if (v.some((x) => x.code === "INFEASIBLE_BUDGET")) return "infeasible";
  if (v.some((x) => x.severity === "error" || x.code === "NO_HOLIDAY_DATA")) return "best_effort";
  return "valid";
}
