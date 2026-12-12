import { expect, test } from "@playwright/test";

test("share from replay opens a read-only timeline; script title is text", async ({
  page,
  request,
}) => {
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await page.goto("/vi");
  await expect(page.getByTestId("status-badge")).toHaveAttribute("data-status", /.+/); // hydrated
  await page.getByTestId("replay-picker").getByRole("button").first().click();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
  const posted = page.waitForRequest(/\/api\/trips\?/);
  await page.getByRole("button", { name: "Chia sẻ" }).click();
  const body = (await posted).postDataJSON();
  const url = await page.getByTestId("share-url").inputValue();
  await page.goto(url);
  await expect(
    page
      .getByTestId("shared-trip")
      .getByText(/Crazy House/)
      .first(),
  ).toBeVisible();

  // Client title is replaced by the server template: hostile text never reaches the page.
  const title = "<script>window.__pwn=1</script>";
  const res = await request.post("/api/trips", { data: { ...body, title } });
  expect(res.status()).toBe(200);
  await page.goto((await res.json()).url);
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("script");
  expect(await page.evaluate(() => "__pwn" in window)).toBe(false);
});

test("POST /api/trips refuses a plan that is not valid", async ({ request }) => {
  const day = { destId: "da-lat", date: "2026-12-20", items: [], legIn: null };
  const bad = { title: "x", budgetVnd: 1, days: [day] };
  expect((await request.post("/api/trips", { data: bad })).status()).toBe(400);
});

test("unknown trip id is 404", async ({ page }) => {
  expect((await page.goto("/vi/trip/khongtontai"))?.status()).toBe(404);
});

test("POST /api/trips: 400 bad body, 413 oversize", async ({ request }) => {
  expect((await request.post("/api/trips", { data: { title: "x" } })).status()).toBe(400);
  expect(
    (await request.post("/api/trips", { data: { pad: "x".repeat(40 * 1024) } })).status(),
  ).toBe(413);
});
