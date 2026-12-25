import type { Buffer, Editor } from "../kernel/contract";
import { intern, LispError, printValue, readSource, ReadError, type NativeFunction } from "../lisp";
import type { TextContent } from "../text/contract";
import { spanKey } from "./diagram";
import { diagramController, type DiagramController } from "./diagram-controller.svelte";
import { nextStyle } from "./style";
import type { StyleStore } from "./style-store";
import { defineStyleVariable, STYLE_VARIABLE, styleIn } from "./style-variable.svelte";
import { lineNumberAt } from "./text-layout";

export const DIAGRAM_VIEW = "diagram";
export const DIAGRAM_MODE = "diagram-mode";
export const LISP_MODE = "lisp-mode";

type Command = Omit<NativeFunction, "parameters" | "interactive" | "category">;

export function defineDiagramCommands(editor: Editor, styles: StyleStore): void {
  defineStyleVariable(editor, styles);
  for (const command of diagramCommands(editor, styles)) {
    editor.lisp.defineFunction({ ...command, parameters: [], interactive: true, category: "Lisp" });
  }
  editor.lisp.defineFunction({
    name: "diagram-show-restored",
    doc: "Show as a diagram each Lisp buffer that a reload brought back in diagram-mode.",
    parameters: [],
    category: "Lisp",
    run: () => showRestoredDiagrams(editor),
  });
}

function diagramCommands(editor: Editor, styles: StyleStore): Command[] {
  const inDiagram = (act: (controller: DiagramController) => unknown) => () =>
    act(currentDiagram(editor));
  const onSelected = (
    act: (
      controller: DiagramController,
      step: NonNullable<DiagramController["selectedStep"]>,
    ) => unknown,
  ) =>
    inDiagram((controller) => {
      const step = controller.selectedStep;
      if (!step) throw new LispError("user-error", "Select a step first");
      return act(controller, step);
    });
  return [
    {
      name: "diagram-toggle",
      label: "Diagram",
      doc: "Show this Lisp buffer as a diagram, or a diagram as its text.",
      run: () => toggleDiagram(editor),
    },
    {
      name: "diagram-cycle-style",
      label: "Style",
      doc: "Draw every diagram in the next style: flow, blocks or tree.",
      run: () => cycleStyle(editor, styles),
    },
    {
      name: "eval-buffer",
      label: "Eval",
      doc: "Evaluate the text of this buffer and say how many forms it evaluated.",
      run: () => evalBuffer(editor),
    },
    {
      name: "eval-defun",
      label: "Eval form",
      doc: "Evaluate the top-level form around the point and show its value.",
      run: () => evalDefun(editor),
    },
    {
      name: "diagram-next-step",
      label: "Next",
      doc: "Select the next step of the diagram.",
      run: inDiagram((controller) => controller.selectNext(1)),
    },
    {
      name: "diagram-previous-step",
      label: "Previous",
      doc: "Select the previous step of the diagram.",
      run: inDiagram((controller) => controller.selectNext(-1)),
    },
    {
      name: "diagram-add-step",
      label: "Add step",
      doc: "Add a step after the selected one, or at the end of the last definition.",
      run: inDiagram((controller) => controller.addStepAfter(undefined)),
    },
    {
      name: "diagram-edit-step",
      label: "Edit",
      doc: "Edit the text of the selected step.",
      run: onSelected((controller, step) => controller.editStep(step)),
    },
    {
      name: "diagram-delete-step",
      label: "Delete",
      doc: "Delete the selected step.",
      run: onSelected((controller, step) => controller.deleteStep(step)),
    },
    {
      name: "diagram-move-step-up",
      label: "Up",
      doc: "Move the selected step before the one above it.",
      run: onSelected((controller, step) => controller.moveStep(step, -1)),
    },
    {
      name: "diagram-move-step-down",
      label: "Down",
      doc: "Move the selected step after the one below it.",
      run: onSelected((controller, step) => controller.moveStep(step, 1)),
    },
    {
      name: "diagram-toggle-fold",
      label: "Fold",
      doc: "Fold the selected step of the tree, or unfold it.",
      run: onSelected((controller, step) => {
        if (controller.style !== "tree") throw new LispError("user-error", "Only the tree folds");
        controller.toggleFold(spanKey(step));
      }),
    },
    {
      name: "diagram-run-definition",
      label: "Run",
      doc: "Evaluate the buffer and run the definition holding the selected step.",
      run: inDiagram((controller) => {
        const definition = controller.definitionOfSelection();
        if (!definition) throw new LispError("user-error", "Select a step of a command first");
        return controller.run(definition);
      }),
    },
    {
      name: "diagram-new-command",
      label: "New command",
      doc: "Add a new command at the end of the buffer.",
      run: inDiagram((controller) => controller.newCommand()),
    },
  ];
}

