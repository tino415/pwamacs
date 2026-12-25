import "@testing-library/svelte/vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { keyDownWasPrevented } from "./dom-events";
import { describe, expect, it, vi } from "vitest";
import EditorScreen from "./EditorScreen.svelte";
import { FakeEditor } from "./fake-editor.svelte";
import FocusProbeView from "./FocusProbeView.svelte";

function renderScreen() {
  const editor = new FakeEditor();
  const content = { focusCalls: 0 };
  const onLogOut = vi.fn();
  render(EditorScreen, {
    editor,
    views: { probe: FocusProbeView },
    connection: { label: "Connected", state: "open" },
    onLogOut,
    notice: undefined,
  });
  const showProbe = () => {
    editor.show(editor.createBuffer({ kind: "probe", name: "p", mode: "m", content }));
    flushSync();
  };
  return { editor, content, onLogOut, showProbe };
}

describe("EditorScreen", () => {
  it("draws the top bar, the start screen, the echo area and the key row", () => {
    renderScreen();
    for (const id of ["top-bar", "start-screen", "echo-area", "key-row"]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.queryByTestId("prefix-sheet")).toBeNull();
    expect(screen.queryByTestId("minibuffer")).toBeNull();
  });

  it("prevents the default of a key the kernel handled", () => {
    const { editor } = renderScreen();
    editor.keys.keyboardOutcome = "handled";
    expect(keyDownWasPrevented(document.body, { key: "x", code: "KeyX", ctrlKey: true })).toBe(
      true,
    );
    expect(editor.keys.keyboardPresses).toEqual(["C-x"]);
  });

  it("leaves a key the kernel did not handle to the browser", () => {
    const { editor } = renderScreen();
    expect(keyDownWasPrevented(document.body, { key: "a", code: "KeyA" })).toBe(false);
    expect(editor.keys.keyboardPresses).toEqual(["a"]);
  });

  it("opens the prefix sheet while keys are pending", () => {
    const { editor } = renderScreen();
    editor.keys.openPrefix(["C-x"], [{ key: "C-s", label: "Save", isPrefix: false }]);
    flushSync();
    expect(screen.getByTestId("prefix-sheet")).toBeTruthy();
  });

  it("opens the menu and runs its entries", async () => {
    const { editor, onLogOut } = renderScreen();
    await fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    await fireEvent.click(screen.getByRole("menuitem", { name: /Messages/ }));
    expect(editor.commandNames).toEqual(["view-messages"]);
    expect(screen.queryByTestId("menu-sheet")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    await fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    expect(onLogOut).toHaveBeenCalledOnce();
  });

  it("does not focus the view on start-up before a touch", () => {
    const { content, showProbe } = renderScreen();
    showProbe();
    expect(content.focusCalls).toBe(0);
  });

  it("focuses the view when a buffer is shown after a touch", () => {
    const { content, showProbe } = renderScreen();
    fireEvent.pointerDown(document.body);
    showProbe();
    expect(content.focusCalls).toBe(1);
  });

  it("focuses the minibuffer's input when it opens and the view when it closes", () => {
    const { editor, content, showProbe } = renderScreen();
    showProbe();
    fireEvent.pointerDown(document.body);
    editor.minibuffer.open("M-x ");
    flushSync();
    expect(document.activeElement).toBe(screen.getByTestId("minibuffer-input"));
    editor.minibuffer.quit();
    flushSync();
    expect(content.focusCalls).toBe(1);
  });

  it("focuses the view when the prefix sheet closes", async () => {
    const { editor, content, showProbe } = renderScreen();
    showProbe();
    fireEvent.pointerDown(document.body);
    editor.keys.openPrefix(["C-x"], []);
    flushSync();
    await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(content.focusCalls).toBe(1);
  });
});
