import type { Buffer, BufferKind, Editor } from "../kernel/contract";
import { isPrintable, type KeyStroke } from "../kernel/keys";
import type { MachineClient } from "../machine/client";
import { readFile } from "./file-commands";
import { plainKeyOf } from "./plain-keys";
import { createTextBuffer, textContentOf, textKind } from "./text-buffers";

export const savedTextLimit = 200 * 1024;

export interface SavedText {
  name: string;
  mode: string;
  path?: string;
  point: number;
  text?: string;
}

export function textBufferKind(editor: Editor, machine: MachineClient): BufferKind {
  return {
    kind: textKind,
    receiveKey: (buffer, stroke) => receiveKey(editor, buffer, stroke),
    saved: savedText,
    restore: (saved) => restoreText(editor, machine, saved),
  };
}

export function receiveKey(editor: Editor, buffer: Buffer, stroke: KeyStroke): boolean {
  const text = textContentOf(buffer);
  if (!text) return false;
  if (isPrintable(stroke)) {
    if (buffer.readOnly) return false;
    text.insertAtPoint(stroke === "SPC" ? " " : stroke);
    return true;
  }
  const key = plainKeyOf(stroke);
  if (!key || (key.edits && buffer.readOnly)) return false;
  try {
    key.run(text);
  } catch (error) {
    editor.report(error);
  }
  return true;
}

export function savedText(buffer: Buffer): SavedText | undefined {
  const text = textContentOf(buffer);
  if (!text) return undefined;
  const saved: SavedText = { name: buffer.name, mode: buffer.mode, point: text.point };
  if (buffer.path) saved.path = buffer.path;
  const keepsText = text.modified || !buffer.path;
  const contents = text.text();
  if (keepsText && new TextEncoder().encode(contents).length < savedTextLimit) {
    saved.text = contents;
  }
  return saved;
}

export async function restoreText(
  editor: Editor,
  machine: MachineClient,
  saved: unknown,
): Promise<Buffer | undefined> {
  if (!isSavedText(saved)) return undefined;
  const { path, text, point, name, mode } = saved;
  if (!path) return createTextBuffer(editor, { name, mode, text: text ?? "", point });
  const open = editor.bufferVisiting(path);
  if (open) return open;
  const file = await readFile({ editor, machine }, path);
  if (file === "directory") return undefined;
  if (!file && text === undefined) return undefined;
  return createTextBuffer(editor, {
    path,
    mode,
    text: text ?? file?.text ?? "",
    savedText: file?.text ?? "",
    modifiedMs: file?.modifiedMs,
    point,
  });
}

function isSavedText(value: unknown): value is SavedText {
  if (typeof value !== "object" || value === null) return false;
  const { name, mode, point } = value as Partial<SavedText>;
  return typeof name === "string" && typeof mode === "string" && typeof point === "number";
}
