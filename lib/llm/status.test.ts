import { beforeEach, expect, it, vi } from "vitest";

vi.mock("../env", () => ({
  env: { LLM_BASE_URL: "https://x.ngrok-free.dev", LLM_API_KEY: "k", LLM_MODEL: "qwen" },
}));

beforeEach(() => vi.resetModules());
const load = async () => (await import("./status")).getLlmStatus;

it("200 is online, probe has ngrok header, cached 30s", async () => {
  const getLlmStatus = await load();
  const f = vi.fn(async () => new Response("ok", { status: 200 }));
  const a = await getLlmStatus(f as never, () => 1000);
  await getLlmStatus(f as never, () => 20000);
  expect(a).toEqual({ online: true, model: "qwen", checkedAt: 1000 });
  expect(f).toHaveBeenCalledTimes(1);
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://x.ngrok-free.dev/health");
  expect(new Headers(init.headers).get("ngrok-skip-browser-warning")).toBe("true");
  await getLlmStatus(f as never, () => 40000);
  expect(f).toHaveBeenCalledTimes(2);
});

it("503 and network error are offline", async () => {
  const getLlmStatus = await load();
  const r = await getLlmStatus((async () => new Response("", { status: 503 })) as never, () => 1);
  expect(r.online).toBe(false);
  const g2 = await load();
  const r2 = await g2((async () => Promise.reject(new Error("timeout"))) as never, () => 1);
  expect(r2.online).toBe(false);
});
