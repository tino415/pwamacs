import type { KillRing } from "./contract";

const MAX_ENTRIES = 60;

export class BoundedKillRing implements KillRing {
  private entries: string[] = [];
  private position = 0;

  constructor(private readonly writeClipboard: (text: string) => void = () => {}) {}

  push(text: string): void {
    this.entries = [text, ...this.entries].slice(0, MAX_ENTRIES);
    this.position = 0;
    this.writeClipboard(text);
  }

  current(): string | undefined {
    return this.entries[this.position];
  }

  rotate(): string | undefined {
    if (this.entries.length === 0) return undefined;
    this.position = (this.position + 1) % this.entries.length;
    return this.current();
  }
}
