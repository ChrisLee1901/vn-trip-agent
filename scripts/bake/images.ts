// Ảnh hotlink từ Wikimedia Commons → data/images.json (id điểm đến hoặc poiId → url + credit). Không tải ảnh về repo.
// Điểm đến: ảnh đại diện (free) của bài Wikipedia tiếng Anh; POI: Wikidata P18 khi YAML có `wikidata`. Bỏ qua khi không có ảnh hoặc thiếu tác giả/giấy phép.
// 1 req/s qua getJson, cache file scripts/bake/.cache/{pageimages,p18,commons}.json.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import destinations from "../../data/destinations.json" with { type: "json" };
import { cached, getJson } from "./http.ts";

type Image = {
  url: string;
  width: number;
  height: number;
  author: string;
  license: string;
  sourceUrl: string;
};
type Pages<P> = { query?: { pages?: Record<string, P> } };

// "Hue" trên enwiki là trang màu sắc; bài "Hội An" không có ảnh free → dùng bài phố cổ; bài "Ha Long" lấy ảnh bảo tàng → dùng bài vịnh.
const TITLE: Record<string, string> = {
  hue: "Huế",
  "hoi-an": "Hội An Ancient Town",
  "ha-long": "Hạ Long Bay",
};

/** Ảnh đại diện free của bài enwiki; không có thì P18 của item Wikidata gắn với bài. */
const pageImage = (title: string) =>
  cached("pageimages", title, async () => {
    const j = await getJson<Pages<{ pageimage?: string; pageprops?: { wikibase_item?: string } }>>(
      `https://en.wikipedia.org/w/api.php?action=query&prop=pageimages%7Cpageprops&piprop=name&ppprop=wikibase_item&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
    );
    const p = Object.values(j.query?.pages ?? {})[0];
    const qid = p?.pageprops?.wikibase_item;
    return p?.pageimage ?? (qid ? await p18(qid) : null);
  });

const p18 = (qid: string): Promise<string | null> =>
  cached("p18", qid, async () => {
    const j = await getJson<{
      claims?: { P18?: { mainsnak: { datavalue?: { value: string } } }[] };
    }>(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${qid}&property=P18&format=json`,
    );
    return j.claims?.P18?.[0]?.mainsnak.datavalue?.value ?? null;
  });

type Info = {
  thumburl: string;
  thumbwidth: number;
  thumbheight: number;
  descriptionurl: string;
  extmetadata?: Record<string, { value: string } | undefined>;
};
const commons = (file: string) =>
  cached("commons", file, async (): Promise<Image | null> => {
    const j = await getJson<Pages<{ imageinfo?: Info[] }>>(
      `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiurlwidth=1280&format=json&titles=${encodeURIComponent(`File:${file}`)}`,
    );
    const i = Object.values(j.query?.pages ?? {})[0]?.imageinfo?.[0];
    const text = (k: string) =>
      i?.extmetadata?.[k]?.value
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
    const author = text("Artist");
    const license = text("LicenseShortName");
    if (!i || !author || !license) return null;
    return {
      url: i.thumburl.split("?")[0], // bỏ tham số utm_* Commons gắn vào thumburl
      width: i.thumbwidth,
      height: i.thumbheight,
      author,
      license,
      sourceUrl: i.descriptionurl,
    };
  });

const out: Record<string, Image> = {};
const add = async (id: string, file: string | null) => {
  const img = file && (await commons(file.replaceAll("_", " ")));
  if (img) out[id] = img;
  else console.warn(`no image: ${id}`);
};

for (const d of destinations) await add(d.id, await pageImage(TITLE[d.id] ?? d.nameEn));
for (const f of readdirSync("data/curated/pois")
  .filter((f) => f.endsWith(".yaml"))
  .sort()) {
  const destId = f.replace(".yaml", "");
  const { pois } = parse(readFileSync(`data/curated/pois/${f}`, "utf8")) as {
    pois: { slug: string; wikidata?: string }[];
  };
  for (const p of pois) if (p.wikidata) await add(`${destId}:${p.slug}`, await p18(p.wikidata));
}
writeFileSync("data/images.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${Object.keys(out).length} images`);
