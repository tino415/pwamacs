import type { Editor } from "../kernel/contract";
import { defineTerminalCommands } from "./commands";
import { TerminalBuffers, type TerminalParts } from "./terminal-buffers";
import terminalLisp from "./terminal.lisp?raw";

export async function installTerminal(editor: Editor, parts: TerminalParts): Promise<void> {
  const buffers = new TerminalBuffers(editor, parts);
  editor.registerBufferKind(buffers.kind);
  defineTerminalCommands(editor, buffers);
  await editor.load(terminalLisp, "terminal.lisp");
}
