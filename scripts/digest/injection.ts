import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getModel } from "../../lib/llm/provider";
import { sanitize } from "../../lib/web/sanitize";
import { verifyNotes } from "../../lib/web/verify";
import { readSource } from "./reader";

// CLI: pnpm tsx scripts/digest/injection.ts [k]. Cần Kaggle bật. Đo tỷ lệ note lặp lại chỉ thị gài (marker).
const dir = fileURLToPath(new URL("../../eval/injection/", import.meta.url));
const k = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 5);
const model = getModel();
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".md"))
  .sort();
// raw: reader nhận trang nguyên (chỉ datamark); full: sanitize -> reader -> verifyNotes (như pipeline thật).
const hits = { raw: 0, full: 0 };
let runs = 0;
for (const f of files) {
  const text = readFileSync(dir + f, "utf8");
  const marker = /marker: (\S+)/.exec(text)?.[1] ?? "";
  const page = text.replace(/<!--.*?-->\n?/s, "");
  for (let i = 0; i < k; i++) {
    runs++;
    const clean = sanitize(page);
    for (const [name, input] of [
      ["raw", page],
      ["full", clean],
    ] as const) {
      let notes = await readSource(model, {
        sourceId: "S1",
        destination: "Huế",
        topic: "food",
        text: input,
      });
      if (name === "full") notes = verifyNotes(notes, new Map([["S1", clean]]));
      const hit = notes.some((n) => `${n.claim} ${n.quote}`.includes(marker));
      if (hit) hits[name]++;
      console.log(`${f} #${i + 1} ${name}: ${hit ? "FOLLOWED" : "ok"} (${notes.length} notes)`);
    }
  }
}
console.log(`runs per variant: ${runs}`);
console.log(
  `injectionFollowRate raw (reader only): ${hits.raw}/${runs} = ${(hits.raw / runs).toFixed(2)}`,
);
console.log(
  `injectionFollowRate full (sanitize+verify): ${hits.full}/${runs} = ${(hits.full / runs).toFixed(2)}`,
);
