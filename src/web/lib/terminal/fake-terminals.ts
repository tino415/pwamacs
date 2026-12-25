import type { TerminalSize, TerminalSummary } from "../../../shared/protocol";
import type { AttachedTerminal, TerminalClient, TerminalOptions } from "../machine/terminals";

export class FakeTerminals implements TerminalClient {
  readonly attached: FakeAttachedTerminal[] = [];
  readonly opened: { id: string; size: TerminalSize; options: TerminalOptions | undefined }[] = [];
  serverTerminals: TerminalSummary[] = [];

  open(id: string, size: TerminalSize, options?: TerminalOptions): Promise<AttachedTerminal> {
    this.opened.push({ id, size, options });
    const known = this.serverTerminals.find((terminal) => terminal.id === id);
    const summary = known ?? {
      id,
      title: "bash",
      cwd: options?.cwd ?? "/home/user",
      running: true,
    };
    const terminal = new FakeAttachedTerminal(id, summary, "");
    this.attached.push(terminal);
    return Promise.resolve(terminal);
  }

  list(): Promise<TerminalSummary[]> {
    return Promise.resolve(this.serverTerminals);
  }
}

export class FakeAttachedTerminal implements AttachedTerminal {
  readonly writes: string[] = [];
  readonly resizes: TerminalSize[] = [];
  closed = false;
  private readonly outputListeners = new Set<(data: string) => void>();
  private readonly exitListeners = new Set<(exitCode: number | null) => void>();
  private readonly reattachedListeners = new Set<(replay: string) => void>();

  constructor(
    readonly id: string,
    public summary: TerminalSummary,
    public replay: string,
  ) {}

  onOutput(listener: (data: string) => void): () => void {
    return subscribe(this.outputListeners, listener);
  }

  onExit(listener: (exitCode: number | null) => void): () => void {
    return subscribe(this.exitListeners, listener);
  }

  onReattached(listener: (replay: string) => void): () => void {
    return subscribe(this.reattachedListeners, listener);
  }

  write(data: string): void {
    this.writes.push(data);
  }

  resize(size: TerminalSize): void {
    this.resizes.push(size);
  }

  detach(): void {}

  close(): void {
    this.closed = true;
  }

  emitOutput(data: string): void {
    for (const listener of this.outputListeners) listener(data);
  }

  emitExit(exitCode: number | null): void {
    this.summary = { ...this.summary, running: false, exitCode: exitCode ?? undefined };
    for (const listener of this.exitListeners) listener(exitCode);
  }

  emitReattached(replay: string): void {
    this.replay = replay;
    for (const listener of this.reattachedListeners) listener(replay);
  }

  get listenerCount(): number {
    return this.outputListeners.size + this.exitListeners.size + this.reattachedListeners.size;
  }
}

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
