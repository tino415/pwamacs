import type { Body, Definition, Diagram, Slot, Step } from "./diagram";

export type CallsShownAsSteps = (step: Step) => Step[];

export function stepsInOrder(diagram: Diagram, callsShown: CallsShownAsSteps): Step[] {
  return topLevelSteps(diagram).flatMap((step) => withInnerSteps(step, callsShown));
}

export function bodiesOf(diagram: Diagram, callsShown: CallsShownAsSteps): Body[] {
  const bodies = diagram.definitions.map((definition) => definition.body);
  for (const step of stepsInOrder(diagram, callsShown)) {
    bodies.push(...step.sections.map((section) => section.body));
  }
  return bodies;
}

export function definitionAround(diagram: Diagram, position: number): Definition | undefined {
  return diagram.definitions.find(
    (definition) => definition.start <= position && position < definition.end,
  );
}

export function slotsOf(step: Step): Slot[] {
  return [...step.slots, ...step.sections.flatMap((section) => section.slots)];
}

function topLevelSteps(diagram: Diagram): Step[] {
  return diagram.items.flatMap((item) =>
    item.type === "step" ? [item.step] : item.definition.body.steps,
  );
}

function withInnerSteps(step: Step, callsShown: CallsShownAsSteps): Step[] {
  const inner = [...callsShown(step), ...step.sections.flatMap((section) => section.body.steps)];
  return [step, ...inner.flatMap((each) => withInnerSteps(each, callsShown))];
}
