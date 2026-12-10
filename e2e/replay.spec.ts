import { expect, test } from "@playwright/test";

test("replay streams without live gate", async ({ request }) => {
  const r = await request.get("/api/replay/demo-da-lat?speed=4");
  expect(r.status()).toBe(200);
  expect(r.headers()["x-vercel-ai-ui-message-stream"]).toBe("v1");
  const t = await r.text();
  expect(t).toContain('"type":"data-plan-status"');
  expect(t).toContain("[DONE]");
});

test("replay: unknown id and traversal are 404", async ({ request }) => {
  expect((await request.get("/api/replay/nope")).status()).toBe(404);
  expect((await request.get("/api/replay/..%2F..%2Fpackage")).status()).toBe(404);
});
