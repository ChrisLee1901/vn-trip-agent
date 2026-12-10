import type { UIMessageChunk } from "ai";
import type { Recording } from "./types";

const MAX_GAP_MS = 1500;

/** Phát lại chunk đã ghi, giữ khoảng cách thời gian chia cho speed (mỗi khoảng tối đa 1500 ms). */
export function replayStream(rec: Recording, speed: number): ReadableStream<UIMessageChunk> {
  let i = 0;
  return new ReadableStream<UIMessageChunk>({
    async pull(ctrl) {
      const cur = rec.chunks[i];
      if (!cur) return ctrl.close();
      const gap = i === 0 ? 0 : Math.min((cur.t - (rec.chunks[i - 1]?.t ?? 0)) / speed, MAX_GAP_MS);
      if (gap > 0) await new Promise((ok) => setTimeout(ok, gap));
      i++;
      ctrl.enqueue(cur.chunk);
    },
  });
}
