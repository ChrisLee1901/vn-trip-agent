import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readEvalLatest } from "./eval-latest";

it("returns null when the file is missing", async () => {
  expect(await readEvalLatest(join(tmpdir(), "no-such-dir", "latest.json"))).toBeNull();
});

it("returns null for malformed content and the parsed result for valid content", async () => {
  const dir = await mkdtemp(join(tmpdir(), "eval-"));
  const f = join(dir, "latest.json");
  await writeFile(f, "{oops");
  expect(await readEvalLatest(f)).toBeNull();
  await writeFile(f, JSON.stringify({ model: "m", split: "test", metrics: { falseValid: 0 } }));
  expect(await readEvalLatest(f)).toEqual({
    model: "m",
    split: "test",
    metrics: { falseValid: 0 },
  });
});
