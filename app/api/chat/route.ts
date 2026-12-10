import { createUIMessageStreamResponse } from "ai";
import { cookies } from "next/headers";
import { z } from "zod";
import { createTripAgent, tripUIStream } from "@/lib/agent/agent";
import { env } from "@/lib/env";
import { GATE_COOKIE, verifyGate } from "@/lib/live-gate";
import { getLlmStatus } from "@/lib/llm/status";
import { clientIp, limit } from "@/lib/ratelimit";
import { Itinerary } from "@/lib/trip/schema";
import { validateItinerary } from "@/lib/trip/validate";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BODY = 256 * 1024;
const Body = z.object({
  id: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  messages: z.array(z.unknown()).min(1).max(40),
  mode: z.enum(["plan", "replan"]).default("plan"),
  itinerary: z.unknown().optional(),
  locale: z.enum(["vi", "en"]),
});

const json = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  // 1. body (không tin cậy)
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return json("bad_request", 400);
  let parsed: z.infer<typeof Body>;
  let itinerary: Itinerary | undefined;
  try {
    parsed = Body.parse(JSON.parse(raw));
    if (parsed.itinerary !== undefined) {
      itinerary = Itinerary.parse(parsed.itinerary);
      // Chạy lại validator: id lạ từ client không được vào prompt.
      const r = validateItinerary(itinerary, {});
      if (r.violations.some((v) => v.code === "UNKNOWN_POI")) return json("bad_request", 400);
    }
    if (parsed.mode === "replan" && !itinerary) return json("bad_request", 400);
  } catch {
    return json("bad_request", 400);
  }

  // 2. live gate (fail-closed khi thiếu LIVE_PASSCODE)
  const token = (await cookies()).get(GATE_COOKIE)?.value;
  if (!verifyGate(token, env.LIVE_PASSCODE, Date.now())) return json("live_locked", 403);

  // 3. rate limit
  if (!(await limit("chat", clientIp(req))).success) return json("rate_limited", 429);

  // 4. LLM sống?
  if (!(await getLlmStatus()).online) return json("llm_offline", 503);

  try {
    const agent = createTripAgent({ mode: parsed.mode, itinerary, locale: parsed.locale });
    return createUIMessageStreamResponse({
      stream: tripUIStream(agent, parsed.messages, req.signal),
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return json("llm_offline", 503);
  }
}
