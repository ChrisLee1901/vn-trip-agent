import type { TraceStep } from "@/lib/replay/summarize";

type Labels = { duration: string; input: string; output: string };

/** Waterfall bars are plain CSS; JSON is rendered as escaped text (React), never HTML. */
export function TraceTable({
  steps,
  totalMs,
  labels,
}: {
  steps: TraceStep[];
  totalMs: number;
  labels: Labels;
}) {
  const total = Math.max(totalMs, 1);
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s) => (
        <li key={s.index} className="rounded-stamp border border-line bg-card p-2">
          <details>
            <summary className="flex cursor-pointer flex-col gap-1">
              <span className="flex justify-between gap-2 text-sm">
                <span className="font-medium">
                  {s.index + 1}. {s.tool ?? "?"}
                </span>
                <span className="text-ink-muted">
                  {labels.duration}: {s.durationMs} ms
                </span>
              </span>
              <span className="relative block h-3 rounded-sm bg-surface" aria-hidden="true">
                <span
                  className={`absolute h-3 rounded-sm ${s.error ? "bg-danger" : "bg-sea"}`}
                  style={{
                    left: `${(s.startMs / total) * 100}%`,
                    width: `${Math.max((s.durationMs / total) * 100, 0.5)}%`,
                  }}
                />
              </span>
              {s.error && <span className="text-danger text-sm">{s.error}</span>}
            </summary>
            <h3 className="mt-2 font-medium text-sm">{labels.input}</h3>
            <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs">{s.input}</pre>
            <h3 className="mt-2 font-medium text-sm">{labels.output}</h3>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">
              {s.output}
            </pre>
          </details>
        </li>
      ))}
    </ol>
  );
}
