import { expect, type Page, test } from "@playwright/test";

// Sample body (outer g) and wing (nested g) transforms over time.
async function sample(page: Page) {
  const out = new Set<string>();
  for (let i = 0; i < 6; i++) {
    out.add(
      await page.getByTestId("mascot").evaluate((svg) => {
        const g = svg.querySelectorAll("g");
        return [g[0], g[1]].map((n) => getComputedStyle(n).transform).join("|");
      }),
    );
    await page.waitForTimeout(70);
  }
  return out;
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  for (const state of ["tool", "thinking", "sleeping"]) {
    test(`${state}: no running animation, static transform`, async ({ page }) => {
      await page.goto(`/vi/dev/mascot?state=${state}`);
      const m = page.getByTestId("mascot");
      await expect(m).toHaveAttribute("data-state", state);
      await page.waitForTimeout(500);
      expect(
        await m.evaluate(
          (el) =>
            el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
        ),
      ).toBe(0);
      expect((await sample(page)).size).toBe(1);
    });
  }
});

test.describe("no preference", () => {
  test.use({ reducedMotion: "no-preference" });
  test("tool: transform changes over time (positive control)", async ({ page }) => {
    await page.goto("/vi/dev/mascot?state=tool");
    await expect(page.getByTestId("mascot")).toHaveAttribute("data-state", "tool");
    expect((await sample(page)).size).toBeGreaterThan(1);
  });
});
