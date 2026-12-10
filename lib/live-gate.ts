import { createHmac, timingSafeEqual } from "node:crypto";

const TTL = 4 * 3600_000;
const MIN_SECRET = 8;
export const GATE_COOKIE = "en_live";
export const GATE_MAX_AGE_S = TTL / 1000;

const mac = (secret: string, ts: string) => createHmac("sha256", secret).update(ts).digest("hex");

export function signGate(secret: string, now: number): string {
  return `${now}.${mac(secret, String(now))}`;
}

export function verifyGate(
  token: string | undefined,
  secret: string | undefined,
  now: number,
): boolean {
  if (!token || !secret || secret.length < MIN_SECRET) return false;
  const [ts, sig, ...rest] = token.split(".");
  if (!ts || !sig || rest.length || !/^\d+$/.test(ts)) return false;
  const age = now - Number(ts);
  if (age < 0 || age > TTL) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(mac(secret, ts));
  return a.length === b.length && timingSafeEqual(a, b);
}

export const gateSecretOk = (s: string | undefined): s is string => !!s && s.length >= MIN_SECRET;
