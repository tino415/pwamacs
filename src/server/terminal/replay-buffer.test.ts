import { expect, test } from "vitest";
import { ReplayBuffer } from "./replay-buffer";

test("keeps all output while it fits", () => {
  const replay = new ReplayBuffer(10);
  replay.append("ab\n");
  replay.append("cd");

  expect(replay.contents()).toBe("ab\ncd");
});

test("keeps the tail, starting after a line break, once the head is dropped", () => {
  const replay = new ReplayBuffer(10);
  replay.append("first line\nsecond\nthird");

  expect(replay.contents()).toBe("third");
});

test("keeps the raw tail when it holds no line break", () => {
  const replay = new ReplayBuffer(4);
  replay.append("abcdefgh");

  expect(replay.contents()).toBe("efgh");
});

test("stays within its limit over many appends", () => {
  const replay = new ReplayBuffer(100);
  for (let line = 0; line < 1000; line += 1) replay.append(`line ${line}\n`);

  const contents = replay.contents();
  expect(contents.length).toBeLessThanOrEqual(100);
  expect(contents.startsWith("line ")).toBe(true);
  expect(contents.endsWith("line 999\n")).toBe(true);
});
