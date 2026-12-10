import { expect, test } from "@playwright/test";

test("LLM offline: sleeping mascot, locked chat, replay still plays", async ({ page }) => {
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { llm: { online: false, model: null }, live: false } }),
  );
  // Faster than real time, still progressive.
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");

  await expect(page.getByTestId("status-badge")).toHaveAttribute("data-status", "asleep");
  await expect(page.getByTestId("status-badge")).toContainText("Bộ não đang ngủ");
  await expect(page.getByTestId("mascot")).toHaveAttribute("data-state", "sleeping");
  await expect(page.getByRole("textbox")).toBeDisabled();
  await expect(page.getByText("Ô chat đang khóa")).toBeVisible();

  const picks = page.getByTestId("replay-picker").getByRole("button");
  expect(await picks.count()).toBeGreaterThanOrEqual(1);
  await picks.first().click();

  await expect(page.getByTestId("tool-step").first()).toBeVisible();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
});
