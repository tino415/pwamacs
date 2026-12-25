import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { ClientMessage, ClientMessageType, ServerMessage } from "../../../shared/protocol";
import { parseClientMessage } from "./client-message";
import type { AnyFeature, SocketClient } from "./feature";

export interface SocketHubOptions {
  features: readonly AnyFeature[];
  isLoginCurrent: (loginId: string) => boolean;
  loginCheckIntervalMs?: number;
  pingIntervalMs?: number;
  maxBufferedBytes?: number;
}

interface Client extends SocketClient {
  socket: WebSocket;
  loginId: string;
  alive: boolean;
}

const maxMessageBytes = 1024 * 1024;
const closeGraceMs = 1000;
export const loggedOutCloseCode = 4401;

export class SocketHub {
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: maxMessageBytes });
  private readonly clients = new Set<Client>();
  private readonly featureFor: Map<ClientMessageType, AnyFeature>;
  private readonly pingTimer: ReturnType<typeof setInterval>;
  private readonly loginTimer: ReturnType<typeof setInterval>;
  private readonly maxBufferedBytes: number;

  constructor(private readonly options: SocketHubOptions) {
    this.featureFor = featuresByMessageType(options.features);
    this.maxBufferedBytes = options.maxBufferedBytes ?? 16 * 1024 * 1024;
    this.pingTimer = setInterval(() => this.pingClients(), options.pingIntervalMs ?? 30_000);
    this.pingTimer.unref();
    this.loginTimer = setInterval(
      () => this.closeEndedLogins(),
      options.loginCheckIntervalMs ?? 60_000,
    );
    this.loginTimer.unref();
  }

  accept(request: IncomingMessage, socket: Duplex, head: Buffer, loginId: string): void {
    this.server.handleUpgrade(request, socket, head, (webSocket) =>
      this.connect(webSocket, loginId),
    );
  }

  closeLogin(loginId: string): void {
    for (const client of this.clients) {
      if (client.loginId === loginId) closeAsLoggedOut(client);
    }
  }

  async close(): Promise<void> {
    clearInterval(this.pingTimer);
    clearInterval(this.loginTimer);
    const closed = [...this.clients].map(
      (client) =>
        new Promise<void>((resolve) => {
          client.socket.once("close", () => resolve());
          client.socket.close(1001, "server shutting down");
        }),
    );
    await Promise.race([Promise.all(closed), delay(closeGraceMs)]);
    for (const client of this.clients) client.socket.terminate();
    this.server.close();
  }

  private connect(socket: WebSocket, loginId: string): void {
    const client: Client = {
      socket,
      loginId,
      alive: true,
      send: (message) => this.send(client, message),
    };
    this.clients.add(client);
    socket.on("pong", () => (client.alive = true));
    socket.on("close", () => this.disconnect(client));
    socket.on("error", () => socket.terminate());
    socket.on("message", (data, isBinary) => {
      if (isBinary) return;
      const message = parseClientMessage(data.toString());
      if (message) void this.handle(client, message);
    });
  }

  private disconnect(client: Client): void {
    this.clients.delete(client);
    for (const feature of this.options.features) {
      try {
        feature.onClose(client);
      } catch (error) {
        console.warn("pwamacs:", shortMessage(error));
      }
    }
  }

  private async handle(client: Client, message: ClientMessage): Promise<void> {
    if (!this.options.isLoginCurrent(client.loginId)) return closeAsLoggedOut(client);
    const feature = this.featureFor.get(message.type);
    if (!feature) return;
    try {
      await feature.onMessage(client, message);
    } catch (error) {
      console.warn("pwamacs:", shortMessage(error));
    }
  }

  private send(client: Client, message: ServerMessage): void {
    if (client.socket.readyState !== WebSocket.OPEN) return;
    if (client.socket.bufferedAmount > this.maxBufferedBytes) {
      client.socket.terminate();
      return;
    }
    client.socket.send(JSON.stringify(message));
  }

  private closeEndedLogins(): void {
    for (const client of this.clients) {
      if (!this.options.isLoginCurrent(client.loginId)) closeAsLoggedOut(client);
    }
  }

  private pingClients(): void {
    for (const client of this.clients) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }
}

function featuresByMessageType(
  features: readonly AnyFeature[],
): Map<ClientMessageType, AnyFeature> {
  const byType = new Map<ClientMessageType, AnyFeature>();
  for (const feature of features) {
    for (const type of feature.handles) {
      if (byType.has(type)) throw new Error(`two features handle the message type ${type}`);
      byType.set(type, feature);
    }
  }
  return byType;
}

function closeAsLoggedOut(client: Client): void {
  client.socket.close(loggedOutCloseCode, "logged out");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms).unref());
}

function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const firstLine = message.split("\n")[0]!.trim();
  return (firstLine || "failed").slice(0, 200);
}
