import { beforeEach, describe, expect, it, vi } from "vitest";

// vitest tự dùng @opentelemetry/api, nên mock phải chịu được lời gọi lạ: bỏ qua nếu không có callback.
const startActiveSpan = vi.fn((...a: unknown[]) =>
  typeof a.at(-1) === "function" ? (a.at(-1) as (s: object) => unknown)({ end() {} }) : undefined,
);
vi.mock("@opentelemetry/api", () => ({ trace: { getTracer: () => ({ startActiveSpan }) } }));

const meta = { mode: "plan", locale: "vi", model: "qwen" } as const;

async function load(keys: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", keys.pk ?? "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", keys.sk ?? "");
  return import("./telemetry");
}

describe("withTrace", () => {
  beforeEach(() => startActiveSpan.mockClear());

  it("no-op khi thiếu env: fn đúng 1 lần, không chạm OTel", async () => {
    const { withTrace, agentTelemetry } = await load({});
    const fn = vi.fn(() => 42);
    expect(withTrace("chat", meta, fn)).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(startActiveSpan.mock.calls.some((c) => c[0] === "chat")).toBe(false);
    expect(agentTelemetry()).toEqual({ isEnabled: false, functionId: "trip-agent" });
  });

  it("có env: tạo span, metadata chỉ mode/locale/model", async () => {
    const { withTrace, agentTelemetry } = await load({ pk: "pk", sk: "sk" });
    const fn = vi.fn(() => "ok");
    expect(withTrace("chat", { ...meta, ip: "1.2.3.4", passcode: "x" } as never, fn)).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
    const call = startActiveSpan.mock.calls.find((c) => c[0] === "chat") ?? [];
    const attrs = (call[1] as { attributes: object }).attributes;
    expect(Object.keys(attrs).sort()).toEqual([
      "langfuse.trace.metadata.locale",
      "langfuse.trace.metadata.mode",
      "langfuse.trace.metadata.model",
    ]);
    expect(JSON.stringify(attrs)).not.toMatch(/ip|passcode|1\.2\.3\.4/);
    expect(agentTelemetry().isEnabled).toBe(true);
  });
});
