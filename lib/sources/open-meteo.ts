import { z } from "zod";
import { getClimate, getDestinations } from "../data";
import type { DayWeather, Itinerary } from "../trip/schema";
import { addDays, todayVn } from "../trip/time";
import { safeFetch } from "./http";

const Forecast = z.object({
  daily: z.object({
    time: z.array(z.string()),
    precipitation_probability_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
    temperature_2m_max: z.array(z.number()),
  }),
});

export async function fetchForecast(
  lat: number,
  lon: number,
  start: string,
  days: number,
  f: typeof safeFetch = safeFetch,
): Promise<DayWeather[]> {
  const q = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: "precipitation_probability_max,temperature_2m_min,temperature_2m_max",
    timezone: "Asia/Ho_Chi_Minh",
    start_date: start,
    end_date: addDays(start, days - 1),
  });
  const res = await f(
    `https://api.open-meteo.com/v1/forecast?${q.toString().replaceAll("%2C", ",")}`,
    {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(4000),
    },
  );
  if (!res.ok) throw new Error(`open-meteo ${res.status}`);
  const { daily: d } = Forecast.parse(await res.json());
  if (d.time.length < days) throw new Error("open-meteo: short forecast");
  return d.time.map((date, i) => ({
    date,
    rainProb: d.precipitation_probability_max[i],
    tMin: d.temperature_2m_min[i],
    tMax: d.temperature_2m_max[i],
    source: "forecast" as const,
  }));
}

/** Dự báo nếu cả chuyến trong 15 ngày tới, ngược lại hoặc khi lỗi thì khí hậu theo tháng. Không bao giờ throw. */
export async function getWeather(
  destId: string,
  start: string,
  days: number,
  today = todayVn(),
  f: typeof safeFetch = safeFetch,
): Promise<DayWeather[]> {
  const dest = getDestinations().find((d) => d.id === destId);
  if (!dest) return [];
  if (addDays(start, days - 1) <= addDays(today, 15)) {
    try {
      return await fetchForecast(dest.lat, dest.lon, start, days, f);
    } catch {
      // rơi xuống climate
    }
  }
  try {
    return Array.from({ length: days }, (_, i) => {
      const date = addDays(start, i);
      const c = getClimate(destId, Number(date.slice(5, 7)));
      return { date, ...c, source: "climate" as const };
    });
  } catch {
    return [];
  }
}

/** Nhóm các ngày liền nhau cùng destId, gọi getWeather từng nhóm, ghép theo ngày. */
export async function weatherFor(it: Itinerary): Promise<DayWeather[]> {
  const groups: { destId: string; start: string; days: number }[] = [];
  for (const d of it.days) {
    const g = groups.at(-1);
    if (g?.destId === d.destId) g.days++;
    else groups.push({ destId: d.destId, start: d.date, days: 1 });
  }
  return (await Promise.all(groups.map((g) => getWeather(g.destId, g.start, g.days)))).flat();
}
