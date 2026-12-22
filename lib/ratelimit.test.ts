import { afterEach, expect, it, vi } from "vitest";

vi.mock("./redis", () => ({ getRedis: () => null }));

import { clientIp, limit } from "./ratelimit";

afterEach(() => vi.unstubAllEnvs());
const h = (o: Record<string, string>) => new Request("http://x", { headers: o });

it("clientIp prefers x-real-ip, else last x-forwarded-for hop, else unknown", () => {
  expect(clientIp(h({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9, 2.2.2.2" }))).toBe(
    "1.1.1.1",
  );
  expect(clientIp(h({ "x-forwarded-for": "9.9.9.9, 2.2.2.2" }))).toBe("2.2.2.2");
  expect(clientIp(h({}))).toBe("unknown");
});
it("limit succeeds without redis", async () => {
  expect((await limit("unlock", "a")).success).toBe(true);
});
it("unlock fails closed on Vercel without redis; chat/share stay open", async () => {
  vi.stubEnv("VERCEL", "1");
  expect((await limit("unlock", "a")).success).toBe(false);
  expect((await limit("chat", "a")).success).toBe(true);
  expect((await limit("share", "a")).success).toBe(true);
});
it("mcp fails closed on Vercel without redis", async () => {
  vi.stubEnv("VERCEL", "1");
  expect((await limit("mcp", "a")).success).toBe(false);
});
it("unlock fails closed in the Docker image without redis", async () => {
  vi.stubEnv("RATE_LIMIT_FAIL_CLOSED", "1");
  expect((await limit("unlock", "a")).success).toBe(false);
});
