import { readlink } from "node:fs/promises";
import { basename } from "node:path";
import { spawn, type IPty } from "node-pty";
import type { TerminalSize, TerminalSummary } from "../../shared/protocol";
import type { SocketClient } from "../http/socket/feature";
import { ReplayBuffer } from "./replay-buffer";

export interface TerminalStart {
  id: string;
  argv: string[];
  cwd: string;
  size: TerminalSize;
}

const hangUpGraceMs = 1000;

export class Terminal {
  private readonly clients = new Set<SocketClient>();
  private readonly replay = new ReplayBuffer();
  private exitCode: number | undefined;
  private readonly exited: Promise<void>;

  static start({ id, argv, cwd, size }: TerminalStart): Terminal {
    const [file, ...args] = argv;
    const pty = spawn(file!, args, {
      name: "xterm-256color",
      cols: size.columns,
      rows: size.rows,
      cwd,
      env: { ...definedValues(process.env), TERM: "xterm-256color", COLORTERM: "truecolor" },
    });
    return new Terminal(id, pty, basename(file!), cwd);
  }

  private constructor(
    readonly id: string,
    private readonly pty: IPty,
    private readonly title: string,
    private readonly startedIn: string,
  ) {
    pty.onData((data) => this.receive(data));
    this.exited = new Promise((resolve) =>
      pty.onExit(({ exitCode, signal }) => {
        this.finish(signal ? 128 + signal : exitCode);
        resolve();
      }),
    );
  }

  get running(): boolean {
    return this.exitCode === undefined;
  }

  attach(client: SocketClient): string {
    this.clients.add(client);
    return this.replay.contents();
  }

  detach(client: SocketClient): void {
    this.clients.delete(client);
  }

  write(data: string): void {
    this.pty.write(data);
  }

  resize({ columns, rows }: TerminalSize): void {
    if (this.running) this.pty.resize(columns, rows);
  }

  async end(): Promise<void> {
    if (!this.running) return;
    this.pty.kill("SIGHUP");
    const hungUp = await Promise.race([this.exited.then(() => true), delay(hangUpGraceMs)]);
    if (!hungUp && this.running) this.pty.kill("SIGKILL");
  }

  summary(cwd = this.startedIn): TerminalSummary {
    const summary: TerminalSummary = { id: this.id, title: this.title, cwd, running: this.running };
    return this.running ? summary : { ...summary, exitCode: this.exitCode };
  }

  async currentSummary(): Promise<TerminalSummary> {
    return this.summary(await this.currentFolder());
  }

  async currentFolder(): Promise<string> {
    if (!this.running) return this.startedIn;
    return readlink(`/proc/${this.pty.pid}/cwd`).catch(() => this.startedIn);
  }

  private receive(data: string): void {
    this.replay.append(data);
    for (const client of this.clients) client.send({ type: "terminal.output", id: this.id, data });
  }

  private finish(exitCode: number): void {
    this.exitCode = exitCode;
    for (const client of this.clients)
      client.send({ type: "terminal.exited", id: this.id, exitCode });
  }
}

function definedValues(environment: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(environment).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

function delay(ms: number): Promise<false> {
  return new Promise((resolve) => setTimeout(() => resolve(false), ms).unref());
}
