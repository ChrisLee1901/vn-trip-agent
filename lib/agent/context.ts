import type { ModelMessage, StopCondition, ToolSet } from "ai";

export const TOKEN_BUDGET = 40_000; // 35B-A3B; 9B dùng 32_000 (docs/adr/0001-model-choice.md)
const MASK_OPTS = { budget: TOKEN_BUDGET, threshold: 0.6, keepLast: 4 } as const;

export { MASK_OPTS };

const chars = (m: ModelMessage[]) => m.reduce((n, x) => n + JSON.stringify(x.content).length, 0);

/**
 * Có lastInputTokens (usage.inputTokens của step trước): nó đã gồm mọi thứ đến hết lượt gọi trước,
 * nên chỉ cộng phần mới = từ message assistant cuối trở đi (tool call + kết quả của step đó).
 */
// shortcut: ước lượng ký tự, đổi sang /tokenize của llama-server nếu sai lệch > 15%
export function estimateTokens(messages: ModelMessage[], lastInputTokens?: number): number {
  if (lastInputTokens === undefined) return Math.ceil(chars(messages) / 3);
  const i = messages.findLastIndex((m) => m.role === "assistant");
  return lastInputTokens + Math.ceil(chars(i < 0 ? [] : messages.slice(i)) / 3);
}

/** Stop condition theo đồng hồ (AI SDK 7 không có sẵn). */
export const elapsedOver =
  (ms: number, startedAt: number, now: () => number = Date.now): StopCondition<ToolSet> =>
  () =>
    now() - startedAt > ms;

type Out = { type: string; value?: unknown };

function summarize(tool: string, out: Out): string {
  const v = out.value;
  let s: string;
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    s =
      typeof o.error === "string"
        ? `error: ${o.error}`
        : Object.entries(o)
            .map(([k, x]) => (Array.isArray(x) ? `${k}[${x.length}]` : k))
            .join(", ");
  } else s = out.type;
  return `${tool}: ${s}`.slice(0, 120);
}

const isMasked = (o: Out) => (o.value as { masked?: boolean } | undefined)?.masked === true;

/**
 * Observation masking: thay output tool cũ bằng stub, giữ cặp tool-call/tool-result (pruneMessages xóa hẳn
 * làm model nhỏ gọi lặp). Tất định để không phá prompt cache.
 */
export function maskOldToolResults(
  messages: ModelMessage[],
  opts: { budget: number; threshold: number; keepLast: number },
  lastInputTokens?: number,
): ModelMessage[] {
  if (estimateTokens(messages, lastInputTokens) <= opts.budget * opts.threshold) return messages;
  const total = messages.reduce(
    (n, m) =>
      n + (m.role === "tool" ? m.content.filter((p) => p.type === "tool-result").length : 0),
    0,
  );
  let seen = 0;
  return messages.map((m) => {
    if (m.role !== "tool") return m;
    return {
      ...m,
      content: m.content.map((p) => {
        if (p.type !== "tool-result") return p;
        const old = seen++ < total - opts.keepLast;
        if (!old || isMasked(p.output as Out)) return p;
        const value = {
          masked: true,
          tool: p.toolName,
          summary: summarize(p.toolName, p.output as Out),
          see: "TRIP_STATE",
        };
        return { ...p, output: { type: "json" as const, value } };
      }),
    };
  });
}
