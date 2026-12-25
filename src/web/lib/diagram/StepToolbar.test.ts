import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { diagramController } from "./diagram-controller.svelte";
import { fakeEditor } from "./fake-editor.svelte";
import StepToolbar from "./StepToolbar.svelte";

function setUp(addBelow?: boolean) {
  const fake = fakeEditor("(defun f ()\n  (a)\n  (b))");
  const controller = diagramController(fake.editor, fake.buffer);
  const step = controller.steps[0]!;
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
});
