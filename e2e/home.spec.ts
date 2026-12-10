import { expect, test } from "@playwright/test";

test("/ redirects to /vi with Vietnamese title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/vi$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Én: trợ lý lịch trình du lịch Việt Nam",
  );
});

test("/en shows English title", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Én: your Vietnam trip planner");
});

test("non-prefixed path goes through locale proxy", async ({ page }) => {
  await page.goto("/da-lat");
  await expect(page).toHaveURL(/\/vi\/da-lat$/);
});

test("about page shows eval pending and footer attribution", async ({ page }) => {
  await page.goto("/vi/about");
  await expect(page.getByTestId("eval-pending")).toBeVisible();
  await expect(page.getByRole("link", { name: "OpenFreeMap" })).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );
  await page.getByRole("link", { name: "EN", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/about$/);
});
