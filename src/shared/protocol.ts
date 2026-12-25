export type ClientMessage = { type: "ping" };

export type ServerMessage = { type: "pong" };

export type ClientMessageType = ClientMessage["type"];

export const websocketPath = "/ws";
