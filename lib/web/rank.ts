import MiniSearch from "minisearch";
import { normalize } from "../data/normalize";

type Chunk = { sourceId: string; text: string; order: number };

/** BM25 (MiniSearch, bỏ dấu qua normalize) lấy top-k, rồi sắp lại theo thứ tự tài liệu. */
export function rankChunks(chunks: Chunk[], query: string, k = 20): Chunk[] {
  const ms = new MiniSearch<{ id: number; text: string }>({
    fields: ["text"],
    processTerm: (t) => normalize(t) || null,
    searchOptions: { combineWith: "OR" },
  });
  ms.addAll(chunks.map((c, id) => ({ id, text: c.text })));
  return ms
    .search(query)
    .slice(0, k)
    .map((r) => chunks[r.id as number])
    .sort((a, b) => a.order - b.order);
}
