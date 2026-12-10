import { expect, test } from "@playwright/test";

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("mascot runs no animations", async ({ page }) => {
    await page.goto("/vi");
    const m = page.getByTestId("mascot");
    await expect(m).toHaveAttribute("aria-label", "Én đang tra cứu");
    await page.waitForTimeout(500);
    expect(await m.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  });
});
