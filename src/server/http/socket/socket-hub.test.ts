import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { websocketPath, type ClientMessage } from "../../../shared/protocol";
import { pingFeature } from "../../features/ping";
import { TestClient, startTestServer, testOrigin, type TestServer } from "../test-support";
import type { Feature, SocketClient } from "./feature";
import { SocketHub, loggedOutCloseCode } from "./socket-hub";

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

async function connect(on: TestServer = server, login = cookie): Promise<TestClient> {
  const client = await on.connect(login);
  clients.push(client);
  return client;
}

describe("the upgrade", () => {
  const socketUrl = () => server.url.replace("http", "ws") + websocketPath;

  test("is refused without an Origin", async () => {
    await expect(TestClient.open(socketUrl(), { Cookie: cookie })).rejects.toThrow(
      "upgrade refused with 403",
    );
  });

  test("is refused from another origin", async () => {
    await expect(
      TestClient.open(socketUrl(), { Origin: "http://evil.test", Cookie: cookie }),
    ).rejects.toThrow("upgrade refused with 403");
  });

  test("is refused without a login cookie", async () => {
    await expect(TestClient.open(socketUrl(), { Origin: testOrigin })).rejects.toThrow(
      "upgrade refused with 401",
    );
  });

  test("is refused with a forged cookie", async () => {
    await expect(
      TestClient.open(socketUrl(), { Origin: testOrigin, Cookie: "pwamacs-login=forged" }),
    ).rejects.toThrow("upgrade refused with 401");
  });

  test("is refused when it names another host", async () => {
    await expect(
      TestClient.open(socketUrl(), {
        Host: `evil.test:${server.server.port}`,
        Origin: testOrigin,
        Cookie: cookie,
      }),
    ).rejects.toThrow("upgrade refused with 403");
  });

  test("is refused on another path", async () => {
    await expect(
      TestClient.open(server.url.replace("http", "ws") + "/other", {
        Origin: testOrigin,
        Cookie: cookie,
      }),
    ).rejects.toThrow("upgrade refused with 404");
  });

  test("a login store that cannot be written refuses with 500 and the server stays up", async () => {
    const loginsPath = join(server.home, "logins.json");
    await rm(loginsPath);
    await mkdir(join(loginsPath, "in-the-way"), { recursive: true });
    server.clock.advance(2 * 60 * 60_000);

    await expect(
      TestClient.open(socketUrl(), { Origin: testOrigin, Cookie: cookie }),
    ).rejects.toThrow("upgrade refused with 500");
    expect((await server.get("/api/health")).status).toBe(200);
  });

  test("with the origin and a login, a ping is answered with a pong", async () => {
    const client = await connect();
    client.send({ type: "ping" });

    expect(await client.waitFor("pong")).toEqual({ type: "pong" });
  });

  test("logging out closes the sockets of that login", async () => {
    const client = await connect();
    await server.post("/api/auth/logout", {}, { Cookie: cookie });

    expect(await client.waitForClose()).toBe(loggedOutCloseCode);
  });
});

