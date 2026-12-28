import { describe, expect, it } from "vitest";
import { LispError } from "../lisp";
import { namingTheLine } from "./evaluate-naming-the-line";

function errorAt(origin: string): LispError {
  const error = new LispError("error", "broken");
  error.location = { origin, start: 4, end: 5 };
  return error;
}

describe("namingTheLine", () => {
  it("names the line of an error in this source", () => {
    expect(namingTheLine(errorAt("tool.lisp"), "(a)\n(b)", "tool.lisp")).toMatchObject({
      condition: "error",
      message: "tool.lisp, line 2: broken",
    });
  });

  it("leaves an error of another file as it is", () => {
    const error = errorAt("init.lisp");
    expect(namingTheLine(error, "(a)\n(b)", "tool.lisp")).toBe(error);
  });
});
