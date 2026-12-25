import { afterEach, describe, expect, test, vi } from "vitest";
import { keepSessionWhenPageLeaves } from "./keep-session";

describe("keeping the session when the page leaves", () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  function watchedEditor() {
    const editor = { keepSession: vi.fn() };
    stop = keepSessionWhenPageLeaves(editor);
    return editor;
  }

  function setVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  test("keeps it on pagehide", () => {
    const editor = watchedEditor();
    window.dispatchEvent(new Event("pagehide"));
    expect(editor.keepSession).toHaveBeenCalledTimes(1);
  });

  test("keeps it when the page becomes hidden, not when it shows again", () => {
    const editor = watchedEditor();
    setVisibility("hidden");
    setVisibility("visible");
    expect(editor.keepSession).toHaveBeenCalledTimes(1);
  });

  test("stops listening once stopped", () => {
    const editor = watchedEditor();
    stop?.();
    window.dispatchEvent(new Event("pagehide"));
    setVisibility("hidden");
    expect(editor.keepSession).not.toHaveBeenCalled();
  });
});
