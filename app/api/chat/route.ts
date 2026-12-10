import { createUIMessageStreamResponse } from "ai";
import { cookies } from "next/headers";
import { createTripAgent, tripUIStream } from "@/lib/agent/agent";
import { parseChatBody } from "@/lib/agent/chat-body";
import { env } from "@/lib/env";
import { GATE_COOKIE, verifyGate } from "@/lib/live-gate";
import { getLlmStatus } from "@/lib/llm/status";
import { clientIp, limit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 300;

const json = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  // 1. body (không tin cậy)
  const parsed = parseChatBody(await req.text().catch(() => ""));
  if (!parsed) return json("bad_request", 400);
  const { itinerary } = parsed;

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
