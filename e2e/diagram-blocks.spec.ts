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

test("the blocks diagram adds a step to a command, and the command runs", async ({
  loggedIn,
  isMobile,
}) => {
  const file = accountFile(
    "blocks/commands.lisp",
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
  await openFileFromStart(loggedIn, "blocks/commands.lisp");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await keyRow(loggedIn).locator('[data-command="diagram-cycle-style"]').click();
  await expect(diagram(loggedIn)).toHaveAttribute("data-style", "blocks");

  const greet = definitionNamed(loggedIn, "greet");
  const greetSteps = greet.getByTestId("step");
  await expect(greetSteps).toHaveCount(1);
  await greet.getByTestId("add-step").last().click();
  await answer(loggedIn, '(message "added by the walk")');
  await expect(greetSteps).toHaveCount(2);
  if (isMobile) await expectNoSidewaysScroll(diagram(loggedIn));

  await greet.getByTestId("run-definition").click();
  await expect(loggedIn.getByTestId("echo-area")).toHaveText("added by the walk");
  await scrollToTop(greetSteps.filter({ hasText: "added by the walk" }));
  await screenshot(loggedIn, "diagram-blocks");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(linesOnScreen(loggedIn)).toHaveText(linesAfterTheWalk);

  await keyRow(loggedIn).locator('[data-command="save-buffer"]').click();
  await expect(loggedIn.getByLabel("modified")).toBeHidden();
  expect(readFileSync(file, "utf8")).toBe(linesAfterTheWalk.join("\n"));

  await loggedIn.reload();

  await expect(bufferName(loggedIn)).toContainText("commands.lisp");
  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(diagram(loggedIn)).toHaveAttribute("data-style", "blocks");
  await expect(greetSteps).toHaveCount(2);
});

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
