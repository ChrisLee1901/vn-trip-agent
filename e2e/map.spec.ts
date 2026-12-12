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
