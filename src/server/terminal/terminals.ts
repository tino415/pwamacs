import { stat } from "node:fs/promises";
import type { ClientMessage, TerminalSize, TerminalSummary } from "../../shared/protocol";
import type { Account } from "../account";
import type { SocketClient } from "../http/socket/feature";
import { resolveRequestPath } from "../files/request-path";
import { Terminal } from "./terminal";

export type OpenRequest = Omit<Extract<ClientMessage, { type: "terminal.open" }>, "type">;

export const maxTerminals = 16;

export class Terminals {
  private readonly terminals = new Map<string, Terminal>();
  private readonly departedClients = new WeakSet<SocketClient>();

  constructor(
    private readonly account: Account,
    private readonly limit = maxTerminals,
  ) {}

  async open(client: SocketClient, request: OpenRequest): Promise<void> {
    if (this.terminals.has(request.id)) return this.reattach(client, request);
    const failure = await this.startFailure(request);
    if (failure) return fail(client, request.id, failure);
    if (this.departedClients.has(client)) return;
    if (this.terminals.has(request.id)) return this.reattach(client, request);
    this.start(client, request);
  }

  input(client: SocketClient, id: string, data: string): void {
    const terminal = this.runningTerminal(client, id);
    terminal?.write(data);
  }

  resize(client: SocketClient, id: string, size: TerminalSize): void {
    const terminal = this.runningTerminal(client, id);
    terminal?.resize(size);
  }

  detach(client: SocketClient, id: string): void {
    this.terminals.get(id)?.detach(client);
  }

  detachEverywhere(client: SocketClient): void {
    this.departedClients.add(client);
    for (const terminal of this.terminals.values()) terminal.detach(client);
  }

  close(id: string): void {
    const terminal = this.terminals.get(id);
    this.terminals.delete(id);
    void terminal?.end();
  }

  list(): Promise<TerminalSummary[]> {
    return Promise.all([...this.terminals.values()].map((terminal) => terminal.currentSummary()));
  }

  async currentFolder(id: string): Promise<string | undefined> {
    return this.terminals.get(id)?.currentFolder();
  }

  async endAll(): Promise<void> {
    const ending = [...this.terminals.values()].map((terminal) => terminal.end());
    this.terminals.clear();
    await Promise.all(ending);
  }

  private async reattach(client: SocketClient, { id, size }: OpenRequest): Promise<void> {
    const terminal = this.terminals.get(id)!;
    terminal.resize(size);
    const summary = await terminal.currentSummary();
    if (this.departedClients.has(client)) return;
    if (this.terminals.get(id) !== terminal) return fail(client, id, "The terminal was closed.");
    const replay = terminal.attach(client);
    client.send({ type: "terminal.opened", id, replay, summary });
  }

  private async startFailure({ cwd }: OpenRequest): Promise<string | undefined> {
    if (this.terminals.size >= this.limit) return `At most ${this.limit} terminals can be open.`;
    if (cwd === undefined || (await this.isFolder(cwd))) return undefined;
    return `${cwd} is not an existing folder.`;
  }

  private async isFolder(cwd: string): Promise<boolean> {
    try {
      return (await stat(this.folderOf(cwd))).isDirectory();
    } catch {
      return false;
    }
  }

  private start(client: SocketClient, { id, size, cwd, command }: OpenRequest): void {
    if (this.terminals.size >= this.limit) {
      return fail(client, id, `At most ${this.limit} terminals can be open.`);
    }
    let terminal: Terminal;
    try {
      terminal = Terminal.start({
        id,
        argv: command?.length ? command : [this.account.shell, "-l"],
        cwd: cwd === undefined ? this.account.home : this.folderOf(cwd),
        size,
      });
    } catch (error) {
      return fail(client, id, `The terminal could not start: ${messageOf(error)}`);
    }
    this.terminals.set(id, terminal);
    const replay = terminal.attach(client);
    client.send({ type: "terminal.opened", id, replay, summary: terminal.summary() });
  }

  private folderOf(cwd: string): string {
    return resolveRequestPath(cwd, this.account.home);
  }

  private runningTerminal(client: SocketClient, id: string): Terminal | undefined {
    const terminal = this.terminals.get(id);
    if (terminal?.running) return terminal;
    fail(client, id, terminal ? "The terminal has ended." : "No such terminal.");
    return undefined;
  }
}

function fail(client: SocketClient, id: string, reason: string): void {
  client.send({ type: "terminal.failed", id, reason });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
