import { expect, test } from "@playwright/test";

test("/vi sends security headers", async ({ request }) => {
  const res = await request.get("/vi");
  const h = res.headers();
  const csp = h["content-security-policy"] ?? "";
  expect(csp).toContain("https://tiles.openfreemap.org");
  expect(csp).toContain("https://upload.wikimedia.org");
  expect(csp).toContain("worker-src 'self' blob:");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
});
