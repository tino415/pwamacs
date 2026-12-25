import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import DiagramView from "./DiagramView.svelte";
import { fakeEditor, type FakeEditor } from "./fake-editor.svelte";

const PROGRAM = `(defcommand greet ()
  "Say hello."
  (save-buffer)
  (when (buffer-modified-p)
    (message "hello")))
`;

function setUp(source = PROGRAM): FakeEditor {
  const fake = fakeEditor(source);
  fake.editor.lisp.defineFunction({
    name: "say",
    doc: "Say a text.",
    parameters: [{ name: "text", kind: "string" }],
    run: (value) => value,
  });
  render(DiagramView, { editor: fake.editor, buffer: fake.buffer });
  return fake;
}

function heads(): (string | null)[] {
  return screen.getAllByTestId("step").map((step) => step.getAttribute("data-step"));
}

describe("the diagram view", () => {
  afterEach(cleanup);

  it("draws the steps of a definition", () => {
    setUp();
    expect(screen.getByRole("heading", { name: "greet" })).toBeTruthy();
    expect(heads()).toEqual(["save-buffer", "when", "message"]);
    expect(screen.getAllByTestId("slot").map((slot) => slot.textContent?.trim())).toEqual([
      "condition (buffer-modified-p)",
      '"hello"',
    ]);
  });

  it("inserts the chosen call into the text", async () => {
    const fake = setUp();
    fake.answers.push("say");
    fake.values.push("hi there");
    const adds = screen.getAllByTestId("add-step");
    await fireEvent.click(adds[adds.length - 1] as HTMLElement);
    await waitFor(() => expect(heads()).toEqual(["save-buffer", "when", "message", "say"]));
    expect(fake.text.value).toBe(`(defcommand greet ()
  "Say hello."
  (save-buffer)
  (when (buffer-modified-p)
    (message "hello"))
  (say "hi there"))
`);
    expect(fake.reported).toEqual([]);
  });

  it("deletes the selected step", async () => {
    const fake = setUp();
    const first = screen.getAllByTestId("step")[0] as HTMLElement;
    await fireEvent.click(within(first).getAllByRole("button")[0] as HTMLElement);
    await fireEvent.click(screen.getByTestId("step-delete"));
    await waitFor(() => expect(heads()).toEqual(["when", "message"]));
    expect(fake.text.value).not.toContain("save-buffer");
  });

  it("shows why a text does not read", async () => {
    const fake = setUp("(defun f ()\n  (oops");
    expect(screen.getByTestId("parse-error").textContent).toContain("Line 2");
    await fireEvent.click(screen.getByTestId("show-text"));
    expect(fake.buffer.view).toBe("text");
    expect(fake.buffer.mode).toBe("lisp-mode");
  });

  it("lights up the steps a run went through", async () => {
    const fake = setUp('(defcommand shout ()\n  "Shout."\n  (say "loud"))\n');
    await fireEvent.click(screen.getByTestId("run-definition"));
    await waitFor(() => expect(screen.getByTestId("step-value").textContent).toBe('"loud"'));
    expect(fake.editor.runCommand).toHaveBeenCalledWith("shout");
  });
});
