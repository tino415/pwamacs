import { describe, expect, it } from "vitest";
import { startEditor } from "../kernel";
import { parseKeySequence } from "../kernel/keys";
import { MemorySession } from "../kernel/test-support";
import { textFeature } from "../text";
import { createFakeMachine } from "../text/fake-machine";
import { MemoryStyleStore } from "./fake-editor.svelte";
import { diagramFeature } from "./index";

async function diagramKeymap() {
  const features = [
    textFeature({ machine: createFakeMachine().machine }),
    diagramFeature({ styles: new MemoryStyleStore() }),
  ];
  const editor = await startEditor({ session: new MemorySession() }, features);
  const keymap = editor.keymapNamed("diagram-mode-map");
  if (!keymap) throw new Error("no diagram-mode-map");
  return keymap;
}

describe("the keys of a diagram", () => {
  it("fold with f and leave TAB to move between the buttons", async () => {
    const keymap = await diagramKeymap();
    expect(keymap.lookup(parseKeySequence("f"))).toEqual({
      kind: "command",
      command: "diagram-toggle-fold",
    });
    expect(keymap.lookup(parseKeySequence("TAB"))).toEqual({ kind: "unbound" });
  });
});
