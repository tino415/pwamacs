import { describe, expect, it } from "vitest";
import { startEditor } from "../kernel";
import type { Editor } from "../kernel/contract";
import { MemorySession } from "../kernel/test-support";
import { textFeature } from "../text";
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
