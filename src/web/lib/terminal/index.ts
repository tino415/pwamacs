import type { Feature } from "../kernel/contract";
import type { MachineClient } from "../machine/client";
import type { TerminalClient } from "../machine/terminals";
import { installTerminal } from "./install";
import TerminalView from "./TerminalView.svelte";
import { createXtermScreen } from "./xterm-screen";

export function terminalFeature(parts: {
  terminals: TerminalClient;
  machine: MachineClient;
}): Feature {
  return {
    name: "terminal",
    views: { terminal: TerminalView },
    install: (editor) => installTerminal(editor, { ...parts, createScreen: createXtermScreen }),
  };
}
