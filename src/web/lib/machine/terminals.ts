import type {
  ClientMessage,
  ServerMessage,
  TerminalSize,
  TerminalSummary,
} from "../../../shared/protocol";
import type { Connection } from "../connection/connection";
import { MachineError, unreachable } from "./client";

export interface TerminalClient {
  open(id: string, size: TerminalSize, options?: TerminalOptions): Promise<AttachedTerminal>;
  list(): Promise<TerminalSummary[]>;
}

export interface TerminalOptions {
  cwd?: string;
  command?: string[];
}

export interface AttachedTerminal {
  readonly id: string;
  readonly summary: TerminalSummary;
  readonly replay: string;
  onOutput(listener: (data: string) => void): () => void;
  onExit(listener: (exitCode: number | null) => void): () => void;
  onReattached(listener: (replay: string) => void): () => void;
  write(data: string): void;
  resize(size: TerminalSize): void;
  detach(): void;
  close(): void;
}

export const answerTimeoutMs = 10_000;
export const inputPieceBytes = 32 * 1024;

export function createTerminalClient(connection: Connection): TerminalClient {
  return new Terminals(connection);
}

class Terminals implements TerminalClient {
  private readonly attached = new Map<string, Terminal>();
  private readonly opening = new Map<string, PendingOpen>();
  private listing: PendingAnswer<TerminalSummary[]> | undefined;

  constructor(private readonly connection: Connection) {
    connection.onMessage((message) => this.receive(message));
    connection.onStatus((status) => {
      if (status.kind === "open") this.resendAfterReconnect();
    });
  }

  open(id: string, size: TerminalSize, options: TerminalOptions = {}): Promise<AttachedTerminal> {
    const terminal = this.attached.get(id);
    if (terminal) {
      terminal.resize(size);
      return Promise.resolve(terminal);
    }
    const pending = this.opening.get(id);
    if (pending) return pending.promise;
    const opening = new PendingOpen(size, { type: "terminal.open", id, size, ...options }, () =>
      this.opening.delete(id),
    );
    this.opening.set(id, opening);
    opening.sendOn(this.connection);
    return opening.promise;
  }

  list(): Promise<TerminalSummary[]> {
    if (this.listing) return this.listing.promise;
    const listing = new PendingAnswer<TerminalSummary[]>({ type: "terminal.list" }, () => {
      this.listing = undefined;
    });
    this.listing = listing;
    listing.sendOn(this.connection);
    return listing.promise;
  }

  private resendAfterReconnect(): void {
    for (const terminal of this.attached.values()) terminal.reattach();
    for (const opening of this.opening.values()) opening.sendOn(this.connection);
    this.listing?.sendOn(this.connection);
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case "terminal.opened":
        return this.opened(message.id, message.replay, message.summary);
      case "terminal.output":
        return this.attached.get(message.id)?.output(message.data);
      case "terminal.exited":
        return this.attached.get(message.id)?.exited(message.exitCode);
      case "terminal.failed":
        return this.failed(message.id, message.reason);
      case "terminal.list":
        return this.listing?.settle(message.terminals);
    }
  }

  private opened(id: string, replay: string, summary: TerminalSummary): void {
    const attached = this.attached.get(id);
    if (attached) return attached.reattached(replay, summary);
    const opening = this.opening.get(id);
    if (!opening) return;
    const terminal = new Terminal(id, replay, summary, opening.size, this.connection, () =>
      this.attached.delete(id),
    );
    this.attached.set(id, terminal);
    opening.settle(terminal);
  }

  private failed(id: string, reason: string): void {
    this.opening.get(id)?.fail(new MachineError("failed", reason));
    this.attached.get(id)?.failed();
  }
}

class PendingAnswer<T> {
  readonly promise: Promise<T>;
  private resolve!: (value: T) => void;
  private reject!: (error: MachineError) => void;
  private readonly timer: ReturnType<typeof setTimeout>;

  constructor(
    private readonly request: ClientMessage,
    private readonly forget: () => void,
  ) {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
    this.timer = setTimeout(() => this.fail(unreachable()), answerTimeoutMs);
  }

  sendOn(connection: Connection): void {
    connection.send(this.request);
  }

  settle(value: T): void {
    this.finish();
    this.resolve(value);
  }

  fail(error: MachineError): void {
    this.finish();
    this.reject(error);
  }

  private finish(): void {
    clearTimeout(this.timer);
    this.forget();
  }
}

class PendingOpen extends PendingAnswer<Terminal> {
  constructor(
    readonly size: TerminalSize,
    request: ClientMessage,
    forget: () => void,
  ) {
    super(request, forget);
  }
}

class Terminal implements AttachedTerminal {
  private readonly outputListeners = new Set<(data: string) => void>();
  private readonly exitListeners = new Set<(exitCode: number | null) => void>();
  private readonly reattachedListeners = new Set<(replay: string) => void>();
  private forgotten = false;
  private left = false;

  constructor(
    readonly id: string,
    public replay: string,
    public summary: TerminalSummary,
    private size: TerminalSize,
    private readonly connection: Connection,
    private readonly forget: () => void,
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
    if (!this.takesInput) return;
    for (const piece of inputPieces(data)) {
      this.connection.send({ type: "terminal.input", id: this.id, data: piece });
    }
  }

  resize(size: TerminalSize): void {
    if (!this.takesInput) return;
    this.size = size;
    this.connection.send({ type: "terminal.resize", id: this.id, size });
  }

  detach(): void {
    if (this.forgotten) return;
    this.leave({ type: "terminal.detach", id: this.id });
  }

  close(): void {
    this.leave({ type: "terminal.close", id: this.id });
  }

  reattach(): void {
    this.connection.send({ type: "terminal.open", id: this.id, size: this.size });
  }

  reattached(replay: string, summary: TerminalSummary): void {
    this.replay = replay;
    this.summary = summary;
    for (const listener of this.reattachedListeners) listener(replay);
  }

  output(data: string): void {
    for (const listener of this.outputListeners) listener(data);
  }

  exited(exitCode: number): void {
    this.summary = { ...this.summary, running: false, exitCode };
    for (const listener of this.exitListeners) listener(exitCode);
  }

  failed(): void {
    const wasRunning = this.summary.running;
    this.summary = { ...this.summary, running: false };
    if (wasRunning) for (const listener of this.exitListeners) listener(null);
    this.stopListening();
  }

  private get takesInput(): boolean {
    return !this.forgotten && this.summary.running;
  }

  private leave(message: ClientMessage): void {
    if (this.left) return;
    this.left = true;
    this.connection.send(message);
    this.stopListening();
  }

  private stopListening(): void {
    if (this.forgotten) return;
    this.forgotten = true;
    this.outputListeners.clear();
    this.exitListeners.clear();
    this.reattachedListeners.clear();
    this.forget();
  }
}

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function inputPieces(data: string): string[] {
  const pieces: string[] = [];
  let piece = "";
  let pieceBytes = 0;
  for (const character of data) {
    const bytes = encodedBytes(character);
    if (pieceBytes + bytes > inputPieceBytes) {
      pieces.push(piece);
      piece = "";
      pieceBytes = 0;
    }
    piece += character;
    pieceBytes += bytes;
  }
  if (piece) pieces.push(piece);
  return pieces;
}

const encoder = new TextEncoder();

function encodedBytes(character: string): number {
  return encoder.encode(JSON.stringify(character)).length - 2;
}
