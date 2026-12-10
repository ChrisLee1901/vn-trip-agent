import { normalize } from "../data/normalize";
import type { WebDigest, WebNote } from "./types";

// Law 7: the claim is written by the reader LLM and must not carry prices or clock times.
const PRICE_TIME =
  /[$₫€]|\d[\d.,]*\s*(k\b|đ|vnd|dong|usd|nghìn|ngàn|triệu|million|thousand)|\b\d{1,2}\s*(:|h)\s*\d{0,2}|\d\s*(am|pm|giờ)\b/iu;

/** Giữ note có sourceId thật và quote nguyên văn (sau normalize) nằm trong nguồn. */
export function verifyNotes(notes: WebNote[], sources: Map<string, string>): WebNote[] {
  const text = new Map([...sources].map(([id, t]) => [id, normalize(t)]));
  return notes.filter((n) => {
    const t = text.get(n.sourceId);
    const q = normalize(n.quote);
    // Quote quá ngắn ("Huế") khớp giữa từ hoặc ở bất cứ đâu, nên không chứng minh được gì.
    return (
      !PRICE_TIME.test(n.claim) &&
      t !== undefined &&
      q.length >= 20 &&
      q.split(" ").length >= 4 &&
      t.includes(q)
    );
  });
}

/** Xóa `[S#]` không có trong digest. */
export function verifyCitations(text: string, digest: Pick<WebDigest, "sources">): string {
  const ids = new Set(digest.sources.map((s) => s.id));
  return text.replace(/\[(S\d+)\]/g, (m, id) => (ids.has(id) ? m : ""));
}
