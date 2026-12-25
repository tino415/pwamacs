import type { ClientMessage, ServerMessage } from "../../../shared/protocol";

export type ConnectionStatus =
  | { kind: "connecting" }
  | { kind: "open" }
  | { kind: "waiting"; retryAt: number }
  | { kind: "loggedOut" }
  | { kind: "stopped" };

export interface SocketEvents {
  open(): void;
  message(data: string): void;
  close(code: number): void;
}

export interface OpenedSocket {
  send(data: string): void;
  close(): void;
}

export type OpenSocket = (url: string, events: SocketEvents) => OpenedSocket;

export interface ConnectionOptions {
  url: string;
  openSocket: OpenSocket;
  isLoggedIn: () => Promise<boolean>;
  retryDelayMs?: (attempt: number) => number;
  now?: () => number;
}

export const loggedOutCloseCode = 4401;

export function backoffDelayMs(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 15_000);
}

export class Connection {
  private socket: OpenedSocket | undefined;
  private status: ConnectionStatus = { kind: "stopped" };
  private failedAttempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly messageListeners = new Set<(message: ServerMessage) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly now: () => number;

  constructor(private readonly options: ConnectionOptions) {
    this.now = options.now ?? Date.now;
  }

  get currentStatus(): ConnectionStatus {
    return this.status;
  }

  onMessage(listener: (message: ServerMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  start(): void {
    if (this.status.kind !== "stopped" && this.status.kind !== "loggedOut") return;
    this.failedAttempts = 0;
    this.open();
  }

  stop(): void {
    this.cancelRetry();
    this.setStatus({ kind: "stopped" });
    this.dropSocket();
  }

  reconnectNow(): void {
    if (this.status.kind !== "waiting") return;
    this.cancelRetry();
    this.open();
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || this.status.kind !== "open") return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private open(): void {
    this.setStatus({ kind: "connecting" });
    let opened = false;
    const socket = this.options.openSocket(this.options.url, {
      open: () => {
        if (this.socket !== socket) return;
        opened = true;
        this.failedAttempts = 0;
        this.setStatus({ kind: "open" });
      },
      message: (data) => {
        if (this.socket === socket) this.receive(data);
      },
      close: (code) => {
        if (this.socket !== socket) return;
        this.socket = undefined;
        void this.afterClose(code, opened);
      },
    });
    this.socket = socket;
  }

  private async afterClose(code: number, opened: boolean): Promise<void> {
    if (code === loggedOutCloseCode) return this.loggedOut();
    if (!opened && !(await this.stillLoggedIn())) return this.loggedOut();
    if (this.status.kind === "stopped" || this.status.kind === "loggedOut") return;
    this.scheduleRetry();
  }

  private async stillLoggedIn(): Promise<boolean> {
    try {
      return await this.options.isLoggedIn();
    } catch {
      return true;
    }
  }

  private loggedOut(): void {
    this.cancelRetry();
    this.dropSocket();
    this.setStatus({ kind: "loggedOut" });
  }

  private scheduleRetry(): void {
    const delay = (this.options.retryDelayMs ?? backoffDelayMs)(this.failedAttempts);
    this.failedAttempts += 1;
    this.setStatus({ kind: "waiting", retryAt: this.now() + delay });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.open();
    }, delay);
  }

  private receive(data: string): void {
    const message = parseServerMessage(data);
    if (!message) return;
    for (const listener of this.messageListeners) listener(message);
  }

  private dropSocket(): void {
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  private cancelRetry(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }
}

function parseServerMessage(data: string): ServerMessage | undefined {
  try {
    const value: unknown = JSON.parse(data);
    if (typeof value === "object" && value !== null && "type" in value) {
      return value as ServerMessage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
