import type { TerminalSize, TerminalSummary } from "../../../shared/protocol";
import type { Buffer, BufferKind, Editor } from "../kernel/contract";
import { LispError } from "../lisp/contract";
import type { MachineClient } from "../machine/client";
import type { AttachedTerminal, TerminalClient } from "../machine/terminals";
import type { ScreenFactory } from "./screen";
import { followShellDirectory } from "./shell-directory";
import { TerminalBuffer, terminalContentOf } from "./terminal-buffer.svelte";
import { newTerminalId } from "./terminal-id";

export interface TerminalParts {
  terminals: TerminalClient;
  machine: MachineClient;
  createScreen: ScreenFactory;
}

export const openingSize: TerminalSize = { columns: 80, rows: 24 };
export const terminalBufferName = "*terminal*";
export const terminalMode = "terminal-mode";

export class TerminalBuffers {
  constructor(
    private readonly editor: Editor,
    private readonly parts: TerminalParts,
  ) {}

  get kind(): BufferKind {
    return {
      kind: "terminal",
      receiveKey: (buffer, stroke) => terminalContentOf(buffer)?.receiveKey(stroke) ?? false,
      killed: (buffer) => terminalContentOf(buffer)?.kill(),
      saved: (buffer) => terminalContentOf(buffer)?.id,
      restore: (saved) => this.restore(saved),
    };
  }

  async openNew(): Promise<Buffer> {
    const cwd = this.defaultDirectory();
    const options = cwd === undefined ? {} : { cwd };
    const attached = await this.parts.terminals.open(newTerminalId(), openingSize, options);
    return this.bufferOf(attached);
  }

  async attach(id: string): Promise<Buffer> {
    return this.bufferOf(await this.parts.terminals.open(id, openingSize));
  }

  async unshownTerminals(): Promise<TerminalSummary[]> {
    const shown = new Set(this.editor.buffers.map((buffer) => terminalContentOf(buffer)?.id));
    const terminals = await this.parts.terminals.list();
    return terminals.filter((terminal) => !shown.has(terminal.id));
  }

  mostRecentRunning(): Buffer | undefined {
    return this.editor.buffers.find((buffer) => terminalContentOf(buffer)?.running);
  }

  current(): TerminalBuffer {
    const content = terminalContentOf(this.editor.current);
    if (!content) throw new LispError("user-error", "Not in a terminal buffer");
    return content;
  }

  private async restore(saved: unknown): Promise<Buffer | undefined> {
    if (typeof saved !== "string") return undefined;
    const terminals = await this.parts.terminals.list();
    if (!terminals.some((terminal) => terminal.id === saved)) return undefined;
    return this.attach(saved);
  }

  private bufferOf(attached: AttachedTerminal): Buffer {
    const screen = this.parts.createScreen(openingSize);
    const content = new TerminalBuffer(attached, screen, this.editor.keys, openingSize);
    const buffer = this.editor.createBuffer({
      kind: "terminal",
      name: terminalBufferName,
      mode: terminalMode,
      content,
      directory: attached.summary.cwd,
    });
    followShellDirectory(buffer, content, this.parts.machine);
    return buffer;
  }

  private defaultDirectory(): string | undefined {
    const directory = this.editor.lisp.isBound("default-directory")
      ? this.editor.lisp.variable("default-directory")
      : null;
    return typeof directory === "string" ? directory : undefined;
  }
}