function currentDiagram(editor: Editor): DiagramController {
  const buffer = editor.current;
  if (!buffer || buffer.view !== DIAGRAM_VIEW)
    throw new LispError("user-error", "Not in a diagram");
  return diagramController(editor, buffer);
}

function toggleDiagram(editor: Editor): void {
  const buffer = editor.current;
  if (buffer && buffer.view === DIAGRAM_VIEW) {
    buffer.view = "text";
    buffer.mode = LISP_MODE;
    return;
  }
  if (buffer && buffer.kind === "text" && buffer.mode === LISP_MODE) {
    buffer.view = DIAGRAM_VIEW;
    buffer.mode = DIAGRAM_MODE;
    return;
  }
  throw new LispError("user-error", "Only a Lisp buffer has a diagram");
}

function cycleStyle(editor: Editor, styles: StyleStore): void {
  const style = nextStyle(styleIn(editor));
  editor.lisp.setVariable(STYLE_VARIABLE, intern(style));
  styles.save(style);
  editor.message(`Diagram style: ${style}`);
}

function showRestoredDiagrams(editor: Editor): null {
  for (const buffer of editor.buffers) {
    if (buffer.kind === "text" && buffer.mode === DIAGRAM_MODE) buffer.view = DIAGRAM_VIEW;
  }
  return null;
}

async function evalBuffer(editor: Editor): Promise<void> {
  const buffer = lispBuffer(editor);
  const source = textOf(buffer);
  await evaluateNamingTheLine(editor, source, buffer.name);
  const count = readSource(source).forms.length;
  editor.message(`Evaluated ${count} ${count === 1 ? "form" : "forms"} of ${buffer.name}`);
}

async function evalDefun(editor: Editor): Promise<void> {
  const buffer = lispBuffer(editor);
  const source = textOf(buffer);
  const position = await offsetOfPoint(editor, buffer);
  const forms = readSource(source).forms;
  const form =
    forms.find((each) => each.start <= position && position <= each.end) ??
    forms.filter((each) => each.end <= position).at(-1);
  if (!form) throw new LispError("user-error", "No form here");
  const blankBefore = source.slice(0, form.start).replace(/[^\n]/g, " ");
  const value = await evaluateNamingTheLine(
    editor,
    blankBefore + source.slice(form.start, form.end),
    buffer.name,
  );
  editor.message(printValue(value));
}

async function offsetOfPoint(editor: Editor, buffer: Buffer): Promise<number> {
  if (buffer.view === DIAGRAM_VIEW) {
    const step = diagramController(editor, buffer).selectedStep;
    if (!step) throw new LispError("user-error", "Select a step first");
    return step.start;
  }
  const point = await editor.lisp.call("point", []);
  if (typeof point !== "number") throw new LispError("error", "The point is not a number");
  return point - 1;
}

async function evaluateNamingTheLine(editor: Editor, source: string, origin: string) {
  try {
    return await editor.lisp.evaluateSource(source, origin);
  } catch (error) {
    const position = positionOf(error);
    if (position === undefined || !(error instanceof Error)) throw error;
    const condition = error instanceof LispError ? error.condition : "invalid-read-syntax";
    throw new LispError(
      condition,
      `${origin}, line ${lineNumberAt(source, position)}: ${error.message}`,
    );
  }
}

function positionOf(error: unknown): number | undefined {
  if (error instanceof ReadError) return error.position;
  if (error instanceof LispError) return error.location?.start;
  return undefined;
}

function lispBuffer(editor: Editor): Buffer {
  const buffer = editor.current;
  if (!buffer || buffer.kind !== "text") throw new LispError("user-error", "Not a Lisp buffer");
  return buffer;
}

function textOf(buffer: Buffer): string {
  return (buffer.content as TextContent).text();
}
