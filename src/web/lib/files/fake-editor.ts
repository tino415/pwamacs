import type {
  Buffer,
  BufferKind,
  BufferSpec,
  Editor,
  MinibufferRequest,
  ModeSpec,
  ParameterReader,
} from "../kernel/contract";
import { createInterpreter } from "../lisp";
import type { Parameter, ParameterKind } from "../lisp/contract";
import { isSymbol, listToArray, type LispValue } from "../lisp/values";

export interface Binding {
  map: string;
  key: string;
  command: string;
}

export class FakeEditor {
  readonly lisp = createInterpreter();
  readonly buffers: Buffer[] = [];
  current: Buffer | undefined;
  readonly kinds = new Map<string, BufferKind>();
  readonly readers = new Map<ParameterKind, ParameterReader>();
  readonly modes: ModeSpec[] = [];
  readonly bindings: Binding[] = [];
  readonly messages: string[] = [];
  readonly reported: unknown[] = [];
  readonly questions: string[] = [];
  readonly openedFiles: string[] = [];
  readonly minibufferRequests: MinibufferRequest[] = [];
  minibufferAnswers: string[] = [];
  yesOrNo = true;
  whileAsking: () => Promise<void> = async () => undefined;
  private nextId = 1;

  readonly minibuffer = {
    read: async (request: MinibufferRequest): Promise<string> => {
      this.minibufferRequests.push(request);
      await this.whileAsking();
      return this.minibufferAnswers.shift() ?? request.initial ?? "";
    },
  };

  constructor() {
    this.defineKernelLisp();
  }

  get editor(): Editor {
    return this as unknown as Editor;
  }

  registerBufferKind(kind: BufferKind): void {
    this.kinds.set(kind.kind, kind);
  }

  registerParameterReader(kind: ParameterKind, reader: ParameterReader): void {
    this.readers.set(kind, reader);
  }

  createBuffer(spec: BufferSpec): Buffer {
    let name = spec.name;
    for (let count = 2; this.bufferNamed(name); count++) name = `${spec.name}<${count}>`;
    const buffer: Buffer = {
      id: this.nextId++,
      kind: spec.kind,
      content: spec.content,
      locals: new Map(),
      name,
      view: spec.view ?? spec.kind,
      mode: spec.mode,
      path: spec.path,
      directory: spec.directory ?? "/",
      modified: false,
      readOnly: spec.readOnly ?? false,
    };
    this.buffers.push(buffer);
    return buffer;
  }

  addTextBuffer(path: string, directory: string): Buffer {
    return this.createBuffer({
      kind: "text",
      name: path,
      mode: "text-mode",
      content: {},
      path,
      directory,
    });
  }

  show(buffer: Buffer): void {
    this.buffers.splice(this.buffers.indexOf(buffer), 1);
    this.buffers.unshift(buffer);
    this.current = buffer;
  }

  kill(buffer: Buffer): void {
    this.buffers.splice(this.buffers.indexOf(buffer), 1);
    if (this.current === buffer) this.current = this.buffers[0];
  }

  bufferNamed(name: string): Buffer | undefined {
    return this.buffers.find((buffer) => buffer.name === name);
  }

  async runCommand(name: string, args?: readonly LispValue[]): Promise<void> {
    try {
      await this.lisp.call(name, args ?? (await this.readParameters(name)));
    } catch (error) {
      this.reported.push(error);
    }
  }

  async readParameter(parameter: Parameter): Promise<LispValue> {
    const reader = this.readers.get(parameter.kind);
    if (reader) return reader(parameter, this.editor);
    return this.minibuffer.read({ prompt: parameter.prompt ?? "", initial: "" });
  }

  message(text: string): void {
    this.messages.push(text);
  }

  report(error: unknown): void {
    this.reported.push(error);
  }

  async load(source: string, origin: string): Promise<void> {
    await this.lisp.evaluateSource(source, origin);
  }

  private async readParameters(name: string): Promise<LispValue[]> {
    const values: LispValue[] = [];
    for (const parameter of this.lisp.describeFunction(name)?.parameters ?? []) {
      values.push(await this.readArgument(parameter));
    }
    return values;
  }

  private async readArgument(parameter: Parameter): Promise<LispValue> {
    if (!parameter.optional) return this.readParameter(parameter);
    if (parameter.prompt === undefined) return null;
    const value = await this.readParameter(parameter);
    return value === "" ? null : value;
  }

  private defineKernelLisp(): void {
    this.lisp.defineVariable({
      name: "default-directory",
      doc: "The folder of the current buffer.",
      get: () => this.current?.directory ?? "/",
    });
    this.lisp.defineVariable({ name: "global-map", doc: "Global keys.", value: "global-map" });
    this.lisp.defineFunction({
      name: "define-mode",
      doc: "Define a mode.",
      parameters: [{ name: "spec", kind: "expression", rest: true }],
      run: (name, ...options) => this.defineMode(name!, options),
    });
    this.lisp.defineFunction({
      name: "define-key",
      doc: "Bind a key.",
      parameters: [
        { name: "map", kind: "expression" },
        { name: "key", kind: "string" },
        { name: "command", kind: "command" },
      ],
      run: (map, key, command) => this.bind(String(map), key, command),
    });
    this.lisp.defineFunction({
      name: "global-set-key",
      doc: "Bind a global key.",
      parameters: [
        { name: "key", kind: "string" },
        { name: "command", kind: "command" },
      ],
      run: (key, command) => this.bind("global-map", key, command),
    });
    this.lisp.defineFunction({
      name: "y-or-n-p",
      doc: "Ask.",
      parameters: [{ name: "question", kind: "string" }],
      run: async (question) => {
        this.questions.push(String(question));
        await this.whileAsking();
        return this.yesOrNo;
      },
    });
    this.lisp.defineFunction({
      name: "find-file",
      doc: "Open a file.",
      parameters: [{ name: "path", kind: "file" }],
      run: (path) => {
        this.openedFiles.push(String(path));
      },
    });
  }

  private defineMode(name: LispValue, options: LispValue[]): void {
    const modeName = isSymbol(name) ? name.name : String(name);
    const spec: ModeSpec = { name: modeName };
    for (let index = 0; index < options.length; index += 2) {
      const key = options[index];
      const value = options[index + 1] ?? null;
      if (!isSymbol(key)) continue;
      if (key.name === ":label") spec.label = String(value);
      if (key.name === ":touch-row") {
        spec.touchRow = listToArray(value).map((item) =>
          isSymbol(item) ? { command: item.name } : { key: String(item) },
        );
      }
    }
    this.modes.push(spec);
    this.lisp.defineVariable({
      name: `${modeName}-map`,
      doc: "Mode keys.",
      value: `${modeName}-map`,
    });
  }

  private bind(map: string, key: LispValue | undefined, command: LispValue | undefined): void {
    const commandName = isSymbol(command) ? command.name : String(command);
    this.bindings.push({ map, key: String(key), command: commandName });
  }
}
