import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createUIMessageStreamResponse } from "ai";
import { replayStream } from "@/lib/replay/stream";
import { RecordingSchema } from "@/lib/replay/types";

export const runtime = "nodejs";

const notFound = () =>
  Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

// Không live gate, không telemetry: replay là đường offline (luật 2).
// shortcut: phát lại data-plan-status đã ghi, không tính lại; ghi lại recording khi validator đổi luật.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // Chặn path traversal trước khi chạm filesystem.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return notFound();
  let rec: ReturnType<typeof RecordingSchema.parse>;
  try {
    rec = RecordingSchema.parse(
      JSON.parse(await readFile(join(process.cwd(), "data", "replays", `${id}.json`), "utf8")),
    );
  } catch {
    return notFound();
  }
  const s = Number(new URL(req.url).searchParams.get("speed"));
  const speed = Number.isFinite(s) && s > 0 ? Math.min(4, Math.max(1, s)) : 1;
  return createUIMessageStreamResponse({
    stream: replayStream(rec, speed),
    headers: { "Cache-Control": "no-store" },
  });
}
