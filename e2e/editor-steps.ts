import type { Locator, Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, startScreen, test } from "./support";

export function accountFile(path: string, text: string): string {
  const file = accountPath(path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

export function accountPath(path: string): string {
  return join(process.env.PWAMACS_E2E_ACCOUNT_HOME!, folderOfThisWalk(), path);
}

export async function openFileFromStart(page: Page, path: string): Promise<void> {
  await startScreen(page).locator('[data-command="find-file"]').click();
  await answer(page, `~/${folderOfThisWalk()}/${path}`);
  await expect(bufferName(page)).toContainText(path.slice(path.lastIndexOf("/") + 1));
}

export async function answer(page: Page, text: string): Promise<void> {
  await minibufferInput(page).fill(text);
  await page.getByTestId("minibuffer-accept").click();
  await expect(page.getByTestId("minibuffer")).toBeHidden();
}

export async function expectNoSidewaysScroll(element: Locator): Promise<void> {
  const { scrollWidth, clientWidth } = await element.evaluate((shown) => ({
    scrollWidth: shown.scrollWidth,
    clientWidth: shown.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

export async function scrollToTop(element: Locator): Promise<void> {
  await element.evaluate((shown) => shown.scrollIntoView({ block: "start" }));
}

export function folderOfThisWalk(): string {
  return `walk-${test.info().project.name}`;
}

export function minibufferInput(page: Page): Locator {
  return page.getByTestId("minibuffer-input");
}

export function keyRow(page: Page): Locator {
  return page.getByTestId("key-row");
}

export function bufferName(page: Page): Locator {
  return page.getByTestId("buffer-name");
}

export function diagram(page: Page): Locator {
  return page.getByTestId("diagram");
}

export function linesOnScreen(page: Page): Locator {
  return page.getByTestId("text-view").locator(".cm-line");
}

export function definitionNamed(page: Page, name: string): Locator {
  return page.locator(`[data-testid="definition"][data-definition="${name}"]`);
}
