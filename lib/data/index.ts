import destinationsJson from "../../data/destinations.json";
import { Destination } from "../trip/schema";
import { normalize } from "./normalize";

const destinations = Destination.array().parse(destinationsJson);

// Không khớp theo `province`: nhiều điểm đến chung tỉnh (Đà Nẵng, Hội An).
const index = new Map<string, Destination>();
for (const d of destinations)
  for (const k of [d.id.replaceAll("-", " "), d.nameVi, d.nameEn, ...d.aliases])
    index.set(normalize(k), d);

export function getDestinations(): Destination[] {
  return destinations;
}

/** Tra theo tên không dấu hoặc tên tỉnh cũ; "Hội An, Quảng Nam" thử từng phần, trái sang phải. */
export function resolveDestination(q: string): Destination | null {
  for (const part of [q, ...q.split(",")]) {
    const hit = index.get(normalize(part));
    if (hit) return hit;
  }
  return null;
}
