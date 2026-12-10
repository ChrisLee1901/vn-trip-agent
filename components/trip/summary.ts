import { getDestinations, getPois } from "@/lib/data";
import { normalize } from "@/lib/data/normalize";
import type { Itinerary } from "@/lib/trip/schema";

// Model text may carry no digits at all (prices, times) and no price/time words; the template says the numbers.
const WORDS =
  /(?<!\p{L})(nghìn|ngàn|triệu|trăm|tỷ|đồng|vnd|usd|đô|giờ|tiếng|phút|rưỡi|am|pm|hour|hours|o'clock)(?!\p{L})|[$₫€]/iu;

// Tên đầy đủ và từng đoạn tách bởi dấu gạch / ngoặc ("Biệt thự Hằng Nga (Crazy House)").
const variants = (n: string) => [n, ...n.split(/\s[–-]\s|[()]/)].map(normalize);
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
  if (/\d/.test(text) || WORDS.test(text)) return false;
  const used = new Set(it.days.flatMap((d) => d.items.map((x) => x.poiId)));
  const low = normalize(text);
  return !allPois().some(
    (p) =>
      !used.has(p.id) &&
      [...variants(p.nameVi), ...variants(p.nameEn)].some((v) => v.length >= 5 && low.includes(v)),
  );
}

/** Tiêu đề dựng từ dữ liệu; `it.title` do model viết nên không hiện thẳng. */
export function renderTitle(it: Itinerary, locale: "vi" | "en"): string {
  const dests = new Map(getDestinations().map((d) => [d.id, d]));
  const names = [...new Set(it.days.map((d) => d.destId))].map((id) => {
    const d = dests.get(id);
    return (locale === "vi" ? d?.nameVi : d?.nameEn) ?? id;
  });
  return `${names.join(" · ")} · ${it.days.length} ${locale === "vi" ? "ngày" : it.days.length === 1 ? "day" : "days"}`;
}
