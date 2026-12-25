import { spanKey, type Body, type Definition, type Diagram, type Step } from "./diagram";

export type OpenedSlots = Readonly<Record<string, boolean>>;

export function stepsInOrder(diagram: Diagram, opened: OpenedSlots): Step[] {
  return topLevelSteps(diagram).flatMap((step) => withInnerSteps(step, opened));
}

export function bodiesOf(diagram: Diagram, opened: OpenedSlots): Body[] {
  const bodies = diagram.definitions.map((definition) => definition.body);
  for (const step of stepsInOrder(diagram, opened)) {
    bodies.push(...step.sections.map((section) => section.body));
  }
  return bodies;
}

export function definitionAround(diagram: Diagram, position: number): Definition | undefined {
  return diagram.definitions.find(
    (definition) => definition.start <= position && position < definition.end,
  );
}

function topLevelSteps(diagram: Diagram): Step[] {
  return diagram.items.flatMap((item) =>
    item.type === "step" ? [item.step] : item.definition.body.steps,
  );
}

function withInnerSteps(step: Step, opened: OpenedSlots): Step[] {
  const openedCalls = [...step.slots, ...step.sections.flatMap((section) => section.slots)]
    .filter((slot) => slot.call && opened[spanKey(slot)])
    .map((slot) => slot.call as Step);
  const inner = [...openedCalls, ...step.sections.flatMap((section) => section.body.steps)];
  return [step, ...inner.flatMap((each) => withInnerSteps(each, opened))];
}
