import { expect, test } from "vitest";
import { holdsTheHomeFolder } from "./path-changes";

test.each([
  ["/", true],
  ["/home", true],
  ["/home/account", true],
  ["/home/account/notes", false],
  ["/home/accounting", false],
  ["/home/other", false],
  ["/tmp", false],
])("%s holds the home folder /home/account: %s", (path, expected) => {
  expect(holdsTheHomeFolder(path, "/home/account")).toBe(expected);
});
