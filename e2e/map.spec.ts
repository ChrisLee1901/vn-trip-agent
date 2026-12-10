import { expect, test } from "@playwright/test";

test("replay map: numbered markers per day, switch day", async ({ page }) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  const card = page.getByTestId("itinerary-card");
  await expect(card).toBeVisible({ timeout: 30_000 });

  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 15_000 });
  const markers = page.getByTestId("poi-marker");
  const day1 = await card.locator("ol").first().locator("li").count();
  expect(day1).toBeGreaterThan(0);
  await expect(markers).toHaveCount(day1);
  await expect(markers.first()).toHaveText("1");

  const day2 = await card.locator("ol").nth(1).locator("li").count();
  await card.getByRole("tab", { name: "Ngày 2" }).click();
  await expect(markers).toHaveCount(day2);
  await expect(page.getByText("OpenFreeMap").first()).toBeVisible();
});
