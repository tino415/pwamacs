import { describe, expect, it } from "vitest";
import { MachineError } from "../machine/client";
import { fakeHome } from "./fake-machine";
import { fileNameCompletion } from "./file-name-reader";
import { installedFeature } from "./installed-feature";

async function completion(foldersOnly = false) {
  const { machine } = await installedFeature();
  machine.addFile(`${fakeHome}/src/readme.md`).addLink(`${fakeHome}/srv`, "/srv", "directory");
  return {
    machine,
    complete: fileNameCompletion({ machine, home: fakeHome, base: `${fakeHome}/src`, foldersOnly }),
  };
}

describe("file name completion", () => {
  it("lists the home folder for ~/, folders first, a folder going on", async () => {
    const { complete } = await completion();
    expect(await complete("~/")).toEqual([
      { value: "~/src/", label: "src/", continues: true },
      { value: "~/srv/", label: "srv/", continues: true },
      { value: "~/big.bin", label: "big.bin" },
      { value: "~/notes.txt", label: "notes.txt" },
    ]);
  });

  it("completes on the last segment", async () => {
    const { complete } = await completion();
    expect((await complete("~/sr")).map((candidate) => candidate.value)).toEqual([
      "~/src/",
      "~/srv/",
    ]);
  });

  it("offers dotfiles once the segment starts with a dot", async () => {
    const { complete } = await completion();
    expect((await complete("~/.")).map((candidate) => candidate.value)).toEqual(["~/.profile"]);
  });

  it("lists an absolute folder", async () => {
    const { complete } = await completion();
    expect(await complete("/etc/")).toEqual([{ value: "/etc/hosts", label: "hosts" }]);
  });

  it("reads a relative input from the base folder", async () => {
    const { complete } = await completion();
    expect((await complete("re")).map((candidate) => candidate.value)).toEqual(["readme.md"]);
  });

  it("gives no candidates when the listing fails", async () => {
    const { machine, complete } = await completion();
    machine.failingLists.set("/etc", new MachineError("permission-denied", "Permission denied."));
    expect(await complete("/etc/")).toEqual([]);
    expect(await complete("/nowhere/")).toEqual([]);
  });

  it("offers only folders for a directory", async () => {
    const { complete } = await completion(true);
    expect((await complete("~/")).map((candidate) => candidate.value)).toEqual([
      "~/src/",
      "~/srv/",
    ]);
  });
});

describe("file name reader", () => {
  it("opens with the current buffer's folder and returns the absolute path", async () => {
    const { fake } = await installedFeature();
    fake.show(fake.addTextBuffer(`${fakeHome}/src/app/main.ts`, `${fakeHome}/src/app`));
    fake.minibufferAnswers = ["../notes"];
    const value = await fake.editor.readParameter({
      name: "path",
      kind: "file",
      prompt: "Find file: ",
    });
    expect(fake.minibufferRequests[0]).toMatchObject({
      prompt: "Find file: ",
      initial: "~/src/app/",
    });
    expect(value).toBe(`${fakeHome}/src/notes`);
  });

  it("starts from ~/ with no buffer open and completes folders only for a directory", async () => {
    const { fake } = await installedFeature();
    fake.minibufferAnswers = ["~/src/"];
    const value = await fake.editor.readParameter({
      name: "folder",
      kind: "directory",
      prompt: "Folder: ",
    });
    const request = fake.minibufferRequests[0]!;
    expect(request).toMatchObject({ prompt: "Folder: ", initial: "~/" });
    expect((await request.completion!("~/")).map((candidate) => candidate.value)).toEqual([
      "~/src/",
    ]);
    expect(value).toBe(`${fakeHome}/src`);
  });

  it("writes a folder outside home as it is", async () => {
    const { fake } = await installedFeature();
    fake.show(fake.addTextBuffer("/etc/hosts", "/etc"));
    await fake.editor.readParameter({ name: "path", kind: "file" });
    expect(fake.minibufferRequests[0]).toMatchObject({ prompt: "File: ", initial: "/etc/" });
  });
});
