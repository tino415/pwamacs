import type { Buffer } from "../kernel/contract";
import type { MachineClient } from "../machine/client";
import type { TerminalBuffer } from "./terminal-buffer.svelte";

export const directoryCheckDelayMs = 300;

export function followShellDirectory(
  buffer: Buffer,
  content: TerminalBuffer,
  machine: MachineClient,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  content.onLineEntered(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), directoryCheckDelayMs);
  });

  async function refresh(): Promise<void> {
    if (content.closed) return;
    const answer = await machine
      .call("/api/terminals/cwd", { id: content.id })
      .catch(() => undefined);
    if (answer && !content.closed) buffer.directory = answer.cwd;
  }
}
