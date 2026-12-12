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
import { getDestinations, resolveDestination } from "../data";
import { getModel } from "../llm/provider";
import { agentTelemetry } from "../telemetry";
import type { Itinerary, PlanStatus } from "../trip/schema";
import { todayVn } from "../trip/time";
import { finalizePlan, type Violation } from "../trip/validate";
import { elapsedOver, MASK_OPTS, maskOldToolResults } from "./context";
import { renderStateBlock, STATE_TAG, saveState, type TripState } from "./state";
import { makeWebDigest, tools } from "./tools";

const DIGEST_CALLS = 2;

type Timeout = Parameters<typeof ToolLoopAgent.prototype.stream>[0]["timeout"];

// Luật 2: stopWhen chỉ kiểm giữa các step, nên step treo phải bị cắt bởi timeout. totalMs < maxDuration (300 s).
const DEFAULT_TIMEOUT = { totalMs: 270_000, firstChunkMs: 120_000, chunkMs: 20_000, toolMs: 6_000 };
const SUBMIT = "submit_itinerary";
const TURN_MS = 240_000;
const SEEN_CAP = 80;

/** Trạng thái một lượt chat: state nạp từ store + đồng hồ + cờ dừng theo thời gian. */
export type Turn = {
  state: TripState;
  startedAt: number;
  now: () => number;
  timedOut: boolean;
  lastInputTokens?: number;
};
export const newTurn = (
  state: TripState,
  startedAt: number,
  now: () => number = Date.now,
): Turn => ({
  state,
  startedAt,
  now,
  timedOut: false,
});

const prompt = (name: string) =>
  readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), "utf8");

export type PlanStatusData = {
  status: PlanStatus;
  violations: Violation[];
  estimatedPoiIds: string[];
};
export type TripUIMessage = UIMessage<
  unknown,
  { "plan-status": PlanStatusData; continue: { chatId: string } },
  InferUITools<typeof tools>
>;

export function createTripAgent(opts: {
  mode: "plan" | "replan";
  itinerary?: Itinerary;
  locale: "vi" | "en";
  model?: LanguageModel;
  timeout?: Timeout;
  turn: Turn;
}) {
  const { turn } = opts;
  const replan = opts.mode === "replan" && opts.itinerary;
  const itin = opts.itinerary;
  const instructions = prompt(replan ? "replan_v2" : "plan_v5")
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
  // Một agent mỗi request: bộ đếm web_digest theo lượt nằm trong closure, schema tool không đổi.
  let digestCalls = 0;
  return new ToolLoopAgent({
    model: opts.model ?? getModel(),
    instructions,
    experimental_telemetry: agentTelemetry(),
    tools: { ...tools, web_digest: makeWebDigest(() => ++digestCalls <= DIGEST_CALLS) },
    stopWhen: [
      // đứng đầu để luôn được gọi: cờ này quyết định có ghi data-continue không.
      (o) => {
        turn.timedOut = elapsedOver(TURN_MS, turn.startedAt, turn.now)(o) as boolean;
        return turn.timedOut;
      },
      isStepCount(14),
      ({ steps }) =>
        !!steps
          .at(-1)
          ?.toolResults.some(
            (r) => r.toolName === SUBMIT && (r.output as { ok?: boolean }).ok === true,
          ),
    ],
    // Thứ tự: bỏ khối state cũ (override messages được mang sang step sau) → mask → state ở CUỐI.
    // System prompt và tool schema không đổi để dùng lại prompt cache.
    prepareStep: ({ stepNumber, messages }) => {
      const kept = messages.filter(
        (m) =>
          !(m.role === "user" && typeof m.content === "string" && m.content.startsWith(STATE_TAG)),
      );
      return {
        messages: [
          ...maskOldToolResults(kept, MASK_OPTS, turn.lastInputTokens),
          { role: "user" as const, content: renderStateBlock(turn.state) },
        ],
        // llama-server bỏ qua toolChoice nên thu hẹp luôn tool; cost: trượt prompt cache ở các step cuối.
        ...(stepNumber >= 12
          ? { toolChoice: { type: "tool" as const, toolName: SUBMIT }, activeTools: [SUBMIT] }
          : {}),
      };
    },
    onStepEnd: async (step) => {
      turn.lastInputTokens = step.usage.inputTokens;
      absorb(turn.state, step);
      await saveState(turn.state);
    },
    timeout: opts.timeout ?? DEFAULT_TIMEOUT,
  });
}

