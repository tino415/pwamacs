import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { defineDiagramCommands } from "./commands";
import { diagramController } from "./diagram-controller.svelte";
import { fakeEditor } from "./fake-editor.svelte";
import StepToolbar from "./StepToolbar.svelte";

function setUp(addBelow?: boolean, source = "(defun f ()\n  (a)\n  (b))", head = "a") {
  const fake = fakeEditor(source);
  fake.styles.saved = "blocks";
  defineDiagramCommands(fake.editor, fake.styles);
  const controller = diagramController(fake.editor, fake.buffer);
  const step = controller.steps.find((each) => each.head === head)!;
  render(StepToolbar, { controller, step, addBelow });
  return fake;
}

describe("the step toolbar", () => {
  afterEach(cleanup);

  it("has no Add below unless asked", () => {
    setUp();
    expect(screen.getByTestId("step-edit")).toBeTruthy();
    expect(screen.queryByTestId("step-add-below")).toBeNull();
  });

  it("adds a step below its step", async () => {
    const fake = setUp(true);
    fake.answers.push("(c)");
    await fireEvent.click(screen.getByTestId("step-add-below"));
    await waitFor(() => expect(fake.text.value).toBe("(defun f ()\n  (a)\n  (c)\n  (b))"));
    expect(fake.reported).toEqual([]);
  });

  it("has no Add below for a loose step", () => {
    setUp(true, '(setq fill-column 80)\n(defcommand greet () (message "hi"))', "setq");
    expect(screen.getByTestId("step-edit")).toBeTruthy();
    expect(screen.queryByTestId("step-add-below")).toBeNull();
  });

  it("has no Add below in a body that holds no more steps", () => {
    setUp(true, "(defun f (x)\n  (if x (a) (b)))");
    expect(screen.queryByTestId("step-add-below")).toBeNull();
  });
});
