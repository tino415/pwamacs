import { describe, expect, it } from "vitest";
import { LispError } from "../lisp/contract";
import { fakeHome } from "./fake-machine";
import { currentContent, installedFeature, visibleNames } from "./installed-feature";

async function atHome() {
  const setup = await installedFeature();
  await setup.editor.runCommand("open-directory", [fakeHome]);
  return { ...setup, content: currentContent(setup.fake) };
}

function cursorOn(content: ReturnType<typeof currentContent>, name: string) {
  content.placeCursorOn(name);
  expect(content.entryAtCursor?.name).toBe(name);
}

describe("files commands", () => {
  it("binds dired's keys in files-mode-map and the global keys", async () => {
    const { fake } = await installedFeature();
    const keysOf = (command: string) =>
      fake.bindings
        .filter((binding) => binding.command === command)
        .map((b) => `${b.map} ${b.key}`);
    expect(keysOf("files-next")).toEqual(["files-mode-map n", "files-mode-map <down>"]);
    expect(keysOf("files-up")).toEqual(["files-mode-map ^", "files-mode-map DEL"]);
    expect(keysOf("files-filter")).toEqual(["files-mode-map /"]);
    expect(keysOf("open-directory")).toEqual(["global-map C-x d"]);
    expect(keysOf("files-jump")).toEqual(["global-map C-x C-j"]);
    expect(fake.modes).toEqual([
      {
        name: "files-mode",
        label: "Files",
        touchRow: [
          "files-up",
          "files-refresh",
          "files-new-file",
          "files-make-directory",
          "files-toggle-hidden",
          "files-sort",
          "files-filter",
        ].map((command) => ({ command })),
      },
    ]);
  });

  it("describes every bound command as an interactive Files command with a label", async () => {
    const { fake } = await installedFeature();
    for (const { command } of fake.bindings) {
      const description = fake.lisp.describeFunction(command);
      expect(description, command).toMatchObject({ kind: "command", category: "Files" });
      expect(description?.label, command).toBeTruthy();
      expect(description?.doc, command).toBeTruthy();
    }
  });

  it("opens a folder in a buffer named after it", async () => {
    const { fake, content } = await atHome();
    expect(fake.current).toMatchObject({
      kind: "files",
      name: "~/",
      mode: "files-mode",
      path: fakeHome,
      directory: fakeHome,
    });
    expect(visibleNames(content)).toEqual(["src", "big.bin", "notes.txt"]);
  });

  it("shows the open buffer of a folder instead of a second one", async () => {
    const { fake, editor } = await atHome();
    await editor.runCommand("open-directory", ["/etc"]);
    await editor.runCommand("open-directory", ["~"]);
    expect(fake.buffers.filter((buffer) => buffer.kind === "files")).toHaveLength(2);
    expect(fake.current?.name).toBe("~/");
  });

  it("moves the cursor with next and previous", async () => {
    const { editor, content } = await atHome();
    await editor.runCommand("files-next");
    await editor.runCommand("files-next");
    await editor.runCommand("files-previous");
    expect(content.entryAtCursor?.name).toBe("big.bin");
  });

  it("goes into a folder in the same buffer and up again", async () => {
    const { fake, editor, content } = await atHome();
    await editor.runCommand("files-open");
    expect(content.folder).toBe(`${fakeHome}/src`);
    expect(fake.current).toMatchObject({
      name: "src/",
      path: `${fakeHome}/src`,
      directory: `${fakeHome}/src`,
    });
    await editor.runCommand("files-up");
    expect(fake.current?.name).toBe("~/");
    expect(content.entryAtCursor?.name).toBe("src");
  });

  it("opens a file through find-file", async () => {
    const { fake, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    await editor.runCommand("files-open");
    expect(fake.openedFiles).toEqual([`${fakeHome}/notes.txt`]);
  });

  it("marks, unmarks, inverts and clears", async () => {
    const { editor, content } = await atHome();
    await editor.runCommand("files-mark");
    expect([...content.marked]).toEqual(["src"]);
    expect(content.entryAtCursor?.name).toBe("big.bin");
    await editor.runCommand("files-toggle-marks");
    expect([...content.marked].sort()).toEqual(["big.bin", "notes.txt"]);
    await editor.runCommand("files-unmark");
    expect([...content.marked]).toEqual(["notes.txt"]);
    await editor.runCommand("files-unmark-all");
    expect(content.marked.size).toBe(0);
  });

  it("deletes the file under the cursor after asking by name", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    await editor.runCommand("files-delete");
    expect(fake.questions).toEqual(["Delete notes.txt? "]);
    expect(machine.callsTo("/api/files/delete")).toEqual([
      { path: `${fakeHome}/notes.txt`, recursive: false },
    ]);
    expect(visibleNames(content)).toEqual(["src", "big.bin"]);
  });

  it("says a folder goes with all it holds and deletes it recursively", async () => {
    const { fake, machine, editor } = await atHome();
    await editor.runCommand("files-delete");
    expect(fake.questions).toEqual(["Delete the folder src/ with all it holds? "]);
    expect(machine.callsTo("/api/files/delete")).toEqual([
      { path: `${fakeHome}/src`, recursive: true },
    ]);
    expect(machine.has(`${fakeHome}/src/app/main.ts`)).toBe(false);
  });

  it("deletes the marked ones after asking with their count", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "big.bin");
    await editor.runCommand("files-mark");
    await editor.runCommand("files-mark");
    await editor.runCommand("files-delete");
    expect(fake.questions).toEqual(["Delete 2 files? "]);
    expect(machine.callsTo("/api/files/delete")).toHaveLength(2);
    expect(visibleNames(content)).toEqual(["src"]);
    expect(content.marked.size).toBe(0);
  });

  it("deletes nothing when the answer is no", async () => {
    const { fake, machine, editor } = await atHome();
    fake.yesOrNo = false;
    await editor.runCommand("files-delete");
    expect(machine.callsTo("/api/files/delete")).toEqual([]);
  });

  it("deletes only the paths it asked about when the folder changes during the question", async () => {
    const { fake, machine, editor, content } = await atHome();
    machine.addFolder("/etc/src").addFile("/etc/src/keep.conf");
    await editor.runCommand("files-mark");
    fake.whileAsking = () => content.goTo("/etc", "src");
    await editor.runCommand("files-delete");
    expect(fake.questions).toEqual(["Delete the folder src/ with all it holds? "]);
    expect(machine.callsTo("/api/files/delete")).toEqual([
      { path: `${fakeHome}/src`, recursive: true },
    ]);
    expect(machine.has("/etc/src/keep.conf")).toBe(true);
  });

  it("moves only the entries it asked about when the folder changes during the question", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "big.bin");
    await editor.runCommand("files-mark");
    await editor.runCommand("files-mark");
    fake.minibufferAnswers = ["~/src/"];
    fake.whileAsking = () => content.goTo("/etc", "hosts");
    await editor.runCommand("files-rename");
    expect(fake.minibufferRequests[0]).toMatchObject({ prompt: "Into folder (2 files): " });
    expect(machine.callsTo("/api/files/rename")).toEqual([
      { from: `${fakeHome}/big.bin`, to: `${fakeHome}/src/big.bin` },
      { from: `${fakeHome}/notes.txt`, to: `${fakeHome}/src/notes.txt` },
    ]);
  });

  it("copies the entry it asked about when the folder changes during the question", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    fake.minibufferAnswers = ["~/src/"];
    fake.whileAsking = () => content.goTo("/etc", "hosts");
    await editor.runCommand("files-copy");
    expect(machine.callsTo("/api/files/copy")).toEqual([
      { from: `${fakeHome}/notes.txt`, to: `${fakeHome}/src/notes.txt` },
    ]);
  });

  it("renames the file under the cursor, reading from its path", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    fake.minibufferAnswers = ["~/todo.txt"];
    await editor.runCommand("files-rename");
    expect(fake.minibufferRequests[0]).toMatchObject({
      prompt: "Rename to: ",
      initial: "~/notes.txt",
    });
    expect(machine.callsTo("/api/files/rename")).toEqual([
      { from: `${fakeHome}/notes.txt`, to: `${fakeHome}/todo.txt` },
    ]);
    expect(visibleNames(content)).toContain("todo.txt");
  });

  it("moves the marked files into the folder it reads", async () => {
    const { fake, machine, editor, content } = await atHome();
    cursorOn(content, "big.bin");
    await editor.runCommand("files-mark");
    await editor.runCommand("files-mark");
    fake.minibufferAnswers = ["src/"];
    await editor.runCommand("files-rename");
    expect(fake.minibufferRequests[0]).toMatchObject({
      prompt: "Into folder (2 files): ",
      initial: "~/",
    });
    expect(machine.callsTo("/api/files/rename")).toEqual([
      { from: `${fakeHome}/big.bin`, to: `${fakeHome}/src/big.bin` },
      { from: `${fakeHome}/notes.txt`, to: `${fakeHome}/src/notes.txt` },
    ]);
    expect(visibleNames(content)).toEqual(["src"]);
  });

  it("copies a file into a folder named as the target", async () => {
    const { machine, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    await editor.runCommand("files-copy", [`${fakeHome}/src`]);
    expect(machine.callsTo("/api/files/copy")).toEqual([
      { from: `${fakeHome}/notes.txt`, to: `${fakeHome}/src/notes.txt` },
    ]);
    expect(machine.textOf(`${fakeHome}/notes.txt`)).toBe("hello");
  });

  it("raises a user-error with the server's sentence", async () => {
    const { fake, editor, content } = await atHome();
    cursorOn(content, "notes.txt");
    await editor.runCommand("files-copy", [`${fakeHome}/big.bin`]);
    expect(fake.reported).toHaveLength(1);
    const error = fake.reported[0] as LispError;
    expect(error.condition).toBe("user-error");
    expect(error.message).toBe(`${fakeHome}/big.bin already exists.`);
  });

  it("makes a folder and puts the cursor on it", async () => {
    const { machine, editor, content } = await atHome();
    await editor.runCommand("files-make-directory", ["photos"]);
    expect(machine.callsTo("/api/files/make-directory")).toEqual([{ path: `${fakeHome}/photos` }]);
    expect(content.entryAtCursor?.name).toBe("photos");
  });

  it("creates an empty new file and opens it", async () => {
    const { fake, machine, editor, content } = await atHome();
    await editor.runCommand("files-new-file", ["plan.md"]);
    expect(machine.callsTo("/api/files/write")).toEqual([
      { path: `${fakeHome}/plan.md`, text: "", expectedModifiedMs: "absent" },
    ]);
    expect(visibleNames(content)).toContain("plan.md");
    expect(fake.openedFiles).toEqual([`${fakeHome}/plan.md`]);
  });

  it("toggles dotfiles, cycles the sort and filters", async () => {
    const { fake, editor, content } = await atHome();
    await editor.runCommand("files-toggle-hidden");
    expect(visibleNames(content)).toContain(".profile");
    await editor.runCommand("files-sort");
    expect(content.sort).toBe("modified");
    expect(fake.messages).toEqual(["Sorted by modified"]);
    await editor.runCommand("files-filter", ["note"]);
    expect(visibleNames(content)).toEqual(["notes.txt"]);
    await editor.runCommand("files-filter", [""]);
    expect(visibleNames(content)).toHaveLength(4);
  });

  it("refreshes the listing", async () => {
    const { machine, editor, content } = await atHome();
    machine.addFile(`${fakeHome}/new.txt`);
    await editor.runCommand("files-refresh");
    expect(visibleNames(content)).toContain("new.txt");
  });

  it("refuses a files command in another buffer", async () => {
    const { fake, editor } = await installedFeature();
    fake.show(fake.addTextBuffer("/etc/hosts", "/etc"));
    await editor.runCommand("files-next");
    expect((fake.reported[0] as LispError).condition).toBe("user-error");
  });

  it("jumps to the folder of the current file with the cursor on it", async () => {
    const { fake, editor } = await installedFeature();
    fake.show(fake.addTextBuffer(`${fakeHome}/notes.txt`, fakeHome));
    await editor.runCommand("files-jump");
    const content = currentContent(fake);
    expect(content.folder).toBe(fakeHome);
    expect(content.entryAtCursor?.name).toBe("notes.txt");
  });
});
