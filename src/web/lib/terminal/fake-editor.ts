import type {
  Buffer,
  BufferKind,
  BufferSpec,
  Editor,
  KeyReader,
  KillRing,
  Minibuffer,
  MinibufferRequest,
} from "../kernel/contract";
import type { Interpreter, NativeFunction } from "../lisp/contract";
import type { LispValue } from "../lisp/values";

export class FakeEditor {
  readonly natives = new Map<string, NativeFunction>();
  readonly kinds = new Map<string, BufferKind>();
  readonly loaded: { source: string; origin: string }[] = [];
  readonly variables = new Map<string, LispValue>();
  readonly minibufferRequests: MinibufferRequest[] = [];
  buffers: Buffer[] = [];
  current: Buffer | undefined;
  takesTypedText = false;
  offeredText: string[] = [];
  kills: string[] = [];
  minibufferAnswer = "";
  private nextBufferId = 1;

  readonly lisp = {
    defineFunction: (native: NativeFunction) => this.natives.set(native.name, native),
    isBound: (name: string) => this.variables.has(name),
    variable: (name: string) => this.variables.get(name) ?? null,
  } as unknown as Interpreter;

  readonly keys = {
    offerTypedText: (text: string) => {
      this.offeredText.push(text);
      return this.takesTypedText;
    },
  } as unknown as KeyReader;

  readonly killRing = {
    current: () => this.kills[0],
  } as unknown as KillRing;

  readonly minibuffer = {
    read: (request: MinibufferRequest) => {
      this.minibufferRequests.push(request);
      return Promise.resolve(this.minibufferAnswer);
    },
  } as unknown as Minibuffer;

  get editor(): Editor {
    return this as unknown as Editor;
  }

  registerBufferKind(kind: BufferKind): void {
    this.kinds.set(kind.kind, kind);
  }

  createBuffer(spec: BufferSpec): Buffer {
    const buffer: Buffer = {
      id: this.nextBufferId++,
      kind: spec.kind,
      content: spec.content,
      locals: new Map(),
      name: spec.name,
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

  show(buffer: Buffer): void {
    this.buffers = [buffer, ...this.buffers.filter((other) => other !== buffer)];
    this.current = buffer;
  }

  kill(buffer: Buffer): void {
    this.kinds.get(buffer.kind)?.killed?.(buffer);
    this.buffers = this.buffers.filter((other) => other !== buffer);
    if (this.current === buffer) this.current = this.buffers[0];
  }

  load(source: string, origin: string): Promise<void> {
    this.loaded.push({ source, origin });
    return Promise.resolve();
  }

  async run(name: string, ...args: LispValue[]): Promise<unknown> {
    const native = this.natives.get(name);
    if (!native) throw new Error(`No native ${name}`);
    return native.run(...args);
  }
}
