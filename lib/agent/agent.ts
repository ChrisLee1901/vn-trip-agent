import { readFileSync } from "node:fs";
import {
  createAgentUIStream,
  createUIMessageStream,
  type InferUITools,
  isStepCount,
  type LanguageModel,
  ToolLoopAgent,
  type UIMessage,
} from "ai";
import { getDestinations } from "../data";
import { getModel } from "../llm/provider";
import type { Itinerary, PlanStatus } from "../trip/schema";
import { todayVn } from "../trip/time";
import { finalizePlan, type Violation } from "../trip/validate";
import { tools } from "./tools";

type Timeout = Parameters<typeof ToolLoopAgent.prototype.stream>[0]["timeout"];

// Luật 2: stopWhen chỉ kiểm giữa các step, nên step treo phải bị cắt bởi timeout. totalMs < maxDuration (300 s).
const DEFAULT_TIMEOUT = { totalMs: 270_000, firstChunkMs: 120_000, chunkMs: 20_000, toolMs: 6_000 };
const SUBMIT = "submit_itinerary";

const prompt = (name: string) =>
  readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), "utf8");

export type PlanStatusData = {
  status: PlanStatus;
  violations: Violation[];
  estimatedPoiIds: string[];
};
export type TripUIMessage = UIMessage<
  unknown,
  { "plan-status": PlanStatusData },
  InferUITools<typeof tools>
>;

export function createTripAgent(opts: {
  mode: "plan" | "replan";
  itinerary?: Itinerary;
  locale: "vi" | "en";
  model?: LanguageModel;
  timeout?: Timeout;
}) {
  const replan = opts.mode === "replan" && opts.itinerary;
  const itin = opts.itinerary;
  const instructions = prompt(replan ? "replan_v1" : "plan_v1")
    .replace("{{TODAY}}", todayVn())
    .replace("{{LANGUAGE}}", opts.locale === "vi" ? "Vietnamese" : "English")
    .replace(
      "{{DESTINATIONS}}",
      getDestinations()
        .map((d) => `${d.id} (${d.nameVi})`)
        .join(", "),
    )
    .replace(
      "{{ITINERARY}}",
      itin
        ? JSON.stringify({
            title: itin.title,
            startDate: itin.startDate,
            travelers: itin.travelers,
            budgetVnd: itin.budgetVnd,
            days: itin.days.map((d) => ({
              destId: d.destId,
              poiIds: d.items.map((i) => i.poiId),
            })),
          })
        : "",
    );
  return new ToolLoopAgent({
    model: opts.model ?? getModel(),
    instructions,
    tools,
    stopWhen: [
      isStepCount(14),
      ({ steps }) =>
        !!steps
          .at(-1)
          ?.toolResults.some(
            (r) => r.toolName === SUBMIT && (r.output as { ok?: boolean }).ok === true,
          ),
    ],
    prepareStep: ({ stepNumber }) =>
      stepNumber >= 12 ? { toolChoice: { type: "tool", toolName: SUBMIT } } : undefined,
    timeout: opts.timeout ?? DEFAULT_TIMEOUT,
  });
}

/** UI stream của agent + part `data-plan-status` do code tính từ lần submit cuối (false-valid = 0). */
export function tripUIStream(
  agent: ReturnType<typeof createTripAgent>,
  uiMessages: unknown[],
  abortSignal?: AbortSignal,
) {
  return createUIMessageStream<TripUIMessage>({
    onError: () => "llm_dropped",
    execute: async ({ writer }) => {
      const stream = await createAgentUIStream({
        agent,
        uiMessages,
        abortSignal,
        onError: () => "llm_dropped",
      });
      const submitIds = new Set<string>();
      let last: { violations: Violation[]; estimatedPoiIds: string[] } | null = null;
      let sent = false;
      const sendStatus = () => {
        if (sent) return;
        sent = true;
        writer.write({
          type: "data-plan-status",
          data: {
            status: finalizePlan(last),
            violations: last?.violations ?? [],
            estimatedPoiIds: last?.estimatedPoiIds ?? [],
          },
        });
      };
      for await (const c of stream) {
        if (c.type === "tool-input-available" && c.toolName === SUBMIT) submitIds.add(c.toolCallId);
        // Submit hỏng (id bịa, timeout tool): bỏ kết quả cũ, không để trạng thái cũ sống sót.
        if (
          (c.type === "tool-input-error" && c.toolName === SUBMIT) ||
          (c.type === "tool-output-error" && submitIds.has(c.toolCallId))
        )
          last = null;
        if (c.type === "tool-output-available" && submitIds.has(c.toolCallId)) {
          const o = c.output as {
            error?: string;
            violations?: Violation[];
            estimatedPoiIds?: string[];
          };
          last = o.violations
            ? { violations: o.violations, estimatedPoiIds: o.estimatedPoiIds ?? [] }
            : null;
        }
        if (c.type === "finish" || c.type === "abort") sendStatus();
        // timeout/abort giữa stream cũng phải ra mã lỗi, không chỉ kết thúc lặng lẽ.
        writer.write(
          (c.type === "abort" ? { type: "error", errorText: "llm_dropped" } : c) as never,
        );
      }
      sendStatus();
    },
  });
}
