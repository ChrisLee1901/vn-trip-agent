// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi as vitest } from "vitest";
import { getPoi } from "@/lib/data";
import { validItinerary } from "@/lib/trip/fixtures";
import type { Itinerary } from "@/lib/trip/schema";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { CostCard } from "./CostCard";
import { lintSummary, renderSummary } from "./summary";
import { Timeline } from "./Timeline";

const wrap = (ui: React.ReactNode, locale: "vi" | "en" = "vi") => (
  <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi : en}>
    {ui}
  </NextIntlClientProvider>
);
const norm = (s: string | null) => (s ?? "").replace(/\s/g, " ");

const hanoi = (...ids: string[]): Itinerary => ({
  title: "HN",
  startDate: "2027-03-10",
  travelers: 1,
  budgetVnd: 1_000_000,
  days: [
    {
      date: "2027-03-10",
      destId: "ha-noi",
      items: ids.map((poiId, i) => ({
        poiId,
        start: `${9 + i * 2}:00`.padStart(5, "0"),
        durationMin: 60,
        costVnd: 50_000,
      })),
    },
  ],
});

it("renders one heading per day, every item, and prices in VND", () => {
  const it2 = validItinerary();
  render(wrap(<Timeline itinerary={it2} />));
  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
  expect(screen.getAllByTestId("timeline-item")).toHaveLength(6);
  expect(norm(document.body.textContent)).toContain("120.000 ₫");
});

it("OUTDOOR_RAIN marks the item with an icon and a warning tooltip", () => {
  const it2 = validItinerary();
  const poiId = it2.days[0].items[0].poiId;
  render(
    wrap(
      <Timeline
        itinerary={it2}
        violations={[
          { code: "OUTDOOR_RAIN", severity: "warning", dayIndex: 0, poiId, message: "x" },
        ]}
      />,
    ),
  );
  const w = screen.getByTestId("rain-warning");
  expect(w).toHaveAttribute("title", vi.trip.rainWarn);
  expect(screen.getAllByTestId("rain-warning")).toHaveLength(1);
});

it("estimated labels: only items in estimatedPoiIds get ≈", () => {
  const est = "ha-noi:bao-tang-my-thuat";
  const plain = "ha-noi:van-mieu";
  expect(getPoi(est)?.estimated.price).toBe(true);
  expect(getPoi(plain)?.estimated).toEqual({ hours: false, price: false });
  const it2 = hanoi(est, plain);
  const { unmount } = render(wrap(<Timeline itinerary={it2} estimatedPoiIds={[est]} />));
  const [a, b] = screen.getAllByTestId("timeline-item");
  expect(a.textContent).toContain("≈");
  expect(a.textContent).toContain(vi.trip.estimatedPrice);
  expect(b.textContent).not.toContain("≈");
  unmount();
  render(wrap(<Timeline itinerary={it2} estimatedPoiIds={[]} />));
  for (const el of screen.getAllByTestId("timeline-item"))
    expect(el.textContent).not.toContain("≈");
});

it("an empty day shows emptyDay and the dropped POI names (unknown ids as text)", () => {
  const it2 = hanoi("ha-noi:van-mieu");
  it2.days[0].items = [];
  render(
    wrap(
      <Timeline
        itinerary={it2}
        violations={[
          {
            code: "DAY_OVERFLOW",
            severity: "error",
            dayIndex: 0,
            poiId: "ha-noi:van-mieu",
            message: "",
          },
          {
            code: "UNKNOWN_POI",
            severity: "error",
            dayIndex: 0,
            poiId: "ha-noi:khong-co",
            message: "",
          },
        ]}
      />,
    ),
  );
  expect(screen.getByText(vi.trip.emptyDay)).toBeTruthy();
  const text = document.body.textContent ?? "";
  expect(text).toContain(getPoi("ha-noi:van-mieu")?.nameVi);
  expect(text).toContain("ha-noi:khong-co");
});

