import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { MachineError } from "../machine/client";
import { fakeHome } from "./fake-machine";
import FilesView from "./FilesView.svelte";
import { currentContent, installedFeature } from "./installed-feature";

async function viewAtHome() {
  const setup = await installedFeature();
  setup.machine.addLink(`${fakeHome}/hosts`, "/etc/hosts", "file");
  await setup.editor.runCommand("open-directory", [fakeHome]);
  render(FilesView, { editor: setup.editor, buffer: setup.fake.current! });
  return { ...setup, content: currentContent(setup.fake) };
}

const rowNames = () =>
  screen
    .getAllByTestId("files-open")
    .map((row) => row.querySelector(".name")!.textContent!.replace(/\s+/g, " ").trim());

describe("FilesView", () => {
  afterEach(cleanup);

  it("draws the path as chips and one row per entry", async () => {
    await viewAtHome();
    expect(screen.getAllByTestId("files-chip").map((chip) => chip.textContent)).toEqual(["~"]);
    expect(rowNames()).toEqual(["src/", "big.bin", "hosts → /etc/hosts", "notes.txt"]);
    const notes = screen.getAllByTestId("files-row")[3]!;
    expect(within(notes).getByText("5 B")).toBeTruthy();
  });

  it("marks the cursor row", async () => {
    const { content } = await viewAtHome();
    content.moveCursor(1);
    await tick();
    const rows = screen.getAllByTestId("files-row");
    expect(rows[1]!.getAttribute("aria-current")).toBe("true");
    expect(rows[0]!.getAttribute("aria-current")).toBeNull();
  });

  it("opens a file on a tap through find-file", async () => {
    const { fake } = await viewAtHome();
    await fireEvent.click(screen.getAllByTestId("files-open")[3]!);
    await waitForCommands();
    expect(fake.openedFiles).toEqual([`${fakeHome}/notes.txt`]);
  });

  it("goes into a folder on a tap and back with a chip", async () => {
    const { content } = await viewAtHome();
    await fireEvent.click(screen.getAllByTestId("files-open")[0]!);
    await waitForCommands();
    expect(content.folder).toBe(`${fakeHome}/src`);
    expect(screen.getAllByTestId("files-chip").map((chip) => chip.textContent)).toEqual([
      "~",
      "src",
    ]);
    await fireEvent.click(screen.getByRole("button", { name: "~" }));
    await waitForCommands();
    expect(content.folder).toBe(fakeHome);
  });

  it("marks on a tap of the check area and shows the bar", async () => {
    const { fake, content } = await viewAtHome();
    expect(screen.queryByTestId("files-marked-bar")).toBeNull();
    await fireEvent.click(screen.getByRole("checkbox", { name: "Mark notes.txt" }));
    await fireEvent.click(screen.getByRole("checkbox", { name: "Mark big.bin" }));
    expect([...content.marked]).toEqual(["notes.txt", "big.bin"]);
    expect(
      screen.getByRole("checkbox", { name: "Mark notes.txt" }).getAttribute("aria-checked"),
    ).toBe("true");
    const bar = screen.getByTestId("files-marked-bar");
    expect(within(bar).getByText("2 marked")).toBeTruthy();
    await fireEvent.click(within(bar).getByRole("button", { name: "Delete" }));
    await waitForCommands();
    expect(fake.questions).toEqual(["Delete 2 files? "]);
    expect(screen.queryByTestId("files-marked-bar")).toBeNull();
  });

  it("clears the marks from the bar", async () => {
    const { content } = await viewAtHome();
    await fireEvent.click(screen.getByRole("checkbox", { name: "Mark notes.txt" }));
    await fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitForCommands();
    expect(content.marked.size).toBe(0);
  });

  it("shows an empty folder, a failed listing and its retry", async () => {
    const { machine, content } = await viewAtHome();
    machine.addFolder(`${fakeHome}/empty`);
    await content.goTo(`${fakeHome}/empty`);
    expect(screen.getByTestId("files-empty").textContent).toContain("This folder is empty.");

    machine.failingLists.set(fakeHome, new MachineError("permission-denied", "Permission denied."));
    await content.goTo(fakeHome);
    expect(screen.getByTestId("files-failed").textContent).toContain("Permission denied.");
    machine.failingLists.clear();
    await fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitForCommands();
    expect(rowNames()).toContain("empty/");
  });

  it("shows a loading folder", async () => {
    const { content } = await viewAtHome();
    const going = content.goTo("/etc");
    await Promise.resolve();
    expect(screen.getByTestId("files-loading")).toBeTruthy();
    await going;
  });
});

async function waitForCommands(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
}
