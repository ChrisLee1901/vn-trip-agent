export async function register() {
  const { env } = await import("./lib/env");
  if (process.env.NEXT_RUNTIME !== "nodejs" || !env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY)
    return;
  const [{ NodeSDK }, { LangfuseSpanProcessor }, { OpenTelemetry }, { registerTelemetry }] =
    await Promise.all([
      import("@opentelemetry/sdk-node"),
      import("@langfuse/otel"),
      import("@ai-sdk/otel"),
      import("ai"),
    ]);
  const processor = new LangfuseSpanProcessor({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  });
  new NodeSDK({ spanProcessors: [processor] }).start();
  registerTelemetry(new OpenTelemetry());
  (globalThis as { __lfProcessor?: unknown }).__lfProcessor = processor;
}
