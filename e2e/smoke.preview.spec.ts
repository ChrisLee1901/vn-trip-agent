import { expect, test } from "@playwright/test";

test("home returns 200 and shows the mascot", async ({ page }) => {
  const res = await page.goto("/vi");
  expect(res?.status()).toBe(200);
  await expect(page.getByTestId("mascot").first()).toBeVisible();
});

test("replay demo reaches the itinerary card", async ({ page }) => {
  // Faster than real time, still progressive.
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 60_000 });
});

test("/runs lists at least 5 recordings", async ({ page }) => {
  await page.goto("/vi/runs");
  expect(await page.locator("main section").first().locator("li").count()).toBeGreaterThanOrEqual(
    5,
  );
});

test("/api/health returns JSON", async ({ request }) => {
  const r = await request.get("/api/health");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/json");
  expect(await r.json()).toHaveProperty("llm");
});
