import { expect, test } from "@playwright/test";

// Each app state shows its own pose file. The SVGs animate themselves and carry their own
// prefers-reduced-motion rule, so the test checks the file, not computed transforms.
const poses = {
  idle: "fly",
  thinking: "think",
  tool: "think",
  success: "happy",
  error: "oops",
  sleeping: "sleep",
};

for (const [state, pose] of Object.entries(poses)) {
  test(`${state}: shows the ${pose} pose and the file loads`, async ({ page, request }) => {
    await page.goto(`/vi/dev/mascot?state=${state}`);
    const m = page.getByTestId("mascot");
    await expect(m).toHaveAttribute("data-state", state);
    await expect(m).toHaveAttribute("src", `/mascot/en-${pose}.svg`);
    expect((await request.get(`/mascot/en-${pose}.svg`)).ok()).toBe(true);
  });
}

test("every pose SVG switches its motion off under reduced motion", async ({ request }) => {
  for (const pose of new Set(Object.values(poses))) {
    const body = await (await request.get(`/mascot/en-${pose}.svg`)).text();
    expect(body, pose).toContain("prefers-reduced-motion");
  }
});
