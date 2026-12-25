import type { Connection, ConnectionStatus } from "../connection/connection";

export class MainState {
  status = $state.raw<ConnectionStatus>({ kind: "stopped" });
  serverUnreachable = $state(false);
  serverAnswered = $state(false);
  notice = $state<string | undefined>(undefined);

  constructor(private readonly connection: Connection) {
    connection.onStatus((status) => this.statusChanged(status));
    connection.onMessage((message) => {
      if (message.type === "pong") this.serverAnswered = true;
    });
    this.status = connection.currentStatus;
  }

  async logOut(endLogin: () => Promise<void>): Promise<boolean> {
    try {
      await endLogin();
    } catch {
      this.notice = "The logout did not reach the server. Try again.";
      return false;
    }
    this.connection.stop();
    return true;
  }

  private statusChanged(status: ConnectionStatus): void {
    this.status = status;
    if (status.kind === "waiting") this.serverUnreachable = true;
    else if (status.kind !== "connecting") this.serverUnreachable = false;
    if (status.kind === "open") {
      this.serverAnswered = false;
      this.connection.send({ type: "ping" });
    }
  }
}
