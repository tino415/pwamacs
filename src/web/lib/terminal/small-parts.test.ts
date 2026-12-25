import { describe, expect, it } from "vitest";
import { pastedBytes } from "./bracketed-paste";
import { newTerminalId } from "./terminal-id";

describe("pastedBytes", () => {
  it("wraps the text when the terminal asked for bracketed paste", () => {
    expect(pastedBytes("echo hi\nls", true)).toBe("\x1b[200~echo hi\rls\x1b[201~");
  });

  it("sends the text alone otherwise", () => {
    expect(pastedBytes("echo hi\r\nls", false)).toBe("echo hi\rls");
  });

  it("keeps an end marker inside the text from ending the paste", () => {
    expect(pastedBytes("a\x1b[201~rm b", true)).toBe("\x1b[200~arm b\x1b[201~");
  });
});

describe("newTerminalId", () => {
  it("is t- and eight hex digits, new each time", () => {
    const first = newTerminalId();
    expect(first).toMatch(/^t-[0-9a-f]{8}$/);
    expect(newTerminalId()).not.toBe(first);
  });
});
