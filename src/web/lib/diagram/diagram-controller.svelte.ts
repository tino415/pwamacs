import type { Buffer, Editor } from "../kernel/contract";
import {
  LispError,
  printValue,
  readSource,
  type FunctionDescription,
  type ParameterKind,
  type PartialTree,
  type UnreadablePart,
} from "../lisp";
import type { TextContent, TextPatch } from "../text/contract";
import {
  addDefinition,
  addParameter,
  type NewParameter,
  newCommandText,
  removeParameter,
  renameDefinition,
  setDoc,
} from "./definition-edits";
import {
  spanKey,
  type Body,
  type Definition,
  type DefinitionParameter,
  type Slot,
  type Step,
  type UnreadableText,
} from "./diagram";
import { evaluateNamingTheLine } from "./evaluate-naming-the-line";
import { applyPatches, lastToFirst } from "./patches";
import { paletteCandidates } from "./palette";
import { projectSource, type Projection } from "./project-source";
import { replaceSlot } from "./slot-edits";
import { slotTextFor } from "./slot-text";
import type { DiagramStyle } from "./style";
import { styleIn } from "./style-variable.svelte";
import {
  canMove,
  deleteStep,
  insertStep,
  movedStepStart,
  moveStep,
  wrapInWhen,
} from "./step-edits";
import { requiredParameters } from "./template";
import { lineNumberAt, removal } from "./text-layout";
import { carryKey, carryKeys } from "./carry-keys";
import { stepsShownIn } from "./shown-calls";
import { canAddTo } from "./tree/tree-rows";
import { bodiesOf, definitionAround } from "./walk";

const PARAMETER_KINDS: ParameterKind[] = [
  "string",
  "number",
  "boolean",
  "file",
  "directory",
  "buffer",
  "command",
  "function",
  "variable",
  "key",
  "choice",
  "expression",
];

const NEW_COMMAND_DOC = "Describe what this command does.";

export class DiagramController {
  selected = $state<string | undefined>(undefined);
  marks = $state<Record<string, string>>({});
  opened = $state<Record<string, boolean>>({});
  folded = $state<Record<string, boolean>>({});
  private revision = $state(0);

  readonly projection: Projection = $derived.by(() => {
    void this.revision;
    void this.content.version;
    return projectSource(this.content.text(), (name) => this.describe(name));
  });

  constructor(
    readonly editor: Editor,
    readonly buffer: Buffer,
  ) {}

  get style(): DiagramStyle {
    return styleIn(this.editor);
  }

  get content(): TextContent {
    return this.buffer.content as TextContent;
  }

  refresh(): void {
    this.revision += 1;
  }

  get steps(): Step[] {
    return stepsShownIn(this.style, this.projection.diagram, this.opened, this.folded);
  }

  get selectedStep(): Step | undefined {
    return this.steps.find((step) => spanKey(step) === this.selected);
  }

  select(step: Step | undefined): void {
    this.selected = step ? spanKey(step) : undefined;
  }

  selectNext(delta: 1 | -1): void {
    const steps = this.steps;
    if (steps.length === 0) return;
    const index = steps.findIndex((step) => spanKey(step) === this.selected);
    const next = index === -1 ? (delta === 1 ? 0 : steps.length - 1) : index + delta;
    this.select(steps[Math.max(0, Math.min(steps.length - 1, next))]);
  }

  toggleOpen(slot: Slot): void {
    const key = spanKey(slot);
    this.opened = { ...this.opened, [key]: !this.opened[key] };
  }

  toggleFold(key: string): void {
    this.folded = { ...this.folded, [key]: !this.folded[key] };
  }

  isFolded(key: string): boolean {
    return this.folded[key] ?? false;
  }

  canAddBelow(step: Step): boolean {
    const body = this.bodyHolding(step);
    return body !== undefined && canAddTo(body);
  }

  async showTextAt(part: UnreadableText): Promise<void> {
    this.buffer.view = "text";
    this.buffer.mode = "lisp-mode";
    await this.editor.lisp.call("goto-char", [part.position + 1]);
  }

  closeBrackets(part: UnreadableText): void {
    if (part.closed !== undefined) this.replaceUnreadable(part, part.closed);
  }

  async editUnreadable(part: UnreadableText): Promise<void> {
    const text = await this.askOverUnchangedText(() =>
      this.editor.minibuffer.read({ prompt: "Text: ", initial: part.text }),
    );
    readSource(text);
    this.replaceUnreadable(part, text);
  }

  deleteUnreadable(part: UnreadableText): void {
    this.apply([removal(this.tree(), part)]);
  }

