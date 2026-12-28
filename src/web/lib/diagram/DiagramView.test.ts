import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineDiagramCommands } from "./commands";
import DiagramView from "./DiagramView.svelte";
import { fakeEditor, type FakeEditor } from "./fake-editor.svelte";
import type { DiagramStyle } from "./style";

const PROGRAM = `(defcommand greet ()
  "Say hello."
  (save-buffer)
  (when (buffer-modified-p)
    (message "hello")))
`;

function setUp(source = PROGRAM, style?: DiagramStyle): FakeEditor {
  const fake = fakeEditor(source);
  fake.styles.saved = style;
  fake.editor.lisp.defineFunction({
    name: "say",
    doc: "Say a text.",
    parameters: [{ name: "text", kind: "string" }],
    run: (value) => value,
  });
  defineDiagramCommands(fake.editor, fake.styles);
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

  it("shows the label of a when once", () => {
    setUp();
    const when = screen.getAllByTestId("step").find((step) => step.dataset.step === "when");
    expect(within(when as HTMLElement).getAllByText("when")).toHaveLength(1);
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
    const points: unknown[] = [];
    fake.editor.lisp.defineFunction({
      name: "goto-char",
      doc: "Move the point.",
      parameters: [{ name: "position", kind: "number" }],
      run: (position) => void points.push(position),
    });
    expect(screen.getByTestId("parse-error").textContent).toContain("Line 2");
    await fireEvent.click(screen.getByTestId("show-text"));
    expect(fake.buffer.view).toBe("text");
    expect(fake.buffer.mode).toBe("lisp-mode");
    await waitFor(() => expect(points).toEqual(["(defun f ()\n  (".length]));
    expect(fake.reported).toEqual([]);
  });

  it("lights up the steps a run went through", async () => {
    const fake = setUp('(defcommand shout ()\n  "Shout."\n  (say "loud"))\n');
    await fireEvent.click(screen.getByTestId("run-definition"));
    await waitFor(() => expect(screen.getByTestId("step-value").textContent).toBe('"loud"'));
    expect(fake.editor.runCommand).toHaveBeenCalledWith("shout");
  });

  it("carries the style on its root", () => {
    setUp();
    expect(screen.getByTestId("diagram").dataset.style).toBe("flow");
  });

  it("draws the blocks and then the tree as the style cycles", async () => {
    const fake = setUp();
    await fake.editor.lisp.call("diagram-cycle-style", []);
    await waitFor(() => expect(screen.getByTestId("diagram").dataset.style).toBe("blocks"));
    const blocks = screen.getByTestId("blocks-items");
    const definitions = screen.getAllByTestId("definition");
    expect(definitions.map((each) => blocks.contains(each))).toEqual([true]);
    expect(screen.getByTestId("new-command")).toBeTruthy();
    await fake.editor.lisp.call("diagram-cycle-style", []);
    await waitFor(() => expect(screen.getByTestId("tree-items")).toBeTruthy());
    expect(screen.queryByTestId("blocks-items")).toBeNull();
    await fake.editor.lisp.call("diagram-cycle-style", []);
    await waitFor(() => expect(heads()).toEqual(["save-buffer", "when", "message"]));
  });

  it("follows a setq of diagram-style in an evaluation", async () => {
    const fake = setUp();
    await fake.editor.lisp.evaluateSource("(setq diagram-style 'tree)", "test");
    await waitFor(() => expect(screen.getByTestId("tree-items")).toBeTruthy());
    expect(screen.getByTestId("diagram").dataset.style).toBe("tree");
  });

  for (const style of ["flow", "blocks", "tree"] as const) {
    it(`draws a part that does not read among the ones that do, in the ${style}`, async () => {
      setUp(`(defun f ()\n  (oops\n\n${PROGRAM}`, style);
      expect(screen.getByTestId("unreadable-text").textContent).toBe("(defun f ()\n  (oops");
      expect(screen.getAllByTestId("definition")).toHaveLength(1);
      expect(screen.getByTestId("new-command")).toBeTruthy();
      await fireEvent.click(screen.getByTestId("close-brackets"));
      await waitFor(() => expect(screen.queryByTestId("parse-error")).toBeNull());
      expect(screen.getAllByTestId("definition")).toHaveLength(2);
    });
  }

  it("starts an empty text with a command", async () => {
    const fake = setUp("");
    fake.answers.push("greet");
    await fireEvent.click(screen.getByTestId("new-command"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "greet" })).toBeTruthy());
    expect(fake.text.value).toBe('(defcommand greet ()\n  "Describe what this command does.")\n');
  });

  it("offers an edit, and no closing, of one line with a string left open", () => {
    setUp('(message "hi)');
    expect(screen.getByTestId("edit-unreadable")).toBeTruthy();
    expect(screen.queryByTestId("close-brackets")).toBeNull();
  });

  it("offers no edit of a part longer than a line", () => {
    setUp("(when t\n  (oops)");
    expect(screen.getByTestId("close-brackets")).toBeTruthy();
    expect(screen.queryByTestId("edit-unreadable")).toBeNull();
  });

  it.each<[DiagramStyle, string]>([
    ["flow", ".head"],
    ["blocks", '[data-testid="step-title"]'],
    ["tree", ".title"],
  ])("clears the last message when a step is selected in %s", async (style, title) => {
    const fake = setUp(undefined, style);
    const step = screen.getAllByTestId("step")[0]!;
    await fireEvent.click(step.querySelector(title)!);
    expect(fake.echoClears).toBe(1);
  });

  it("clears the last message when one of its buttons is pressed", async () => {
    const fake = setUp();
    fake.answers.push("wave");
    await fireEvent.click(screen.getByTestId("rename-definition"));
    expect(fake.echoClears).toBe(1);
  });
});

describe("the selected step", () => {
  const scrolled: [string | undefined, ScrollIntoViewOptions | boolean | undefined][] = [];

  beforeEach(() => {
    Element.prototype.scrollIntoView = function (
      this: HTMLElement,
      options?: ScrollIntoViewOptions | boolean,
    ) {
      scrolled.push([this.dataset.step, options]);
    };
  });

  afterEach(() => {
    cleanup();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    scrolled.length = 0;
  });

  for (const style of ["flow", "blocks", "tree"] as const) {
    it(`is scrolled into view once each time it changes, in the ${style}`, async () => {
      const fake = setUp(PROGRAM, style);
      await fake.editor.lisp.call("diagram-next-step", []);
      await fake.editor.lisp.call("diagram-next-step", []);
      await waitFor(() =>
        expect(scrolled).toEqual([
          ["save-buffer", { block: "nearest" }],
          ["when", { block: "nearest" }],
        ]),
      );
    });
  }
});
