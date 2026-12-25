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

  describe("a focused control", () => {
    function inputOnPage(tag: "input" | "textarea" | "select") {
      const control = document.createElement(tag);
      document.body.append(control);
      return control;
    }

    it.each(["input", "textarea", "select"] as const)(
      "keeps plain and shifted keys typed into a %s",
      (tag) => {
        const { editor } = renderScreen();
        editor.keys.keyboardOutcome = "handled";
        const control = inputOnPage(tag);
        expect(keyDownWasPrevented(control, { key: "q", code: "KeyQ" })).toBe(false);
        expect(keyDownWasPrevented(control, { key: "N", code: "KeyN", shiftKey: true })).toBe(
          false,
        );
        expect(editor.keys.keyboardPresses).toEqual([]);
        control.remove();
      },
    );

    it("keeps plain keys typed into an input inside the buffer view, as a list's filter", () => {
      const { editor, showProbe } = renderScreen();
      showProbe();
      editor.keys.keyboardOutcome = "handled";
      const filter = document.createElement("input");
      filter.type = "search";
      screen.getByTestId("buffer-host").append(filter);
      expect(keyDownWasPrevented(filter, { key: "q", code: "KeyQ" })).toBe(false);
      expect(editor.keys.keyboardPresses).toEqual([]);
    });

    it("gives Enter typed into a one-line input to the keymaps, as a list's filter", () => {
      const { editor, showProbe } = renderScreen();
      showProbe();
      editor.keys.keyboardOutcome = "handled";
      const filter = document.createElement("input");
      filter.type = "search";
      screen.getByTestId("buffer-host").append(filter);
      expect(keyDownWasPrevented(filter, { key: "Enter", code: "Enter" })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["RET"]);
    });

    it("keeps Enter typed into a textarea", () => {
      const { editor } = renderScreen();
      editor.keys.keyboardOutcome = "handled";
      const control = inputOnPage("textarea");
      expect(keyDownWasPrevented(control, { key: "Enter", code: "Enter" })).toBe(false);
      expect(editor.keys.keyboardPresses).toEqual([]);
      control.remove();
    });

    it("gives a plain key typed into an input to the keymaps while a prefix waits", () => {
      const { editor } = renderScreen();
      editor.keys.openPrefix(["C-x"], []);
      flushSync();
      editor.keys.keyboardOutcome = "handled";
      const control = inputOnPage("textarea");
      expect(keyDownWasPrevented(control, { key: "b", code: "KeyB" })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["b"]);
      control.remove();
    });

    it("gives chords typed into an input to the keymaps", () => {
      const { editor } = renderScreen();
      editor.keys.keyboardOutcome = "handled";
      const control = inputOnPage("input");
      expect(keyDownWasPrevented(control, { key: "g", code: "KeyG", ctrlKey: true })).toBe(true);
      expect(keyDownWasPrevented(control, { key: "x", code: "KeyX", altKey: true })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["C-g", "M-x"]);
      control.remove();
    });

    it("gives keys typed into the minibuffer's input to the keymaps", () => {
      const { editor } = renderScreen();
      editor.minibuffer.open("M-x ");
      flushSync();
      editor.keys.keyboardOutcome = "handled";
      const input = screen.getByTestId("minibuffer-input");
      expect(keyDownWasPrevented(input, { key: "Enter", code: "Enter" })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["RET"]);
    });

    it("lets Enter and Space press a focused button", () => {
      const { editor } = renderScreen();
      editor.keys.keyboardOutcome = "handled";
      const menu = screen.getByRole("button", { name: "Menu" });
      expect(keyDownWasPrevented(menu, { key: "Enter", code: "Enter" })).toBe(false);
      expect(keyDownWasPrevented(menu, { key: " ", code: "Space" })).toBe(false);
      expect(editor.keys.keyboardPresses).toEqual([]);
    });

    it("gives other keys on a focused button to the keymaps", () => {
      const { editor } = renderScreen();
      editor.keys.keyboardOutcome = "handled";
      const menu = screen.getByRole("button", { name: "Menu" });
      expect(keyDownWasPrevented(menu, { key: "q", code: "KeyQ" })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["q"]);
    });

    it("gives Enter on a button inside the buffer view to the keymaps", () => {
      const { editor, showProbe } = renderScreen();
      showProbe();
      editor.keys.keyboardOutcome = "handled";
      const button = document.createElement("button");
      screen.getByTestId("buffer-host").append(button);
      expect(keyDownWasPrevented(button, { key: "Enter", code: "Enter" })).toBe(true);
      expect(editor.keys.keyboardPresses).toEqual(["RET"]);
    });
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