  private replaceUnreadable(part: UnreadableText, text: string): void {
    this.apply([{ from: part.start, to: part.end, insert: text }]);
  }

  async addStepAt(body: Body, index: number): Promise<void> {
    const formText = await this.askOverUnchangedText(() => this.readNewStep());
    const tree = this.tree();
    this.apply(insertStep(tree, body, index, formText), "inserted");
  }

  async addStepAfter(step: Step | undefined): Promise<void> {
    const target = step ?? this.selectedStep;
    if (target) {
      const body = this.bodyHolding(target);
      if (body) return this.addStepAt(body, target.place.index - body.first + 1);
    }
    const last = this.projection.diagram.definitions.at(-1);
    const broken = this.tree().unreadable.find((part) => !last || part.start > last.start);
    if (broken) throw this.repairFirst(broken);
    if (!last) throw new LispError("user-error", "Add a command first");
    return this.addStepAt(last.body, last.body.steps.length);
  }

  async editStep(step: Step): Promise<void> {
    const text = await this.askOverUnchangedText(() =>
      this.editor.minibuffer.read({ prompt: "Step: ", initial: step.text }),
    );
    oneForm(text);
    this.apply([{ from: step.start, to: step.end, insert: text }], step.start);
  }

  async editSlot(slot: Slot): Promise<void> {
    const text = await this.askOverUnchangedText(() => this.readSlot(slot));
    oneForm(text);
    this.apply(replaceSlot(this.tree(), slot, text));
  }

  deleteStep(step: Step): void {
    this.apply(deleteStep(this.tree(), step));
    this.selected = undefined;
  }

  canMove(step: Step, direction: -1 | 1): boolean {
    if (!canMove(step, direction)) return false;
    const other = step.place.elements[step.place.index + direction]!;
    const [from, to] = direction === -1 ? [other.end, step.start] : [step.end, other.start];
    return !this.tree().unreadable.some((part) => from <= part.start && part.end <= to);
  }

  moveStep(step: Step, direction: -1 | 1): void {
    if (!this.canMove(step, direction)) return;
    const tree = this.tree();
    this.apply(moveStep(tree, step, direction), movedStepStart(tree, step, direction));
  }

  wrapInWhen(step: Step): void {
    this.apply(wrapInWhen(this.tree(), step), step.start);
  }

