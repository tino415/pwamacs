import { lstat, mkdir, mkdtemp, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { deletePath, holdsTheHomeFolder, renamePath } from "./path-changes";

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

describe("with symbolic links", () => {
  let root: string;
  let home: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pwamacs-path-changes-"));
    home = join(root, "home", "account");
    await mkdir(home, { recursive: true });
    await symlink(root, join(root, "alias"));
  });

  afterEach(() => rm(root, { recursive: true, force: true }));

  test("a delete that reaches the home folder through a linked parent is refused", async () => {
    await expect(deletePath(join(root, "alias", "home"), true, home)).rejects.toMatchObject({
      code: "invalid-path",
    });
    expect((await stat(home)).isDirectory()).toBe(true);
  });

  test("a rename that reaches the home folder through a linked parent is refused", async () => {
    await expect(
      renamePath(join(root, "alias", "home"), join(root, "moved"), home),
    ).rejects.toMatchObject({ code: "invalid-path" });
    expect((await stat(home)).isDirectory()).toBe(true);
  });

  test("a home folder given through a link is still kept", async () => {
    await expect(
      deletePath(join(root, "home"), true, join(root, "alias", "home", "account")),
    ).rejects.toMatchObject({ code: "invalid-path" });
    expect((await stat(home)).isDirectory()).toBe(true);
  });

  test("a link that points at the home folder is deleted as a link", async () => {
    const link = join(root, "to-home");
    await symlink(home, link);

    await deletePath(link, false, home);

    await expect(lstat(link)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await stat(home)).isDirectory()).toBe(true);
  });
});
