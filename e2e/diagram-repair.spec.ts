import { readFileSync } from "node:fs";
import {
  accountPath,
  answer,
  definitionNamed,
  diagram,
  expectNoSidewaysScroll,
  keyRow,
  openFileFromStart,
} from "./editor-steps";
import { expect, screenshot, test } from "./support";

test("the diagram repairs an open bracket, starts a command and saves in a new folder", async ({
  loggedIn,
  isMobile,
}) => {
  await openFileFromStart(loggedIn, "new-folder/init.lisp");
  await loggedIn.getByTestId("text-input").click();
  await loggedIn.keyboard.type("(message ");
  const evalBuffer = keyRow(loggedIn).locator('[data-command="eval-buffer"]');
  await evalBuffer.click();
  const echo = loggedIn.getByTestId("echo-area");
  await expect(echo).toHaveText("init.lisp, line 1: Missing )");
  await loggedIn.getByTestId("text-input").press("Backspace");
  await expect(echo).toHaveText("");
  await evalBuffer.click();
  await expect(echo).toHaveText("init.lisp, line 1: Missing )");

  await keyRow(loggedIn).locator('[data-command="diagram-toggle"]').click();
  await expect(echo).toHaveText("");
  await expect(loggedIn.getByTestId("parse-error")).toContainText("Missing )");

  await loggedIn.getByTestId("new-command").click();
  await answer(loggedIn, "greet");
  await expect(definitionNamed(loggedIn, "greet")).toBeVisible();
  await expect(loggedIn.getByTestId("parse-error")).toBeVisible();
  if (isMobile) await expectNoSidewaysScroll(diagram(loggedIn));
  await screenshot(loggedIn, "diagram-repair");

  await loggedIn.getByTestId("close-brackets").click();
  await expect(loggedIn.getByTestId("parse-error")).toBeHidden();
  await definitionNamed(loggedIn, "greet").getByTestId("add-step").last().click();
  await answer(loggedIn, '(message "hello")');

  await keyRow(loggedIn).locator('[data-command="save-buffer"]').click();
  await expect(loggedIn.getByTestId("minibuffer")).toContainText("Make missing folder");
  await screenshot(loggedIn, "save-makes-folder");
  await answer(loggedIn, "y");
  await expect(loggedIn.getByLabel("modified")).toBeHidden();
  expect(readFileSync(accountPath("new-folder/init.lisp"), "utf8")).toBe(
    [
      "(message)",
      "",
      "(defcommand greet ()",
      '  "Describe what this command does."',
      '  (message "hello"))',
      "",
    ].join("\n"),
  );
});