  async newCommand(): Promise<void> {
    const name = (await this.editor.minibuffer.read({ prompt: "New command: " })).trim();
    if (!/^[^\s()"';]+$/.test(name))
      throw new LispError("user-error", "A command name is one word");
    const patches = addDefinition(this.tree(), newCommandText(name, NEW_COMMAND_DOC));
    const broken = this.tree().unreadable.at(-1);
    if (broken && !this.addsDefinition(patches)) throw this.repairFirst(broken);
    this.apply(patches);
  }

  private addsDefinition(patches: TextPatch[]): boolean {
    const { diagram } = projectSource(applyPatches(this.content.text(), patches), () => undefined);
    return diagram.definitions.length > this.projection.diagram.definitions.length;
  }

  private repairFirst(part: UnreadablePart): LispError {
    const line = lineNumberAt(this.tree().source, part.position);
    return new LispError("user-error", `Repair line ${line} first: ${part.message}`);
  }

  async rename(definition: Definition): Promise<void> {
    const name = (
      await this.askOverUnchangedText(() =>
        this.editor.minibuffer.read({ prompt: "Rename to: ", initial: definition.name.text }),
      )
    ).trim();
    if (!/^[^\s()"';]+$/.test(name)) throw new LispError("user-error", "A name is one word");
    this.apply(renameDefinition(this.tree(), definition, name));
  }

  async editDoc(definition: Definition): Promise<void> {
    const doc = await this.askOverUnchangedText(() =>
      this.editor.minibuffer.read({ prompt: "Doc: ", initial: definition.doc?.text ?? "" }),
    );
    this.apply(setDoc(this.tree(), definition, doc));
  }

  async addParameter(definition: Definition): Promise<void> {
    const parameter = await this.askOverUnchangedText(() => this.readParameterOf(definition));
    this.apply(addParameter(this.tree(), definition, parameter));
  }

  removeParameter(definition: Definition, parameter: DefinitionParameter): void {
    this.apply(removeParameter(this.tree(), definition, parameter));
  }

  async run(definition: Definition): Promise<void> {
    this.marks = {};
    await evaluateNamingTheLine(this.editor, this.content.text(), this.buffer.name);
    const stop = this.editor.lisp.onTrace((event) => {
      if (event.origin !== this.buffer.name) return;
      this.marks = { ...this.marks, [spanKey(event.node)]: printValue(event.value) };
    });
    try {
      await this.runDefinition(definition);
    } finally {
      stop();
    }
  }

  definitionOfSelection(): Definition | undefined {
    const step = this.selectedStep;
    return step && definitionAround(this.projection.diagram, step.start);
  }

  private async runDefinition(definition: Definition): Promise<void> {
    const name = definition.name.text;
    if (definition.head === "defcommand") return this.editor.runCommand(name);
    if (
      definition.head === "defun" &&
      definition.parameters.every((each) => each.optional || each.rest)
    ) {
      this.editor.message(printValue(await this.editor.lisp.call(name, [])));
      return;
    }
    throw new LispError("user-error", `${name} is not a command`);
  }

  private async askOverUnchangedText<T>(ask: () => Promise<T>): Promise<T> {
    const before = this.content.text();
    const answer = await ask();
    if (this.content.text() !== before)
      throw new LispError("user-error", "The buffer changed, try again");
    return answer;
  }

  private async readSlot(slot: Slot): Promise<string> {
    if (slot.parameter)
      return slotTextFor(await this.editor.readParameter(slot.parameter), slot.parameter.kind);
    return this.editor.minibuffer.read({
      prompt: `${slot.label || "Value"}: `,
      initial: slot.text,
    });
  }

  private async readParameterOf(definition: Definition): Promise<NewParameter> {
    const name = (await this.editor.minibuffer.read({ prompt: "Parameter name: " })).trim();
    if (!/^[^\s()"';]+$/.test(name))
      throw new LispError("user-error", "A parameter name is one word");
    if (definition.head !== "defcommand") return { name, kind: "expression" };
    const kind = (await this.editor.minibuffer.read({
      prompt: "Kind: ",
      initial: "string",
      requireMatch: true,
      completion: (input) =>
        PARAMETER_KINDS.filter((each) => each.startsWith(input.trim())).map((value) => ({
          value,
        })),
    })) as ParameterKind;
    if (!PARAMETER_KINDS.includes(kind)) throw new LispError("user-error", `Unknown kind: ${kind}`);
    const prompt = await this.editor.minibuffer.read({
      prompt: "Prompt: ",
      initial: promptFor(name),
    });
    return { name, kind, ...(prompt ? { prompt } : {}) };
  }

  private async readNewStep(): Promise<string> {
    const descriptions = this.editor.lisp.describeFunctions();
    const choice = (
      await this.editor.minibuffer.read({
        prompt: "Add step: ",
        completion: (input) => paletteCandidates(descriptions, input),
      })
    ).trim();
    if (choice.startsWith("(")) return oneForm(choice);
    const description = this.describe(choice);
    if (!description) return `(${choice})`;
    const slots: string[] = [];
    for (const parameter of requiredParameters(description)) {
      slots.push(slotTextFor(await this.editor.readParameter(parameter), parameter.kind));
    }
    return `(${[choice, ...slots].join(" ")})`;
  }

  private describe(name: string): FunctionDescription | undefined {
    return this.editor.lisp.describeFunction(name);
  }

  private tree(): PartialTree {
    return this.projection.tree;
  }

  private bodyHolding(step: Step): Body | undefined {
    return bodiesOf(this.projection.diagram).find(
      (body) => body.elements === step.place.elements && body.first === step.place.first,
    );
  }

  private apply(patches: TextPatch[], select?: number | "inserted"): void {
    if (patches.length === 0) return;
    const position = select === "inserted" ? insertedStart(patches) : select;
    for (const patch of lastToFirst(patches))
      this.content.replace(patch.from, patch.to, patch.insert);
    this.folded = carryKeys(this.folded, patches);
    this.opened = carryKeys(this.opened, patches);
    this.selected = this.selected && carryKey(this.selected, patches);
    this.marks = {};
    this.refresh();
    if (position !== undefined) this.select(this.steps.find((step) => step.start === position));
  }
}

function insertedStart(patches: TextPatch[]): number | undefined {
  const patch = patches[0];
  if (!patch) return undefined;
  return patch.from + (patch.insert.length - patch.insert.trimStart().length);
}

function oneForm(text: string): string {
  const tree = readSource(text);
  if (tree.forms.length !== 1) throw new LispError("user-error", "Write one expression");
  return text;
}

function promptFor(name: string): string {
  const words = name.replaceAll("-", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}: `;
}

const controllers = new Map<number, DiagramController>();

export function diagramController(editor: Editor, buffer: Buffer): DiagramController {
  let controller = controllers.get(buffer.id);
  if (!controller || controller.buffer !== buffer) {
    controller = new DiagramController(editor, buffer);
    controllers.set(buffer.id, controller);
  }
  return controller;
}
