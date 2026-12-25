import { spawn, type ChildProcess } from "node:child_process";
import type { Readable } from "node:stream";
import type { ProcessResult } from "../../shared/protocol";
import { ApiFailure } from "../http/api/api-failure";

export interface Command {
  argv: string[];
  cwd: string;
  stdin?: string;
  timeoutMs: number;
}

export const maxOutputBytes = 1024 * 1024;
const killGraceMs = 2000;
const pipeGraceMs = 1000;

export async function runCommand(command: Command): Promise<ProcessResult> {
  const child = await started(command);
  const stdout = captured(child.stdout!);
  const stderr = captured(child.stderr!);
  feedStdin(child, command.stdin);
  const timeout = new Timeout(child, command.timeoutMs);
  const exitCode = await closed(child);
  timeout.clear();
  return {
    exitCode,
    stdout: stdout.text(),
    stderr: stderr.text(),
    truncated: stdout.truncated || stderr.truncated,
    timedOut: timeout.expired,
  };
}

function started({ argv, cwd }: Command): Promise<ChildProcess> {
  const [file, ...args] = argv;
  return new Promise((resolve, reject) => {
    const child = spawn(file!, args, { cwd, shell: false, stdio: "pipe", detached: true });
    child.once("spawn", () => resolve(child));
    child.once("error", (error) =>
      reject(new ApiFailure(400, "not-found", `${file} could not be started: ${error.message}`)),
    );
  });
}

function feedStdin(child: ChildProcess, stdin: string | undefined): void {
  child.stdin!.on("error", () => undefined);
  child.stdin!.end(stdin ?? "");
}

function closed(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => {
    child.once("exit", () => {
      setTimeout(() => {
        child.stdout!.destroy();
        child.stderr!.destroy();
      }, pipeGraceMs).unref();
    });
    child.once("close", (code) => resolve(code));
  });
}

class Timeout {
  expired = false;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    private readonly child: ChildProcess,
    timeoutMs: number,
  ) {
    this.timers.push(
      setTimeout(() => {
        this.expired = true;
        this.signalTheGroup("SIGTERM");
        this.timers.push(setTimeout(() => this.signalTheGroup("SIGKILL"), killGraceMs));
      }, timeoutMs),
    );
  }

  clear(): void {
    for (const timer of this.timers) clearTimeout(timer);
    if (this.expired) this.signalTheGroup("SIGKILL");
  }

  private signalTheGroup(signal: NodeJS.Signals): void {
    try {
      process.kill(-this.child.pid!, signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
}

function captured(stream: Readable) {
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  stream.on("data", (chunk: Buffer) => {
    const room = maxOutputBytes - size;
    if (chunk.length > room) truncated = true;
    if (room <= 0) return;
    const kept = chunk.subarray(0, room);
    chunks.push(kept);
    size += kept.length;
  });
  return {
    get truncated() {
      return truncated;
    },
    text: () => Buffer.concat(chunks).toString("utf8"),
  };
}
