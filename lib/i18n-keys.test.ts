import { expect, it } from "vitest";
import en from "../messages/en.json";
import vi from "../messages/vi.json";

const keys = (o: object, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" && v ? keys(v, `${p}${k}.`) : [`${p}${k}`],
  );

it("vi and en have identical keys", () => {
  expect(keys(en).sort()).toEqual(keys(vi).sort());
});
