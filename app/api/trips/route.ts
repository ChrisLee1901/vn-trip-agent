import { renderTitle } from "@/components/trip/summary";
import { clientIp, limit } from "@/lib/ratelimit";
import { saveTrip } from "@/lib/share";
import { weatherFor } from "@/lib/sources/open-meteo";
import { scheduleItinerary } from "@/lib/trip/schedule";
import { Itinerary } from "@/lib/trip/schema";
import { finalizePlan, validateItinerary } from "@/lib/trip/validate";

const MAX_BYTES = 32 * 1024;
const json = (body: object, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  // shortcut: body is buffered before the size check (Vercel caps it at 4.5 MB), stream-cap if that matters.
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return json({ error: "payload_too_large" }, 413);
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BYTES)
    return json({ error: "payload_too_large" }, 413);
  if (!(await limit("share", clientIp(req))).success) return json({ error: "rate_limited" }, 429);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const it = Itinerary.safeParse(body);
  if (!it.success) return json({ error: "bad_request" }, 400);
  // Law 7: never trust client hours/prices; keep only poiIds (and leg mode) and reschedule.
  const { days, ...trip } = it.data;
  const { itinerary, droppedPoiIds } = scheduleItinerary({
    ...trip,
    days: days.map((d) => ({
      destId: d.destId,
      poiIds: d.items.map((i) => i.poiId),
      legMode: d.legIn?.mode,
    })),
  });
  if (droppedPoiIds.length || itinerary.days.some((d) => !d.items.length))
    return json({ error: "bad_request" }, 400);
  // Law 7: only a plan that finalizePlan calls "valid" may be shared (false-valid = 0).
  const r = validateItinerary(itinerary, { weather: await weatherFor(itinerary) });
  if (finalizePlan(r) !== "valid") return json({ error: "not_shareable" }, 400);
  const locale = new URL(req.url).searchParams.get("locale") === "en" ? "en" : "vi";
  // Client title is never stored: it would show unlinted text under our domain.
  itinerary.title = renderTitle(itinerary, locale);
  try {
    const id = await saveTrip(itinerary);
    return json({ id, url: `${new URL(req.url).origin}/${locale}/trip/${id}` }, 200);
  } catch {
    return json({ error: "share_unavailable" }, 503);
  }
}
