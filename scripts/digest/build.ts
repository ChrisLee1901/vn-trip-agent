import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { LanguageModel } from "ai";
import { getDestinations, resolveDestination } from "../../lib/data";
import { env } from "../../lib/env";
import { getModel } from "../../lib/llm/provider";
import { getRedis } from "../../lib/redis";
import { DIGEST_TTL_S, digestDir, digestKey, loadDigest } from "../../lib/web/digest-store";
import { rankChunks } from "../../lib/web/rank";
import { sanitize } from "../../lib/web/sanitize";
import {
  TOPICS,
  type Topic,
  WEB_ALLOWED_DOMAINS,
  type WebDigest,
  WebDigestSchema,
  type WebNote,
  type WebSource,
} from "../../lib/web/types";
import { verifyNotes } from "../../lib/web/verify";
import { readSource } from "./reader";
import { createTavily, type TavilyClient } from "./tavily";

const TOPIC_QUERY: Record<Topic, string> = {
  food: "ẩm thực món ngon đặc sản food",
  events: "lễ hội sự kiện festival events",
  tips: "kinh nghiệm mẹo du lịch travel tips",
  transport: "di chuyển phương tiện getting around transport",
};
const DAY_MS = 86_400_000;
const allowed = (host: string) =>
  WEB_ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));

type Deps = {
  tavily: TavilyClient;
  model: LanguageModel;
  redis?: ReturnType<typeof getRedis>;
  now?: () => Date;
  force?: boolean;
};

/** Một digest: cache còn hạn thì bỏ qua (null). Trả kèm số credit Tavily đã dùng. */
export async function buildDigest(
  destId: string,
  topic: Topic,
  { tavily, model, redis = null, now = () => new Date(), force }: Deps,
): Promise<{ digest: WebDigest | null; credits: number }> {
  const dest = resolveDestination(destId);
  if (!dest) throw new Error(`unknown destination ${destId}`);
  const cached = await loadDigest(dest.id, topic, redis);
  if (!force && cached && now().getTime() - Date.parse(cached.builtAt) < 7 * DAY_MS)
    return { digest: null, credits: 0 };

  const query = `${dest.nameVi} ${TOPIC_QUERY[topic]}`;
  const found = await tavily.search({ query, include_domains: WEB_ALLOWED_DOMAINS });
  // Kiểm lại hostname (không tin Tavily đã lọc), tối đa 2 kết quả/domain, 10 nguồn.
  const perDomain = new Map<string, number>();
  const picked: { url: string; title: string; domain: string }[] = [];
  for (const r of found.results) {
    let host: string;
    try {
      host = new URL(r.url).hostname;
    } catch {
      continue;
    }
    if (!allowed(host) || (perDomain.get(host) ?? 0) >= 2 || picked.length >= 10) continue;
    perDomain.set(host, (perDomain.get(host) ?? 0) + 1);
    picked.push({ url: r.url, title: r.title, domain: host });
  }
  let credits = 1;
  if (!picked.length) return { digest: null, credits };

  const ext = await tavily.extract({ urls: picked.map((p) => p.url), query });
  credits += Math.ceil(picked.length / 5);
  const fetchedAt = now().toISOString();
  const sources: WebSource[] = [];
  const chunks: { sourceId: string; text: string; order: number }[] = [];
  for (const p of picked) {
    const raw = ext.results.find((e) => e.url === p.url)?.raw_content;
    if (!raw) continue;
    const id = `S${sources.length + 1}`;
    sources.push({
      id,
      url: p.url,
      domain: p.domain,
      title: sanitize(p.title).slice(0, 200),
      fetchedAt,
    });
    for (const text of raw.split("[...]").map(sanitize).filter(Boolean))
      chunks.push({ sourceId: id, text, order: chunks.length });
  }
  // rankChunks nhận query tiếng Việt; chỉ ≤ 20 chunk đi tiếp vào reader.
  const top = rankChunks(chunks, query, 20);
  const texts = new Map<string, string>();
  for (const c of top) texts.set(c.sourceId, `${texts.get(c.sourceId) ?? ""} ${c.text}`.trim());

  const notes: WebNote[] = [];
  for (const [sourceId, text] of texts) {
    try {
      notes.push(
        ...verifyNotes(
          await readSource(model, { sourceId, destination: dest.nameVi, topic, text }),
          new Map([[sourceId, text]]),
        ),
      );
    } catch (e) {
      console.warn(`reader ${sourceId} failed:`, e instanceof Error ? e.message : e);
    }
  }
  const used = new Set(notes.slice(0, 12).map((n) => n.sourceId));
  const digest = WebDigestSchema.parse({
    destId: dest.id,
    topic,
    builtAt: fetchedAt,
    model: env.LLM_MODEL,
    sources: sources.filter((s) => used.has(s.id)),
    notes: notes.slice(0, 12),
  });
  return { digest, credits };
}

export async function saveDigest(d: WebDigest, redis = getRedis(), dir = digestDir()) {
  await redis?.set(digestKey(d.destId, d.topic), JSON.stringify(d), { ex: DIGEST_TTL_S });
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${d.destId}-${d.topic}.json`), `${JSON.stringify(d, null, 2)}\n`);
}

// CLI: pnpm digest -- --dest hue --topic food | --all [--force]. Cần TAVILY_API_KEY và Kaggle bật.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({
    options: {
      dest: { type: "string" },
      topic: { type: "string" },
      all: { type: "boolean" },
      force: { type: "boolean" },
    },
    args: process.argv.slice(2).filter((x) => x !== "--"),
  });
  if (!env.TAVILY_API_KEY) throw new Error("TAVILY_API_KEY missing (.env.local)");
  const jobs = a.all
    ? getDestinations().flatMap((d) => TOPICS.map((t) => [d.id, t] as const))
    : a.dest && TOPICS.includes(a.topic as Topic)
      ? [[a.dest, a.topic as Topic] as const]
      : null;
  if (!jobs)
    throw new Error(
      "usage: pnpm digest -- --dest <id> --topic <food|events|tips|transport> | --all",
    );
  const deps = { tavily: createTavily(env.TAVILY_API_KEY), model: getModel(), force: a.force };
  let total = 0;
  for (const [d, t] of jobs) {
    const { digest, credits } = await buildDigest(d, t, { ...deps, redis: getRedis() });
    total += credits;
    if (digest) await saveDigest(digest);
    console.log(
      `${d}/${t}: ${digest ? `${digest.notes.length} notes` : "skipped"}, ${credits} credits`,
    );
  }
  console.log(`credits used: ${total}`);
}
