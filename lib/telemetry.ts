import { trace } from "@opentelemetry/api";
import { env } from "./env";

export type TraceMeta = { mode: "plan" | "replan"; locale: "vi" | "en"; model: string };

export const telemetryOn = () => !!(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY);

/** Cho ToolLoopAgent. v7 không có `metadata`: mode/locale/model đi qua span của withTrace. */
export const agentTelemetry = () => ({ isEnabled: telemetryOn(), functionId: "trip-agent" });

/** Thiếu key Langfuse thì chỉ gọi fn. Metadata chỉ gồm mode/locale/model (không ip, không passcode). */
export function withTrace<T>(name: string, meta: TraceMeta, fn: () => T): T {
  if (!telemetryOn()) return fn();
  return trace.getTracer("trip-agent").startActiveSpan(
    name,
    {
      attributes: {
        "langfuse.trace.metadata.mode": meta.mode,
        "langfuse.trace.metadata.locale": meta.locale,
        "langfuse.trace.metadata.model": meta.model,
      },
    },
    (span) => {
      const end = () => span.end();
      try {
        const r = fn();
        if (r instanceof Promise) r.then(end, end);
        else end();
        return r;
      } catch (e) {
        end();
        throw e;
      }
    },
  );
}

/** Gọi trong after(): serverless có thể đóng trước khi batch span được gửi. */
export async function flushTelemetry() {
  await (globalThis as { __lfProcessor?: { forceFlush(): Promise<void> } }).__lfProcessor
    ?.forceFlush()
    .catch(() => {});
}
