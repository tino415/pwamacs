import type { TerminalSummary } from "../../../shared/protocol";
import type { Candidate, Editor } from "../kernel/contract";
import { LispError, type NativeFunction } from "../lisp/contract";
import type { LispValue } from "../lisp/values";
import { terminalContentOf } from "./terminal-buffer.svelte";
import type { TerminalBuffers } from "./terminal-buffers";

const category = "Terminal";

export function defineTerminalCommands(editor: Editor, buffers: TerminalBuffers): void {
  const commands: NativeFunction[] = [
    {
      name: "terminal",
      doc: "Open a new terminal on the server in `default-directory`.",
      parameters: [],
      interactive: true,
      label: "Terminal",
      category,
      run: async () => {
        editor.show(await buffers.openNew());
      },
    },
    {
      name: "terminal-attach",
      doc: "Open a buffer on a terminal of the server that no buffer of this page shows.",
      parameters: [],
      interactive: true,
      label: "Attach",
      category,
      run: async () => {
        const id = await readUnshownTerminal(editor, await buffers.unshownTerminals());
        editor.show(await buffers.attach(id));
      },
    },
    {
      name: "terminal-run",
      doc: "Type a command line and Enter into the most recent running terminal, or a new one.",
      parameters: [{ name: "command-line", kind: "string", prompt: "Run: " }],
      interactive: true,
      label: "Run",
      category,
      run: async (line) => {
        await typeIntoTerminal(textArgument(line) + "\r");
      },
    },
    {
      name: "terminal-send",
      doc: "Type TEXT into the most recent running terminal, or a new one, without Enter.",
      parameters: [{ name: "text", kind: "string" }],
      run: async (text) => {
        await typeIntoTerminal(textArgument(text));
      },
    },
    {
      name: "terminal-paste",
      doc: "Paste the latest kill into the terminal.",
      parameters: [],
      interactive: true,
      label: "Paste",
      category,
      run: () => {
        const terminal = buffers.current();
        const text = editor.killRing.current();
        if (text === undefined) throw new LispError("user-error", "Kill ring is empty");
        terminal.paste(text);
      },
    },
    {
      name: "terminal-clear",
      doc: "Clear the terminal's screen and scrollback.",
      parameters: [],
      interactive: true,
      label: "Clear",
      category,
      run: () => buffers.current().clear(),
    },
    {
      name: "terminal-send-ctl-x",
      doc: "Send C-x to the program in the terminal.",
      parameters: [],
      interactive: true,
      label: "Send C-x",
      category,
      run: () => buffers.current().send("\x18"),
    },
  ];
  for (const command of commands) editor.lisp.defineFunction(command);

  async function typeIntoTerminal(data: string): Promise<void> {
    const buffer = buffers.mostRecentRunning() ?? (await buffers.openNew());
    editor.show(buffer);
    terminalContentOf(buffer)?.send(data);
  }
}

async function readUnshownTerminal(
  editor: Editor,
  terminals: readonly TerminalSummary[],
): Promise<string> {
  if (terminals.length === 0) {
    throw new LispError("user-error", "Every terminal of the server is open here");
  }
  const candidates = terminals.map(candidateOf);
  return editor.minibuffer.read({
    prompt: "Attach terminal: ",
    requireMatch: true,
    completion: (input) => candidates.filter((candidate) => matches(candidate, input)),
  });
}

function candidateOf(terminal: TerminalSummary): Candidate {
  const state = terminal.running ? "running" : `exited ${terminal.exitCode ?? ""}`.trim();
  return {
    value: terminal.id,
    label: terminal.title || terminal.id,
    detail: `${terminal.cwd} - ${state}`,
  };
}

function matches(candidate: Candidate, input: string): boolean {
  const needle = input.toLowerCase();
  return [candidate.value, candidate.label, candidate.detail].some((text) =>
    text?.toLowerCase().includes(needle),
  );
}

function textArgument(value: LispValue | undefined): string {
  if (typeof value !== "string") throw new LispError("wrong-type-argument", "Expected a string");
  return value;
}
