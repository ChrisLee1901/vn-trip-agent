import { describe, expect, it } from "vitest";
import { mascotStateFrom } from "./states";

const on = { llmOnline: true, chatStatus: "ready" } as const;

describe("mascotStateFrom", () => {
  it("offline -> sleeping", () =>
    expect(mascotStateFrom({ ...on, llmOnline: false })).toBe("sleeping"));
  it("submitted -> thinking", () =>
    expect(mascotStateFrom({ ...on, chatStatus: "submitted" })).toBe("thinking"));
  it("streaming + tool part -> tool", () =>
    expect(mascotStateFrom({ ...on, chatStatus: "streaming", lastPartType: "tool-search" })).toBe(
      "tool",
    ));
  it("streaming + text part -> thinking", () =>
    expect(mascotStateFrom({ ...on, chatStatus: "streaming", lastPartType: "text" })).toBe(
      "thinking",
    ));
  it("lastSubmitOk -> success", () =>
    expect(mascotStateFrom({ ...on, lastSubmitOk: true })).toBe("success"));
  it("error -> error", () => expect(mascotStateFrom({ ...on, chatStatus: "error" })).toBe("error"));
  it("ready -> idle", () => expect(mascotStateFrom(on)).toBe("idle"));

  it("offline beats error", () =>
    expect(mascotStateFrom({ llmOnline: false, chatStatus: "error" })).toBe("sleeping"));
  it("error beats lastSubmitOk", () =>
    expect(mascotStateFrom({ ...on, chatStatus: "error", lastSubmitOk: true })).toBe("error"));
  it("lastSubmitOk beats streaming", () =>
    expect(
      mascotStateFrom({
        ...on,
        chatStatus: "streaming",
        lastPartType: "tool-x",
        lastSubmitOk: true,
      }),
    ).toBe("success"));
});
