import type { TerminalSize } from "../../../shared/protocol";
import type { TerminalScreen } from "./screen";

export class FakeScreen implements TerminalScreen {
  bracketedPaste = false;
  applicationCursorKeys = false;
  written = "";
  resets = 0;
  clears = 0;
  disposed = false;
  box: HTMLElement | undefined;
  fittedSize: TerminalSize | undefined;
  private readonly dataListeners = new Set<(data: string) => void>();

  write(data: string, written?: () => void): void {
    this.written += data;
    written?.();
  }

  reset(): void {
    this.resets += 1;
    this.written = "";
  }

  clear(): void {
    this.clears += 1;
  }

  onData(listener: (data: string) => void): () => void {
    this.dataListeners.add(listener);
    return () => this.dataListeners.delete(listener);
  }

  type(data: string): void {
    for (const listener of this.dataListeners) listener(data);
  }

  attach(box: HTMLElement): void {
    this.box = box;
  }

  detach(): void {
    this.box = undefined;
  }

  fit(): TerminalSize | undefined {
    return this.fittedSize;
  }

  focus(): void {}

  dispose(): void {
    this.disposed = true;
  }
}
