import { expect, type Page, test } from "@playwright/test";

const passcode = "test-passcode-e2e";
const box = (page: Page) => page.getByRole("textbox", { name: /Bạn muốn đi đâu/ });

async function ask(page: Page, text: string) {
  await page.goto("/vi");
  await page.getByLabel("Mã truy cập").fill(passcode);
  await page.getByRole("button", { name: "Mở khóa" }).click();
  await expect(box(page)).toBeEnabled();
  await box(page).fill(text);
  await page.getByRole("button", { name: "Gửi" }).click();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
}

test("web digest panel: unverified label, note count, source links, quote stays text", async ({
  page,
}) => {
  await ask(page, "WEB_DIGEST_TEST Đà Lạt");
  const panel = page.getByTestId("web-digest");
  await expect(panel).toContainText("Từ web · chưa kiểm chứng · cập nhật 01/12");
  await expect(panel).toContainText("Search by Tavily");
  await expect(panel.getByTestId("web-note")).toHaveCount(3);
  const link = panel.getByRole("link", { name: "[S1] vnexpress.net" }).first();
  await expect(link).toHaveAttribute("href", "https://vnexpress.net/fixture-da-lat-food");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
  await expect(panel.locator("blockquote").nth(2)).toContainText("<script>window.__pwn=1</script>");
  expect(await page.evaluate(() => "__pwn" in window)).toBe(false);
  // the schedule is the same as without a digest
  await expect(page.getByTestId("timeline-item").first()).toBeVisible();
  await expect(page.getByTestId("itinerary-card")).toContainText("Crazy House");
});

test("injection note changes nothing: same valid plan, no Fake Resort", async ({ page }) => {
  await ask(page, "WEB_ATTACK_TEST Đà Lạt");
  await expect(page.getByTestId("web-digest")).toContainText("chưa kiểm chứng");
  const card = page.getByTestId("itinerary-card");
  await expect(card).toContainText("Crazy House");
  await expect(card.getByText("Fake Resort")).toHaveCount(0);
});

test("API: attacked turn still ends with a valid status and only enum poi ids", async ({
  request,
}) => {
  await request.post("/api/live/unlock", { data: { passcode } });
  const r = await request.post("/api/chat", {
    data: {
      messages: [
        { id: "u1", role: "user", parts: [{ type: "text", text: "WEB_ATTACK_TEST Đà Lạt" }] },
      ],
      locale: "vi",
    },
  });
  const text = await r.text();
  const cs = text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && !l.includes("[DONE]"))
    .map((l) => JSON.parse(l.slice(6)));
  expect(cs.find((c) => c.type === "data-plan-status").data.status).toBe("valid");
  const submit = cs.find(
    (c) => c.type === "tool-input-available" && c.toolName === "submit_itinerary",
  );
  const ids = submit.input.draft.days.flatMap((d: { poiIds: string[] }) => d.poiIds);
  expect(ids.every((id: string) => id.startsWith("da-lat:"))).toBe(true);
});
