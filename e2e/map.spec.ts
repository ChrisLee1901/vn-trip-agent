import { expect, test } from "@playwright/test";

test("replay map: numbered markers per day, switch day", async ({ page }) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  // Regression: the bundled worker URL once resolved to the page itself, so tiles never drew.
  const workers: string[] = [];
  page.on("worker", (w) => workers.push(w.url()));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  const card = page.getByTestId("itinerary-card");
  await expect(card).toBeVisible({ timeout: 30_000 });

  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 15_000 });
  const markers = page.getByTestId("poi-marker");
  const ids1 = await markers.evaluateAll((e) => e.map((x) => x.getAttribute("data-poi-id")));
  const day1 = await card.locator("ol").first().locator("li").count();
  expect(day1).toBeGreaterThan(0);
  await expect(markers).toHaveCount(day1);
  await expect(markers.first()).toHaveText("1");

  const day2 = await card.locator("ol").nth(1).locator("li").count();
  await card.getByRole("tab", { name: "Ngày 2" }).click();
  await expect(card.getByRole("tab", { name: "Ngày 2" })).toHaveAttribute("aria-selected", "true");
  await expect(markers).toHaveCount(day2);
  await expect(markers.first()).not.toHaveAttribute("data-poi-id", ids1[0] as string);
  const ids2 = await markers.evaluateAll((e) => e.map((x) => x.getAttribute("data-poi-id")));
  expect(ids2.filter((i) => ids1.includes(i))).toEqual([]);
  await expect(page.getByText("OpenFreeMap").first()).toBeVisible();
  expect(workers.some((u) => /maplibre-gl-worker.*\.mjs$/.test(new URL(u).pathname))).toBe(true);
});

test("map: marker opens popup with name and cost, Escape closes it, fit button present", async ({
  page,
}) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 15_000 });

  const map = page.getByTestId("trip-map");
  await expect(map.getByRole("button", { name: "Xem cả lộ trình" })).toBeVisible();
  const marker = map.getByTestId("poi-marker").first();
  const label = (await marker.getAttribute("aria-label")) as string;
  await marker.focus();
  await page.keyboard.press("Enter");
  const popup = map.locator(".maplibregl-popup");
  await expect(popup).toBeVisible();
  await expect(popup).toContainText(label.replace(/^\d+\.\s*/, ""));
  await expect(popup).toContainText(/\d{2}:\d{2}–\d{2}:\d{2}/);
  await expect(popup).toContainText("₫");
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
});

test("map and timeline share selection", async ({ page }) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  const card = page.getByTestId("itinerary-card");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 15_000 });
  const map = page.getByTestId("trip-map");

  // marker -> timeline row
  await map.getByTestId("poi-marker").nth(1).click();
  const current = card.locator('[data-testid="timeline-item"][aria-current="true"]');
  await expect(current).toHaveCount(1);
  const marked = (await map.getByTestId("poi-marker").nth(1).getAttribute("aria-label")) as string;
  await expect(current).toContainText(marked.replace(/^\d+\.\s*/, ""));

  // timeline row on day 2 -> tab switch + popup
  const row = card.locator("ol").nth(1).locator("li").first();
  const btn = row.getByRole("button", { name: /^Xem trên bản đồ: / });
  const place = ((await btn.getAttribute("aria-label")) as string).replace(
    /^Xem trên bản đồ: /,
    "",
  );
  await btn.click();
  await expect(card.getByRole("tab", { name: "Ngày 2" })).toHaveAttribute("aria-selected", "true");
  await expect(map.locator(".maplibregl-popup")).toContainText(place);
  await expect(row).toHaveAttribute("aria-current", "true");

  // same row again clears
  await btn.click();
  await expect(map.locator(".maplibregl-popup")).toHaveCount(0);
  await expect(row).not.toHaveAttribute("aria-current", "true");
});

test("map: animation pause button toggles", async ({ page }) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  const map = page.getByTestId("trip-map");
  await expect(map).toBeVisible({ timeout: 30_000 });
  await map.getByRole("button", { name: "Tạm dừng hiệu ứng" }).click();
  await expect(map.getByRole("button", { name: "Chạy hiệu ứng" })).toBeVisible();
  await map.getByRole("button", { name: "Chạy hiệu ứng" }).click();
  await expect(map.getByRole("button", { name: "Tạm dừng hiệu ứng" })).toBeVisible();
});
