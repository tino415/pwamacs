import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readTextFile } from "./read-text-file";

const blockedAfterMs = 1000;
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "pwamacs-read-"));
});

afterEach(() => rm(folder, { recursive: true, force: true }));

test("a named pipe is refused at once as invalid-path", async () => {
  const pipe = join(folder, "pipe");
  await promisify(execFile)("mkfifo", [pipe]);

  const outcome = await Promise.race([readTextFile(pipe).catch((error) => error), blocked()]);
  if (outcome === "blocked") await releaseTheReader(pipe);

  expect(outcome).toMatchObject({ status: 400, code: "invalid-path" });
});

test("a file whose size the system reports as 0 is read in full", async () => {
  const content = await readTextFile("/proc/self/status");

  expect(content.text).toContain("Pid:");
});

test("a file of 4 MB and one byte is too-large", async () => {
  const path = join(folder, "big.txt");
  await writeFile(path, "a".repeat(4 * 1024 * 1024 + 1));

  await expect(readTextFile(path)).rejects.toMatchObject({ code: "too-large" });
});

function blocked(): Promise<"blocked"> {
  return new Promise((resolve) => setTimeout(() => resolve("blocked"), blockedAfterMs));
}

async function releaseTheReader(pipe: string): Promise<void> {
  const writer = await open(pipe, constants.O_WRONLY | constants.O_NONBLOCK);
  await writer.close();
}
