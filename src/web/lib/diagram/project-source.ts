import { readSource, ReadError, type SyntaxTree } from "../lisp";
import type { Diagram } from "./diagram";
import { projectTree, type Describe } from "./projection";
import { lineNumberAt } from "./text-layout";

export type Projection =
  { ok: true; tree: SyntaxTree; diagram: Diagram } | { ok: false; message: string; line: number };

export function projectSource(source: string, describe: Describe): Projection {
  try {
    const tree = readSource(source);
    return { ok: true, tree, diagram: projectTree(tree, describe) };
  } catch (error) {
    if (!(error instanceof ReadError)) throw error;
    return { ok: false, message: error.message, line: lineNumberAt(source, error.position) };
  }
}
