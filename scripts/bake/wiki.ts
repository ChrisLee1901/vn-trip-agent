// Wikidata (toạ độ P625 để đối chiếu, sitelink Wikivoyage) và Wikivoyage (trang điểm đến) qua MediaWiki API.
// ≤ 200 req/phút: 300 ms giữa các request chưa có trong cache.
import { cached, getJson } from "./http.ts";

type Entity = {
  claims?: {
    P625?: { mainsnak: { datavalue?: { value: { latitude: number; longitude: number } } } }[];
  };
  sitelinks?: { enwikivoyage?: { title: string } };
};
export type WikidataInfo = { lat?: number; lon?: number; wikivoyage?: string };

export function wikidata(qid: string): Promise<WikidataInfo> {
  return cached("wikidata", qid, async () => {
    const j = await getJson<{ entities: Record<string, Entity> }>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims%7Csitelinks&sitefilter=enwikivoyage&format=json`,
      300,
    );
    const e = j.entities[qid];
    const c = e?.claims?.P625?.[0]?.mainsnak.datavalue?.value;
    return {
      lat: c && Number(c.latitude.toFixed(5)),
      lon: c && Number(c.longitude.toFixed(5)),
      wikivoyage: e?.sitelinks?.enwikivoyage?.title,
    };
  });
}

export function wikivoyageUrl(title: string): string {
  return `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
}

/** Trả URL trang Wikivoyage (tiếng Anh) sau khi kiểm trang tồn tại; throw nếu không có. */
export async function wikivoyagePage(title: string): Promise<string> {
  const exists = await cached("wikivoyage", title, async () => {
    const j = await getJson<{ query: { pages: Record<string, { missing?: string }> } }>(
      `https://en.wikivoyage.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&format=json`,
      300,
    );
    return !Object.values(j.query.pages).some((p) => "missing" in p);
  });
  if (!exists) throw new Error(`Wikivoyage page missing: ${title}`);
  return wikivoyageUrl(title);
}