describe("features", () => {
  test("a message reaches the feature that handles its type, with its client", async () => {
    const seen = recordingFeature();
    const featured = await startTestServer({ options: { features: [seen.feature] } });
    const client = await connect(featured, await featured.enrolledLogin());

    client.send({ type: "ping" });

    await vi.waitFor(() => expect(seen.messages).toEqual([{ type: "ping" }]));
    seen.clients[0]!.send({ type: "pong" });
    expect(await client.waitFor("pong")).toEqual({ type: "pong" });
    await featured.close();
  });

  test("every feature hears that a client went away", async () => {
    const seen = recordingFeature();
    const featured = await startTestServer({
      options: { features: [pingFeature(), { ...seen.feature, handles: [] }] },
    });
    const client = await connect(featured, await featured.enrolledLogin());
    client.send({ type: "ping" });
    await client.waitFor("pong");

    client.close();

    await vi.waitFor(() => expect(seen.closed).toHaveLength(1));
    await featured.close();
  });

  test("a feature that throws leaves the connection serving", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let calls = 0;
    const flaky: Feature<"ping"> = {
      handles: ["ping"],
      onMessage(client) {
        calls += 1;
        if (calls === 1) throw new Error("broke\n    at somewhere (file.ts:1:1)");
        client.send({ type: "pong" });
      },
      onClose: () => undefined,
    };
    const featured = await startTestServer({ options: { features: [flaky] } });
    const client = await connect(featured, await featured.enrolledLogin());

    client.send({ type: "ping" });
    client.send({ type: "ping" });

    expect(await client.waitFor("pong")).toEqual({ type: "pong" });
    expect(warn).toHaveBeenCalledWith("pwamacs:", "broke");
    warn.mockRestore();
    await featured.close();
  });

  test("a message no feature handles is dropped", async () => {
    const featured = await startTestServer({ options: { features: [] } });
    const client = await connect(featured, await featured.enrolledLogin());

    client.send({ type: "ping" });

    await delay(100);
    expect(client.messages).toEqual([]);
    expect(client.closeCode).toBeUndefined();
    await featured.close();
  });

  test("two features cannot claim one message type", () => {
    expect(
      () => new SocketHub({ features: [pingFeature(), pingFeature()], isLoginCurrent: () => true }),
    ).toThrow("two features handle the message type ping");
  });
});

describe("validation", () => {
  test("malformed messages are dropped and the connection keeps serving", async () => {
    const client = await connect();
    client.send("not json");
    client.send({ type: "exec", line: "id" });
    client.send({ type: "toString" });
    client.send({ type: 5 });
    client.socket.send(Buffer.from(JSON.stringify({ type: "ping" })), { binary: true });
    client.send({ type: "ping" });

    await client.waitFor("pong");
    await delay(100);
    expect(client.messages).toEqual([{ type: "pong" }]);
  });
});

describe("liveness", () => {
  test("a client that stops answering pings is dropped", async () => {
    const pinging = await startTestServer({ options: { pingIntervalMs: 50 } });
    const pingCookie = await pinging.enrolledLogin();
    const silent = await TestClient.open(
      pinging.url.replace("http", "ws") + websocketPath,
      { Origin: testOrigin, Cookie: pingCookie },
      { autoPong: false },
    );

    expect(await silent.waitForClose()).toBe(1006);
    await pinging.close();
  });

  test("a socket is closed as logged out once its login expires", async () => {
    const checking = await startTestServer({ options: { loginCheckIntervalMs: 50 } });
    const client = await connect(checking, await checking.enrolledLogin());

    checking.clock.advance(31 * 24 * 60 * 60_000);

    expect(await client.waitForClose()).toBe(loggedOutCloseCode);
    await checking.close();
  });

  test("a message after the login expired closes the socket and reaches no feature", async () => {
    const seen = recordingFeature();
    const featured = await startTestServer({ options: { features: [seen.feature] } });
    const client = await connect(featured, await featured.enrolledLogin());
    featured.clock.advance(31 * 24 * 60 * 60_000);

    client.send({ type: "ping" });

    expect(await client.waitForClose()).toBe(loggedOutCloseCode);
    expect(seen.messages).toEqual([]);
    await featured.close();
  });

  test("closing the server closes the sockets", async () => {
    const client = await connect();
    await server.close();

    expect(await client.waitForClose()).toBe(1001);
    server = await startTestServer();
  });
});

function recordingFeature() {
  const messages: ClientMessage[] = [];
  const clients: SocketClient[] = [];
  const closed: SocketClient[] = [];
  const feature: Feature<"ping"> = {
    handles: ["ping"],
    onMessage(client, message) {
      clients.push(client);
      messages.push(message);
    },
    onClose: (client) => closed.push(client),
  };
  return { feature, messages, clients, closed };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
