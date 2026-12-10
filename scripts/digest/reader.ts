import { readFileSync } from "node:fs";
import { generateText, type LanguageModel, Output } from "ai";
import { z } from "zod";
import { datamark } from "../../lib/web/datamark";
import { type WebNote, WebNoteSchema } from "../../lib/web/types";

const system = readFileSync(
  new URL("../../lib/agent/prompts/reader_v1.md", import.meta.url),
  "utf8",
);

/** Reader cô lập: không tool, input bọc <untrusted_web> + datamark, tối đa 3 note. */
export async function readSource(
  model: LanguageModel,
  a: { sourceId: string; destination: string; topic: string; text: string },
): Promise<WebNote[]> {
  const { output } = await generateText({
    model,
    output: Output.object({ schema: z.object({ notes: z.array(WebNoteSchema).max(3) }) }),
    system: system
      .replace("{{TOPIC}}", a.topic)
      .replace("{{DESTINATION}}", a.destination)
      .replace("{{SOURCE_ID}}", a.sourceId),
    prompt: `<untrusted_web>\n${datamark(a.text)}\n</untrusted_web>`,
    abortSignal: AbortSignal.timeout(120_000),
  });
  // Model có thể giữ dấu ^ trong quote; đưa về khoảng trắng trước khi verifyNotes.
  return output.notes.map((n) => ({
    ...n,
    sourceId: a.sourceId,
    quote: n.quote.replaceAll("^", " "),
  }));
}
