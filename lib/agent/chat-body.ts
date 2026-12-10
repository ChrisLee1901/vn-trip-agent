import { z } from "zod";
import { getDestinations } from "../data";
import { Itinerary } from "../trip/schema";
import { validateItinerary } from "../trip/validate";

// Đo (chat-body.test): lịch sử "Tiếp tục" x2 lượt, 14 step, lịch tối đa 10 ngày x 8 POI ≈ 122 KB < 256 KB; Vercel cho 4,5 MB.
export const MAX_BODY = 256 * 1024;
const MAX_TITLE = 120;

// Chỉ nhận role user/assistant từ client: 'system' bị từ chối (không tiêm được instruction).
const Message = z.object({
  id: z.string().max(128).optional(),
  role: z.enum(["user", "assistant"]),
  // 256: tin nhắn assistant gửi lại khi "Tiếp tục" có step-start + tool-* + data-* của tới 14 step.
  parts: z.array(z.looseObject({ type: z.string() })).max(256),
});

const Body = z.object({
  id: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  messages: z.array(Message).min(1).max(40),
  mode: z.enum(["plan", "replan"]).default("plan"),
  itinerary: z.unknown().optional(),
  locale: z.enum(["vi", "en"]),
});

export type ChatBody = Omit<z.infer<typeof Body>, "itinerary"> & { itinerary?: Itinerary };

/** Parse body không tin cậy; trả null nếu sai (route trả 400 bad_request). */
export function parseChatBody(raw: string): ChatBody | null {
  if (!raw || Buffer.byteLength(raw) > MAX_BODY) return null;
  try {
    const { itinerary: rawIt, ...rest } = Body.parse(JSON.parse(raw));
    let itinerary: Itinerary | undefined;
    if (rawIt !== undefined) {
      itinerary = Itinerary.parse(rawIt);
      const ids = new Set(getDestinations().map((d) => d.id));
      // title và destId đi thẳng vào prompt replan: chặn dài/lạ.
      if (itinerary.title.length > MAX_TITLE) return null;
      if (itinerary.days.some((d) => !ids.has(d.destId))) return null;
      // Chạy lại validator: id lạ từ client không được vào prompt.
      if (validateItinerary(itinerary, {}).violations.some((v) => v.code === "UNKNOWN_POI"))
        return null;
    }
    if (rest.mode === "replan" && !itinerary) return null;
    return { ...rest, itinerary };
  } catch {
    return null;
  }
}
