import { beforeEach, describe, expect, it } from "vitest";
import { loadUserConfig, userConfigPath } from "../boot/start-pwamacs";
import { startEditor } from "../kernel";
import type { Editor } from "../kernel/contract";
import { MemorySession } from "../kernel/test-support";
import { intern } from "../lisp";
import { textFeature } from "../text";
import { MachineError } from "../machine/client";
import { createFakeMachine } from "../text/fake-machine";
import { diagramFeature } from "./index";

async function reloadedEditor(session: MemorySession): Promise<Editor> {
  const features = [textFeature({ machine: createFakeMachine().machine }), diagramFeature()];
  const editor = await startEditor({ session }, features);
  await editor.restoreSession();
  await editor.runHook("after-init-hook");
  return editor;
}

describe("a diagram over a reload", () => {
  it("comes back as the diagram of its buffer", async () => {
    const session = new MemorySession();
    const before = await reloadedEditor(session);
    await before.lisp.evaluateSource(
      `(scratch-buffer) (insert "(defun f ()\\n  (a)\\n  (b))") (diagram-toggle)`,
      "test",
    );
    expect(before.current?.view).toBe("diagram");
    before.keepSession();
    expect(session.session?.buffers[0]?.saved).toMatchObject({ mode: "diagram-mode" });

    const after = await reloadedEditor(session);
    expect([after.current?.view, after.current?.mode]).toEqual(["diagram", "diagram-mode"]);
    await after.lisp.call("diagram-next-step", []);
    await after.lisp.call("diagram-toggle", []);
    expect([after.current?.view, after.current?.mode]).toEqual(["text", "lisp-mode"]);
  });
});

async function startedWithInitFile(text: string | undefined): Promise<Editor> {
  const fake = createFakeMachine();
  fake.answer("/api/files/read", (request) => {
    if (text === undefined || (request as { path: string }).path !== userConfigPath)
      throw new MachineError("not-found", "No init file");
    return { text };
  });
  const features = [textFeature({ machine: fake.machine }), diagramFeature()];
  const editor = await startEditor({ session: new MemorySession() }, features);
  await loadUserConfig(editor, fake.machine);
  return editor;
}

describe("the diagram style over a reload", () => {
  beforeEach(() => localStorage.clear());

  it("is the style the cycle chose last", async () => {
    const before = await startedWithInitFile(undefined);
    await before.lisp.call("diagram-cycle-style", []);
    await before.lisp.call("diagram-cycle-style", []);

    const after = await startedWithInitFile(undefined);
    expect(after.lisp.variable("diagram-style")).toBe(intern("tree"));
  });

  it("gives way to the init file", async () => {
    const before = await startedWithInitFile(undefined);
    await before.lisp.call("diagram-cycle-style", []);

    const after = await startedWithInitFile("(setq diagram-style 'tree)");
    expect(after.lisp.variable("diagram-style")).toBe(intern("tree"));
  });

  it("is flow when what is stored is not a style", async () => {
    localStorage.setItem("pwamacs.diagram-style", "nonsense");
    const editor = await startedWithInitFile(undefined);
    expect(editor.lisp.variable("diagram-style")).toBe(intern("flow"));
  });
});
