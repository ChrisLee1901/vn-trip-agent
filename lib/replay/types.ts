import type { UIMessageChunk } from "ai";
import { z } from "zod";
import { Itinerary } from "../trip/schema";

export const RecordingSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  title: z.object({ vi: z.string(), en: z.string() }),
  model: z.string(),
  recordedAt: z.string(),
  prompt: z.string(),
  locale: z.enum(["vi", "en"]),
  // Chunk do chính stream của route chat sinh ra (đã có data-plan-status); không validate sâu từng loại.
  chunks: z.array(
    z.object({
      t: z.number().min(0),
      chunk: z.custom<UIMessageChunk>((c) => !!c && typeof c === "object" && "type" in c),
    }),
  ),
  itinerary: Itinerary.nullable(),
  metrics: z.object({
    steps: z.number(),
    toolCalls: z.number(),
    latencyMs: z.number(),
    inputTokens: z.number(),
    outputTokens: z.number(),
  }),
});
export type Recording = z.infer<typeof RecordingSchema>;
