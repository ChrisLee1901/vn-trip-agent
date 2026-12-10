// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, expect, it, vi as vitest } from "vitest";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";

const chat = vitest.hoisted(() => ({
  current: {} as Record<string, unknown>,
  calls: [] as { id?: string; transport?: unknown }[],
}));
vitest.mock("@ai-sdk/react", () => ({
  useChat: (o: { id?: string; transport?: unknown }) => {
    chat.calls.push(o);
    return chat.current;
  },
}));

import { Chat } from "./Chat";

const sendMessage = vitest.fn();
const setMessages = vitest.fn();
const base = () => ({
  messages: [],
  status: "ready",
  error: undefined,
  sendMessage,
  setMessages,
  clearError: vitest.fn(),
  stop: vitest.fn(),
});
const assistant = (...parts: object[]) => ({ id: "a1", role: "assistant", parts });

const mount = (locale: "vi" | "en" = "vi") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi : en}>
      <Chat locale={locale} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  sendMessage.mockReset();
  setMessages.mockReset();
  chat.calls.length = 0;
  vitest.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vitest.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  vitest.stubGlobal(
    "fetch",
    vitest.fn(async () => Response.json({ llm: { online: true, model: "qwen" }, live: true })),
  );
});

it("shows Tiếp tục only when the last message has data-continue; click sends once in the same chat", async () => {
  chat.current = {
    ...base(),
    messages: [assistant({ type: "data-continue", data: { chatId: "x" } })],
  };
  mount();
  const btn = await screen.findByRole("button", { name: "Tiếp tục" });
  fireEvent.click(btn);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(sendMessage.mock.calls[0][0]).toEqual({ text: vi.chat.continueMessage });
  expect(new Set(chat.calls.map((c) => c.id)).size).toBe(1);
});

it("no continue button without the part", async () => {
  chat.current = { ...base(), messages: [assistant({ type: "text", text: "hi" })] };
  mount();
  await screen.findByText(vi.status.awake.replace("{model}", "qwen"));
  expect(screen.queryByRole("button", { name: "Tiếp tục" })).toBeNull();
});

it("continue is translated in en", async () => {
  chat.current = {
    ...base(),
    messages: [assistant({ type: "data-continue", data: { chatId: "x" } })],
  };
  mount("en");
  expect(await screen.findByRole("button", { name: "Continue" })).toBeTruthy();
});

it.each([
  ["llm_dropped", "llm_dropped"],
  ["something_weird", "llm_dropped"],
  [JSON.stringify({ error: "rate_limited" }), "rate_limited"],
])("error %s shows errors.%s and the sample button, never the raw code", async (msg, key) => {
  chat.current = { ...base(), status: "error", error: new Error(msg) };
  mount();
  const text = vi.errors[key as keyof typeof vi.errors];
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByText(msg)).toBeNull();
  expect(screen.getByRole("button", { name: "Xem chuyến mẫu" })).toBeTruthy();
  expect(screen.getByTestId("mascot")).toHaveAttribute("data-state", "error");
  expect(screen.queryByRole("status")).toBeNull();
});

it("suggestions send the prompt when live", async () => {
  chat.current = base();
  mount();
  const first = await screen.findByRole("button", { name: vi.home.s1 });
  await waitFor(() => expect(first).toBeEnabled());
  fireEvent.click(first);
  expect(sendMessage).toHaveBeenCalledWith({ text: vi.home.s1 });
});

it("suggestions are disabled and the reason is visible when the model is offline", async () => {
  vitest.stubGlobal(
    "fetch",
    vitest.fn(async () => Response.json({ llm: { online: false }, live: false })),
  );
  chat.current = base();
  mount();
  expect(await screen.findByText(vi.chat.locked)).toBeTruthy();
  expect(screen.getByRole("button", { name: vi.home.s1 })).toBeDisabled();
});

it("sample button starts the demo replay", async () => {
  chat.current = { ...base(), status: "error", error: new Error("llm_dropped") };
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Xem chuyến mẫu" }));
  await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
  expect(setMessages).toHaveBeenCalledWith([]);
});

import { validItinerary } from "@/lib/trip/fixtures";

const submitPart = (itinerary: object | undefined = validItinerary()) => ({
  type: "tool-submit_itinerary",
  toolCallId: "s1",
  state: "output-available",
  input: {},
  output: { ok: true, violations: [], totalCostVnd: 1, itinerary, estimatedPoiIds: [] },
});
const planStatus = (status: string, violations: object[] = []) => ({
  type: "data-plan-status",
  data: { status, violations, estimatedPoiIds: [] },
});

it("success mascot and the checked stamp come only from data-plan-status valid", async () => {
  chat.current = { ...base(), messages: [assistant(submitPart(), planStatus("best_effort"))] };
  const { unmount } = mount();
  await screen.findByTestId("itinerary-card");
  expect(screen.getByTestId("mascot")).not.toHaveAttribute("data-state", "success");
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
  expect(screen.getByRole("alert", { name: "" })).toBeTruthy();
  unmount();
  chat.current = { ...base(), messages: [assistant(submitPart(), planStatus("valid"))] };
  mount();
  await screen.findByText(vi.trip.checked);
  expect(screen.getByTestId("mascot")).toHaveAttribute("data-state", "success");
});

