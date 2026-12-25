import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  accountFile,
  answer,
  bufferName,
  definitionNamed,
  diagram,
  expectNoSidewaysScroll,
  keyRow,
  linesOnScreen,
  openFileFromStart,
  scrollToTop,
} from "./editor-steps";
import { expect, screenshot, test } from "./support";

test("the tree adds a step to a command, and the command runs", async ({ loggedIn, isMobile }) => {
  const file = accountFile(
    "tree/commands.lisp",
    [
      "(defcommand greet ()",
      '  "Greet."',
      '  (message "hello"))',
      "",
      "(defcommand test-here ()",
      '  "Save, then run the tests of this file\'s project."',
      "  (save-buffer)",
      "  (let ((root (project-root (buffer-file))))",
      "    (when (file-exists-p root)",
      '      (terminal-run (concat "cd " root " && pnpm test")))))',
      "",
    ].join("\n"),
  );
  await openFileFromStart(loggedIn, "tree/commands.lisp");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await keyRow(loggedIn).locator('[data-command="diagram-cycle-style"]').click();
  await keyRow(loggedIn).locator('[data-command="diagram-cycle-style"]').click();
  await expect(diagram(loggedIn)).toHaveAttribute("data-style", "tree");

  const steps = loggedIn.getByTestId("step");
  const letStep = steps.and(loggedIn.locator('[data-step="let"]'));
  await expect(steps).toHaveCount(5);
  await letStep.getByTestId("fold").click();
  await expect(steps).toHaveCount(3);
  await letStep.getByTestId("fold").click();
  await expect(steps).toHaveCount(5);

  await addStepAtEndOfFirstDefinition(loggedIn).click();
  await answer(loggedIn, '(message "added by the walk")');
  await expect(steps).toHaveCount(6);
  if (isMobile) await expectNoSidewaysScroll(diagram(loggedIn));

  await definitionNamed(loggedIn, "greet").getByTestId("run-definition").click();
  await expect(loggedIn.getByTestId("echo-area")).toHaveText("added by the walk");
  await scrollToTop(steps.filter({ hasText: "added by the walk" }));
  await screenshot(loggedIn, "diagram-tree");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(linesOnScreen(loggedIn)).toHaveText(linesAfterTheWalk);

  await keyRow(loggedIn).locator('[data-command="save-buffer"]').click();
  await expect(loggedIn.getByLabel("modified")).toBeHidden();
  expect(readFileSync(file, "utf8")).toBe(linesAfterTheWalk.join("\n"));

  await loggedIn.reload();

  await expect(bufferName(loggedIn)).toContainText("commands.lisp");
  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(diagram(loggedIn)).toHaveAttribute("data-style", "tree");
  await expect(steps).toHaveCount(6);
});

function addStepAtEndOfFirstDefinition(page: Page): Locator {
  return page.locator('[data-depth="1"]').getByTestId("add-step").first();
}

const linesAfterTheWalk = [
  "(defcommand greet ()",
  '  "Greet."',
  '  (message "hello")',
  '  (message "added by the walk"))',
  "",
  "(defcommand test-here ()",
  '  "Save, then run the tests of this file\'s project."',
  "  (save-buffer)",
  "  (let ((root (project-root (buffer-file))))",
  "    (when (file-exists-p root)",
  '      (terminal-run (concat "cd " root " && pnpm test")))))',
  "",
];
