import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import type { TerminalSize } from "../../../shared/protocol";
import type { TerminalScreen } from "./screen";
import { readTerminalLook } from "./terminal-look";

export const scrollbackLines = 5000;

export function createXtermScreen(size: TerminalSize): TerminalScreen {
  return new XtermScreen(size);
}

class XtermScreen implements TerminalScreen {
  private readonly host = document.createElement("div");
  private readonly terminal: Terminal;
  private readonly fitAddon = new FitAddon();
  private opened = false;

  constructor(size: TerminalSize) {
    this.host.className = "terminal-host";
    this.host.dataset.testid = "terminal-screen";
    this.terminal = new Terminal({
      cols: size.columns,
      rows: size.rows,
      scrollback: scrollbackLines,
    });
    this.terminal.loadAddon(this.fitAddon);
  }

  get bracketedPaste(): boolean {
    return this.terminal.modes.bracketedPasteMode;
  }

  get applicationCursorKeys(): boolean {
    return this.terminal.modes.applicationCursorKeysMode;
  }

  write(data: string, written?: () => void): void {
    this.terminal.write(data, written);
  }

  reset(): void {
    this.terminal.reset();
  }

  clear(): void {
    this.terminal.clear();
  }

  onData(listener: (data: string) => void): () => void {
    const subscription = this.terminal.onData(listener);
    return () => subscription.dispose();
  }

  attach(box: HTMLElement): void {
    box.appendChild(this.host);
    const look = readTerminalLook(box);
    this.terminal.options.theme = look.theme;
    this.terminal.options.fontFamily = look.fontFamily;
    this.terminal.options.fontSize = look.fontSize;
    if (this.opened) return;
    this.terminal.open(this.host);
    this.terminal.textarea?.setAttribute("aria-label", "Terminal input");
    this.opened = true;
  }

  detach(): void {
    this.host.remove();
  }

  fit(): TerminalSize | undefined {
    const proposed = this.fitAddon.proposeDimensions();
    if (!proposed || !(proposed.cols > 0) || !(proposed.rows > 0)) return undefined;
    this.fitAddon.fit();
    return { columns: this.terminal.cols, rows: this.terminal.rows };
  }

  focus(): void {
    this.terminal.focus();
  }

  dispose(): void {
    this.terminal.dispose();
    this.host.remove();
  }
}
