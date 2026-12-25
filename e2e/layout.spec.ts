import type { Page } from "@playwright/test";
import { expect, screenshot, test } from "./support";

test.describe("the page fits the screen it is on", () => {
  test.skip(({ isMobile }) => !isMobile, "the phone's sizes");

  test("Log out stays on screen with the keyboard up, in landscape and with large text", async ({
    loggedIn,
  }) => {
    await loggedIn.setViewportSize({ width: 360, height: 380 });
    await expectMainScreenOnScreen(loggedIn);
    await screenshot(loggedIn, "layout-keyboard-up");

    await loggedIn.setViewportSize({ width: 800, height: 360 });
    await expectMainScreenOnScreen(loggedIn);
    await screenshot(loggedIn, "layout-landscape");

    await loggedIn.setViewportSize({ width: 360, height: 640 });
    await loggedIn.addStyleTag({ content: "html { font-size: 200%; }" });
    await expectMainScreenOnScreen(loggedIn);
    await screenshot(loggedIn, "layout-large-text");
  });
});

async function expectMainScreenOnScreen(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Log out" })).toBeInViewport({ ratio: 1 });
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
}
