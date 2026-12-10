import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { WebDigestSchema } from "../../lib/web/types";
import { buildDigest } from "./build";
import { createTavily } from "./tavily";

// Cache file thật (data/web-digests) không được ảnh hưởng test: trỏ sang thư mục rỗng.
beforeAll(() => {
  process.env.WEB_DIGEST_DIR = mkdtempSync(join(tmpdir(), "digest-test-"));
});

const PAGE = "Bún bò Huế là món đặc sản nổi tiếng của cố đô. Cơm hến ăn sáng rất ngon ở Huế.";
const reader = (notes: object[]) => {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  return new MockLanguageModelV4({
    doGenerate: async () =>
      ({
        content: [{ type: "text", text: JSON.stringify({ notes }) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      }) as never,
    doStream: async () => ({ stream: simulateReadableStream({ chunks: [] }) }),
  });
};
const tavily = (urls: string[]) => ({
  search: vi.fn(async () => ({ results: urls.map((url) => ({ url, title: "T" })) })),
  extract: vi.fn(async (b: { urls: string[] }) => ({
    results: b.urls.map((url) => ({ url, raw_content: PAGE })),
  })),
});
const good = { claim: "Bún bò là đặc sản", quote: "Bún bò Huế là món đặc sản", sourceId: "S1" };
const fake = { claim: "Bịa", quote: "Quán X giảm giá 90%", sourceId: "S1" };

describe("buildDigest", () => {
  it("drops off-allowlist hosts, caps 2 per domain, drops fabricated quotes, valid schema", async () => {
    const t = tavily([
      "https://evil.example.com/a",
      "https://vnexpress.net/1",
      "https://vnexpress.net/2",
      "https://vnexpress.net/3",
      "https://vi.wikivoyage.org/wiki/Hue",
    ]);
    const { digest, credits } = await buildDigest("hue", "food", {
      tavily: t,
      model: reader([good, fake]),
    });
    expect(t.extract.mock.calls[0][0].urls).toEqual([
      "https://vnexpress.net/1",
      "https://vnexpress.net/2",
      "https://vi.wikivoyage.org/wiki/Hue",
    ]);
    expect(credits).toBe(2);
    expect(digest && WebDigestSchema.safeParse(digest).success).toBe(true);
    expect(digest?.notes.every((n) => n.quote === good.quote)).toBe(true);
    expect(digest?.notes.length).toBeGreaterThan(0);
    expect(digest?.sources.every((s) => !s.url.includes("evil"))).toBe(true);
  });

  it("caps 2 per allowlisted root domain across subdomains", async () => {
    const t = tavily([
      "https://www.vnexpress.net/1",
      "https://e.vnexpress.net/2",
      "https://vnexpress.net/3",
    ]);
    await buildDigest("hue", "food", { tavily: t, model: reader([good]) });
    expect(t.extract.mock.calls[0][0].urls).toHaveLength(2);
  });

  it("fresh cache means no Tavily call", async () => {
    const t = tavily(["https://vnexpress.net/1"]);
    const now = new Date("2026-12-10T00:00:00Z");
    const redis = {
      get: async () => ({
        destId: "hue",
        topic: "food",
        builtAt: new Date(now.getTime() - 86_400_000).toISOString(),
        model: "m",
        sources: [],
        notes: [],
      }),
    };
    const r = await buildDigest("hue", "food", {
      tavily: t,
      model: reader([]),
      // biome-ignore lint/suspicious/noExplicitAny: partial redis fake
      redis: redis as any,
      now: () => now,
    });
    expect(r).toEqual({ digest: null, credits: 0 });
    expect(t.search).not.toHaveBeenCalled();
  });
});

describe("createTavily", () => {
  it("sends the documented search/extract params with a bearer key", async () => {
    const f = vi.fn(async () => Response.json({ results: [] }));
    const c = createTavily("tvly-k", f as never);
    await c.search({ query: "q", include_domains: ["vnexpress.net"] });
    await c.extract({ urls: ["https://vnexpress.net/1"], query: "q" });
    const body = (i: number) =>
      JSON.parse((f.mock.calls[i] as never as [string, { body: string }])[1].body);
    expect(body(0)).toMatchObject({
      search_depth: "basic",
      max_results: 8,
      include_domains: ["vnexpress.net"],
      include_domains_mode: "restrict",
    });
    expect(body(1)).toMatchObject({ chunks_per_source: 5, query: "q" });
    expect(
      (f.mock.calls[0] as never as [string, { headers: Record<string, string> }])[1].headers
        .authorization,
    ).toBe("Bearer tvly-k");
  });
});
