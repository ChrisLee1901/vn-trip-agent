export type MascotState = "idle" | "thinking" | "tool" | "success" | "error" | "sleeping";

export function mascotStateFrom(input: {
  llmOnline: boolean;
  chatStatus: "ready" | "submitted" | "streaming" | "error";
  lastPartType?: string;
  lastSubmitOk?: boolean;
}): MascotState {
  if (!input.llmOnline) return "sleeping";
  if (input.chatStatus === "error") return "error";
  if (input.lastSubmitOk) return "success";
  if (input.chatStatus === "submitted") return "thinking";
  if (input.chatStatus === "streaming") {
    return input.lastPartType?.startsWith("tool-") ? "tool" : "thinking";
  }
  return "idle";
}
