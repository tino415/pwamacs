import { describe, expect, it } from "vitest";
import { MachineError } from "../machine/client";
import { fakeHome, FakeMachine } from "./fake-machine";
import { FilesContent } from "./files-content.svelte";
import { visibleNames } from "./installed-feature";

function machineWithHome() {
  return new FakeMachine()
    .addFolder(`${fakeHome}/src`, 10)
    .addFolder(`${fakeHome}/docs`, 50)
    .addFile(`${fakeHome}/b.txt`, "bb", 300)
    .addFile(`${fakeHome}/a.txt`, "aaaa", 100)
    .addFile(`${fakeHome}/c.md`, "c", 200)
    .addFile(`${fakeHome}/.hidden`, "h", 400)
    .addLink(`${fakeHome}/link`, "/etc", "directory");
}

async function contentAtHome(machine = machineWithHome()) {
  const content = new FilesContent(machine, fakeHome);
  await content.goTo(fakeHome);
  return content;
}

describe("FilesContent", () => {
  it("lists folders first, then names, without dotfiles", async () => {
    const content = await contentAtHome();
    expect(content.loading).toBe(false);
    expect(visibleNames(content)).toEqual(["docs", "link", "src", "a.txt", "b.txt", "c.md"]);
  });

  it("shows dotfiles when asked", async () => {
    const content = await contentAtHome();
    content.toggleHidden();
    expect(visibleNames(content)).toContain(".hidden");
  });

  it("sorts by modified then by size, folders first", async () => {
    const content = await contentAtHome();
    content.cycleSort();
    expect(content.sort).toBe("modified");
    expect(visibleNames(content)).toEqual(["docs", "src", "link", "b.txt", "c.md", "a.txt"]);
    content.cycleSort();
    expect(content.sort).toBe("size");
    expect(visibleNames(content).slice(3)).toEqual(["a.txt", "b.txt", "c.md"]);
    content.cycleSort();
    expect(content.sort).toBe("name");
  });

  it("filters by a text in the name and keeps the cursor on its entry", async () => {
    const content = await contentAtHome();
    content.setCursor(4);
    content.setFilter("TXT");
    expect(visibleNames(content)).toEqual(["a.txt", "b.txt"]);
    expect(content.entryAtCursor?.name).toBe("b.txt");
    content.setFilter("");
    expect(content.entryAtCursor?.name).toBe("b.txt");
  });

  it("keeps the cursor inside the list", async () => {
    const content = await contentAtHome();
    content.moveCursor(-1);
    expect(content.cursor).toBe(0);
    content.moveCursor(100);
    expect(content.entryAtCursor?.name).toBe("c.md");
  });

  it("marks, unmarks and inverts marks", async () => {
    const content = await contentAtHome();
    content.setCursor(3);
    content.markAtCursorAndMoveDown();
    content.markAtCursorAndMoveDown();
    expect([...content.marked]).toEqual(["a.txt", "b.txt"]);
    expect(content.entryAtCursor?.name).toBe("c.md");
    content.setCursor(3);
    content.unmarkAtCursorAndMoveDown();
    expect([...content.marked]).toEqual(["b.txt"]);
    content.toggleAllMarks();
    expect(content.markedEntries.map((entry) => entry.name)).toEqual([
      "docs",
      "link",
      "src",
      "a.txt",
      "c.md",
    ]);
    content.unmarkAll();
    expect(content.marked.size).toBe(0);
  });

  it("acts on the marked entries, else on the one under the cursor", async () => {
    const content = await contentAtHome();
    content.setCursor(3);
    expect(content.targets.map((entry) => entry.name)).toEqual(["a.txt"]);
    content.toggleMark(content.visible[5]!);
    expect(content.targets.map((entry) => entry.name)).toEqual(["c.md"]);
  });

  it("goes into a folder and up again with the cursor on the folder it came from", async () => {
    const machine = machineWithHome().addFile(`${fakeHome}/src/x.ts`);
    const content = await contentAtHome(machine);
    const followed: string[] = [];
    content.onFolderChanged = (folder) => followed.push(folder);
    content.toggleMark(content.visible[0]!);
    await content.goTo(`${fakeHome}/src`);
    expect(visibleNames(content)).toEqual(["x.ts"]);
    expect(content.marked.size).toBe(0);
    await content.up();
    expect(content.folder).toBe(fakeHome);
    expect(content.entryAtCursor?.name).toBe("src");
    expect(followed).toEqual([`${fakeHome}/src`, fakeHome]);
  });

  it("stays at / when going up from it", async () => {
    const content = new FilesContent(new FakeMachine(), fakeHome);
    await content.goTo("/");
    await content.up();
    expect(content.folder).toBe("/");
  });

  it("keeps the server's sentence when the listing fails", async () => {
    const machine = machineWithHome();
    machine.failingLists.set(fakeHome, new MachineError("permission-denied", "Permission denied."));
    const content = await contentAtHome(machine);
    expect(content.failure).toEqual({ code: "permission-denied", message: "Permission denied." });
    expect(content.isGone).toBe(false);
    machine.failingLists.clear();
    await content.refresh();
    expect(content.failure).toBeUndefined();
    expect(content.visible).toHaveLength(6);
  });

  it("knows a folder that is gone", async () => {
    const content = new FilesContent(new FakeMachine(), fakeHome);
    await content.goTo("/nowhere");
    expect(content.isGone).toBe(true);
  });

  it("drops marks of names that are gone after a refresh", async () => {
    const machine = machineWithHome();
    const content = await contentAtHome(machine);
    content.toggleMark(content.visible[3]!);
    content.toggleMark(content.visible[4]!);
    await machine.call("/api/files/delete", { path: `${fakeHome}/a.txt`, recursive: false });
    await content.refresh();
    expect([...content.marked]).toEqual(["b.txt"]);
  });

  it("drops an answer that a later listing overtook", async () => {
    const content = new FilesContent(machineWithHome(), fakeHome);
    const first = content.goTo(fakeHome);
    const second = content.goTo(`${fakeHome}/src`);
    await Promise.all([first, second]);
    expect(content.folder).toBe(`${fakeHome}/src`);
    expect(content.entries).toEqual([]);
  });
});
