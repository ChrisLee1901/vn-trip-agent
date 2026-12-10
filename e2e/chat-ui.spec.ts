import { expect, type Page, test } from "@playwright/test";

const passcode = "test-passcode-e2e";

async function unlock(page: Page) {
  await page.goto("/vi");
  await page.getByLabel("Mã truy cập").fill(passcode);
  await page.getByRole("button", { name: "Mở khóa" }).click();
  await expect(page.getByRole("textbox", { name: /Bạn muốn đi đâu/ })).toBeEnabled();
}
const send = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: /Bạn muốn đi đâu/ }).fill(text);
  await page.getByRole("button", { name: "Gửi" }).click();
};

test("wrong passcode shows the translated error, right one opens chat", async ({ page }) => {
  await page.goto("/vi");
  await page.getByLabel("Mã truy cập").fill("sai-roi");
  await page.getByRole("button", { name: "Mở khóa" }).click();
  await expect(page.getByText("Mã truy cập không đúng.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Bạn muốn đi đâu/ })).toBeDisabled();
  await page.getByLabel("Mã truy cập").fill(passcode);
  await page.getByRole("button", { name: "Mở khóa" }).click();
  await expect(page.getByRole("textbox", { name: /Bạn muốn đi đâu/ })).toBeEnabled();
});

test("plans Đà Lạt: tool steps and itinerary card", async ({ page }) => {
  await unlock(page);
  await send(page, "Đà Lạt 2 ngày 3 triệu");
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
  expect(await page.getByTestId("tool-step").count()).toBeGreaterThanOrEqual(3);
});

test("LLM drop: spinner stops within 5 s, translated error, sample replay", async ({ page }) => {
  await page.route("**/api/replay/*", (r) => r.continue({ url: `${r.request().url()}?speed=4` }));
  await unlock(page);
  await send(page, "DROP_TEST Đà Lạt");
  await expect(page.getByText(/Kết nối tới mô hình bị ngắt/)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByTestId("mascot")).toHaveAttribute("data-state", "error");
  await page.getByRole("button", { name: "Xem chuyến mẫu" }).click();
  await expect(page.getByTestId("itinerary-card")).toBeVisible({ timeout: 30_000 });
});
