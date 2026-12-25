import { foldedCallSlots } from "./blocks/nesting";
import { spanKey, type Slot, type Step } from "./diagram";
import type { DiagramStyle } from "./style";
import { slotsOf, type CallsShownAsSteps } from "./walk";

export type OpenedSlots = Readonly<Record<string, boolean>>;

export function callsShownIn(style: DiagramStyle, opened: OpenedSlots): CallsShownAsSteps {
  if (style === "tree") return () => [];
  const openable = style === "blocks" ? foldedCallSlots : callSlots;
  return (step) =>
    openable(slotsOf(step))
      .filter((slot) => opened[spanKey(slot)])
      .map((slot) => slot.call as Step);
}

function callSlots(slots: Slot[]): Slot[] {
  return slots.filter((slot) => slot.call);
}
