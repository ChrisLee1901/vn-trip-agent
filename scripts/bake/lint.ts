// Lint dữ liệu POI lúc bake. `pnpm bake` fail nếu còn error.
import type { Poi } from "../../lib/trip/schema.ts";

export type PriceRange = Partial<Record<Poi["category"], readonly [number, number]>>;

const pct = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

/** Khoảng giá theo loại: phân vị 1–99 của chính dữ liệu, nới biên (×0,5 dưới; ×2 và ≥ +100.000đ trên). */
export function priceRange(pois: Poi[]): PriceRange {
  const out: PriceRange = {};
  for (const cat of new Set(pois.map((p) => p.category))) {
    const prices = pois
      .filter((p) => p.category === cat)
      .map((p) => p.priceVnd)
      .sort((a, b) => a - b);
    const lo = Math.floor((pct(prices, 1) * 0.5) / 1000) * 1000;
    const p99 = pct(prices, 99);
    out[cat] = [lo, Math.ceil(Math.max(p99 * 2, p99 + 100_000) / 1000) * 1000];
  }
  return out;
}

const months = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));

export function lintPois(
  pois: Poi[],
  today: string,
  range: PriceRange = priceRange(pois),
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const p of pois) {
    const e = (msg: string) => errors.push(`${p.id}: ${msg}`);
    if (p.open >= p.close) e(`open ${p.open} >= close ${p.close}`);
    if (p.lat < 8 || p.lat > 24 || p.lon < 102 || p.lon > 110) e(`outside VN (${p.lat},${p.lon})`);
    if (p.priceVnd % 1000 !== 0) e(`price ${p.priceVnd} not a multiple of 1000`);
    const r = range[p.category];
    if (!r || p.priceVnd < r[0] || p.priceVnd > r[1])
      e(`price ${p.priceVnd} outside ${p.category} range ${r ? r.join("–") : "(none)"}`);
    if (p.durationMin < 15 || p.durationMin > 480) e(`durationMin ${p.durationMin} not in 15–480`);
    if (months(today) - months(p.provenance.checkedAt) > 12)
      warnings.push(`${p.id}: provenance checked ${p.provenance.checkedAt}, older than 12 months`);
  }
  return { errors, warnings };
}