it("price links to provenance with a safe rel, leg shows a ticket link in a new tab", () => {
  const it2 = validItinerary();
  it2.days[1].legIn = {
    from: "ha-noi",
    mode: "train",
    departAt: "07:00",
    durationMin: 300,
    costVnd: 200_000,
  };
  render(wrap(<Timeline itinerary={it2} />));
  for (const a of document.querySelectorAll("a")) {
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.getAttribute("target")).toBe("_blank");
  }
  const real = screen.getByRole("link", { name: vi.trip.realPrice });
  expect(real.getAttribute("href")).toContain("dsvn");
});

it("CostCard says excl. food & lodging", () => {
  render(wrap(<CostCard total={1_000_000} budget={2_000_000} />, "en"));
  expect(screen.getByText(/excl\. food & lodging/)).toBeTruthy();
  expect(screen.queryByText(/USD/)).toBeNull();
  render(wrap(<CostCard total={1_000_000} budget={2_000_000} usd={40} />, "vi"));
  expect(screen.getByText(/chưa gồm ăn ở/)).toBeTruthy();
  expect(screen.getByText(/40 USD/)).toBeTruthy();
});

it("lintSummary rejects money, clock times and POIs outside the plan", () => {
  const it2 = validItinerary();
  expect(lintSummary("Ghé Chợ Đà Lạt lúc 9:00, vé 50k", it2)).toBe(false);
  expect(lintSummary("Vé 50.000 đ", it2)).toBe(false);
  expect(lintSummary("Ngày đầu nhẹ nhàng quanh hồ", it2)).toBe(true);
  expect(lintSummary("Nhớ ghé Văn Miếu nhé", it2)).toBe(false);
  expect(lintSummary("Nhớ ghé Crazy House nhé", it2)).toBe(true);
});

it("renderSummary builds from data, in both locales, with no prices or times", () => {
  const it2 = validItinerary();
  for (const l of ["vi", "en"] as const) {
    const lines = renderSummary(it2, l);
    expect(lines.length).toBeGreaterThanOrEqual(it2.days.length);
    expect(within(document.body).queryByText("x")).toBeNull();
    expect(lines.join(" ")).not.toMatch(/₫|\d:\d\d/);
  }
});

it.each([
  "Vé 50.000 cho hai người",
  "Khoảng 200 nghìn một người",
  "Tầm 2 tr thôi",
  "Hết 15 USD",
  "Vé $15",
  "Hai trăm ngàn đồng",
  "Đi lúc 9h sáng",
  "Khởi hành 9 giờ",
  "Dậy 8 am nhé",
  "Chỉ cần ba tiếng",
  "Nhớ ghé ho xuan huong nhé nhưng đừng quên van mieu",
])("lintSummary rejects %s", (text) => {
  expect(lintSummary(text, validItinerary())).toBe(false);
});

it("lintSummary folds diacritics when matching POIs outside the plan", () => {
  expect(lintSummary("nho ghe van mieu quoc tu giam", validItinerary())).toBe(false);
  expect(lintSummary("Ngày đầu nhẹ nhàng, nhớ mang áo ấm", validItinerary())).toBe(true);
});

it("renderTitle is data-only", async () => {
  const { renderTitle } = await import("./summary");
  expect(renderTitle(validItinerary(), "vi")).toBe("Đà Lạt · 2 ngày");
  expect(renderTitle(validItinerary(), "en")).toMatch(/· 2 days$/);
});

it("duplicate POIs render without duplicate keys", () => {
  const it2 = hanoi("ha-noi:van-mieu", "ha-noi:van-mieu");
  const spy = vitest.spyOn(console, "error").mockImplementation(() => {});
  render(wrap(<Timeline itinerary={it2} />));
  expect(spy.mock.calls.flat().join(" ")).not.toContain("same key");
  spy.mockRestore();
});
