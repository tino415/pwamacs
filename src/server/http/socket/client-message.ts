import type { ClientMessage, ClientMessageType } from "../../../shared/protocol";

export function parseClientMessage(text: string): ClientMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || typeof value.type !== "string" || !Object.hasOwn(parsers, value.type)) {
    return undefined;
  }
  return parsers[value.type as ClientMessageType](value);
}

type Fields = Record<string, unknown>;
type ParserOf<K extends ClientMessageType> = (
  fields: Fields,
) => Extract<ClientMessage, { type: K }> | undefined;

const parsers: { [K in ClientMessageType]: ParserOf<K> } = {
  ping: () => ({ type: "ping" }),
};

function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
