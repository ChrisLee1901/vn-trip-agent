import type { Recording } from "./types";

const PREVIEW = 200;
const cut = (s: string) => (s.length > PREVIEW ? s.slice(0, PREVIEW) : s);

export type TraceStep = {
  index: number;
  tool: string | null;
  startMs: number;
  durationMs: number;
  inputPreview: string;
  outputPreview: string;
  error?: string;
  /** Full JSON (pretty) for the expanded view; render as text only. */
  input: string;
  output: string;
};

/** Gộp chunk tool-input-start / tool-input-available / tool-output-* thành từng bước (một tool call = một bước). */
export function summarizeRecording(rec: Recording): {
  steps: TraceStep[];
  totals: Recording["metrics"];
} {
  const byId = new Map<string, TraceStep>();
  const steps: TraceStep[] = [];
  for (const { t, chunk } of rec.chunks) {
    const c = chunk as {
      type: string;
      toolCallId?: string;
      toolName?: string;
      input?: unknown;
      output?: unknown;
      errorText?: string;
    };
    if (!c.toolCallId) continue;
    if (c.type === "tool-input-start") {
      const s: TraceStep = {
        index: steps.length,
        tool: c.toolName ?? null,
        startMs: t,
        durationMs: 0,
        inputPreview: "",
        outputPreview: "",
        input: "",
        output: "",
      };
      byId.set(c.toolCallId, s);
      steps.push(s);
    }
    const s = byId.get(c.toolCallId);
    if (!s) continue;
    if (c.type === "tool-input-available") {
      s.input = JSON.stringify(c.input, null, 2) ?? "";
      s.inputPreview = cut(JSON.stringify(c.input) ?? "");
    } else if (c.type === "tool-output-available" || c.type === "tool-output-error") {
      s.durationMs = t - s.startMs;
      const o = c.type === "tool-output-error" ? { error: c.errorText } : c.output;
      s.output = JSON.stringify(o, null, 2) ?? "";
      s.outputPreview = cut(JSON.stringify(o) ?? "");
      const err = (o as { error?: unknown } | null)?.error;
      if (typeof err === "string") s.error = err;
    }
  }
  for (const s of steps) if (!s.output && !s.error) s.error = "no_output";
  return { steps, totals: rec.metrics };
}
