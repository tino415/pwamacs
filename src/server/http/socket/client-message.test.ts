import { describe, expect, test } from "vitest";
import type { ClientMessage } from "../../../shared/protocol";
import { parseClientMessage } from "./client-message";

const validMessages: ClientMessage[] = [{ type: "ping" }];

describe("valid messages", () => {
  test.each(validMessages)("$type is accepted as it is", (message) => {
    expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
  });

  test("unknown fields are dropped", () => {
    const parsed = parseClientMessage(JSON.stringify({ type: "ping", extra: { deep: true } }));

    expect(parsed).toEqual({ type: "ping" });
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
