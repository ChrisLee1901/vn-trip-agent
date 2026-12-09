import { describe, expect, it } from "vitest";
import { getDestinations, resolveDestination } from "./index";
import { normalize } from "./normalize";

describe("normalize", () => {
  it("strips diacritics, đ and extra spaces", () => {
    expect(normalize("Đà  Lạt")).toBe("da lat");
    expect(normalize("  Hội An ")).toBe("hoi an");
  });
  it("handles NFD input", () => {
    expect(normalize("Hội An")).toBe("hoi an");
  });
});

describe("resolveDestination", () => {
  it.each([
    ["hoi an", "hoi-an"],
    ["Hội An, Quảng Nam", "hoi-an"],
    ["Quảng Nam", "hoi-an"],
    ["Đà Lạt", "da-lat"],
    ["Dalat", "da-lat"],
    ["Yên Bái", "sa-pa"],
    ["Sài Gòn", "ho-chi-minh"],
    ["TP HCM", "ho-chi-minh"],
    ["Đà Nẵng", "da-nang"],
  ])("%s -> %s", (q, id) => {
    expect(resolveDestination(q)?.id).toBe(id);
  });
  it("returns null for unknown", () => {
    expect(resolveDestination("Paris")).toBeNull();
    expect(resolveDestination("")).toBeNull();
  });
  it("has 10 destinations", () => {
    expect(getDestinations()).toHaveLength(10);
  });
});
