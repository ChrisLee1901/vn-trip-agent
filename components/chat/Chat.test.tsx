// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, expect, it, vi as vitest } from "vitest";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";

const chat = vitest.hoisted(() => ({
  current: {} as Record<string, unknown>,
  calls: [] as { id?: string }[],
}));
vitest.mock("@ai-sdk/react", () => ({
  useChat: (o: { id?: string }) => {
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

it("sample button starts the demo replay", async () => {
  chat.current = { ...base(), status: "error", error: new Error("llm_dropped") };
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Xem chuyến mẫu" }));
  await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
  expect(setMessages).toHaveBeenCalledWith([]);
});
