import { describe, expect, it } from "vitest";
import { addDays, ceil15, fromMin, todayVn, toMin, weekdayOf } from "./time";

describe("time", () => {
  it("converts hh:mm and minutes", () => {
    expect(toMin("13:15")).toBe(795);
    expect(fromMin(795)).toBe("13:15");
  });
  it("fromMin throws out of range", () => {
    expect(() => fromMin(1440)).toThrow();
    expect(() => fromMin(-1)).toThrow();
  });
  it("ceil15 rounds up to multiple of 15", () => {
    expect(ceil15(790)).toBe(795);
    expect(ceil15(795)).toBe(795);
  });
  it("date math is UTC based", () => {
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(weekdayOf("2027-02-06")).toBe(6);
    expect(weekdayOf("2027-03-08")).toBe(1);
  });
  it("todayVn uses UTC+7", () => {
    expect(todayVn(new Date("2026-12-10T18:30:00Z"))).toBe("2026-12-11");
  });
});
