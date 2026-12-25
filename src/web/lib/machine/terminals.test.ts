import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TerminalSummary } from "../../../shared/protocol";
import { Connection } from "../connection/connection";
import { FakeSockets, type FakeSocket } from "../connection/fake-socket";
import { MachineError } from "./client";
import {
  answerTimeoutMs,
  createTerminalClient,
  inputPieceBytes,
  inputPieces,
  type TerminalClient,
} from "./terminals";

describe("createTerminalClient", () => {
  const size = { columns: 80, rows: 24 };
  let sockets: FakeSockets;
  let connection: Connection;
  let terminals: TerminalClient;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = new FakeSockets();
    connection = new Connection({
      url: "ws://pwamacs/ws",
      openSocket: sockets.openSocket,
      isLoggedIn: async () => true,
      retryDelayMs: () => 100,
    });
    terminals = createTerminalClient(connection);
  });

  afterEach(() => {
    connection.stop();
    vi.useRealTimers();
  });

  function connect(): FakeSocket {
    connection.start();
    sockets.latest().open();
    return sockets.latest();
  }

  async function reconnect(): Promise<FakeSocket> {
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(100);
    sockets.latest().open();
    return sockets.latest();
  }

  function summary(id: string, overrides: Partial<TerminalSummary> = {}): TerminalSummary {
    return { id, title: "bash", cwd: "/home/x", running: true, ...overrides };
  }

  async function attach(socket: FakeSocket, id = "t1", replay = "") {
    const opening = terminals.open(id, size);
    socket.receive({ type: "terminal.opened", id, replay, summary: summary(id) });
    return opening;
  }

  async function failureOf(promise: Promise<unknown>): Promise<MachineError> {
    const error: unknown = await promise.then(
      () => undefined,
      (reason: unknown) => reason,
    );
    if (!(error instanceof MachineError)) throw new Error("expected a MachineError");
    return error;
  }

  describe("open", () => {
    it("sends terminal.open and settles with the replay and summary of its answer", async () => {
      const socket = connect();
      const opening = terminals.open("t1", size, { cwd: "/home/x", command: ["htop"] });
      expect(socket.lastSent()).toEqual({
        type: "terminal.open",
        id: "t1",
        size,
        cwd: "/home/x",
        command: ["htop"],
      });
      socket.receive({ type: "terminal.opened", id: "t2", replay: "", summary: summary("t2") });
      socket.receive({ type: "terminal.opened", id: "t1", replay: "$ ", summary: summary("t1") });
      const terminal = await opening;
      expect(terminal.id).toBe("t1");
      expect(terminal.replay).toBe("$ ");
      expect(terminal.summary).toEqual(summary("t1"));
    });

    it("rejects as failed with the reason of terminal.failed", async () => {
      const socket = connect();
      const opening = terminals.open("t1", size);
      socket.receive({ type: "terminal.failed", id: "t1", reason: "no such directory" });
      const error = await failureOf(opening);
      expect(error.code).toBe("failed");
      expect(error.message).toBe("no such directory");
    });

    it("waits for the connection to open before sending", async () => {
      connection.start();
      const opening = terminals.open("t1", size);
      const socket = sockets.latest();
      expect(socket.sent).toEqual([]);
      socket.open();
      expect(socket.sent).toEqual([{ type: "terminal.open", id: "t1", size }]);
      socket.receive({ type: "terminal.opened", id: "t1", replay: "", summary: summary("t1") });
      await expect(opening).resolves.toMatchObject({ id: "t1" });
    });

    it("rejects as unreachable after 10 seconds without an answer", async () => {
      connection.start();
      const failure = failureOf(terminals.open("t1", size));
      await vi.advanceTimersByTimeAsync(answerTimeoutMs - 1);
      sockets.latest().open();
      await vi.advanceTimersByTimeAsync(1);
      expect((await failure).code).toBe("unreachable");
    });

    it("returns the attached terminal again after resizing it", async () => {
      const socket = connect();
      const first = await attach(socket);
      const second = await terminals.open("t1", { columns: 40, rows: 10 });
      expect(second).toBe(first);
      expect(socket.lastSent()).toEqual({
        type: "terminal.resize",
        id: "t1",
        size: { columns: 40, rows: 10 },
      });
    });
  });

  describe("after a reconnect", () => {
    it("opens every attached terminal again with its last size and hands out the new replay", async () => {
      const socket = connect();
      const terminal = await attach(socket, "t1", "old");
      const other = await attach(socket, "t2");
      terminal.resize({ columns: 100, rows: 30 });
      const replays: string[] = [];
      terminal.onReattached((replay) => replays.push(replay));

      const next = await reconnect();
      expect(next.sent).toEqual([
        { type: "terminal.open", id: "t1", size: { columns: 100, rows: 30 } },
        { type: "terminal.open", id: "t2", size },
      ]);
      next.receive({
        type: "terminal.opened",
        id: "t1",
        replay: "everything so far",
        summary: summary("t1", { title: "vim" }),
      });
      expect(replays).toEqual(["everything so far"]);
      expect(terminal.replay).toBe("everything so far");
      expect(terminal.summary.title).toBe("vim");
      expect(other.replay).toBe("");
    });

    it("does not open a detached terminal again", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      terminal.detach();
      const next = await reconnect();
      expect(next.sent).toEqual([]);
    });
  });

  describe("write", () => {
    it("sends terminal.input", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      terminal.write("ls\r");
      expect(socket.lastSent()).toEqual({ type: "terminal.input", id: "t1", data: "ls\r" });
    });

    it("sends a long input in pieces of at most 32 KB", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      const pasted = "é".repeat(20_000);
      terminal.write(pasted);
      const pieces = socket.sent.flatMap((message) =>
        message.type === "terminal.input" ? [message.data] : [],
      );
      expect(pieces.length).toBe(2);
      expect(pieces.join("")).toBe(pasted);
      for (const piece of pieces) {
        expect(new TextEncoder().encode(piece).length).toBeLessThanOrEqual(inputPieceBytes);
      }
    });

    it("counts a character by its size in the JSON message and keeps surrogate pairs whole", () => {
      expect(inputPieces("\u0001".repeat(6000)).map((piece) => piece.length)).toEqual([5461, 539]);
      const emoji = "😀".repeat(10_000);
      const pieces = inputPieces(emoji);
      expect(pieces.join("")).toBe(emoji);
      expect(pieces.every((piece) => piece.length % 2 === 0)).toBe(true);
    });

    it("drops writes and resizes while the connection is down, keeping the size for the re-attach", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      socket.closeFromServer(1006);
      terminal.write("lost");
      terminal.resize({ columns: 10, rows: 10 });
      expect(socket.sent).toEqual([{ type: "terminal.open", id: "t1", size }]);
      await vi.advanceTimersByTimeAsync(100);
      sockets.latest().open();
      expect(sockets.latest().sent).toEqual([
        { type: "terminal.open", id: "t1", size: { columns: 10, rows: 10 } },
      ]);
    });
  });

  it("sends terminal.resize", async () => {
    const socket = connect();
    const terminal = await attach(socket);
    terminal.resize({ columns: 120, rows: 40 });
    expect(socket.lastSent()).toEqual({
      type: "terminal.resize",
      id: "t1",
      size: { columns: 120, rows: 40 },
    });
  });

  it("hands output to its listeners", async () => {
    const socket = connect();
    const terminal = await attach(socket);
    const output: string[] = [];
    terminal.onOutput((data) => output.push(data));
    socket.receive({ type: "terminal.output", id: "t2", data: "not mine" });
    socket.receive({ type: "terminal.output", id: "t1", data: "hello" });
    expect(output).toEqual(["hello"]);
  });

  it("updates the summary and tells its listeners when the terminal exits", async () => {
    const socket = connect();
    const terminal = await attach(socket);
    const exits: (number | null)[] = [];
    terminal.onExit((exitCode) => exits.push(exitCode));
    socket.receive({ type: "terminal.exited", id: "t1", exitCode: 3 });
    expect(exits).toEqual([3]);
    expect(terminal.summary).toMatchObject({ running: false, exitCode: 3 });
  });

  it("tells the exit listeners null on a terminal.failed after it opened", async () => {
    const socket = connect();
    const terminal = await attach(socket);
    const exits: (number | null)[] = [];
    terminal.onExit((exitCode) => exits.push(exitCode));
    socket.receive({ type: "terminal.failed", id: "t1", reason: "gone" });
    expect(exits).toEqual([null]);
  });

  it("does not open a failed terminal again after a reconnect", async () => {
    const socket = connect();
    await attach(socket);
    socket.receive({ type: "terminal.failed", id: "t1", reason: "gone" });
    const next = await reconnect();
    expect(next.sent).toEqual([]);
  });

  describe("after the shell exited", () => {
    it("sends no input and no resize", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      socket.receive({ type: "terminal.exited", id: "t1", exitCode: 3 });
      terminal.write("ls\r");
      terminal.resize({ columns: 120, rows: 40 });
      expect(socket.sent).toEqual([{ type: "terminal.open", id: "t1", size }]);
    });

    it("sends no input to a terminal that had exited before it was opened", async () => {
      const socket = connect();
      const opening = terminals.open("t1", size);
      socket.receive({
        type: "terminal.opened",
        id: "t1",
        replay: "",
        summary: summary("t1", { running: false, exitCode: 3 }),
      });
      (await opening).write("ls\r");
      expect(socket.sent).toEqual([{ type: "terminal.open", id: "t1", size }]);
    });

    it("does not tell the exit listeners again on a terminal.failed", async () => {
      const socket = connect();
      const terminal = await attach(socket);
      const exits: (number | null)[] = [];
      terminal.onExit((exitCode) => exits.push(exitCode));
      socket.receive({ type: "terminal.exited", id: "t1", exitCode: 3 });
      socket.receive({ type: "terminal.failed", id: "t1", reason: "The terminal has ended." });
      expect(exits).toEqual([3]);
    });
  });

  it("sends terminal.close for a terminal the server failed", async () => {
    const socket = connect();
    const terminal = await attach(socket);
    socket.receive({ type: "terminal.failed", id: "t1", reason: "The terminal has ended." });
    terminal.close();
    expect(socket.lastSent()).toEqual({ type: "terminal.close", id: "t1" });
  });

  it("does not close a newer terminal of the same id when an old one is closed again", async () => {
    const socket = connect();
    const old = await attach(socket);
    old.close();
    const newer = await attach(socket);
    old.close();
    const output: string[] = [];
    newer.onOutput((data) => output.push(data));
    socket.receive({ type: "terminal.output", id: "t1", data: "still here" });
    expect(socket.sent.filter((message) => message.type === "terminal.close")).toHaveLength(1);
    expect(output).toEqual(["still here"]);
  });

  describe.each(["detach", "close"] as const)("%s", (leave) => {
    it(`sends terminal.${leave}, stops the listeners and forgets the terminal`, async () => {
      const socket = connect();
      const terminal = await attach(socket);
      const heard: string[] = [];
      terminal.onOutput((data) => heard.push(data));
      terminal.onExit(() => heard.push("exit"));
      terminal[leave]();
      expect(socket.lastSent()).toEqual({ type: `terminal.${leave}`, id: "t1" });
      socket.receive({ type: "terminal.output", id: "t1", data: "late" });
      socket.receive({ type: "terminal.exited", id: "t1", exitCode: 0 });
      expect(heard).toEqual([]);

      const again = terminals.open("t1", size);
      expect(socket.lastSent()).toEqual({ type: "terminal.open", id: "t1", size });
      socket.receive({ type: "terminal.opened", id: "t1", replay: "", summary: summary("t1") });
      expect(await again).not.toBe(terminal);
    });
  });

  describe("list", () => {
    it("sends terminal.list and resolves with the answer, shared by concurrent calls", async () => {
      const socket = connect();
      const first = terminals.list();
      const second = terminals.list();
      expect(socket.sent).toEqual([{ type: "terminal.list" }]);
      socket.receive({ type: "terminal.list", terminals: [summary("t1")] });
      expect(await first).toEqual([summary("t1")]);
      expect(await second).toEqual([summary("t1")]);

      const third = terminals.list();
      expect(socket.sent).toEqual([{ type: "terminal.list" }, { type: "terminal.list" }]);
      socket.receive({ type: "terminal.list", terminals: [] });
      expect(await third).toEqual([]);
    });
  });
});
