// Local stub of an OpenAI-compatible SSE endpoint, only to dry-run stream-tools.ts. Usage: node spikes/stub-llm.mjs [port]
import { createServer } from "node:http";

const ARGS = {
  get_weather: { city: "Đà Lạt" },
  search_places: { city: "Đà Lạt", query: "quán cà phê", q: "chùa" },
  submit_draft: { poiId: "hoi-an:chua-cau-gia" },
  submit_narrow: { poiId: "hoi-an:chua-cau-gia" },
};
const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    const j = JSON.parse(body || "{}");
    if (process.env.STUB_STATUS) {
      res.writeHead(Number(process.env.STUB_STATUS));
      return res.end("denied sk-secret-key");
    }
    const names = (j.tools ?? []).map((t) => t.function.name);
    const done = j.messages.filter((m) => m.role === "tool").length;
    const plan = names.includes("get_weather")
      ? ["get_weather", "search_places", "search_places"]
      : [
          names.includes("search_places") && done === 0
            ? "search_places"
            : names.find((n) => n.startsWith("submit")),
        ];
    const name = j.tools ? plan[done] : null;
    if (!j.tools) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (let i = 0; i < Number(process.env.STUB_CHUNKS ?? 40); i++) {
        res.write(
          sse({
            id: "c1",
            object: "chat.completion.chunk",
            model: "stub",
            choices: [{ index: 0, delta: { content: "Hội An " } }],
          }),
        );
        await sleep(Number(process.env.STUB_CHUNK_MS ?? 50));
      }
      if (process.env.STUB_SPLIT_DONE) {
        res.write("data: [DO");
        await sleep(30);
      }
      return res.end(process.env.STUB_SPLIT_DONE ? "NE]\n\n" : "data: [DONE]\n\n");
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const base = { id: "c1", object: "chat.completion.chunk", model: "stub" };
    res.write(sse({ ...base, choices: [{ index: 0, delta: { role: "assistant" } }] }));
    await sleep(30);
    if (name) {
      const args = JSON.stringify(ARGS[name]);
      res.write(
        sse({
          ...base,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: `call_${done}`,
                    type: "function",
                    function: { name, arguments: "" },
                  },
                ],
              },
            },
          ],
        }),
      );
      for (const part of [args.slice(0, 8), args.slice(8)]) {
        await sleep(20);
        res.write(
          sse({
            ...base,
            choices: [
              { index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: part } }] } },
            ],
          }),
        );
      }
    } else {
      res.write(
        sse({
          ...base,
          choices: [
            { index: 0, delta: { content: "Tóm tắt: Đà Lạt mưa nhẹ, nhiều quán cà phê." } },
          ],
        }),
      );
    }
    res.write(
      sse({
        ...base,
        choices: [{ index: 0, delta: {}, finish_reason: name ? "tool_calls" : "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
    );
    res.end("data: [DONE]\n\n");
  });
}).listen(Number(process.argv[2] ?? 8091), "127.0.0.1");
