import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

type Msg = { role: string; content?: unknown };
const text = (c: unknown) => (typeof c === "string" ? c : JSON.stringify(c ?? ""));

/** Fake llama-server: stateless, scenario and step come from the request body. */
export async function startFakeLlm(port: number, fixtureDir: string): Promise<() => Promise<void>> {
  const server = createServer(async (req, res) => {
    if (req.url === "/health") return void res.writeHead(200).end("ok");
    if (req.method !== "POST" || req.url !== "/v1/chat/completions")
      return void res.writeHead(404).end();
    let raw = "";
    for await (const c of req) raw += c;
    const messages: Msg[] = JSON.parse(raw).messages ?? [];
    const firstUser = messages.find((m) => m.role === "user");
    const ask = text(firstUser?.content);
    const scenario = ask.includes("DROP_TEST")
      ? "drop"
      : ask.includes("WEB_DIGEST_TEST")
        ? "web-digest"
        : ask.includes("WEB_ATTACK_TEST")
          ? "web-attack"
          : "plan-da-lat";
    const n = messages.filter((m) => m.role === "assistant").length;
    try {
      const body = await readFile(join(fixtureDir, scenario, `${n}.sse`));
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(body);
      // drop: không có [DONE], cắt kết nối giữa stream.
      if (scenario === "drop") setTimeout(() => req.socket.destroy(), 50);
      else res.end();
    } catch {
      res.writeHead(500).end("no fixture");
    }
  });
  await new Promise<void>((ok) => server.listen(port, "127.0.0.1", ok));
  return () =>
    new Promise<void>((ok) => {
      server.closeAllConnections();
      server.close(() => ok());
    });
}

// CLI: `node --import tsx e2e/fake-llm.ts` bật fake LLM ở :8089 (dùng cho `pnpm record` thử).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startFakeLlm(8089, join(import.meta.dirname, "fixtures", "llm"));
  console.log("fake llm :8089");
}
