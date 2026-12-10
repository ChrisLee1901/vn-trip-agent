// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi as vitest } from "vitest";
import { validItinerary } from "@/lib/trip/fixtures";
import vi from "../../messages/vi.json";
import { DayTabs } from "./DayTabs";

vitest.mock("next/dynamic", () => ({ default: () => () => null }));

it("roving tabindex + arrow/Home/End keys move the selected tab", () => {
  const base = validItinerary();
  const itin = { ...base, days: [base.days[0], { ...base.days[0], date: "2099-01-01" }] };
  render(
    <NextIntlClientProvider locale="vi" messages={vi}>
      <DayTabs itinerary={itin} />
    </NextIntlClientProvider>,
  );
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map((x) => x.getAttribute("tabindex"))).toEqual(["0", "-1"]);
  expect(screen.getByRole("tabpanel")).toBeTruthy();
  fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  expect(tabs[1].getAttribute("tabindex")).toBe("0");
  fireEvent.keyDown(tabs[1], { key: "Home" });
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(tabs[0], { key: "End" });
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
});
