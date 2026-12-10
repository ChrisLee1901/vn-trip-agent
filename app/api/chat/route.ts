import { createUIMessageStreamResponse } from "ai";
import { cookies } from "next/headers";
import { after } from "next/server";
import { createTripAgent, newTurn, tripUIStream } from "@/lib/agent/agent";
import { parseChatBody } from "@/lib/agent/chat-body";
import { loadState } from "@/lib/agent/state";
import { env } from "@/lib/env";
import { GATE_COOKIE, verifyGate } from "@/lib/live-gate";
import { getLlmStatus } from "@/lib/llm/status";
import { clientIp, limit } from "@/lib/ratelimit";
import { flushTelemetry, withTrace } from "@/lib/telemetry";

export const runtime = "nodejs";
export const maxDuration = 300;

const json = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const startedAt = Date.now();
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
    const chatId = parsed.id ?? crypto.randomUUID();
    const turn = newTurn(await loadState(chatId), startedAt);
    const agent = createTripAgent({ mode: parsed.mode, itinerary, locale: parsed.locale, turn });
    after(flushTelemetry);
    return withTrace(
      "chat",
      { mode: parsed.mode, locale: parsed.locale, model: env.LLM_MODEL },
      () =>
        createUIMessageStreamResponse({
          stream: tripUIStream(agent, parsed.messages, req.signal, turn),
          headers: { "Cache-Control": "no-store" },
        }),
    );
  } catch {
    return json("llm_offline", 503);
  }
}
