// data/curated/holidays.yaml → data/holidays.json (sắp theo ngày, không trùng ngày). Nguồn ghi cạnh từng dòng YAML.
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { Holiday } from "../../lib/trip/schema.ts";

const hs = Holiday.array()
  .parse(parse(readFileSync("data/curated/holidays.yaml", "utf8")))
  .toSorted((a, b) => a.date.localeCompare(b.date));
for (const [i, h] of hs.entries())
  if (h.date === hs[i - 1]?.date) throw new Error(`duplicate holiday ${h.date}`);
writeFileSync("data/holidays.json", `${JSON.stringify(hs, null, 2)}\n`);
console.log(`wrote ${hs.length} holidays`);
