import { getDestinations, getPois } from "@/lib/data";
import type { Itinerary } from "@/lib/trip/schema";

const MONEY = /\d[\d.,]*\s*(đ|₫|vnd|k\b|triệu)/i;
const CLOCK = /\b\d{1,2}[:h]\d{2}\b/;

// Tên đầy đủ và từng đoạn tách bởi dấu gạch / ngoặc ("Biệt thự Hằng Nga (Crazy House)").
const variants = (n: string) => [n, ...n.split(/\s[–-]\s|[()]/)].map((s) => s.trim().toLowerCase());
const allPois = () => getDestinations().flatMap((d) => getPois(d.id));

/** Tóm tắt dựng từ dữ liệu lịch: không số tiền, không giờ. */
export function renderSummary(it: Itinerary, locale: "vi" | "en"): string[] {
  const dests = new Map(getDestinations().map((d) => [d.id, d]));
  return it.days.map((day, i) => {
    const d = dests.get(day.destId);
    const dest = (locale === "vi" ? d?.nameVi : d?.nameEn) ?? day.destId;
    const names = day.items.map((x) => {
      const p = allPois().find((q) => q.id === x.poiId);
      return (locale === "vi" ? p?.nameVi : p?.nameEn) ?? x.poiId;
    });
    return `${locale === "vi" ? "Ngày" : "Day"} ${i + 1}: ${dest}${names.length ? ` · ${names.join(", ")}` : ""}`;
  });
}

/** Lời nhắn của model chỉ được hiện khi qua hàm này (luật 7: model không viết giờ, giá, POI ngoài lịch). */
export function lintSummary(text: string, it: Itinerary): boolean {
  if (MONEY.test(text) || CLOCK.test(text)) return false;
  const used = new Set(it.days.flatMap((d) => d.items.map((x) => x.poiId)));
  const low = text.toLowerCase();
  return !allPois().some(
    (p) =>
      !used.has(p.id) &&
      [...variants(p.nameVi), ...variants(p.nameEn)].some((v) => v.length >= 5 && low.includes(v)),
  );
}
