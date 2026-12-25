import { test as base, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { connectionStatus, expect, serverAnswers, test } from "./support";

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

base("the manifest makes pwamacs installable", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(href!)).json();

  expect(manifest).toMatchObject({
    name: "pwamacs",
    short_name: "pwamacs",
    description: "An Emacs-like editor for the phone",
    display: "standalone",
    start_url: "/",
    scope: "/",
  });
  expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/);
  expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/);
  const icons: ManifestIcon[] = manifest.icons;
  expect(icons.filter((icon) => icon.purpose === "maskable")).not.toHaveLength(0);
  for (const icon of icons) {
    const response = await page.request.get(icon.src);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()["content-type"]).toContain(icon.type);
    if (icon.type === "image/png") {
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngSize(await response.body()), icon.src).toEqual({ width, height });
    }
  }
  for (const size of ["192x192", "512x512"]) {
    expect(icons.map((icon) => icon.sizes)).toContain(size);
  }
});

test("offline, pwamacs opens from its service worker and offers a retry", async ({ loggedIn }) => {
  await controlledByServiceWorker(loggedIn);

  await loggedIn.context().setOffline(true);
  await loggedIn.reload();
  await expect(loggedIn.getByRole("heading", { level: 1 })).toHaveText("pwamacs");
  const unreachable = loggedIn.getByRole("status").filter({ hasText: "Cannot reach the server." });
  await expect(unreachable).toBeVisible();
  expect(await fetchOutcome(loggedIn, "/api/health")).toBe("failed");

  await loggedIn.context().setOffline(false);
  await unreachable.getByRole("button", { name: "Retry" }).click();
  await expect(connectionStatus(loggedIn)).toHaveText("Connected");
  await expect(serverAnswers(loggedIn)).toBeVisible();
  await expect(unreachable).toBeHidden();
  expect(await fetchOutcome(loggedIn, "/api/health")).toBe("answered");
});

test("a new version waits for Reload instead of reloading on its own", async ({ loggedIn }) => {
  await controlledByServiceWorker(loggedIn);
  await loggedIn.evaluate(() => Object.assign(window, { samePage: true }));

  nextBuildOfTheWorker();
  await loggedIn.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });

  const ready = loggedIn.getByRole("status").filter({ hasText: "A new version is ready." });
  await expect(ready).toBeVisible();
  expect(await loggedIn.evaluate(() => "samePage" in window)).toBe(true);

  const reloaded = loggedIn.waitForEvent("load");
  await ready.getByRole("button", { name: "Reload" }).click();
  await reloaded;
  expect(await loggedIn.evaluate(() => "samePage" in window)).toBe(false);
  await expect(connectionStatus(loggedIn)).toHaveText("Connected");
  await expect(ready).toBeHidden();
});

const builtWorker = "dist/web/sw.js";
let workerAsBuilt: string | undefined;

function nextBuildOfTheWorker(): void {
  workerAsBuilt = readFileSync(builtWorker, "utf8");
  writeFileSync(builtWorker, `${workerAsBuilt}\n// the next build\n`);
}

test.afterEach(() => {
  if (workerAsBuilt !== undefined) writeFileSync(builtWorker, workerAsBuilt);
  workerAsBuilt = undefined;
});

async function controlledByServiceWorker(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(connectionStatus(page)).toHaveText("Connected");
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

function fetchOutcome(page: Page, path: string): Promise<string> {
  return page.evaluate(
    (url) =>
      fetch(url, { cache: "no-store" }).then(
        () => "answered",
        () => "failed",
      ),
    path,
  );
}

function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
