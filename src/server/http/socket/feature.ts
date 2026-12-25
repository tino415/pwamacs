import type { ClientMessage, ClientMessageType, ServerMessage } from "../../../shared/protocol";

export interface SocketClient {
  send(message: ServerMessage): void;
}

export interface Feature<T extends ClientMessageType> {
  readonly handles: readonly T[];
  onMessage(
    client: SocketClient,
    message: Extract<ClientMessage, { type: T }>,
  ): void | Promise<void>;
  onClose(client: SocketClient): void;
}

export interface AnyFeature {
  readonly handles: readonly ClientMessageType[];
  onMessage(client: SocketClient, message: ClientMessage): void | Promise<void>;
  onClose(client: SocketClient): void;
}
