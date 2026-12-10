import { createServer } from "node:http";
import { join } from "node:path";
import { startFakeLlm } from "./fake-llm";

/** Minimal Upstash REST stand-in: SET/GET in memory; EVAL/EVALSHA (rate limit) always allows. */
async function startFakeUpstash(port: number) {
  const kv = new Map<string, unknown>();
  const run = ([cmd, ...a]: string[]): unknown => {
    switch (String(cmd).toUpperCase()) {
      case "SET":
        kv.set(a[0], a[1]);
        return "OK";
      case "GET":
        return kv.get(a[0]) ?? null;
      case "EVAL":
      case "EVALSHA":
        return [9, 10];
      default:
        return null;
    }
  };
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw || "null");
    const b64 = req.headers["upstash-encoding"] === "base64";
    const enc = (v: unknown): unknown =>
      !b64
        ? v
        : typeof v === "string"
          ? Buffer.from(v).toString("base64")
          : Array.isArray(v)
            ? v.map(enc)
            : v;
    const out = req.url?.includes("pipeline")
      ? body.map((c: string[]) => ({ result: enc(run(c)) }))
      : { result: enc(run(body)) };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(out));
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return () => new Promise<void>((r) => server.close(() => r()));
}

export default async function globalSetup() {
  const stopLlm = await startFakeLlm(8089, join(import.meta.dirname, "fixtures", "llm"));
  const stopRedis = await startFakeUpstash(8090);
  return async () => {
    await stopLlm();
    await stopRedis();
  };
}
