// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { ToolStep } from "./ToolStep";

const weather = {
  type: "tool-get_weather",
  toolCallId: "c1",
  state: "output-available",
  input: { destination: "da-lat", startDate: "2026-12-20", days: 2 },
  output: { source: "climate", days: [] },
  // biome-ignore lint/suspicious/noExplicitAny: partial tool part for the test
} as any;

const show = (locale: "vi" | "en", part = weather) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi : en}>
      <ToolStep part={part} />
    </NextIntlClientProvider>,
  );

it("climate source is labelled as a climate average (vi)", () => {
  show("vi");
  expect(screen.getByTestId("tool-step")).toHaveTextContent("khí hậu trung bình");
});

it("climate source is labelled as a climate average (en)", () => {
  show("en");
  expect(screen.getByTestId("tool-step")).toHaveTextContent("climate average");
});

it("forecast source is not labelled as climate", () => {
  show("en", { ...weather, output: { source: "forecast", days: [] } });
  expect(screen.getByTestId("tool-step")).not.toHaveTextContent("climate average");
});

it("running state shows the calling label; error output shows a translated failure", () => {
  show("vi", { ...weather, state: "input-available", output: undefined });
  expect(screen.getByTestId("tool-step")).toHaveTextContent("Đang gọi Xem thời tiết");
  show("vi", { ...weather, output: { error: "boom" } });
  expect(screen.getAllByTestId("tool-step")[1]).toHaveTextContent("Không lấy được kết quả");
});

it("unknown tool names show a fallback label, never the raw key", () => {
  show("vi", { ...weather, type: "tool-mystery_tool", output: {} });
  const el = screen.getByTestId("tool-step");
  expect(el).toHaveTextContent(vi.tool.unknown);
  expect(el).not.toHaveTextContent("mystery_tool");
});

it("currency numbers follow the active locale", () => {
  const conv = {
    type: "tool-convert_currency",
    toolCallId: "c2",
    state: "output-available",
    input: { amount: 1, from: "usd", to: "vnd" },
    output: { result: 25000, rate: 25000 },
    // biome-ignore lint/suspicious/noExplicitAny: partial tool part for the test
  } as any;
  const { unmount } = show("vi", conv);
  expect(screen.getByTestId("tool-step")).toHaveTextContent("25.000 VND");
  unmount();
  show("en", conv);
  expect(screen.getByTestId("tool-step")).toHaveTextContent("25,000 VND");
});
