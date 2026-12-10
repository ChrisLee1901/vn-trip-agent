import { expect, it, vi } from "vitest";

vi.mock("./redis", () => ({ getRedis: () => null }));

import { clientIp, limit } from "./ratelimit";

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
