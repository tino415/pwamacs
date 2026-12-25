import { describe, expect, it } from "vitest";
import { readSource } from "../lisp";
import { spanKey, type Diagram, type Slot, type Step } from "./diagram";
import { projectTree } from "./projection";
import { callsShownIn, type OpenedSlots } from "./shown-calls";
import { stepsInOrder } from "./walk";

const PROGRAM = `(defcommand deep ()
  (message (one (two (three (four "x")))))
  (save-buffer))`;

function diagram(): Diagram {
  return projectTree(readSource(PROGRAM), () => undefined);
}

function callSlotNamed(head: string, slots: Slot[]): Slot {
  for (const slot of slots) {
    if (!slot.call) continue;
    if (slot.call.head === head) return slot;
    const inner = callSlotNamedOrNothing(head, slot.call.slots);
    if (inner) return inner;
  }
  throw new Error(`no call ${head}`);
}

function callSlotNamedOrNothing(head: string, slots: Slot[]): Slot | undefined {
  try {
    return callSlotNamed(head, slots);
  } catch {
    return undefined;
  }
}

function opening(...heads: string[]): OpenedSlots {
  const message = diagram().definitions[0]?.body.steps[0] as Step;
  return Object.fromEntries(
    heads.map((head) => [spanKey(callSlotNamed(head, message.slots)), true]),
  );
}

function heads(style: "flow" | "blocks" | "tree", opened: OpenedSlots): string[] {
  return stepsInOrder(diagram(), callsShownIn(style, opened)).map((step) => step.head);
}

describe("the calls a style shows as steps of their own", () => {
  it("are, in the flow, the opened calls whose holders are opened too", () => {
    expect(heads("flow", opening("one"))).toEqual(["message", "one", "save-buffer"]);
    expect(heads("flow", opening("one", "two"))).toEqual(["message", "one", "two", "save-buffer"]);
    expect(heads("flow", opening("two"))).toEqual(["message", "save-buffer"]);
  });

  it("are none in the tree, which draws every call as a row of its slot", () => {
    expect(heads("tree", opening("one", "two"))).toEqual(["message", "save-buffer"]);
  });

  it("are, in the blocks, the opened calls under the ones drawn in place", () => {
    expect(heads("blocks", opening())).toEqual(["message", "save-buffer"]);
    expect(heads("blocks", opening("four"))).toEqual(["message", "four", "save-buffer"]);
  });

  it("leave out, in the blocks, an opened mark on a call that is drawn in place", () => {
    expect(heads("blocks", opening("one"))).toEqual(["message", "save-buffer"]);
  });
});
