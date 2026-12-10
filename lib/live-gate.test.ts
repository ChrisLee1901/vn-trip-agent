import { expect, it } from "vitest";
import { signGate, verifyGate } from "./live-gate";

const S = "passcode-123";
const H = 3600_000;
it("valid within TTL, invalid after", () => {
  const t = 1_000_000;
  expect(verifyGate(signGate(S, t), S, t + 3 * H)).toBe(true);
  expect(verifyGate(signGate(S, t), S, t + 5 * H)).toBe(false);
});
it("tampered or wrong secret fails", () => {
  const t = 1_000_000;
  const tok = signGate(S, t);
  expect(verifyGate(`${tok}x`, S, t)).toBe(false);
  expect(verifyGate(tok.replace(/^\d+/, String(t + 99 * H)), S, t)).toBe(false);
  expect(verifyGate(tok, "other-secret-1", t)).toBe(false);
  expect(verifyGate("garbage", S, t)).toBe(false);
});
it("fail-closed on missing or short secret", () => {
  const t = 1;
  expect(verifyGate(signGate("", t), "", t)).toBe(false);
  expect(verifyGate(signGate("short", t), "short", t)).toBe(false);
  expect(verifyGate(signGate(S, t), undefined, t)).toBe(false);
  expect(verifyGate(undefined, S, t)).toBe(false);
});
