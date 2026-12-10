import { expect, it } from "vitest";
import en from "../messages/en.json";
import vi from "../messages/vi.json";

const leaves = (o: object, p = ""): [string, unknown][] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" && v ? leaves(v, `${p}${k}.`) : [[`${p}${k}`, v] as [string, unknown]],
  );

it("vi and en have identical keys", () => {
  expect(
    leaves(en)
      .map(([k]) => k)
      .sort(),
  ).toEqual(
    leaves(vi)
      .map(([k]) => k)
      .sort(),
  );
});

it("no empty values", () => {
  for (const m of [en, vi])
    for (const [k, v] of leaves(m)) expect(typeof v === "string" && v.trim() !== "", k).toBe(true);
});
