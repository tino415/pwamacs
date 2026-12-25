import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Connection } from "../connection/connection";
import { FakeSockets } from "../connection/fake-socket";
import { MainState } from "./main-state.svelte";

describe("MainState", () => {
  let sockets: FakeSockets;
  let connection: Connection;
  let main: MainState;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = new FakeSockets();
    connection = new Connection({
      url: "ws://pwamacs/ws",
      openSocket: sockets.openSocket,
      isLoggedIn: async () => true,
    });
    main = new MainState(connection);
  });

  afterEach(() => {
    connection.stop();
    vi.useRealTimers();
  });

  it("pings the server once the connection opens and notes its pong", () => {
    connection.start();
    sockets.latest().open();
    expect(sockets.latest().sent).toEqual([{ type: "ping" }]);
    expect(main.serverAnswered).toBe(false);

    sockets.latest().receive({ type: "pong" });

    expect(main.serverAnswered).toBe(true);
  });

  it("waits for a new pong after a reconnect", async () => {
    connection.start();
    sockets.latest().open();
    sockets.latest().receive({ type: "pong" });
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(0);
    connection.reconnectNow();
    sockets.latest().open();

    expect(main.serverAnswered).toBe(false);
    expect(sockets.latest().sent).toEqual([{ type: "ping" }]);
  });

  it("says the server is unreachable from a lost connection until it opens again", async () => {
    connection.start();
    sockets.latest().open();
    sockets.latest().closeFromServer(1006);
    await vi.advanceTimersByTimeAsync(0);
    expect(main.serverUnreachable).toBe(true);

    connection.reconnectNow();
    expect(main.status.kind).toBe("connecting");
    expect(main.serverUnreachable).toBe(true);
    sockets.latest().open();
    expect(main.serverUnreachable).toBe(false);
  });

  it("stops the connection after the logout reached the server", async () => {
    connection.start();
    sockets.latest().open();

    expect(await main.logOut(async () => undefined)).toBe(true);
    expect(main.status.kind).toBe("stopped");
  });

  it("keeps the connection and says so when the logout failed", async () => {
    connection.start();
    sockets.latest().open();

    const loggedOut = await main.logOut(async () => {
      throw new Error("offline");
    });

    expect(loggedOut).toBe(false);
    expect(main.status.kind).toBe("open");
    expect(main.notice).toBe("The logout did not reach the server. Try again.");
  });
});
