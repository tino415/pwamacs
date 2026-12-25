import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { runCommand } from "./run-command";

test("a timeout ends the children the command started", async () => {
  const result = await runCommand({
    argv: ["sh", "-c", "sleep 30 & echo $!; wait"],
    cwd: "/",
    timeoutMs: 300,
  });
  const child = Number(result.stdout.trim());

  expect(result.timedOut).toBe(true);
  expect(await isRunning(child)).toBe(false);
});

test("a timeout ends children that ignore SIGTERM after their command exits", async () => {
  const result = await runCommand({
    argv: ["sh", "-c", "(trap '' TERM; exec sleep 30) & echo $!; wait"],
    cwd: "/",
    timeoutMs: 300,
  });
  const child = Number(result.stdout.trim());

  expect(result.timedOut).toBe(true);
  expect(await isRunning(child)).toBe(false);
});

async function isRunning(pid: number): Promise<boolean> {
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (!(await isAliveAndNotAZombie(pid))) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  stopLeftover(pid);
  return true;
}

async function isAliveAndNotAZombie(pid: number): Promise<boolean> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => undefined);
  if (stat === undefined) return false;
  const state = stat.slice(stat.lastIndexOf(")") + 2, stat.lastIndexOf(")") + 3);
  return state !== "Z";
}

function stopLeftover(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    return;
  }
}
