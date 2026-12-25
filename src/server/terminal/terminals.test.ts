import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { ServerMessage } from "../../shared/protocol";
import type { SocketClient } from "../http/socket/feature";
import { Terminals } from "./terminals";

let folder: string;
let terminals: Terminals;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "pwamacs-terminals-"));
  terminals = new Terminals({ home: folder, shell: "/bin/bash" });
});

afterEach(async () => {
  await terminals.endAll();
  await rm(folder, { recursive: true, force: true });
});

test("a client whose socket closes before its terminal starts gets no terminal", async () => {
  const client = new RecordingClient();
  const size = { columns: 80, rows: 24 };

  const opening = terminals.open(client, {
    id: "late",
    size,
    cwd: folder,
    command: ["bash", "-c", "echo printed"],
  });
  terminals.detachEverywhere(client);
  client.closed = true;
  await opening;

  expect(await terminals.list()).toEqual([]);
  expect(client.messagesAfterClose).toEqual([]);
});

test("a client whose socket closes while it reattaches is not attached", async () => {
  const opener = new RecordingClient();
  const size = { columns: 80, rows: 24 };
  await terminals.open(opener, { id: "shared", size, command: ["bash", "-c", "read; echo bye"] });
  const client = new RecordingClient();

  const reattaching = terminals.open(client, { id: "shared", size });
  terminals.detachEverywhere(client);
  client.closed = true;
  await reattaching;
  terminals.input(opener, "shared", "\n");
  await terminalEnded("shared");

  expect(client.messagesAfterClose).toEqual([]);
});

class RecordingClient implements SocketClient {
  closed = false;
  readonly messagesAfterClose: ServerMessage[] = [];

  send(message: ServerMessage): void {
    if (this.closed) this.messagesAfterClose.push(message);
  }
}

async function terminalEnded(id: string): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const summary = (await terminals.list()).find((terminal) => terminal.id === id);
    if (summary && !summary.running) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`terminal ${id} did not end`);
}
