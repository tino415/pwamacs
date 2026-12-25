import { describe, expect, it } from "vitest";
import { LispError } from "../lisp/contract";
import { printValue } from "../lisp";
import { fakeHome } from "./fake-machine";
import { installedFeature } from "./installed-feature";

async function lispAt(directory = fakeHome) {
  const setup = await installedFeature();
  setup.fake.show(setup.fake.addTextBuffer(`${directory}/scratch`, directory));
  const evaluate = async (source: string) =>
    printValue(await setup.fake.lisp.evaluateSource(source, "test.lisp"));
  return { ...setup, evaluate };
}

describe("files functions for Lisp", () => {
  it("answers whether a file or a folder exists", async () => {
    const { evaluate } = await lispAt();
    expect(await evaluate(`(file-exists-p "notes.txt")`)).toBe("t");
    expect(await evaluate(`(file-exists-p "gone.txt")`)).toBe("nil");
    expect(await evaluate(`(file-directory-p "~/src")`)).toBe("t");
    expect(await evaluate(`(file-directory-p "notes.txt")`)).toBe("nil");
  });

  it("lists the names of a folder", async () => {
    const { evaluate } = await lispAt();
    expect(await evaluate(`(directory-files "src")`)).toBe(`("app")`);
  });

  it("expands names from ~, from default-directory and from a folder given", async () => {
    const { evaluate } = await lispAt(`${fakeHome}/src`);
    expect(await evaluate(`(expand-file-name "~/a")`)).toBe(`"${fakeHome}/a"`);
    expect(await evaluate(`(expand-file-name "../b")`)).toBe(`"${fakeHome}/b"`);
    expect(await evaluate(`(expand-file-name "c" "/etc")`)).toBe(`"/etc/c"`);
  });

  it("splits a file name", async () => {
    const { evaluate } = await lispAt();
    expect(await evaluate(`(file-name-directory "/a/b.txt")`)).toBe(`"/a/"`);
    expect(await evaluate(`(file-name-nondirectory "/a/b.txt")`)).toBe(`"b.txt"`);
    expect(await evaluate(`(file-name-extension "/a/b.txt")`)).toBe(`"txt"`);
    expect(await evaluate(`(file-name-extension "/a/b")`)).toBe("nil");
  });

  it("reads, writes, copies, renames and deletes files", async () => {
    const { evaluate, machine } = await lispAt();
    expect(await evaluate(`(read-file-text "notes.txt")`)).toBe(`"hello"`);
    await evaluate(`(write-file-text "new.txt" "hi")`);
    expect(machine.textOf(`${fakeHome}/new.txt`)).toBe("hi");
    await evaluate(`(copy-file "new.txt" "copy.txt")`);
    await evaluate(`(rename-file "copy.txt" "moved.txt")`);
    expect(machine.callsTo("/api/files/rename")).toEqual([
      { from: `${fakeHome}/copy.txt`, to: `${fakeHome}/moved.txt` },
    ]);
    await evaluate(`(delete-file "moved.txt")`);
    expect(machine.has(`${fakeHome}/moved.txt`)).toBe(false);
  });

  it("makes and deletes folders, recursively only when asked", async () => {
    const { evaluate, machine, fake } = await lispAt();
    await evaluate(`(make-directory "box")`);
    await evaluate(`(write-file-text "box/a" "")`);
    await expect(fake.lisp.evaluateSource(`(delete-directory "box")`, "t")).rejects.toThrow(
      `${fakeHome}/box is not empty.`,
    );
    await evaluate(`(delete-directory "box" t)`);
    expect(machine.callsTo("/api/files/delete")).toEqual([
      { path: `${fakeHome}/box`, recursive: false },
      { path: `${fakeHome}/box`, recursive: true },
    ]);
  });

  it("raises a user-error with the server's sentence", async () => {
    const { fake } = await lispAt();
    const error = await fake.lisp
      .evaluateSource(`(read-file-text "gone.txt")`, "t")
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LispError);
    expect((error as LispError).condition).toBe("user-error");
    expect((error as LispError).message).toBe(`${fakeHome}/gone.txt does not exist.`);
  });

  it("gives the file at point and the marked files of a files buffer", async () => {
    const { evaluate, editor } = await lispAt();
    expect(await evaluate(`(file-at-point)`)).toBe("nil");
    await editor.runCommand("open-directory", [fakeHome]);
    expect(await evaluate(`(file-at-point)`)).toBe(`"${fakeHome}/src"`);
    expect(await evaluate(`(marked-files)`)).toBe("nil");
    await editor.runCommand("files-mark");
    await editor.runCommand("files-mark");
    expect(await evaluate(`(marked-files)`)).toBe(`("${fakeHome}/src" "${fakeHome}/big.bin")`);
  });

  it("finds the project root holding .git", async () => {
    const { evaluate, machine } = await lispAt(`${fakeHome}/src/app`);
    expect(await evaluate(`(project-root)`)).toBe("nil");
    machine.addFolder(`${fakeHome}/src/.git`);
    expect(await evaluate(`(project-root)`)).toBe(`"${fakeHome}/src"`);
    expect(await evaluate(`(project-root "/etc")`)).toBe("nil");
  });

  it("runs a program with separate arguments in default-directory", async () => {
    const { evaluate, machine } = await lispAt(`${fakeHome}/src`);
    machine.processResult = { ...machine.processResult, stdout: "a\nb\n" };
    expect(await evaluate(`(process-run "ls" "-a" "my dir")`)).toBe(`"a\nb\n"`);
    expect(await evaluate(`(process-lines "ls")`)).toBe(`("a" "b")`);
    expect(machine.callsTo("/api/process/run")[0]).toEqual({
      argv: ["ls", "-a", "my dir"],
      cwd: `${fakeHome}/src`,
    });
  });

  it("raises with stderr on a non-zero exit", async () => {
    const { fake, machine } = await lispAt();
    machine.processResult = { ...machine.processResult, exitCode: 2, stderr: "no such file\n" };
    await expect(fake.lisp.evaluateSource(`(process-run "ls" "x")`, "t")).rejects.toThrow(
      "ls failed: no such file",
    );
  });
});
