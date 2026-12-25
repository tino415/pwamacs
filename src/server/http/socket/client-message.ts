import type { ClientMessage, ClientMessageType, TerminalSize } from "../../../shared/protocol";
import { isTerminalId } from "../../terminal/terminal-id";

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
  "terminal.open": (fields) => {
    const size = terminalSizeOf(fields.size);
    const { cwd, command } = fields;
    if (!isTerminalId(fields.id) || !size) return undefined;
    if (cwd !== undefined && typeof cwd !== "string") return undefined;
    if (command !== undefined && !isStringArray(command)) return undefined;
    return {
      type: "terminal.open",
      id: fields.id,
      size,
      ...(cwd === undefined ? {} : { cwd }),
      ...(command === undefined ? {} : { command }),
    };
  },
  "terminal.input": (fields) => {
    if (!isTerminalId(fields.id) || !isTerminalInput(fields.data)) return undefined;
    return { type: "terminal.input", id: fields.id, data: fields.data };
  },
  "terminal.resize": (fields) => {
    const size = terminalSizeOf(fields.size);
    if (!isTerminalId(fields.id) || !size) return undefined;
    return { type: "terminal.resize", id: fields.id, size };
  },
  "terminal.detach": (fields) =>
    isTerminalId(fields.id) ? { type: "terminal.detach", id: fields.id } : undefined,
  "terminal.close": (fields) =>
    isTerminalId(fields.id) ? { type: "terminal.close", id: fields.id } : undefined,
  "terminal.list": () => ({ type: "terminal.list" }),
};

export const maxTerminalInputBytes = 64 * 1024;
const columnRange = { min: 2, max: 500 };
const rowRange = { min: 1, max: 300 };

function terminalSizeOf(value: unknown): TerminalSize | undefined {
  if (!isRecord(value)) return undefined;
  const { columns, rows } = value;
  if (!Number.isInteger(columns) || !Number.isInteger(rows)) return undefined;
  return { columns: clamp(columns as number, columnRange), rows: clamp(rows as number, rowRange) };
}

function clamp(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, value));
}

function isTerminalInput(value: unknown): value is string {
  return typeof value === "string" && Buffer.byteLength(value) <= maxTerminalInputBytes;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
