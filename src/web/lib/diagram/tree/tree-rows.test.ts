import { describe, expect, it } from "vitest";
import { readSource, type FunctionDescription } from "../../lisp";
import { spanKey, type DiagramItem, type Step } from "../diagram";
import { projectTree } from "../projection";
import { treeRows, type TreeRow } from "./tree-rows";

const PROGRAM = `(defcommand test-here ((name string "Name: "))
  "Greet someone."
  (message (concat "hi " (upcase name)))
  (if (string= name "")
      (ding)
    (message "ok")))
`;

function itemsOf(
  source: string,
  describe: (name: string) => FunctionDescription | undefined = () => undefined,
): DiagramItem[] {
  return projectTree(readSource(source), describe).items;
}

function summary(rows: TreeRow[]): [string, number, string][] {
  return rows.map((row) => [row.kind, row.depth, row.text]);
}

function stepRow(rows: TreeRow[], head: string): Step {
  const row = rows.find((each) => each.kind === "step" && each.step.head === head);
  if (row?.kind !== "step") throw new Error(`no step ${head}`);
  return row.step;
}

const SPECIAL_FORM: FunctionDescription = {
  name: "defvar",
  kind: "special-form",
  doc: "",
  parameters: [],
  native: true,
};

describe("the rows of the tree", () => {
  it("lists a whole definition as an outline", () => {
    expect(summary(treeRows(itemsOf(PROGRAM), {}))).toEqual([
      ["definition", 0, "defcommand test-here"],
      ["doc", 1, '"Greet someone."'],
      ["parameter", 1, "name string"],
      ["step", 1, "message"],
      ["slot", 2, "concat"],
      ["slot", 3, '"hi "'],
      ["slot", 3, "upcase"],
      ["slot", 4, "name"],
      ["step", 1, "if"],
      ["section", 2, "if"],
      ["slot", 3, "condition = string="],
      ["slot", 4, "name"],
      ["slot", 4, '""'],
      ["step", 3, "ding"],
      ["section", 2, "otherwise"],
      ["step", 3, "message"],
      ["slot", 4, '"ok"'],
      ["add", 3, "Add step"],
      ["add", 1, "Add step"],
    ]);
  });

  it("starts with every row open", () => {
    const rows = treeRows(itemsOf(PROGRAM), {});
    expect(rows.filter((row) => row.fold?.folded)).toEqual([]);
    expect(rows.filter((row) => row.fold).map((row) => row.text)).toEqual([
      "defcommand test-here",
      "message",
      "concat",
      "upcase",
      "if",
      "if",
      "condition = string=",
      "otherwise",
      "message",
    ]);
  });

  it("hides exactly the descendants of a folded step", () => {
    const items = itemsOf(PROGRAM);
    const step = stepRow(treeRows(items, {}), "if");
    const rows = treeRows(items, { [spanKey(step)]: true });
    expect(summary(rows)).toEqual([
      ["definition", 0, "defcommand test-here"],
      ["doc", 1, '"Greet someone."'],
      ["parameter", 1, "name string"],
      ["step", 1, "message"],
      ["slot", 2, "concat"],
      ["slot", 3, '"hi "'],
      ["slot", 3, "upcase"],
      ["slot", 4, "name"],
      ["step", 1, "if"],
      ["add", 1, "Add step"],
    ]);
    expect(rows.find((row) => row.text === "if")?.fold?.folded).toBe(true);
  });

  it("hangs the steps of an unlabelled section directly under its step", () => {
    const rows = treeRows(itemsOf("(defun f ()\n  (progn (a) (b)))"), {});
    expect(summary(rows)).toEqual([
      ["definition", 0, "defun f"],
      ["step", 1, "progn"],
      ["step", 2, "a"],
      ["step", 2, "b"],
      ["add", 2, "Add step"],
      ["add", 1, "Add step"],
    ]);
  });

  it("gives the raw rows of a form the cards cannot draw", () => {
    const items = itemsOf('(defvar counter (list 1 "a"))', (name) =>
      name === "defvar" ? SPECIAL_FORM : undefined,
    );
    expect(summary(treeRows(items, {}))).toEqual([
      ["step", 0, "defvar"],
      ["raw", 1, "counter"],
      ["raw", 1, "list"],
      ["raw", 2, "1"],
      ["raw", 2, '"a"'],
    ]);
  });

  it("offers no add row in a body at its limit", () => {
    expect(summary(treeRows(itemsOf("(defun f (x)\n  (if x (a)))"), {}))).toEqual([
      ["definition", 0, "defun f"],
      ["parameter", 1, "x"],
      ["step", 1, "if"],
      ["section", 2, "if"],
      ["slot", 3, "condition = x"],
      ["step", 3, "a"],
      ["section", 2, "otherwise"],
      ["add", 3, "Add step"],
      ["add", 1, "Add step"],
    ]);
    expect(summary(treeRows(itemsOf("(defun f (x)\n  (if x))"), {})).slice(3, 6)).toEqual([
      ["section", 2, "if"],
      ["slot", 3, "condition = x"],
      ["add", 3, "Add step"],
    ]);
  });
});
