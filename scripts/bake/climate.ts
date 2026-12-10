// Khí hậu trung bình theo tháng (Open-Meteo archive, 2016–2025) → data/climate.json.
// rainProb = % ngày có lượng mưa ≥ 3 mm; tMin/tMax = trung bình nhiệt độ min/max ngày (°C).
// Ngưỡng 3 mm chứ không phải 1 mm: ERA5 có thiên lệch mưa phùn (ngày mưa nhỏ quá nhiều), ≥ 1 mm cho HCM tháng 9 là 98%.
// ≥ 3 mm của ERA5 khớp số ngày mưa ≥ 1 mm của trạm (Hà Nội, Đà Lạt, Huế, Nha Trang) trong khoảng ±10 điểm.
// shortcut: hiệu chỉnh thô bằng một ngưỡng chung, HCM mùa mưa vẫn cao hơn trạm ~15 điểm; nâng cấp bằng số liệu trạm nếu Phase 3 cần chính xác hơn.
import { writeFileSync } from "node:fs";
import destinations from "../../data/destinations.json" with { type: "json" };
import { cached, getJson } from "./http.ts";

type Daily = {
  time: string[];
  precipitation_sum: (number | null)[];
  temperature_2m_min: (number | null)[];
  temperature_2m_max: (number | null)[];
};
type Month = { rainProb: number; tMin: number; tMax: number };

const WET_MM = 3;
const r1 = (x: number) => Math.round(x * 10) / 10;
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

function monthly(d: Daily): Month[] {
  return Array.from({ length: 12 }, (_, m) => {
    const idx = d.time.flatMap((t, i) => (Number(t.slice(5, 7)) === m + 1 ? [i] : []));
    const pick = (xs: (number | null)[]) => idx.map((i) => xs[i]).filter((x) => x !== null);
    const rain = pick(d.precipitation_sum);
    return {
      rainProb: Math.round((100 * rain.filter((x) => x >= WET_MM).length) / rain.length),
      tMin: r1(mean(pick(d.temperature_2m_min))),
      tMax: r1(mean(pick(d.temperature_2m_max))),
    };
  });
}

const out: Record<string, Month[]> = {};
for (const d of destinations)
  out[d.id] = await cached("climate", `${d.id}@${d.lat},${d.lon}@${WET_MM}mm`, async () => {
    const { daily } = await getJson<{ daily: Daily }>(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${d.lat}&longitude=${d.lon}&start_date=2016-01-01&end_date=2025-12-31&daily=precipitation_sum,temperature_2m_min,temperature_2m_max&timezone=Asia%2FHo_Chi_Minh`,
    );
    return monthly(daily);
  });
writeFileSync("data/climate.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote climate for ${Object.keys(out).length} destinations`);
