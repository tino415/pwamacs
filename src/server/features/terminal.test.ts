import { mkdtemp, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ClientMessage, ServerMessage, TerminalSize } from "../../shared/protocol";
import { startTestServer, type TestClient, type TestServer } from "../http/test-support";

let server: TestServer;
let cookie: string;
const clients: TestClient[] = [];

beforeEach(async () => {
  server = await startTestServer();
  cookie = await server.enrolledLogin();
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await server.close();
});

const size: TerminalSize = { columns: 200, rows: 24 };
const plainBash = ["bash", "--norc", "--noprofile"];

async function connect(): Promise<TestClient> {
  const client = await server.connect(cookie);
  clients.push(client);
  return client;
}

function send(client: TestClient, message: ClientMessage): void {
  client.send(message);
}

function outputOf(client: TestClient, id: string): string {
  return client
    .ofType("terminal.output")
    .filter((message) => message.id === id)
    .map((message) => message.data)
    .join("");
}

function waitForOutput(client: TestClient, id: string, text: string): Promise<void> {
  return vi.waitFor(
    () => {
      if (!outputOf(client, id).includes(text)) throw new Error(`no "${text}" yet`);
    },
    { timeout: 5000 },
  );
}

function waitFor<T extends ServerMessage["type"]>(
  client: TestClient,
  type: T,
  matches: (message: Extract<ServerMessage, { type: T }>) => boolean = () => true,
): Promise<Extract<ServerMessage, { type: T }>> {
  return vi.waitFor(
    () => {
      const found = client.ofType(type).find(matches);
      if (!found) throw new Error(`no ${type} yet`);
      return found;
    },
    { timeout: 5000 },
  );
}

async function openPlainBash(client: TestClient, id: string, extra: Partial<ClientMessage> = {}) {
  send(client, { type: "terminal.open", id, size, command: plainBash, ...extra } as ClientMessage);
  return waitFor(client, "terminal.opened", (message) => message.id === id);
}

async function list(client: TestClient) {
  const before = client.ofType("terminal.list").length;
  send(client, { type: "terminal.list" });
  await vi.waitFor(() => expect(client.ofType("terminal.list").length).toBe(before + 1));
  return client.ofType("terminal.list")[before]!.terminals;
}

describe("opening", () => {
  test("an unknown id starts the login shell in the home folder with an empty replay", async () => {
    const client = await connect();

    send(client, { type: "terminal.open", id: "login", size });

    expect(await waitFor(client, "terminal.opened")).toEqual({
      type: "terminal.opened",
      id: "login",
      replay: "",
      summary: { id: "login", title: "bash", cwd: server.accountHome, running: true },
    });
    send(client, {
      type: "terminal.input",
      id: "login",
      data: "shopt -q login_shell && echo LOGIN-$PWD\r",
    });
    await waitForOutput(client, "login", `LOGIN-${server.accountHome}`);
  });

  test("the environment names the terminal and the given size is the pty's", async () => {
    const client = await connect();
    await openPlainBash(client, "env", { size: { columns: 123, rows: 45 } });

    send(client, {
      type: "terminal.input",
      id: "env",
      data: "echo T=$TERM C=$COLORTERM; stty size\r",
    });

    await waitForOutput(client, "env", "T=xterm-256color C=truecolor");
    await waitForOutput(client, "env", "45 123");
  });

  test("a command runs in the given folder", async () => {
    const client = await connect();
    const folder = await mkdtemp(join(server.accountHome, "term-"));
    await writeFile(join(folder, "marker-file"), "");

    send(client, { type: "terminal.open", id: "ls", size, cwd: folder, command: ["ls"] });

    const opened = await waitFor(client, "terminal.opened");
    expect(opened.summary).toMatchObject({ title: "ls", cwd: folder });
    await waitForOutput(client, "ls", "marker-file");
  });

  test("a cwd that is not an existing folder fails", async () => {
    const client = await connect();
    await writeFile(join(server.accountHome, "plain-file"), "");

    send(client, {
      type: "terminal.open",
      id: "a",
      size,
      cwd: join(server.accountHome, "missing"),
    });
    send(client, {
      type: "terminal.open",
      id: "b",
      size,
      cwd: join(server.accountHome, "plain-file"),
    });

    expect(await waitFor(client, "terminal.failed", (message) => message.id === "a")).toMatchObject(
      {
        reason: expect.stringContaining("is not an existing folder"),
      },
    );
    await waitFor(client, "terminal.failed", (message) => message.id === "b");
    expect(await list(client)).toEqual([]);
  });

  test("a seventeenth terminal fails", async () => {
    const client = await connect();
    for (let index = 0; index < 16; index += 1) {
      send(client, { type: "terminal.open", id: `t${index}`, size, command: ["cat"] });
    }
    await vi.waitFor(() => expect(client.ofType("terminal.opened")).toHaveLength(16), {
      timeout: 5000,
    });

    send(client, { type: "terminal.open", id: "t16", size, command: ["cat"] });

    expect(await waitFor(client, "terminal.failed")).toEqual({
      type: "terminal.failed",
      id: "t16",
      reason: "At most 16 terminals can be open.",
    });
  });
});

