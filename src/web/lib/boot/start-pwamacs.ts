import type { Connection } from "../connection/connection";
import { diagramFeature } from "../diagram";
import { filesFeature } from "../files";
import { startEditor } from "../kernel";
import type { BufferView, Editor, EditorOptions, Feature } from "../kernel/contract";
import { listsFeature } from "../lists";
import { MachineError, type MachineClient } from "../machine/client";
import { createTerminalClient } from "../machine/terminals";
import { terminalFeature } from "../terminal";
import { textFeature } from "../text";

export const userConfigPath = "~/.config/pwamacs/init.lisp";

export interface Pwamacs {
  editor: Editor;
  views: Record<string, BufferView>;
}

export interface PwamacsParts {
  connection: Connection;
  machine: MachineClient;
  options: EditorOptions;
}

export async function startPwamacs(parts: PwamacsParts): Promise<Pwamacs> {
  const features = stockFeatures(parts);
  const editor = await startEditor(parts.options, features);
  await loadUserConfig(editor, parts.machine);
  await editor.restoreSession();
  await editor.runHook("after-init-hook");
  return { editor, views: viewsOf(features) };
}

function stockFeatures({ connection, machine }: PwamacsParts): Feature[] {
  return [
    listsFeature(),
    textFeature({ machine }),
    filesFeature({ machine }),
    terminalFeature({ terminals: createTerminalClient(connection), machine }),
    diagramFeature(),
  ];
}

export async function loadUserConfig(editor: Editor, machine: MachineClient): Promise<void> {
  try {
    const file = await machine.call("/api/files/read", { path: userConfigPath });
    await editor.load(file.text, userConfigPath);
  } catch (error) {
    if (error instanceof MachineError && error.code === "not-found") return;
    editor.report(error);
  }
}

function viewsOf(features: readonly Feature[]): Record<string, BufferView> {
  return Object.assign({}, ...features.map((feature) => feature.views ?? {}));
}
