// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi as vitest } from "vitest";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { LiveUnlock } from "./LiveUnlock";

const mount = (onUnlocked = () => {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <LiveUnlock onUnlocked={onUnlocked} />
    </NextIntlClientProvider>,
  );

it("a network error is not reported as llm_dropped", async () => {
  vitest.stubGlobal("fetch", vitest.fn().mockRejectedValue(new TypeError("fail")));
  mount();
  fireEvent.click(screen.getByRole("button", { name: en.unlock.submit }));
  expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.network);
  expect(en.errors.network).not.toBe(en.errors.llm_dropped);
  expect(vi.errors.network).toBeTruthy();
});

it("ignores a second submit while one is pending", async () => {
  let done: (r: Response) => void = () => {};
  const f = vitest.fn(() => new Promise<Response>((r) => (done = r)));
  vitest.stubGlobal("fetch", f);
  const onUnlocked = vitest.fn();
  mount(onUnlocked);
  const form = screen.getByRole("form");
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(f).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: en.unlock.submit })).toBeDisabled();
  done(Response.json({ ok: true }));
  await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
});
