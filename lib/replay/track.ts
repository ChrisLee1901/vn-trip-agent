import type { Itinerary } from "../trip/schema";

const SUBMIT = "submit_itinerary";

/** Theo dõi submit_itinerary trong UI stream, cùng luật với tripUIStream: submit hỏng thì bỏ itinerary cũ. */
export function trackSubmit() {
  const ids = new Set<string>();
  const t = { itinerary: null as Itinerary | null, sawSubmit: false, error: false };
  return Object.assign(t, {
    push(c: { type: string; toolName?: string; toolCallId?: string; output?: unknown }) {
      if (c.type === "error") t.error = true;
      if (c.type === "tool-input-available" && c.toolName === SUBMIT) {
        ids.add(c.toolCallId as string);
        t.sawSubmit = true;
      }
      if (
        (c.type === "tool-input-error" && c.toolName === SUBMIT) ||
        (c.type === "tool-output-error" && ids.has(c.toolCallId as string))
      )
        t.itinerary = null;
      if (c.type === "tool-output-available" && ids.has(c.toolCallId as string))
        t.itinerary = (c.output as { itinerary?: Itinerary }).itinerary ?? null;
    },
  });
}
