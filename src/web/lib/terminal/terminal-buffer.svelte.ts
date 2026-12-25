import type { TerminalSize } from "../../../shared/protocol";
import type { Buffer, KeyReader } from "../kernel/contract";
import { terminalBytesOfKeyStroke, type KeyStroke } from "../kernel/keys";
import type { AttachedTerminal } from "../machine/terminals";
import { pastedBytes } from "./bracketed-paste";
import type { TerminalScreen } from "./screen";

export type TypedTextTaker = Pick<KeyReader, "offerTypedText">;

export function terminalContentOf(buffer: Buffer | undefined): TerminalBuffer | undefined {
  return buffer?.content instanceof TerminalBuffer ? buffer.content : undefined;
}

export class TerminalBuffer {
  readonly id: string;
  running = $state(true);
  exitCode = $state<number | null | undefined>(undefined);
  closed = false;

  private replaying = false;
  private shownOutput = false;
  private size: TerminalSize;
  private readonly lineListeners = new Set<() => void>();
  private readonly unsubscribes: (() => void)[];

  constructor(
    readonly attached: AttachedTerminal,
    readonly screen: TerminalScreen,
    private readonly keys: TypedTextTaker,
    openedSize: TerminalSize,
  ) {
    this.id = attached.id;
    this.size = openedSize;
    this.unsubscribes = [
      attached.onOutput((data) => this.output(data)),
      attached.onExit((exitCode) => this.exited(exitCode)),
      attached.onReattached((replay) => this.reattached(replay)),
      screen.onData((data) => this.typed(data)),
    ];
    this.showReplay(attached.replay);
  }

  send(data: string): void {
    this.attached.write(data);
    if (data.includes("\r")) for (const listener of this.lineListeners) listener();
  }

  paste(text: string): void {
    this.send(pastedBytes(text, this.screen.bracketedPaste));
  }

  receiveKey(stroke: KeyStroke): boolean {
    const cursorKeyMode = this.screen.applicationCursorKeys ? "application" : "normal";
    const bytes = terminalBytesOfKeyStroke(stroke, cursorKeyMode);
    if (bytes === undefined) return false;
    this.send(bytes);
    return true;
  }

  clear(): void {
    this.screen.clear();
  }

  attach(box: HTMLElement): void {
    this.screen.attach(box);
  }

  detach(): void {
    this.screen.detach();
  }

  focus(): void {
    this.screen.focus();
  }

  fit(): void {
    const size = this.screen.fit();
    if (!size || sameSize(size, this.size)) return;
    this.size = size;
    this.attached.resize(size);
  }

  onLineEntered(listener: () => void): () => void {
    this.lineListeners.add(listener);
    return () => this.lineListeners.delete(listener);
  }

  kill(): void {
    if (this.closed) return;
    this.closed = true;
    for (const unsubscribe of this.unsubscribes) unsubscribe();
    this.lineListeners.clear();
    this.attached.close();
    this.screen.dispose();
  }

  private output(data: string): void {
    if (data) this.shownOutput = true;
    this.screen.write(data);
  }

  private typed(data: string): void {
    if (this.replaying) return;
    if (this.keys.offerTypedText(data)) return;
    this.send(data);
  }

  private reattached(replay: string): void {
    const startedAgain = this.shownOutput && replay === "";
    this.screen.reset();
    if (startedAgain) this.screen.write(newShellLine);
    this.showReplay(replay);
  }

  private showReplay(replay: string): void {
    if (replay) this.shownOutput = true;
    this.replaying = true;
    this.screen.write(replay, () => {
      this.replaying = false;
    });
    const { running, exitCode } = this.attached.summary;
    if (running) this.running = true;
    else this.exited(exitCode ?? null);
  }

  private exited(exitCode: number | null): void {
    this.running = false;
    this.exitCode = exitCode;
    this.screen.write(exitLine(exitCode));
  }
}

const muted = "\x1b[90m";
const plain = "\x1b[0m";

export const newShellLine = `${muted}[the server restarted: this is a new shell]${plain}\r\n`;

export function exitLine(exitCode: number | null): string {
  const text = exitCode === null ? "[process exited]" : `[process exited with code ${exitCode}]`;
  return `\r\n${muted}${text}${plain}\r\n`;
}

function sameSize(one: TerminalSize, other: TerminalSize): boolean {
  return one.columns === other.columns && one.rows === other.rows;
}
