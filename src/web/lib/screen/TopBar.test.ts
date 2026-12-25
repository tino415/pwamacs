import "@testing-library/svelte/vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { FakeEditor } from "./fake-editor.svelte";
import TopBar from "./TopBar.svelte";

function renderTopBar(editor = new FakeEditor()) {
  const onMenu = vi.fn();
  render(TopBar, { editor, connection: { label: "Connected", state: "open" }, onMenu });
  return { editor, onMenu };
}

describe("TopBar", () => {
  it("shows the buffer's name, a dot while modified and its mode's label", () => {
    const editor = new FakeEditor();
    editor.defineMode({ name: "text-mode", label: "Text" });
    const buffer = editor.createBuffer({
      kind: "text",
      name: "notes.txt",
      mode: "text-mode",
      content: {},
    });
    editor.show(buffer);
    renderTopBar(editor);
    const name = screen.getByTestId("buffer-name");
    expect(name.textContent).toContain("notes.txt");
    expect(name.textContent).toContain("Text");
    expect(screen.queryByLabelText("modified")).toBeNull();
    buffer.modified = true;
    flushSync();
    expect(screen.getByLabelText("modified")).toBeTruthy();
  });

  it("runs switch-to-buffer on a tap on the name", async () => {
    const editor = new FakeEditor();
    editor.show(editor.createBuffer({ kind: "text", name: "a", mode: "text-mode", content: {} }));
    renderTopBar(editor);
    await fireEvent.click(screen.getByTestId("buffer-name"));
    expect(editor.commandNames).toEqual(["switch-to-buffer"]);
  });

  it("shows a busy mark while the editor is busy", () => {
    const { editor } = renderTopBar();
    expect(screen.queryByTestId("busy")).toBeNull();
    editor.busy = true;
    flushSync();
    expect(screen.getByTestId("busy")).toBeTruthy();
  });

  it("shows the connection's state with its label for a screen reader", () => {
    renderTopBar();
    const connection = screen.getByTestId("connection");
    expect(connection.dataset.state).toBe("open");
    expect(connection.textContent).toContain("Connected");
  });

  it("opens the menu", async () => {
    const { onMenu } = renderTopBar();
    await fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(onMenu).toHaveBeenCalledOnce();
  });
});
