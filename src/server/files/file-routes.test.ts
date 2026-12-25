import { statSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { ApiPath, ApiRoutes } from "../../shared/protocol";
import { startTestServer, type TestServer } from "../http/test-support";

let server: TestServer;
let cookie: string;
let folder: string;

beforeAll(async () => {
  server = await startTestServer();
  cookie = await server.enrolledLogin();
});

afterAll(() => server.close());

beforeEach(async () => {
  folder = await mkdtemp(join(server.accountHome, "files-"));
});

async function call<P extends ApiPath>(path: P, body: ApiRoutes[P]["request"]) {
  const response = await server.post(path, body, { Cookie: cookie });
  return { status: response.status, body: (await response.json()) as ApiRoutes[P]["response"] };
}

async function failure(path: ApiPath, body: unknown) {
  const response = await server.post(path, body, { Cookie: cookie });
  return {
    status: response.status,
    ...((await response.json()) as { error: string; code: string }),
  };
}

describe("paths", () => {
  test("~ expands to the account's home and the answer carries the resolved path", async () => {
    const name = folder.slice(server.accountHome.length + 1);
    await writeFile(join(folder, "a.txt"), "hi");

    const { status, body } = await call("/api/files/read", { path: `~/${name}/./x/../a.txt` });

    expect(status).toBe(200);
    expect(body.path).toBe(join(folder, "a.txt"));
  });

  test.each(["relative/path", "/etc/hosts\0"])("%j is 400 invalid-path", async (path) => {
    expect(await failure("/api/files/stat", { path })).toMatchObject({
      status: 400,
      code: "invalid-path",
    });
  });
});

describe("list", () => {
  test("lists every name with its facts, dotfiles and links included, sorted by name", async () => {
    await writeFile(join(folder, "b.txt"), "four");
    await writeFile(join(folder, ".hidden"), "");
    await mkdir(join(folder, "a-folder"));
    await symlink("b.txt", join(folder, "link"));
    await symlink("nowhere", join(folder, "broken"));
    await chmod(join(folder, "b.txt"), 0o640);

    const { status, body } = await call("/api/files/list", { path: folder });

    expect(status).toBe(200);
    expect(body.path).toBe(folder);
    expect(body.entries.map((entry) => entry.name)).toEqual([
      ".hidden",
      "a-folder",
      "b.txt",
      "broken",
      "link",
    ]);
    const byName = Object.fromEntries(body.entries.map((entry) => [entry.name, entry]));
    expect(byName["b.txt"]).toEqual({
      name: "b.txt",
      kind: "file",
      size: 4,
      modifiedMs: (await stat(join(folder, "b.txt"))).mtimeMs,
      mode: 0o640,
    });
    expect(byName["a-folder"]!.kind).toBe("directory");
    expect(byName["link"]).toMatchObject({
      kind: "symlink",
      linkTarget: "b.txt",
      targetKind: "file",
    });
    expect(byName["broken"]).toMatchObject({
      kind: "symlink",
      linkTarget: "nowhere",
      targetKind: "missing",
    });
  });

  test("a missing folder is 404 not-found with a sentence", async () => {
    expect(await failure("/api/files/list", { path: join(folder, "gone") })).toEqual({
      status: 404,
      code: "not-found",
      error: "No such file or folder.",
    });
  });

  test("a file is 400 not-a-directory", async () => {
    await writeFile(join(folder, "file"), "");

    expect(await failure("/api/files/list", { path: join(folder, "file") })).toMatchObject({
      status: 400,
      code: "not-a-directory",
    });
  });
});

describe("stat", () => {
  test("answers one entry with its path", async () => {
    await symlink("/", join(folder, "root"));

    const { body } = await call("/api/files/stat", { path: join(folder, "root") });

    expect(body).toMatchObject({
      path: join(folder, "root"),
      name: "root",
      kind: "symlink",
      linkTarget: "/",
      targetKind: "directory",
    });
  });
});

describe("read", () => {
  test("answers the text and its modification time", async () => {
    await writeFile(join(folder, "note.txt"), "héllo\n");

    const { status, body } = await call("/api/files/read", { path: join(folder, "note.txt") });

    expect(status).toBe(200);
    expect(body).toEqual({
      path: join(folder, "note.txt"),
      text: "héllo\n",
      modifiedMs: (await stat(join(folder, "note.txt"))).mtimeMs,
    });
  });

  test("a folder is 400 is-a-directory", async () => {
    expect(await failure("/api/files/read", { path: folder })).toMatchObject({
      status: 400,
      code: "is-a-directory",
    });
  });

  test("a file over 4 MB is too-large", async () => {
    await writeFile(join(folder, "big"), Buffer.alloc(4 * 1024 * 1024 + 1, "a"));

    expect(await failure("/api/files/read", { path: join(folder, "big") })).toMatchObject({
      code: "too-large",
    });
  });

  test("a file of exactly 4 MB is read", async () => {
    await writeFile(join(folder, "edge"), Buffer.alloc(4 * 1024 * 1024, "a"));

    expect((await call("/api/files/read", { path: join(folder, "edge") })).status).toBe(200);
  });

  test.each([
    ["a NUL in the first 8000 bytes", Buffer.from("text\0more")],
    ["bytes that are not UTF-8", Buffer.from([0x68, 0xff, 0xfe, 0x69])],
  ])("%s is binary", async (_name, bytes) => {
    await writeFile(join(folder, "blob"), bytes);

    expect(await failure("/api/files/read", { path: join(folder, "blob") })).toMatchObject({
      code: "binary",
    });
  });

  test("a NUL after the first 8000 bytes in valid UTF-8 is text", async () => {
    await writeFile(join(folder, "late-nul"), "a".repeat(8000) + "\0");

    expect((await call("/api/files/read", { path: join(folder, "late-nul") })).status).toBe(200);
  });
});

describe("write", () => {
  test("creates a file and answers its new modification time", async () => {
    const path = join(folder, "new.txt");

    const { status, body } = await call("/api/files/write", { path, text: "fresh" });

    expect(status).toBe(200);
    expect(await readFile(path, "utf8")).toBe("fresh");
    expect(body).toEqual({ path, modifiedMs: (await stat(path)).mtimeMs });
  });

  test("with the current modification time, replaces the file and keeps its mode", async () => {
    const path = join(folder, "script.sh");
    await writeFile(path, "old");
    await chmod(path, 0o750);
    const { mtimeMs } = await stat(path);

    const { status } = await call("/api/files/write", {
      path,
      text: "new",
      expectedModifiedMs: mtimeMs,
    });

    expect(status).toBe(200);
    expect(await readFile(path, "utf8")).toBe("new");
    expect((await stat(path)).mode & 0o7777).toBe(0o750);
  });

  test("with an older modification time, is 409 changed-on-disk and leaves the file", async () => {
    const path = join(folder, "edited.txt");
    await writeFile(path, "theirs");
    const { mtimeMs } = await stat(path);
    await utimes(path, new Date(), new Date(mtimeMs + 5000));

    expect(
      await failure("/api/files/write", { path, text: "mine", expectedModifiedMs: mtimeMs }),
    ).toMatchObject({ status: 409, code: "changed-on-disk" });
    expect(await readFile(path, "utf8")).toBe("theirs");
  });

  test('"absent" on an existing file is 409 exists', async () => {
    const path = join(folder, "taken.txt");
    await writeFile(path, "there");

    expect(
      await failure("/api/files/write", { path, text: "x", expectedModifiedMs: "absent" }),
    ).toMatchObject({ status: 409, code: "exists" });
  });

  test('"absent" on a missing file creates it', async () => {
    const path = join(folder, "free.txt");

    expect(
      (await call("/api/files/write", { path, text: "x", expectedModifiedMs: "absent" })).status,
    ).toBe(200);
    expect(await readFile(path, "utf8")).toBe("x");
  });

  test("follows a symlink and writes its target", async () => {
    await writeFile(join(folder, "target.txt"), "old");
    await symlink("target.txt", join(folder, "alias"));

    await call("/api/files/write", { path: join(folder, "alias"), text: "through" });

    expect(await readlink(join(folder, "alias"))).toBe("target.txt");
    expect(await readFile(join(folder, "target.txt"), "utf8")).toBe("through");
  });

  test("leaves no temporary file behind", async () => {
    await call("/api/files/write", { path: join(folder, "clean.txt"), text: "x" });

    const { body } = await call("/api/files/list", { path: folder });
    expect(body.entries.map((entry) => entry.name)).toEqual(["clean.txt"]);
  });

  test("a missing parent folder is 404 not-found", async () => {
    expect(
      await failure("/api/files/write", { path: join(folder, "no", "file"), text: "x" }),
    ).toMatchObject({ status: 404, code: "not-found" });
  });

  test("accepts a body of several megabytes", async () => {
    const text = "x".repeat(6 * 1024 * 1024);

    expect((await call("/api/files/write", { path: join(folder, "large"), text })).status).toBe(
      200,
    );
    expect((await stat(join(folder, "large"))).size).toBe(text.length);
  });

  test("refuses a body over 8 MB", async () => {
    const response = await server.post(
      "/api/files/write",
      { path: join(folder, "huge"), text: "x".repeat(8 * 1024 * 1024) },
      { Cookie: cookie },
    );

    expect(response.status).toBe(413);
  });
});

describe("make-directory", () => {
  test("creates the folder and its missing parents", async () => {
    const path = join(folder, "a", "b", "c");

    expect(await call("/api/files/make-directory", { path })).toEqual({
      status: 200,
      body: { path },
    });
    expect((await stat(path)).isDirectory()).toBe(true);
  });

  test("an existing path is 409 exists", async () => {
    expect(await failure("/api/files/make-directory", { path: folder })).toMatchObject({
      status: 409,
      code: "exists",
    });
  });
});

describe("rename", () => {
  test("moves a file", async () => {
    await writeFile(join(folder, "from"), "content");

    const { body } = await call("/api/files/rename", {
      from: join(folder, "from"),
      to: join(folder, "to"),
    });

    expect(body).toEqual({ path: join(folder, "to") });
    expect(await readFile(join(folder, "to"), "utf8")).toBe("content");
    await expect(stat(join(folder, "from"))).rejects.toThrow("ENOENT");
  });

  test("an existing destination is 409 exists and nothing moves", async () => {
    await writeFile(join(folder, "from"), "a");
    await writeFile(join(folder, "to"), "b");

    expect(
      await failure("/api/files/rename", { from: join(folder, "from"), to: join(folder, "to") }),
    ).toMatchObject({ status: 409, code: "exists" });
    expect(await readFile(join(folder, "to"), "utf8")).toBe("b");
  });

  test("the home folder is refused as invalid-path", async () => {
    expect(
      await failure("/api/files/rename", { from: "~", to: join(folder, "moved-home") }),
    ).toMatchObject({ status: 400, code: "invalid-path" });
    expect((await stat(server.accountHome)).isDirectory()).toBe(true);
  });

  test.runIf(statSync("/dev/shm").dev !== statSync(tmpdir()).dev)(
    "moves a folder across filesystems by copying and deleting",
    async () => {
      const other = await mkdtemp("/dev/shm/pwamacs-other-");
      await mkdir(join(folder, "tree"));
      await writeFile(join(folder, "tree", "leaf"), "green");

      const { status } = await call("/api/files/rename", {
        from: join(folder, "tree"),
        to: join(other, "tree"),
      });

      expect(status).toBe(200);
      expect(await readFile(join(other, "tree", "leaf"), "utf8")).toBe("green");
      await expect(stat(join(folder, "tree"))).rejects.toThrow("ENOENT");
      await rm(other, { recursive: true });
    },
  );
});

describe("copy", () => {
  test("copies a folder recursively", async () => {
    await mkdir(join(folder, "tree", "branch"), { recursive: true });
    await writeFile(join(folder, "tree", "branch", "leaf"), "green");
    await symlink("branch/leaf", join(folder, "tree", "link"));

    const { body } = await call("/api/files/copy", {
      from: join(folder, "tree"),
      to: join(folder, "copy"),
    });

    expect(body).toEqual({ path: join(folder, "copy") });
    expect(await readFile(join(folder, "copy", "branch", "leaf"), "utf8")).toBe("green");
    expect(await readlink(join(folder, "copy", "link"))).toBe("branch/leaf");
    expect(await readFile(join(folder, "tree", "branch", "leaf"), "utf8")).toBe("green");
  });

  test("an existing destination is 409 exists", async () => {
    await writeFile(join(folder, "a"), "a");
    await writeFile(join(folder, "b"), "b");

    expect(
      await failure("/api/files/copy", { from: join(folder, "a"), to: join(folder, "b") }),
    ).toMatchObject({ status: 409, code: "exists" });
    expect(await readFile(join(folder, "b"), "utf8")).toBe("b");
  });
});

describe("delete", () => {
  test("unlinks a file", async () => {
    await writeFile(join(folder, "doomed"), "");

    const { body } = await call("/api/files/delete", {
      path: join(folder, "doomed"),
      recursive: false,
    });

    expect(body).toEqual({ path: join(folder, "doomed") });
    await expect(stat(join(folder, "doomed"))).rejects.toThrow("ENOENT");
  });

  test("unlinks a symlink and leaves its target", async () => {
    await mkdir(join(folder, "kept"));
    await writeFile(join(folder, "kept", "file"), "");
    await symlink("kept", join(folder, "link"));

    await call("/api/files/delete", { path: join(folder, "link"), recursive: true });

    expect((await stat(join(folder, "kept", "file"))).isFile()).toBe(true);
  });

  test("removes an empty folder without recursive", async () => {
    await mkdir(join(folder, "empty"));

    expect(
      (await call("/api/files/delete", { path: join(folder, "empty"), recursive: false })).status,
    ).toBe(200);
  });

  test("a folder with content needs recursive, else 409 not-empty", async () => {
    await mkdir(join(folder, "full"));
    await writeFile(join(folder, "full", "file"), "");

    expect(
      await failure("/api/files/delete", { path: join(folder, "full"), recursive: false }),
    ).toMatchObject({ status: 409, code: "not-empty" });
    expect(
      (await call("/api/files/delete", { path: join(folder, "full"), recursive: true })).status,
    ).toBe(200);
    await expect(stat(join(folder, "full"))).rejects.toThrow("ENOENT");
  });

  test.each(["~", "~/"])("%s is refused as invalid-path", async (path) => {
    expect(await failure("/api/files/delete", { path, recursive: true })).toMatchObject({
      status: 400,
      code: "invalid-path",
    });
    expect((await stat(server.accountHome)).isDirectory()).toBe(true);
  });
});
