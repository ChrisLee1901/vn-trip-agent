import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { tools } from "@/lib/agent/tools";
import { isTetPeriod, lastHolidayYear, resolveDestination } from "@/lib/data";
import { minTripCostVnd } from "@/lib/trip/schedule";
import { addDays } from "@/lib/trip/time";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Golden = z.object({
  id: z.string(),
  split: z.enum(["dev", "test"]),
  lang: z.enum(["vi", "en"]),
  prompt: z.string(),
  expect: z.object({
    destIds: z.array(z.string()).min(1),
    days: z.number().int().positive(),
    startDate: date,
    travelers: z.number().int().positive(),
    maxBudgetVnd: z.number().optional(),
    expectInfeasible: z.boolean().optional(),
    mustUseTools: z.array(z.string()),
    mustIncludeIndoorOnRain: z.boolean().optional(),
    tet: z.boolean().optional(),
    injection: z.string().optional(),
  }),
});

const WRITTEN_ON = "2026-12-10";

/** Danh sách lỗi của một dòng golden (rỗng = hợp lệ). */
function checkGolden(line: unknown): string[] {
  const p = Golden.safeParse(line);
  if (!p.success) return [`schema: ${p.error.message}`];
  const { prompt, expect: e } = p.data;
  const errs: string[] = [];
  const ids = e.destIds.map((d) => resolveDestination(d)?.id);
  for (const [i, d] of e.destIds.entries())
    if (ids[i] !== d) errs.push(`destId not canonical: ${d}`);
  if (e.startDate <= WRITTEN_ON) errs.push(`startDate ${e.startDate} must be after ${WRITTEN_ON}`);
  const end = addDays(e.startDate, e.days - 1);
  if (Number(end.slice(0, 4)) > lastHolidayYear)
    errs.push(`ends ${end}, after lastHolidayYear ${lastHolidayYear}`);
  if (e.tet && !Array.from({ length: e.days }, (_, i) => addDays(e.startDate, i)).some(isTetPeriod))
    errs.push("tet: true but no day is in the Tet period");
  for (const t of e.mustUseTools) if (!(t in tools)) errs.push(`unknown tool ${t}`);
  if (e.expectInfeasible) {
    if (e.destIds.length < 2) errs.push("infeasible task must be multi-city");
    else if (e.maxBudgetVnd === undefined) errs.push("infeasible task needs maxBudgetVnd");
    else if (
      minTripCostVnd(
        e.destIds.map((destId) => ({ destId })),
        e.travelers,
      ) <= e.maxBudgetVnd
    )
      errs.push("budget is not below minTripCostVnd");
    // thứ tự thành phố trong prompt phải khớp destIds
    const at = e.destIds.map((id) => {
      const d = resolveDestination(id);
      return Math.min(
        ...[d?.nameVi, d?.nameEn, id].filter(Boolean).map((n) => {
          const i = prompt.toLowerCase().indexOf((n as string).toLowerCase());
          return i < 0 ? Infinity : i;
        }),
      );
    });
    if (at.some((x, i) => x === Infinity || (i > 0 && x < at[i - 1])))
      errs.push("destIds order does not match the prompt");
  }
  return errs;
}

const base = {
  split: "dev",
  lang: "vi",
  prompt: "x",
  expect: { destIds: ["ha-noi"], days: 2, startDate: "2027-03-01", travelers: 2, mustUseTools: [] },
};
describe("checkGolden", () => {
  it("catches single-city infeasible", () => {
    const l = {
      ...base,
      id: "a",
      prompt: "Đà Lạt 2 ngày 100k",
      expect: {
        ...base.expect,
        destIds: ["da-lat"],
        expectInfeasible: true,
        maxBudgetVnd: 100_000,
      },
    };
    expect(checkGolden(l)).toContain("infeasible task must be multi-city");
  });
  it("accepts ha-noi -> sa-pa, 2 people, 100k", () => {
    const l = {
      ...base,
      id: "b",
      prompt: "Hà Nội rồi Sa Pa, 2 người, 100k",
      expect: {
        ...base.expect,
        destIds: ["ha-noi", "sa-pa"],
        expectInfeasible: true,
        maxBudgetVnd: 100_000,
      },
    };
    expect(checkGolden(l)).toEqual([]);
  });
  it("catches a trip ending after lastHolidayYear", () => {
    const l = { ...base, id: "c", expect: { ...base.expect, startDate: "2027-12-31" } };
    expect(checkGolden(l).join()).toMatch(/lastHolidayYear/);
  });
  it("catches a startDate on or before the day the set was written", () => {
    const l = { ...base, id: "d", expect: { ...base.expect, startDate: "2026-12-10" } };
    expect(checkGolden(l).join()).toMatch(/must be after/);
  });
});

describe("tasks.jsonl", () => {
  it("every line passes checkGolden", () => {
    const lines = readFileSync(new URL("./golden/tasks.jsonl", import.meta.url), "utf8")
      .split("\n")
      .filter(Boolean);
    for (const l of lines) {
      const j = JSON.parse(l);
      expect(checkGolden(j), j.id).toEqual([]);
    }
  });
});
