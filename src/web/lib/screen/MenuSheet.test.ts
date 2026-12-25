import "@testing-library/svelte/vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import { FakeEditor } from "./fake-editor.svelte";
import MenuSheet from "./MenuSheet.svelte";

function renderMenu() {
  const editor = new FakeEditor();
  editor.globalMap.bind("C-x C-f", "find-file");
  editor.globalMap.bind("M-x", "execute-extended-command");
  const onClose = vi.fn();
  const onLogOut = vi.fn();
  render(MenuSheet, { editor, onClose, onLogOut });
  return { editor, onClose, onLogOut };
}

describe("MenuSheet", () => {
  it("shows each entry with its command's key", () => {
    renderMenu();
    const rows = screen
      .getAllByRole("menuitem")
      .map((row) => row.textContent?.replace(/\s+/g, " ").trim());
    expect(rows).toEqual([
      "Run a command M-x",
      "Open a file C-x C-f",
      "Open a folder",
      "Terminal",
      "Buffers",
      "Keys",
      "Messages",
      "Log out",
    ]);
  });

  it("closes and runs the command of a tapped entry", async () => {
    const { editor, onClose } = renderMenu();
    await fireEvent.click(screen.getByRole("menuitem", { name: /Buffers/ }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(editor.commandNames).toEqual(["list-buffers"]);
  });

  it("logs out", async () => {
    const { onLogOut, editor } = renderMenu();
    await fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    expect(onLogOut).toHaveBeenCalledOnce();
    expect(editor.commandNames).toEqual([]);
  });

  it("closes on a tap outside", async () => {
    const { onClose } = renderMenu();
    await fireEvent.click(screen.getByTestId("menu-backdrop"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
