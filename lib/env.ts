import { z } from "zod";

const NGROK = /^https:\/\/[a-z0-9-]+\.ngrok-free\.(app|dev)$/;
const LOCAL = /^http:\/\/127\.0\.0\.1:\d+$/;

const schema = z
  .object({
    LLM_BASE_URL: z.string().optional(),
    LLM_API_KEY: z.string().optional(),
    LLM_MODEL: z.string().default("qwen"),
    TAVILY_API_KEY: z.string().optional(), // chỉ scripts/digest dùng
    LIVE_PASSCODE: z.string().optional(),
    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    LANGFUSE_PUBLIC_KEY: z.string().optional(),
    LANGFUSE_SECRET_KEY: z.string().optional(),
    LANGFUSE_BASE_URL: z.string().optional(),
    ALLOW_LOCAL_LLM: z
      .string()
      .optional()
      .transform((v) => v === "1"),
    NEXT_PUBLIC_SITE_URL: z.string().default("http://localhost:3000"),
  })
  .superRefine((e, ctx) => {
    const u = e.LLM_BASE_URL;
    if (u && !NGROK.test(u) && !(e.ALLOW_LOCAL_LLM && LOCAL.test(u))) {
      ctx.addIssue({
        code: "custom",
        path: ["LLM_BASE_URL"],
        message: "LLM_BASE_URL must be an ngrok-free URL (127.0.0.1 only with ALLOW_LOCAL_LLM=1)",
      });
    }
  });

export type Env = z.output<typeof schema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const r = schema.safeParse(raw);
  if (!r.success)
    throw new Error(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}

// A bad LLM_BASE_URL must not crash every importer: drop it so the app runs offline/replay (rule 2). The allowlist still rejects it (rule 3).
function loadEnv(raw: Record<string, string | undefined>): Env {
  try {
    return parseEnv(raw);
  } catch {
    console.warn("LLM_BASE_URL invalid: LLM offline (replay mode)");
    return parseEnv({ ...raw, LLM_BASE_URL: undefined });
  }
}

export const env = loadEnv(process.env);
