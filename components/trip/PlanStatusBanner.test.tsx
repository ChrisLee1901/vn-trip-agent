// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi as vitest } from "vitest";
import { scheduleItinerary } from "@/lib/trip/schedule";
import type { Itinerary } from "@/lib/trip/schema";
import type { Violation } from "@/lib/trip/validate";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { PlanStatusBanner } from "./PlanStatusBanner";

const show = (
  props: Partial<React.ComponentProps<typeof PlanStatusBanner>> & {
    status: "valid" | "best_effort" | "infeasible";
  },
  locale: "vi" | "en" = "vi",
) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi : en}>
      <PlanStatusBanner violations={[]} itinerary={null} onAsk={() => {}} {...props} />
    </NextIntlClientProvider>,
  );
const norm = () => (document.body.textContent ?? "").replace(/\s/g, " ");

const hn = (date: string): Itinerary => ({
  title: "HN",
  startDate: date,
  travelers: 1,
  budgetVnd: 1_000_000,
  days: [{ date, destId: "ha-noi", items: [] }],
});
const closed = (): Violation => ({
  code: "CLOSED",
  severity: "error",
  dayIndex: 0,
  poiId: "ha-noi:lang-bac",
  message: "closed on weekday 1",
});

it("valid shows the stamp and no alert", () => {
  show({ status: "valid", itinerary: hn("2027-03-10") });
  expect(screen.getByText(vi.trip.checked)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("CLOSED on a closed weekday uses the weekday message; other days use the generic one", () => {
  show({ status: "best_effort", itinerary: hn("2027-03-08"), violations: [closed()] });
  expect(norm()).toContain("nghỉ vào thứ Hai");
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
  document.body.innerHTML = "";
  show({ status: "best_effort", itinerary: hn("2027-03-10"), violations: [closed()] });
  expect(norm()).not.toContain("nghỉ vào");
  expect(norm()).toContain("đã đóng cửa vào giờ đã xếp");
});

it("NO_HOLIDAY_DATA alone is an alert without the stamp", () => {
  show({
    status: "best_effort",
    itinerary: hn("2027-03-10"),
    violations: [{ code: "NO_HOLIDAY_DATA", severity: "warning", dayIndex: 0, message: "" }],
  });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(norm()).toContain(vi.violations.NO_HOLIDAY_DATA);
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
});

it("best_effort offers a fix button that asks Én", () => {
  const onAsk = vitest.fn();
  show({ status: "best_effort", itinerary: hn("2027-03-10"), violations: [closed()], onAsk });
  fireEvent.click(screen.getByRole("button", { name: vi.trip.fix }));
  expect(onAsk).toHaveBeenCalledWith(vi.trip.fixMessage);
});

it("infeasible shows the computed minimum cost against the budget, plus hints", () => {
  const { itinerary } = scheduleItinerary({
    title: "x",
    startDate: "2027-03-10",
    travelers: 2,
    budgetVnd: 100_000,
    days: [
      { destId: "ha-noi", poiIds: ["ha-noi:van-mieu"] },
      { destId: "ha-noi", poiIds: ["ha-noi:lang-bac"] },
      { destId: "sa-pa", poiIds: ["sa-pa:ban-cat-cat"] },
    ],
  });
  show({
    status: "infeasible",
    itinerary,
    violations: [{ code: "INFEASIBLE_BUDGET", severity: "error", dayIndex: 0, message: "" }],
  });
  expect(norm()).toContain("460.000 ₫");
  expect(norm()).toContain("100.000 ₫");
  expect(norm()).toContain(vi.trip.infeasibleHints);
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
});

it("no itinerary: explains, offers retry, never a stamp", () => {
  const onAsk = vitest.fn();
  show({ status: "best_effort", itinerary: null, onAsk });
  expect(screen.getByText(vi.trip.noItinerary)).toBeTruthy();
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: vi.trip.retry }));
  expect(onAsk).toHaveBeenCalledWith(vi.trip.retryMessage);
});

it.each(["vi", "en"] as const)("no raw keys in the DOM for every violation code (%s)", (l) => {
  const codes = Object.keys(vi.violations).filter((c) => c !== "CLOSED_weekday");
  const vs = codes.map((code) => ({
    code,
    severity: "error",
    dayIndex: 0,
    poiId: code === "UNKNOWN_POI" ? "ha-noi:khong-co" : "ha-noi:van-mieu",
    message: "",
  })) as Violation[];
  show({ status: "best_effort", itinerary: hn("2027-03-10"), violations: vs }, l);
  expect(document.body.textContent).not.toMatch(/violations\.|trip\./);
  expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(codes.length - 1);
});
