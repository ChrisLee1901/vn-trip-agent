import { expect, it } from "vitest";
import { trackSubmit } from "./track";

const it1 = { id: "x" } as never;
const feed = (cs: object[]) => {
  const t = trackSubmit();
  for (const c of cs) t.push(c as never);
  return t;
};
const call = (id: string) => ({
  type: "tool-input-available",
  toolName: "submit_itinerary",
  toolCallId: id,
});
const ok = (id: string) => ({
  type: "tool-output-available",
  toolCallId: id,
  output: { itinerary: it1 },
});

it("keeps itinerary from a successful submit", () => {
  const t = feed([call("a"), ok("a")]);
  expect(t.itinerary).toBe(it1);
  expect(t.sawSubmit).toBe(true);
  expect(t.error).toBe(false);
});
it("a later failed submit nulls the itinerary", () => {
  expect(
    feed([call("a"), ok("a"), call("b"), { type: "tool-output-error", toolCallId: "b" }]).itinerary,
  ).toBeNull();
  expect(
    feed([call("a"), ok("a"), { type: "tool-input-error", toolName: "submit_itinerary" }])
      .itinerary,
  ).toBeNull();
  expect(
    feed([
      call("a"),
      ok("a"),
      call("b"),
      { type: "tool-output-available", toolCallId: "b", output: { error: "x" } },
    ]).itinerary,
  ).toBeNull();
});
it("flags error chunks and missing submit", () => {
  expect(feed([{ type: "error", errorText: "llm_dropped" }]).error).toBe(true);
  expect(feed([{ type: "start-step" }]).sawSubmit).toBe(false);
});