describe("attaching", () => {
  test("a second socket attaches, gets the replay, resizes the pty and then the output", async () => {
    const first = await connect();
    await openPlainBash(first, "shared");
    send(first, { type: "terminal.input", id: "shared", data: "echo marker-$((40+2))\r" });
    await waitForOutput(first, "shared", "marker-42");

    const second = await connect();
    send(second, { type: "terminal.open", id: "shared", size: { columns: 100, rows: 40 } });
    const opened = await waitFor(second, "terminal.opened");

    expect(opened.replay).toContain("marker-42");
    expect(opened.summary).toMatchObject({ id: "shared", running: true });

    send(second, { type: "terminal.input", id: "shared", data: "stty size\r" });
    await waitForOutput(second, "shared", "40 100");
    await waitForOutput(first, "shared", "40 100");
  });

  test("a detached client gets no more output while the pty keeps running", async () => {
    const watcher = await connect();
    const typist = await connect();
    await openPlainBash(watcher, "quiet");
    await openPlainBash(typist, "quiet");

    send(watcher, { type: "terminal.detach", id: "quiet" });
    await list(watcher);
    send(typist, { type: "terminal.input", id: "quiet", data: "echo after''-detach\r" });
    await waitForOutput(typist, "quiet", "after-detach");

    expect(outputOf(watcher, "quiet")).not.toContain("after-detach");
    expect(await list(watcher)).toMatchObject([{ id: "quiet", running: true }]);
  });

  test("a page that closes its socket finds the terminal and its output again", async () => {
    const page = await connect();
    await openPlainBash(page, "kept");
    page.close();
    await page.waitForClose();
    const helper = await connect();
    await openPlainBash(helper, "kept");
    send(helper, { type: "terminal.input", id: "kept", data: "echo while''-away\r" });
    await waitForOutput(helper, "kept", "while-away");

    const reopened = await connect();
    send(reopened, { type: "terminal.open", id: "kept", size });

    expect((await waitFor(reopened, "terminal.opened")).replay).toContain("while-away");
  });
});

describe("ending", () => {
  test("an exit is told to attached clients and the terminal stays listed until closed", async () => {
    const client = await connect();
    await openPlainBash(client, "short");
    send(client, { type: "terminal.input", id: "short", data: "echo last-words; exit 7\r" });

    expect(await waitFor(client, "terminal.exited")).toEqual({
      type: "terminal.exited",
      id: "short",
      exitCode: 7,
    });
    expect(await list(client)).toEqual([
      { id: "short", title: "bash", cwd: server.accountHome, running: false, exitCode: 7 },
    ]);

    const later = await connect();
    send(later, { type: "terminal.open", id: "short", size });
    const opened = await waitFor(later, "terminal.opened");
    expect(opened.replay).toContain("last-words");
    expect(opened.summary).toMatchObject({ running: false, exitCode: 7 });

    send(later, { type: "terminal.close", id: "short" });
    expect(await list(later)).toEqual([]);
  });

  test.each([
    ["input", { type: "terminal.input", id: "ghost", data: "x" }],
    ["resize", { type: "terminal.resize", id: "ghost", size }],
  ] as const)("%s for an unknown terminal fails", async (_name, message) => {
    const client = await connect();

    send(client, message);

    expect(await waitFor(client, "terminal.failed")).toEqual({
      type: "terminal.failed",
      id: "ghost",
      reason: "No such terminal.",
    });
  });

  test.each([
    ["input", { type: "terminal.input", id: "done", data: "x" }],
    ["resize", { type: "terminal.resize", id: "done", size }],
  ] as const)("%s for an ended terminal fails", async (_name, message) => {
    const client = await connect();
    send(client, { type: "terminal.open", id: "done", size, command: ["true"] });
    await waitFor(client, "terminal.exited");

    send(client, message);

    expect(await waitFor(client, "terminal.failed")).toEqual({
      type: "terminal.failed",
      id: "done",
      reason: "The terminal has ended.",
    });
  });

  test("close hangs up the process and forgets the terminal", async () => {
    const client = await connect();
    await openPlainBash(client, "doomed");
    send(client, { type: "terminal.input", id: "doomed", data: "echo pid=$((0+$$))\r" });
    const pid = await shellPid(client, "doomed");

    send(client, { type: "terminal.close", id: "doomed" });

    expect(await list(client)).toEqual([]);
    await vi.waitFor(() => expect(isRunning(pid)).toBe(false), { timeout: 5000 });
  });

  test("stopping the server ends every pty", async () => {
    const client = await connect();
    await openPlainBash(client, "orphan");
    send(client, { type: "terminal.input", id: "orphan", data: "echo pid=$((0+$$))\r" });
    const pid = await shellPid(client, "orphan");

    await server.close();

    expect(isRunning(pid)).toBe(false);
    server = await startTestServer();
  });
});

describe("the current folder", () => {
  test("is the process's folder, in the list and on the route", async () => {
    const client = await connect();
    const folder = await realpath(await mkdtemp(join(server.accountHome, "walk-")));
    await openPlainBash(client, "walker");
    send(client, {
      type: "terminal.input",
      id: "walker",
      data: `cd '${folder}' && echo arr''ived\r`,
    });
    await waitForOutput(client, "walker", "arrived");

    expect(await list(client)).toMatchObject([{ id: "walker", cwd: folder }]);
    const response = await server.post("/api/terminals/cwd", { id: "walker" }, { Cookie: cookie });
    expect(await response.json()).toEqual({ cwd: folder });
  });

  test("of an unknown terminal is 404 not-found", async () => {
    const response = await server.post("/api/terminals/cwd", { id: "nobody" }, { Cookie: cookie });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "No such terminal.", code: "not-found" });
  });
});

function shellPid(client: TestClient, id: string): Promise<number> {
  return vi.waitFor(
    () => {
      const found = /pid=(\d+)/.exec(outputOf(client, id));
      if (!found) throw new Error("no pid yet");
      return Number(found[1]);
    },
    { timeout: 5000 },
  );
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
