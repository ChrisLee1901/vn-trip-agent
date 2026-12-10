import { expect, test } from "@playwright/test";

// Secure cookie trên http://localhost: Playwright request context vẫn giữ (localhost được coi là secure).
const passcode = "test-passcode-e2e";
const body = (text: string) => ({
  messages: [{ id: "u1", role: "user", parts: [{ type: "text", text }] }],
  locale: "vi",
});
// biome-ignore lint/suspicious/noExplicitAny: UI message chunks
type Chunk = any;
const chunks = (sse: string): Chunk[] =>
  sse
    .split("\n")
    .filter((l) => l.startsWith("data: ") && !l.includes("[DONE]"))
    .map((l) => JSON.parse(l.slice(6)));

test("locked without unlock cookie", async ({ request }) => {
  const r = await request.post("/api/chat", { data: body("Đà Lạt 2 ngày 3 triệu") });
  expect(r.status()).toBe(403);
  expect(await r.json()).toEqual({ error: "live_locked" });
});

test("bad body is 400 before the gate", async ({ request }) => {
  const r = await request.post("/api/chat", { data: { messages: [], locale: "vi" } });
  expect(r.status()).toBe(400);
});

test.describe("unlocked", () => {
  test.beforeEach(async ({ request }) => {
    const u = await request.post("/api/live/unlock", { data: { passcode } });
    expect(u.status()).toBe(200);
  });

  test("plans Đà Lạt: tool steps and a valid plan status", async ({ request }) => {
    const r = await request.post("/api/chat", { data: body("Đà Lạt 2 ngày 3 triệu") });
    expect(r.status()).toBe(200);
    const cs = chunks(await r.text());
    const out = cs.filter((c) => c.type === "tool-output-available");
    expect(cs.filter((c) => c.type === "tool-input-available").length).toBeGreaterThanOrEqual(3);
    expect(out.length).toBeGreaterThanOrEqual(3);
    const submit = cs.find(
      (c) => c.type === "tool-input-available" && c.toolName === "submit_itinerary",
    );
    expect(out.some((c) => c.toolCallId === submit.toolCallId)).toBe(true);
    expect(cs.find((c) => c.type === "data-plan-status").data.status).toBe("valid");
  });

  test("LLM dropped mid-stream ends with llm_dropped, not a hang", async ({ request }) => {
    const t0 = Date.now();
    const r = await request.post("/api/chat", { data: body("DROP_TEST Đà Lạt") });
    const cs = chunks(await r.text());
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(cs.find((c) => c.type === "error")?.errorText).toBe("llm_dropped");
  });
});
