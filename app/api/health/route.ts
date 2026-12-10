import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { GATE_COOKIE, verifyGate } from "@/lib/live-gate";
import { getLlmStatus } from "@/lib/llm/status";

export async function GET() {
  const s = await getLlmStatus();
  const live = verifyGate((await cookies()).get(GATE_COOKIE)?.value, env.LIVE_PASSCODE, Date.now());
  return Response.json(
    { llm: { online: s.online, model: s.model }, live },
    { headers: { "Cache-Control": "no-store" } },
  );
}
