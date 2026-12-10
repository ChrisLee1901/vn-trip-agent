import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { env } from "../env";

// Thinking is off server-side (--reasoning-budget 0). Parallel tool calls off (rule 4).
export function getModel(f: typeof fetch = fetch): LanguageModel {
  if (!env.LLM_BASE_URL) throw new Error("llm_offline");
  return createOpenAICompatible({
    name: "kaggle",
    baseURL: `${env.LLM_BASE_URL}/v1`,
    apiKey: env.LLM_API_KEY,
    includeUsage: true,
    headers: { "ngrok-skip-browser-warning": "true" },
    transformRequestBody: (b) => ({ ...b, parallel_tool_calls: false }),
    fetch: f,
  }).chatModel(env.LLM_MODEL);
}
