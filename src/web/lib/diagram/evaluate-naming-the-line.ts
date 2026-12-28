import type { Editor } from "../kernel/contract";
import { LispError, ReadError } from "../lisp";
import { lineNumberAt } from "./text-layout";

export async function evaluateNamingTheLine(editor: Editor, source: string, origin: string) {
  try {
    return await editor.lisp.evaluateSource(source, origin);
  } catch (error) {
    throw namingTheLine(error, source, origin);
  }
}

export function namingTheLine(error: unknown, source: string, origin: string): unknown {
  const position = positionOf(error, origin);
  if (position === undefined || !(error instanceof Error)) return error;
  const condition = error instanceof LispError ? error.condition : "invalid-read-syntax";
  return new LispError(
    condition,
    `${origin}, line ${lineNumberAt(source, position)}: ${error.message}`,
  );
}

function positionOf(error: unknown, origin: string): number | undefined {
  if (error instanceof ReadError) return error.position;
  if (error instanceof LispError && error.location?.origin === origin) return error.location.start;
  return undefined;
}
