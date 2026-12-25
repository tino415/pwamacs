import { describe, expect, it } from "vitest";
import type { Definition, Step } from "./diagram";
import { DiagramController } from "./diagram-controller.svelte";
import { fakeEditor } from "./fake-editor.svelte";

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
