import { describe, expect, it } from "vitest";
import { defineDiagramCommands } from "./commands";
import { spanKey, type Definition, type Diagram, type Step } from "./diagram";
import { DiagramController } from "./diagram-controller.svelte";
import { fakeEditor } from "./fake-editor.svelte";
import type { DiagramStyle } from "./style";
import { slotsOf } from "./walk";

const PROGRAM = `(defcommand greet ()
  "Say hello."
  (message "hello")
  (save-buffer))
`;

const EDITED_ELSEWHERE = ";; edited\n";

function setUp() {
  const fake = fakeEditor(PROGRAM);
  const controller = new DiagramController(fake.editor, fake.buffer);
  fake.whileAsking = () => {
    fake.text.replace(0, 0, EDITED_ELSEWHERE);
    fake.whileAsking = () => {};
  };
  return { fake, controller };
}

function greet(controller: DiagramController): Definition {
  if (!controller.projection.ok) throw new Error("no diagram");
  return controller.projection.diagram.definitions[0] as Definition;
}

function firstStep(controller: DiagramController): Step {
  return greet(controller).body.steps[0] as Step;
}

describe("an edit whose question was open while the buffer changed", () => {
  const edits: [string, string[], (controller: DiagramController) => Promise<void>][] = [
    ["edit a step", ['(message "bye")'], (c) => c.editStep(firstStep(c))],
    ["edit a slot", ['"bye"'], (c) => c.editSlot(firstStep(c).slots[0]!)],
    ["add a step", ["(beep)"], (c) => c.addStepAt(greet(c).body, 1)],
    ["rename", ["wave"], (c) => c.rename(greet(c))],
    ["edit the doc", ["Wave."], (c) => c.editDoc(greet(c))],
    ["add a parameter", ["who", "string", "Who: "], (c) => c.addParameter(greet(c))],
  ];

  for (const [name, answers, edit] of edits) {
    it(`writes nothing when it would ${name}`, async () => {
      const { fake, controller } = setUp();
      fake.answers.push(...answers);
      const failure = await edit(controller).catch((error: unknown) => error);
      expect(fake.text.value).toBe(EDITED_ELSEWHERE + PROGRAM);
      expect(failure).toMatchObject({
        condition: "user-error",
        message: "The buffer changed, try again",
      });
    });
  }

  it("writes when the buffer stayed the same", async () => {
    const { fake, controller } = setUp();
    fake.whileAsking = () => {};
    fake.answers.push('(message "bye")');
    await controller.editStep(firstStep(controller));
    expect(fake.text.value).toBe(PROGRAM.replace('"hello"', '"bye"'));
  });
});

function styled(source: string, style: DiagramStyle) {
  const fake = fakeEditor(source);
  fake.styles.saved = style;
  defineDiagramCommands(fake.editor, fake.styles);
  return { fake, controller: new DiagramController(fake.editor, fake.buffer) };
}

function diagramOf(controller: DiagramController): Diagram {
  if (!controller.projection.ok) throw new Error("no diagram");
  return controller.projection.diagram;
}

function stepIn(controller: DiagramController, head: string): Step {
  const found = everyStep(diagramOf(controller)).find((step) => step.head === head);
  if (!found) throw new Error(`no step ${head}`);
  return found;
}

function everyStep(diagram: Diagram): Step[] {
  const inside = (step: Step): Step[] => [
    step,
    ...slotsOf(step).flatMap((slot) => (slot.call ? inside(slot.call) : [])),
    ...step.sections.flatMap((section) => section.body.steps.flatMap(inside)),
  ];
  return diagram.items
    .flatMap((item) => (item.type === "step" ? [item.step] : item.definition.body.steps))
    .flatMap(inside);
}

describe("the steps of the tree", () => {
  const SOURCE = "(defun f ()\n  (setq x (ignore-errors (a) (b))))";

  it("reach the steps inside a call in a slot", () => {
    const { controller } = styled(SOURCE, "tree");
    controller.select(stepIn(controller, "a"));
    expect(controller.selectedStep?.head).toBe("a");
    controller.moveStep(stepIn(controller, "a"), 1);
    expect(controller.selectedStep?.head).toBe("a");
  });

  it("leave out the steps under a folded row", () => {
    const { controller } = styled(SOURCE, "tree");
    controller.toggleFold(spanKey(stepIn(controller, "setq")));
    expect(controller.steps.map((step) => step.head)).toEqual(["setq"]);
  });
});

describe("adding below a step", () => {
  it("is offered where a body holds the step and has room", () => {
    const { controller } = styled("(defun f ()\n  (a)\n  (when t (b)))", "blocks");
    expect(controller.canAddBelow(stepIn(controller, "a"))).toBe(true);
    expect(controller.canAddBelow(stepIn(controller, "b"))).toBe(true);
  });

  it("is not offered for a loose step", () => {
    const { controller } = styled(
      '(setq fill-column 80)\n(defcommand greet () (message "hi"))',
      "tree",
    );
    expect(controller.canAddBelow(stepIn(controller, "setq"))).toBe(false);
  });

  it("is not offered for an opened call block", () => {
    const { controller } = styled("(defun f ()\n  (say (a (b (c (d 1))))))", "blocks");
    expect(controller.canAddBelow(stepIn(controller, "d"))).toBe(false);
  });

  it("is not offered in a body at its limit", () => {
    const { controller } = styled("(defun f (x)\n  (if x (a) (b)))", "blocks");
    expect(controller.canAddBelow(stepIn(controller, "a"))).toBe(false);
    expect(controller.canAddBelow(stepIn(controller, "b"))).toBe(true);
  });
});

describe("the folds through an edit", () => {
  it("stay on their rows when a step is added above them", async () => {
    const { fake, controller } = styled(
      "(defun first ()\n  (a))\n\n(defun second ()\n  (b))",
      "tree",
    );
    const [first, second] = diagramOf(controller).definitions as [Definition, Definition];
    controller.toggleFold(spanKey(second));
    fake.answers.push("(c)");
    await controller.addStepAt(first.body, 1);
    const [firstAfter, secondAfter] = diagramOf(controller).definitions as [Definition, Definition];
    expect(fake.text.value).toBe("(defun first ()\n  (a)\n  (c))\n\n(defun second ()\n  (b))");
    expect(controller.isFolded(spanKey(secondAfter))).toBe(true);
    expect(controller.isFolded(spanKey(firstAfter))).toBe(false);
  });
});
