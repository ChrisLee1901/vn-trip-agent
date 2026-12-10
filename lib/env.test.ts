import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("accepts ngrok url", () => {
    expect(parseEnv({ LLM_BASE_URL: "https://abc.ngrok-free.dev" }).LLM_MODEL).toBe("qwen");
  });
  it("rejects other hosts", () => {
    expect(() => parseEnv({ LLM_BASE_URL: "https://evil.com" })).toThrow(/LLM_BASE_URL/);
  });
  it("requires a port for local url", () => {
    expect(() => parseEnv({ LLM_BASE_URL: "http://127.0.0.1", ALLOW_LOCAL_LLM: "1" })).toThrow(
      /LLM_BASE_URL/,
    );
  });
  it("allows local only with ALLOW_LOCAL_LLM", () => {
    const LLM_BASE_URL = "http://127.0.0.1:8089";
    expect(parseEnv({ LLM_BASE_URL, ALLOW_LOCAL_LLM: "1" }).ALLOW_LOCAL_LLM).toBe(true);
    expect(() => parseEnv({ LLM_BASE_URL })).toThrow(/LLM_BASE_URL/);
  });
});

describe("env import", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("bad LLM_BASE_URL does not crash import; llm degrades to offline", async () => {
    vi.resetModules();
    vi.stubEnv("LLM_BASE_URL", "https://evil.com");
    const { env } = await import("./env");
    expect(env.LLM_BASE_URL).toBeUndefined();
    const f = vi.fn();
    const { getLlmStatus } = await import("./llm/status");
    expect((await getLlmStatus(f as never)).online).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});
