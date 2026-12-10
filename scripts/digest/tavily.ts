// Tên tham số kiểm với docs.tavily.com ngày 2026-12-10 (search + extract).
export type TavilyClient = {
  search(b: {
    query: string;
    include_domains: string[];
  }): Promise<{ results: { url: string; title: string }[] }>;
  extract(b: {
    urls: string[];
    query: string;
  }): Promise<{ results: { url: string; raw_content: string }[] }>;
};

export function createTavily(apiKey: string, f: typeof fetch = fetch): TavilyClient {
  const post = async (path: string, body: object) => {
    const r = await f(`https://api.tavily.com/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`tavily ${path} ${r.status}`);
    return r.json();
  };
  return {
    search: (b) =>
      post("search", {
        ...b,
        search_depth: "basic",
        max_results: 8,
        include_domains_mode: "restrict",
      }),
    extract: (b) => post("extract", { ...b, chunks_per_source: 5 }),
  };
}
