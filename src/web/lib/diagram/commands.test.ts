import { describe, expect, it } from "vitest";
import type { Editor } from "../kernel/contract";
import { intern } from "../lisp";
import { defineDiagramCommands } from "./commands";
import { spanKey } from "./diagram";
import { diagramController } from "./diagram-controller.svelte";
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
    defineDiagramCommands(fake.editor, fake.styles);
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
    defineDiagramCommands(fake.editor, fake.styles);
    await fake.editor.lisp.call("eval-buffer", []);
    expect(fake.messages).toEqual(["Evaluated 2 forms of init.el"]);
    expect(fake.editor.lisp.variable("doubled")).toBe(8);
  });

  it("names the line of a failure", async () => {
    const fake = fakeEditor("(+ 1 1)\n\n(no-such-function)", "text");
    defineDiagramCommands(fake.editor, fake.styles);
    await expect(fake.editor.lisp.call("eval-buffer", [])).rejects.toThrow(/line 3/);
  });

  it("evaluates the form around the point", async () => {
    const fake = fakeEditor("(+ 1 2)\n(+ 3 4)", "text");
    defineDiagramCommands(fake.editor, fake.styles);
    placePointAt(fake.editor, "(+ 1 2)\n(+ 3".length);
    await fake.editor.lisp.call("eval-defun", []);
    expect(fake.messages).toEqual(["7"]);
  });

  it("evaluates a form next to one that does not read, and names the line of that one", async () => {
    const fake = fakeEditor("(+ 1 2)\n\n(+ 3", "text");
    defineDiagramCommands(fake.editor, fake.styles);
    placePointAt(fake.editor, 2);
    await fake.editor.lisp.call("eval-defun", []);
    expect(fake.messages).toEqual(["3"]);
    placePointAt(fake.editor, "(+ 1 2)\n\n(+".length);
    await expect(fake.editor.lisp.call("eval-defun", [])).rejects.toThrow(
      "init.el, line 3: Missing )",
    );
  });

  it("names the line of an extra bracket right after a form when the point is on it", async () => {
    const fake = fakeEditor("(+ 1 2))", "text");
    defineDiagramCommands(fake.editor, fake.styles);
    placePointAt(fake.editor, 7);
    await expect(fake.editor.lisp.call("eval-defun", [])).rejects.toThrow(
      "init.el, line 1: Unexpected )",
    );
  });

  it.each(["(+ 1 2)\n\n(+ 3 ", "(+ 1 2)\n\n(+ 3\n\n"])(
    "evaluates nothing before an open form when the point is right after it in %j",
    async (source) => {
      const fake = fakeEditor(source, "text");
      defineDiagramCommands(fake.editor, fake.styles);
      placePointAt(fake.editor, source.length);
      await expect(fake.editor.lisp.call("eval-defun", [])).rejects.toThrow(
        "init.el, line 3: Missing )",
      );
      expect(fake.messages).toEqual([]);
    },
  );

  it("evaluates the form that ends right before the point", async () => {
    const fake = fakeEditor("(+ 1 2)\n(+ 3 4)", "text");
    defineDiagramCommands(fake.editor, fake.styles);
    placePointAt(fake.editor, "(+ 1 2)".length);
    await fake.editor.lisp.call("eval-defun", []);
    expect(fake.messages).toEqual(["3"]);
  });

  it("selects and moves steps in a diagram", async () => {
    const fake = fakeEditor("(defun f ()\n  (a)\n  (b))");
    defineDiagramCommands(fake.editor, fake.styles);
    await fake.editor.lisp.call("diagram-next-step", []);
    await fake.editor.lisp.call("diagram-move-step-down", []);
    expect(fake.text.value).toBe("(defun f ()\n  (b)\n  (a))");
    await fake.editor.lisp.call("diagram-move-step-up", []);
    expect(fake.text.value).toBe("(defun f ()\n  (a)\n  (b))");
  });

  it("folds and unfolds the selected step in the tree", async () => {
    const fake = fakeEditor("(defun f ()\n  (when t\n    (a)))");
    fake.styles.saved = "tree";
    defineDiagramCommands(fake.editor, fake.styles);
    const controller = diagramController(fake.editor, fake.buffer);
    await fake.editor.lisp.call("diagram-next-step", []);
    const key = spanKey(controller.selectedStep!);
    await fake.editor.lisp.call("diagram-toggle-fold", []);
    expect(controller.isFolded(key)).toBe(true);
    await fake.editor.lisp.call("diagram-toggle-fold", []);
    expect(controller.isFolded(key)).toBe(false);
  });

  for (const style of ["flow", "blocks"] as const) {
    it(`folds nothing in the ${style}`, async () => {
      const fake = fakeEditor("(defun f ()\n  (when t\n    (a)))");
      fake.styles.saved = style;
      defineDiagramCommands(fake.editor, fake.styles);
      const controller = diagramController(fake.editor, fake.buffer);
      await fake.editor.lisp.call("diagram-next-step", []);
      await expect(fake.editor.lisp.call("diagram-toggle-fold", [])).rejects.toMatchObject({
        condition: "user-error",
        message: "Only the tree folds",
      });
      expect(controller.folded).toEqual({});
    });
  }
});

describe("the diagram style", () => {
  it("is flow when nothing sets it", () => {
    const fake = fakeEditor("");
    defineDiagramCommands(fake.editor, fake.styles);
    expect(fake.editor.lisp.variable("diagram-style")).toBe(intern("flow"));
  });

  it("starts as the stored style", () => {
    const fake = fakeEditor("");
    fake.styles.saved = "tree";
    defineDiagramCommands(fake.editor, fake.styles);
    expect(fake.editor.lisp.variable("diagram-style")).toBe(intern("tree"));
  });

  it("cycles through the styles, says the new one and stores it", async () => {
    const fake = fakeEditor("(defun f ()\n  (a))");
    defineDiagramCommands(fake.editor, fake.styles);
    await fake.editor.lisp.call("diagram-cycle-style", []);
    expect(fake.editor.lisp.variable("diagram-style")).toBe(intern("blocks"));
    expect(fake.messages).toEqual(["Diagram style: blocks"]);
    expect(fake.styles.saved).toBe("blocks");
    await fake.editor.lisp.call("diagram-cycle-style", []);
    await fake.editor.lisp.call("diagram-cycle-style", []);
    expect(fake.editor.lisp.variable("diagram-style")).toBe(intern("flow"));
    expect(fake.messages).toEqual([
      "Diagram style: blocks",
      "Diagram style: tree",
      "Diagram style: flow",
    ]);
    expect(fake.styles.saved).toBe("flow");
  });

  it("cycles on from a style an evaluation set", async () => {
    const fake = fakeEditor("");
    defineDiagramCommands(fake.editor, fake.styles);
    await fake.editor.lisp.evaluateSource("(setq diagram-style 'tree)", "test");
    await fake.editor.lisp.call("diagram-cycle-style", []);
    expect(fake.messages).toEqual(["Diagram style: flow"]);
  });
});
