import { generateText } from "ai";
import { expect, it, vi } from "vitest";

vi.mock("../env", () => ({
  env: { LLM_BASE_URL: "https://x.ngrok-free.dev", LLM_API_KEY: "k", LLM_MODEL: "qwen" },
}));

import { getModel } from "./provider";

it("sends parallel_tool_calls:false and ngrok header", async () => {
  const f = vi.fn(async () =>
    Response.json({
      id: "1",
      created: 1,
      model: "qwen",
      choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  );
  await generateText({ model: getModel(f as never), prompt: "hi" });
  expect(f).toHaveBeenCalledTimes(1);
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://x.ngrok-free.dev/v1/chat/completions");
  expect(JSON.parse(init.body as string).parallel_tool_calls).toBe(false);
  expect(new Headers(init.headers).get("ngrok-skip-browser-warning")).toBe("true");
});

it("throws llm_offline when LLM_BASE_URL is missing", async () => {
  vi.resetModules();
  vi.doMock("../env", () => ({ env: { LLM_MODEL: "qwen" } }));
  const { getModel: g } = await import("./provider");
  expect(() => g()).toThrow("llm_offline");
});
