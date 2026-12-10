import type { Item, Itinerary } from "./schema";

export type DayDiff = {
  date: string;
  added: Item[];
  removed: Item[];
  moved: { poiId: string; from: string; to: string }[];
};

/** So theo poiId trong cùng ngày (date): cùng POI khác giờ là `moved`. */
export function diffItinerary(before: Itinerary, after: Itinerary): DayDiff[] {
  const dates = [...new Set([...before.days, ...after.days].map((d) => d.date))].sort();
  return dates.map((date) => {
    const a = before.days.find((d) => d.date === date)?.items ?? [];
    const b = after.days.find((d) => d.date === date)?.items ?? [];
    return {
      date,
      added: b.filter((x) => !a.some((y) => y.poiId === x.poiId)),
      removed: a.filter((x) => !b.some((y) => y.poiId === x.poiId)),
      moved: b.flatMap((x) => {
        const y = a.find((z) => z.poiId === x.poiId);
        return y && y.start !== x.start ? [{ poiId: x.poiId, from: y.start, to: x.start }] : [];
      }),
    };
  });
}
