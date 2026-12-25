import { describe, expect, test } from "vitest";
import { resolveRequestPath } from "./request-path";

const home = "/home/someone";

describe("accepted paths", () => {
  test.each([
    ["~", "/home/someone"],
    ["~/", "/home/someone"],
    ["~/notes/todo.org", "/home/someone/notes/todo.org"],
    ["~/a/../b", "/home/someone/b"],
    ["/etc/hosts", "/etc/hosts"],
    ["/var//log/./x/", "/var/log/x"],
    ["/", "/"],
  ])("%s resolves to %s", (text, resolved) => {
    expect(resolveRequestPath(text, home)).toBe(resolved);
  });
});

describe("refused paths", () => {
  test.each([
    ["a relative path", "notes/todo.org"],
    ["an empty path", ""],
    ["another user's home", "~other/file"],
    ["a dot path", "./file"],
    ["a NUL", "/etc/hosts\0.txt"],
  ])("%s is invalid-path", (_name, text) => {
    expect(() => resolveRequestPath(text, home)).toThrow(
      expect.objectContaining({ status: 400, code: "invalid-path" }),
    );
  });
});
