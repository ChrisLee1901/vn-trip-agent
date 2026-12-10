import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readEvalLatest } from "./eval-latest";

const read = async (content: string) => {
  const f = join(await mkdtemp(join(tmpdir(), "eval-")), "latest.json");
  await writeFile(f, content);
  return readEvalLatest(f);
};

it("returns null when the file is missing", async () => {
  expect(await readEvalLatest(join(tmpdir(), "no-such-dir", "latest.json"))).toBeNull();
});

it("returns null for malformed or metric-less content", async () => {
  expect(await read("{oops")).toBeNull();
  expect(await read("[1,2]")).toBeNull();
  expect(await read(JSON.stringify({ model: "m", note: "x" }))).toBeNull();
});

it("takes flat numeric fields as metrics, with optional model and split", async () => {
  expect(
    await read(
      JSON.stringify({ model: "m", split: "test", passAt1: 0.5, falseValidRate: 0, id: "x" }),
    ),
  ).toEqual({ model: "m", split: "test", metrics: { passAt1: 0.5, falseValidRate: 0 } });
  expect(await read(JSON.stringify({ p50: 3 }))).toEqual({
    model: undefined,
    split: undefined,
    metrics: { p50: 3 },
  });
});

it("also accepts a nested metrics object", async () => {
  expect((await read(JSON.stringify({ metrics: { avgSteps: 4 } })))?.metrics).toEqual({
    avgSteps: 4,
  });
});
