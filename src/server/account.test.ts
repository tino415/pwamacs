import { homedir } from "node:os";
import { expect, test } from "vitest";
import { currentAccount } from "./account";

test("the login shell is $SHELL", () => {
  expect(currentAccount({ SHELL: "/usr/bin/zsh" })).toEqual({
    home: homedir(),
    shell: "/usr/bin/zsh",
  });
});

test.each([{}, { SHELL: "" }])("without $SHELL the login shell is bash", (environment) => {
  expect(currentAccount(environment).shell).toBe("/bin/bash");
});
