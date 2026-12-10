import { beforeEach, expect, it, vi } from "vitest";

const req = (passcode: string) =>
  new Request("http://x/api/live/unlock", { method: "POST", body: JSON.stringify({ passcode }) });
async function post(secret: string | undefined, passcode: string) {
  vi.resetModules();
  vi.stubEnv("LIVE_PASSCODE", secret ?? "");
  const { POST } = await import("./route");
  return POST(req(passcode));
}
beforeEach(() => vi.unstubAllEnvs());

it("missing or short secret: 403 and no cookie, even for matching passcode", async () => {
  for (const s of [undefined, "short"]) {
    const r = await post(s, s ?? "");
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "live_locked" });
    expect(r.headers.get("set-cookie")).toBeNull();
  }
});
it("wrong passcode 401 no cookie; right passcode sets hardened cookie", async () => {
  const bad = await post("passcode-123", "nope");
  expect(bad.status).toBe(401);
  expect(bad.headers.get("set-cookie")).toBeNull();
  const ok = await post("passcode-123", "passcode-123");
  expect(ok.status).toBe(200);
  const c = ok.headers.get("set-cookie") ?? "";
  expect(c).toMatch(/^en_live=/);
  for (const a of ["HttpOnly", "Secure", "SameSite=Lax", "Max-Age=14400"]) expect(c).toContain(a);
});
