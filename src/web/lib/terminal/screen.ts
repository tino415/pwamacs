import type { TerminalSize } from "../../../shared/protocol";

export interface TerminalScreen {
  readonly bracketedPaste: boolean;
  readonly applicationCursorKeys: boolean;
  write(data: string, written?: () => void): void;
  reset(): void;
  clear(): void;
  onData(listener: (data: string) => void): () => void;
  attach(box: HTMLElement): void;
  detach(): void;
  fit(): TerminalSize | undefined;
  focus(): void;
  dispose(): void;
}

export type ScreenFactory = (size: TerminalSize) => TerminalScreen;
