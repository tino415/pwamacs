import type { Locator, Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, screenshot, startScreen, test } from "./support";

test("a folder leads to a file, which is edited and saved", async ({ loggedIn }) => {
  const file = accountFile("notes/todo.txt", "buy milk\n");

  await startScreen(loggedIn).locator('[data-command="open-directory"]').click();
  await answer(loggedIn, `~/${folderOfThisWalk()}/notes/`);
  await expect(loggedIn.getByTestId("files-row")).toHaveCount(1);
  await screenshot(loggedIn, "files");

  await loggedIn.getByTestId("files-open").filter({ hasText: "todo.txt" }).click();
  await expect(textOf(loggedIn)).toHaveText("buy milk");
  await expect(bufferName(loggedIn)).toContainText("todo.txt");

  await textOf(loggedIn).click();
  await loggedIn.keyboard.press("Control+p");
  await loggedIn.keyboard.press("Control+a");
  await loggedIn.keyboard.type("call home, ");
  await expect(loggedIn.getByLabel("modified")).toBeVisible();
  await screenshot(loggedIn, "text");

  await keyRow(loggedIn).locator('[data-command="save-buffer"]').click();
  await expect(loggedIn.getByLabel("modified")).toBeHidden();
  expect(readFileSync(file, "utf8")).toBe("call home, buy milk\n");
});

test("a terminal runs a command", async ({ loggedIn }) => {
  await startScreen(loggedIn).locator('[data-command="terminal"]').click();
  await expect(bufferName(loggedIn)).toContainText("*terminal*");

  await typeInTerminal(loggedIn, "echo walk-$((6*7))");
  await expect(terminalText(loggedIn)).toContainText("walk-42");
  await screenshot(loggedIn, "terminal");
});

test("the diagram adds a step to a command, and the command runs", async ({ loggedIn }) => {
  const file = accountFile(
    "config/greet.lisp",
    '(defcommand greet ()\n  "Greet."\n  (message "hello"))\n',
  );
  await openFileFromStart(loggedIn, "config/greet.lisp");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  const steps = loggedIn.getByTestId("step");
  await expect(steps).toHaveCount(1);

  await loggedIn.getByTestId("add-step").last().click();
  await answer(loggedIn, '(message "added by the walk")');
  await expect(steps).toHaveCount(2);
  await screenshot(loggedIn, "diagram");

  await loggedIn.getByTestId("run-definition").click();
  await expect(loggedIn.getByTestId("echo-area")).toHaveText("added by the walk");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(loggedIn.getByTestId("text-view").locator(".cm-line")).toHaveText([
    "(defcommand greet ()",
    '  "Greet."',
    '  (message "hello")',
    '  (message "added by the walk"))',
    "",
  ]);

  await keyRow(loggedIn).locator('[data-command="save-buffer"]').click();
  await expect(loggedIn.getByLabel("modified")).toBeHidden();
  expect(readFileSync(file, "utf8")).toBe(
    '(defcommand greet ()\n  "Greet."\n  (message "hello")\n  (message "added by the walk"))\n',
  );
});

test("C-x C-f opens a file from the keyboard", async ({ loggedIn }) => {
  accountFile("keys/typed.txt", "opened by keys\n");
  await expect(startScreen(loggedIn)).toBeVisible();

  await loggedIn.keyboard.press("Control+x");
  await expect(loggedIn.getByTestId("prefix-sheet")).toBeVisible();
  await loggedIn.keyboard.press("Control+f");
  await expect(minibufferInput(loggedIn)).toBeFocused();
  await minibufferInput(loggedIn).fill(`~/${folderOfThisWalk()}/keys/typed.txt`);
  await loggedIn.keyboard.press("Enter");

  await expect(textOf(loggedIn)).toHaveText("opened by keys");
});

test("C-x C-f opens a file from the buttons", async ({ loggedIn }) => {
  accountFile("keys/tapped.txt", "opened by taps\n");
  await expect(startScreen(loggedIn)).toBeVisible();

  await keyRow(loggedIn).locator('[data-key="C-x"]').click();
  await screenshot(loggedIn, "prefix-sheet");
  await loggedIn.getByTestId("prefix-sheet").locator('[data-key="C-f"]').click();
  await answer(loggedIn, `~/${folderOfThisWalk()}/keys/tapped.txt`);

  await expect(textOf(loggedIn)).toHaveText("opened by taps");
});

test("a reload finds the terminal and the file again", async ({ loggedIn }) => {
  accountFile("kept/plan.txt", "still here\n");
  await openFileFromStart(loggedIn, "kept/plan.txt");
  await loggedIn.getByTestId("menu-button").click();
  await loggedIn.getByTestId("menu-sheet").locator('[data-command="terminal"]').click();
  await typeInTerminal(loggedIn, "echo kept-$((40+2))");
  await expect(terminalText(loggedIn)).toContainText("kept-42");

  await loggedIn.reload();

  await expect(bufferName(loggedIn)).toContainText("*terminal*");
  await expect(terminalText(loggedIn)).toContainText("kept-42");
  await bufferName(loggedIn).click();
  await loggedIn.getByRole("option").filter({ hasText: "plan.txt" }).click();
  await expect(textOf(loggedIn)).toHaveText("still here");
});

function folderOfThisWalk(): string {
  return `walk-${test.info().project.name}`;
}

function accountFile(path: string, text: string): string {
  const file = join(process.env.PWAMACS_E2E_ACCOUNT_HOME!, folderOfThisWalk(), path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

async function openFileFromStart(page: Page, path: string): Promise<void> {
  await startScreen(page).locator('[data-command="find-file"]').click();
  await answer(page, `~/${folderOfThisWalk()}/${path}`);
  await expect(bufferName(page)).toContainText(path.slice(path.lastIndexOf("/") + 1));
}

async function answer(page: Page, text: string): Promise<void> {
  await minibufferInput(page).fill(text);
  await page.getByTestId("minibuffer-accept").click();
  await expect(page.getByTestId("minibuffer")).toBeHidden();
}

async function typeInTerminal(page: Page, command: string): Promise<void> {
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

function minibufferInput(page: Page): Locator {
  return page.getByTestId("minibuffer-input");
}

function keyRow(page: Page): Locator {
  return page.getByTestId("key-row");
}

function bufferName(page: Page): Locator {
  return page.getByTestId("buffer-name");
}

function textOf(page: Page): Locator {
  return page.getByTestId("text-view").locator(".cm-content");
}

function terminalText(page: Page): Locator {
  return page.getByTestId("terminal-view").locator(".xterm-rows");
}
