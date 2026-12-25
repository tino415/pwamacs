import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Connection, backoffDelayMs, type ConnectionStatus } from "./connection";
import { FakeSockets } from "./fake-socket";

describe("Connection", () => {
  let sockets: FakeSockets;
  let loggedIn: boolean;
  let connection: Connection;
  let statuses: ConnectionStatus["kind"][];

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = new FakeSockets();
    loggedIn = true;
    connection = new Connection({
      url: "ws://pwamacs/ws",
      openSocket: sockets.openSocket,
      isLoggedIn: async () => loggedIn,
    });
    statuses = [];
    connection.onStatus((status) => statuses.push(status.kind));
  });

  afterEach(() => {
    connection.stop();
    vi.useRealTimers();
  });

  function startOpen() {
    connection.start();
    sockets.latest().open();
    return sockets.latest();
  }

  it("connects to the given url and reports the connection open", () => {
    startOpen();
    expect(sockets.latest().url).toBe("ws://pwamacs/ws");
    expect(statuses).toEqual(["connecting", "open"]);
  });

  it("hands every message to its listeners until they unsubscribe", () => {
    const socket = startOpen();
    const seen: string[] = [];
    const unsubscribe = connection.onMessage((message) => seen.push(message.type));
    socket.receive({ type: "pong" });
    unsubscribe();
    socket.receive({ type: "pong" });
    expect(seen).toEqual(["pong"]);
  });

  it("drops a message that is not JSON", () => {
    const socket = startOpen();
    const seen: string[] = [];
    connection.onMessage((message) => seen.push(message.type));
    socket.receiveText("not json");
    expect(seen).toEqual([]);
  });

  it("reconnects with a growing delay", async () => {
    startOpen().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses.at(-1)).toBe("waiting");

    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));
    expect(sockets.opened).toHaveLength(2);
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(backoffDelayMs(1) - 1);
    expect(sockets.opened).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets.opened).toHaveLength(3);
  });

  it("starts the delays over once a connection opens again", async () => {
    startOpen().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(backoffDelayMs(1));
    sockets.latest().open();
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));
    expect(sockets.opened).toHaveLength(4);
  });

  it("reconnects at once when asked while waiting", async () => {
    startOpen().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(0);
    connection.reconnectNow();
    expect(sockets.opened).toHaveLength(2);
  });

  it("treats close code 4401 as logged out and stops reconnecting", async () => {
    startOpen().closeFromServer(4401);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses.at(-1)).toBe("loggedOut");
    expect(sockets.opened).toHaveLength(1);
  });

  it("treats a refused connection as logged out when the login is gone", async () => {
    loggedIn = false;
    connection.start();
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses.at(-1)).toBe("loggedOut");
    expect(sockets.opened).toHaveLength(1);
  });

  it("keeps retrying a refused connection while the login still holds", async () => {
    connection.start();
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(backoffDelayMs(0));
    expect(sockets.opened).toHaveLength(2);
  });

  it("sends messages only while open", () => {
    connection.start();
    expect(connection.send({ type: "ping" })).toBe(false);
    sockets.latest().open();
    expect(connection.send({ type: "ping" })).toBe(true);
    expect(sockets.latest().sent).toEqual([{ type: "ping" }]);
  });

  it("closes the socket and stays closed when stopped", async () => {
    const socket = startOpen();
    connection.stop();
    expect(socket.closedByClient).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets.opened).toHaveLength(1);
  });
});