type StepLike = {
  toolCalls: { toolCallId: string; toolName: string; input: unknown }[];
  toolResults: { toolCallId: string; toolName: string; output: unknown }[];
  content: { type: string; toolName?: string }[];
};

/** Ghi kết quả đầy đủ của step vào TripState (model chỉ thấy bản gọn). */
function absorb(s: TripState, step: StepLike) {
  // Submit hỏng (id bịa, timeout tool) không có toolResult mà là tool-error trong content:
  // bỏ draft/kết quả cũ để khối state không báo "ok" sai (false-valid = 0).
  if (step.content.some((c) => c.type === "tool-error" && c.toolName === SUBMIT)) {
    s.lastDraft = null;
    s.lastResult = null;
  }
  for (const r of step.toolResults) {
    const input = step.toolCalls.find((c) => c.toolCallId === r.toolCallId)?.input as never as {
      destination?: string;
      draft?: TripState["lastDraft"];
    };
    const o = r.output as Record<string, unknown>;
    if (r.toolName === "search_places" && Array.isArray(o.places)) {
      const dest = o.destId as string;
      if (!s.destIds.includes(dest)) s.destIds.push(dest);
      for (const p of o.places as { id: string }[])
        if (!s.seenPoiIds.includes(p.id)) s.seenPoiIds.push(p.id);
      s.seenPoiIds = s.seenPoiIds.slice(-SEEN_CAP);
    } else if (r.toolName === "get_weather" && Array.isArray(o.days)) {
      const id = resolveDestination(input?.destination ?? "")?.id;
      if (id) s.weather[id] = o.days as never;
    } else if (r.toolName === "web_digest" && Array.isArray(o.notes)) {
      const ref = {
        destId: o.destId as string,
        topic: o.topic as TripState["digestRefs"][number]["topic"],
      };
      if (!s.digestRefs.some((x) => x.destId === ref.destId && x.topic === ref.topic))
        s.digestRefs.push(ref);
    } else if (r.toolName === SUBMIT) {
      // output lỗi dạng {error} (không có violations) cũng xóa kết quả cũ.
      const ok = Array.isArray(o.violations);
      s.lastDraft = ok ? (input?.draft ?? null) : null;
      s.lastResult = ok
        ? {
            ok: o.ok as boolean,
            violations: o.violations as Violation[],
            totalCostVnd: o.totalCostVnd as number,
          }
        : null;
    }
  }
}

/** UI stream của agent + part `data-plan-status` do code tính từ lần submit cuối (false-valid = 0). */
export function tripUIStream(
  agent: ReturnType<typeof createTripAgent>,
  uiMessages: unknown[],
  abortSignal: AbortSignal | undefined,
  turn: Turn,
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
      let okSubmit = false;
      const sendStatus = () => {
        if (sent) return;
        sent = true;
        // Dừng vì hết giờ mà chưa có submit ok: client hiện nút "Tiếp tục", lượt sau nạp lại TripState.
        // Ghi cùng chỗ với plan-status, trước `finish`.
        if (turn.timedOut && !okSubmit)
          writer.write({ type: "data-continue", data: { chatId: turn.state.chatId } });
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
            ok?: boolean;
            violations?: Violation[];
            estimatedPoiIds?: string[];
          };
          okSubmit = (o as { ok?: boolean }).ok === true;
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
