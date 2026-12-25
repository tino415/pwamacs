import { describe, expect, it } from "vitest";
import type { Editor } from "../kernel/contract";
import { defineDiagramCommands } from "./commands";
import { fakeEditor } from "./fake-editor.svelte";

function placePointAt(editor: Editor, offset: number): void {
  editor.lisp.defineFunction({
    name: "point",
    doc: "Return the position of the point, the first position being 1.",
    parameters: [],
    run: () => offset + 1,
  });
}

describe("the diagram commands", () => {
  it("toggles a Lisp buffer between its text and its diagram", async () => {
    const fake = fakeEditor('(message "hi")', "text");
    defineDiagramCommands(fake.editor);
    await fake.editor.lisp.call("diagram-toggle", []);
    expect([fake.buffer.view, fake.buffer.mode]).toEqual(["diagram", "diagram-mode"]);
    await fake.editor.lisp.call("diagram-toggle", []);
    expect([fake.buffer.view, fake.buffer.mode]).toEqual(["text", "lisp-mode"]);
    fake.buffer.mode = "text-mode";
    await expect(fake.editor.lisp.call("diagram-toggle", [])).rejects.toMatchObject({
      condition: "user-error",
    });
  });

  it("evaluates the buffer and says how many forms", async () => {
    const fake = fakeEditor("(defun double (x) (* x 2))\n(defvar doubled (double 4))", "text");
    defineDiagramCommands(fake.editor);
    await fake.editor.lisp.call("eval-buffer", []);
    expect(fake.messages).toEqual(["Evaluated 2 forms of init.el"]);
    expect(fake.editor.lisp.variable("doubled")).toBe(8);
  });

  it("names the line of a failure", async () => {
    const fake = fakeEditor("(+ 1 1)\n\n(no-such-function)", "text");
    defineDiagramCommands(fake.editor);
    await expect(fake.editor.lisp.call("eval-buffer", [])).rejects.toThrow(/line 3/);
  });

  it("evaluates the form around the point", async () => {
    const fake = fakeEditor("(+ 1 2)\n(+ 3 4)", "text");
    defineDiagramCommands(fake.editor);
    placePointAt(fake.editor, "(+ 1 2)\n(+ 3".length);
    await fake.editor.lisp.call("eval-defun", []);
    expect(fake.messages).toEqual(["7"]);
  });

  it("evaluates the form that ends right before the point", async () => {
    const fake = fakeEditor("(+ 1 2)\n(+ 3 4)", "text");
    defineDiagramCommands(fake.editor);
    placePointAt(fake.editor, "(+ 1 2)".length);
    await fake.editor.lisp.call("eval-defun", []);
    expect(fake.messages).toEqual(["3"]);
  });

  it("selects and moves steps in a diagram", async () => {
    const fake = fakeEditor("(defun f ()\n  (a)\n  (b))");
    defineDiagramCommands(fake.editor);
    await fake.editor.lisp.call("diagram-next-step", []);
    await fake.editor.lisp.call("diagram-move-step-down", []);
    expect(fake.text.value).toBe("(defun f ()\n  (b)\n  (a))");
    await fake.editor.lisp.call("diagram-move-step-up", []);
    expect(fake.text.value).toBe("(defun f ()\n  (a)\n  (b))");
  });
});
