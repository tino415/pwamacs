import { describe, expect, test } from "vitest";
import type { ClientMessage } from "../../../shared/protocol";
import { parseClientMessage } from "./client-message";

const size = { columns: 80, rows: 24 };

const validMessages: ClientMessage[] = [
  { type: "ping" },
  { type: "terminal.open", id: "t1", size },
  { type: "terminal.open", id: "A-z_09", size, cwd: "~/src", command: ["htop", "-d", "5"] },
  { type: "terminal.input", id: "t1", data: "ls\r" },
  { type: "terminal.resize", id: "t1", size: { columns: 500, rows: 300 } },
  { type: "terminal.detach", id: "t1" },
  { type: "terminal.close", id: "t1" },
  { type: "terminal.list" },
];

describe("valid messages", () => {
  test.each(validMessages)("$type is accepted as it is", (message) => {
    expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
  });

  test("unknown fields are dropped", () => {
    const parsed = parseClientMessage(JSON.stringify({ type: "ping", extra: { deep: true } }));

    expect(parsed).toEqual({ type: "ping" });
  });
});

describe("terminal sizes", () => {
  test.each([
    [
      { columns: 1, rows: 0 },
      { columns: 2, rows: 1 },
    ],
    [
      { columns: 9000, rows: 9000 },
      { columns: 500, rows: 300 },
    ],
    [
      { columns: -5, rows: 40 },
      { columns: 2, rows: 40 },
    ],
  ])("%o is clamped to %o", (given, clamped) => {
    expect(
      parseClientMessage(JSON.stringify({ type: "terminal.resize", id: "t", size: given })),
    ).toEqual({ type: "terminal.resize", id: "t", size: clamped });
  });
});

test("terminal input of exactly 64 KB is accepted", () => {
  const data = "x".repeat(64 * 1024);

  expect(parseClientMessage(JSON.stringify({ type: "terminal.input", id: "t", data }))).toEqual({
    type: "terminal.input",
    id: "t",
    data,
  });
});

describe("invalid terminal messages", () => {
  const open = { type: "terminal.open", id: "t", size };
  test.each([
    ["an open without an id", { ...open, id: undefined }],
    ["an id with a slash", { ...open, id: "a/b" }],
    ["an empty id", { ...open, id: "" }],
    ["an id over 64 characters", { ...open, id: "x".repeat(65) }],
    ["an id that is a number", { ...open, id: 7 }],
    ["an open without a size", { ...open, size: undefined }],
    ["a size with fractions", { ...open, size: { columns: 80.5, rows: 24 } }],
    ["a size given as text", { ...open, size: { columns: "80", rows: 24 } }],
    ["a size that is a list", { ...open, size: [80, 24] }],
    ["a cwd that is not a string", { ...open, cwd: 5 }],
    ["a command that is a string", { ...open, command: "bash -c 'id'" }],
    ["a command with a number", { ...open, command: ["sleep", 5] }],
    ["input that is not a string", { type: "terminal.input", id: "t", data: [1] }],
    ["input over 64 KB", { type: "terminal.input", id: "t", data: "é".repeat(32 * 1024 + 1) }],
    ["a resize without a size", { type: "terminal.resize", id: "t" }],
    ["a detach without an id", { type: "terminal.detach" }],
    ["a close with a bad id", { type: "terminal.close", id: "../x" }],
    ["a server message", { type: "terminal.output", id: "t", data: "x" }],
  ])("%s is dropped", (_name, message) => {
    expect(parseClientMessage(JSON.stringify(message))).toBeUndefined();
  });
});

describe("invalid messages", () => {
  test.each([
    ["not JSON", "{"],
    ["an array", "[]"],
    ["null", "null"],
    ["a string", JSON.stringify("ping")],
    ["no type", JSON.stringify({ requestId: "r" })],
    ["a type that is not a string", JSON.stringify({ type: 1 })],
    ["an unknown type", JSON.stringify({ type: "exec", line: "rm -rf /" })],
    ["an inherited type", JSON.stringify({ type: "toString" })],
    ["a server message", JSON.stringify({ type: "pong" })],
  ])("%s is dropped", (_name, text) => {
    expect(parseClientMessage(text)).toBeUndefined();
  });
});
