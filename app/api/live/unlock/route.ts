import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { GATE_COOKIE, GATE_MAX_AGE_S, gateSecretOk, signGate } from "@/lib/live-gate";
import { limit } from "@/lib/ratelimit";

const sha = (s: string) => createHash("sha256").update(s).digest();
const json = (body: object, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const secret = env.LIVE_PASSCODE;
  if (!gateSecretOk(secret)) return json({ error: "live_locked" }, 403);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await limit("unlock", ip)).success) return json({ error: "rate_limited" }, 429);
  const body = await req.json().catch(() => null);
  const passcode = typeof body?.passcode === "string" ? body.passcode : "";
  if (!timingSafeEqual(sha(passcode), sha(secret)))
    return json({ error: "live_wrong_passcode" }, 401);
  const res = json({ ok: true }, 200);
  res.headers.append(
    "Set-Cookie",
    `${GATE_COOKIE}=${signGate(secret, Date.now())}; Max-Age=${GATE_MAX_AGE_S}; Path=/; HttpOnly; Secure; SameSite=Lax`,
  );
  return res;
}
