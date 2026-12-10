import { afterEach, describe, expect, it, vi } from "vitest";
import { validItinerary } from "./trip/fixtures";

const state = vi.hoisted(() => ({ saved: null as unknown, mcpOk: true }));
vi.mock("./ratelimit", () => ({
  clientIp: () => "ip",
  limit: async () => ({ success: state.mcpOk, reset: 0 }),
}));
vi.mock("./share", () => ({
  saveTrip: async (it: unknown) => {
    state.saved = it;
    return "abcdefghij";
  },
  loadTrip: async () => validItinerary(),
}));

import OgImage from "@/app/[locale]/trip/[id]/opengraph-image";
import { POST } from "@/app/api/trips/route";

afterEach(() => vi.unstubAllGlobals());
const post = (b: unknown) =>
  POST(new Request("http://x/api/trips", { method: "POST", body: JSON.stringify(b) }));

describe("POST /api/trips rebuilds server-side (law 7)", () => {
  it("replaces forged times and prices with scheduler output", async () => {
    const real = validItinerary();
    const forged = structuredClone(real);
    for (const d of forged.days)
      for (const i of d.items) {
        i.start = "03:00";
        i.costVnd = 0;
        i.durationMin = 1;
      }
    expect((await post(forged)).status).toBe(200);
    expect(state.saved).toEqual({ ...real, title: "Đà Lạt · 2 ngày" });
  });
  it("400 on unknown poiId", async () => {
    const bad = validItinerary();
    bad.days[0].items[0].poiId = "da-lat:khong-co";
    expect((await post(bad)).status).toBe(400);
  });
});

describe("OG image", () => {
  it("renders with no network fetch", async () => {
    const real = fetch;
    const f = vi.fn((u: Parameters<typeof fetch>[0], i?: RequestInit) => real(u, i));
    vi.stubGlobal("fetch", f);
    const res = await OgImage({ params: Promise.resolve({ id: "abcdefghij" }) });
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    // satori loads its wasm through data: URLs; anything else would be a network fetch.
    expect(f.mock.calls.map(([u]) => String(u)).filter((u) => !u.startsWith("data:"))).toEqual([]);
  });
});

describe("MCP route rate limit", () => {
  it("429 when limited", async () => {
    state.mcpOk = false;
    const { POST: mcp } = await import("@/app/api/mcp/[transport]/route");
    const res = await mcp(new Request("http://x/api/mcp/mcp", { method: "POST" }));
    expect(res.status).toBe(429);
  });
});