it("submit ok without a plan-status part is not success", async () => {
  chat.current = { ...base(), messages: [assistant(submitPart())] };
  mount();
  await screen.findByText(vi.status.awake.replace("{model}", "qwen"));
  expect(screen.getByTestId("mascot")).not.toHaveAttribute("data-state", "success");
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
});

it("no itinerary + best_effort shows the retry card, no timeline", async () => {
  chat.current = { ...base(), messages: [assistant(planStatus("best_effort"))] };
  mount();
  fireEvent.click(await screen.findByRole("button", { name: vi.trip.retry }));
  expect(sendMessage).toHaveBeenCalledWith({ text: vi.trip.retryMessage });
  expect(screen.queryByTestId("timeline-item")).toBeNull();
});

it("model text is shown only when it passes lintSummary, else the template summary", async () => {
  const text = (s: string) => ({ type: "text", text: s });
  chat.current = {
    ...base(),
    messages: [assistant(submitPart(), planStatus("valid"), text("Vé 50k, ghé lúc 9:00"))],
  };
  const { unmount } = mount();
  await screen.findByTestId("itinerary-card");
  expect(document.body.textContent).not.toContain("50k");
  expect(screen.getByTestId("summary").textContent).toContain("Ngày 1");
  unmount();
  chat.current = {
    ...base(),
    messages: [assistant(submitPart(), planStatus("valid"), text("Hai ngày nhẹ nhàng quanh hồ"))],
  };
  mount();
  expect((await screen.findByTestId("summary")).textContent).toContain("nhẹ nhàng quanh hồ");
});

it("a finished replay does not hijack later live sends", async () => {
  chat.current = { ...base(), status: "error", error: new Error("llm_dropped") };
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Xem chuyến mẫu" }));
  const transport = chat.calls.at(-1)?.transport as {
    sendMessages: (o: object) => Promise<unknown>;
  };
  const fetchMock = vitest.fn(async () => new Response("", { status: 500 }));
  vitest.stubGlobal("fetch", fetchMock);
  const opts = { chatId: "c", messageId: undefined, messages: [], trigger: "submit-message" };
  await transport.sendMessages(opts).catch(() => {});
  await transport.sendMessages(opts).catch(() => {});
  const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
  expect(urls[0]).toContain("/api/replay/demo-da-lat");
  expect(urls[1]).toContain("/api/chat");
});

it("multi-turn: a newer submit never sits under an older turn's status", async () => {
  const turn1 = {
    id: "a1",
    role: "assistant",
    parts: [submitPart(), planStatus("valid")],
  };
  const turn2 = {
    id: "a2",
    role: "assistant",
    parts: [submitPart({ ...validItinerary(), title: "Turn two" })],
  };
  chat.current = {
    ...base(),
    status: "error",
    error: new Error("llm_dropped"),
    messages: [turn1, { id: "u2", role: "user", parts: [{ type: "text", text: "again" }] }, turn2],
  };
  mount();
  await screen.findByText(vi.errors.llm_dropped);
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
  expect(screen.queryByTestId("itinerary-card")).toBeNull();
  expect(screen.getByTestId("mascot")).not.toHaveAttribute("data-state", "success");
});

it("a model-written title with digits is replaced by the data title", async () => {
  chat.current = {
    ...base(),
    messages: [
      assistant(
        submitPart({ ...validItinerary(), title: "Đà Lạt chỉ 2.500.000đ" }),
        planStatus("valid"),
      ),
    ],
  };
  mount();
  const h = await screen.findByRole("heading", { level: 2 });
  expect(h.textContent).toBe("Đà Lạt · 2 ngày");
});

it("revert after replan hides the new plan's status banner and cost", async () => {
  const a = validItinerary();
  const b = { ...validItinerary(), title: "other" };
  chat.current = { ...base(), messages: [assistant(submitPart(a), planStatus("valid"))] };
  const { rerender } = mount();
  fireEvent.click(await screen.findByRole("button", { name: vi.chat.replan }));
  chat.current = { ...base(), messages: [assistant(submitPart(b), planStatus("valid"))] };
  rerender(
    <NextIntlClientProvider locale="vi" messages={vi}>
      <Chat locale="vi" />
    </NextIntlClientProvider>,
  );
  await screen.findByTestId("diff-view");
  expect(screen.getByText(vi.trip.checked)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: vi.diff.revert }));
  expect(screen.queryByText(vi.trip.checked)).toBeNull();
  expect(screen.queryByTestId("diff-view")).toBeNull();
  expect(screen.getAllByTestId("timeline-item").length).toBeGreaterThan(0);
});
